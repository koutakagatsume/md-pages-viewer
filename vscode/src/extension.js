// md-pages-viewer の VS Code の拡張機能：開いている Markdown を、目次付きのプレビューで横に開く。
// プレビューは、書き換えると少し待ってから新しくなり、別の Markdown のエディターに移るとそれに切り替わる。
'use strict';
const vscode = require('vscode');
const { previewHtml, viewerLocale } = require('./webview');

const VIEW_TYPE = 'mdPagesViewer.preview';
const SECTION = 'mdPagesViewer';
const WAIT = 300; // 書き換えてから、プレビューを新しくするまで（ミリ秒）
const FLASH = 2000; // プレビューから書き込んだ所を、エディターで光らせておく長さ（ミリ秒）
const EXTERNAL_SCHEMES = ['http', 'https', 'mailto', 'tel'];

let extension; // この拡張機能の context
let panel; // 開いているプレビュー（ウィンドウごとに1つ）
let shown; // プレビューしている文書
let sourceColumn = vscode.ViewColumn.One; // その文書のエディターの列
let timer;
let pendingHash; // リンクで別の文書を開いたときの、移る先の見出し：{ uri, hash }
let sentVersion; // プレビューに最後に渡した文書と版：{ uri, version }
let flashType; // プレビューから書き込んだ所の印（エディターの飾り）
let flashTimer;

function activate(context) {
  extension = context;
  flashType = vscode.window.createTextEditorDecorationType({ backgroundColor: new vscode.ThemeColor('editor.findMatchHighlightBackground') });
  context.subscriptions.push(
    flashType,
    vscode.commands.registerCommand('mdPagesViewer.openPreviewToSide', (uri) => open(uri)),
    // プレビューのタブの右上のボタン：プレビューだけを白・黒にする（エディターのテーマはそのまま）。
    // プレビューの中のツールバーのボタンは、Webview から chooseScheme の知らせで届く。
    vscode.commands.registerCommand('mdPagesViewer.showLight', () => chooseScheme('light')),
    vscode.commands.registerCommand('mdPagesViewer.showDark', () => chooseScheme('dark')),
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (!panel || event.document !== shown) return;
      clearTimeout(timer);
      timer = setTimeout(() => send(false), WAIT);
    }),
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (!panel || !editor || editor.document.languageId !== 'markdown') return;
      sourceColumn = editor.viewColumn ?? sourceColumn;
      if (editor.document !== shown) show(editor.document);
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(`${SECTION}.colorScheme`)) applyScheme();
      // 図を描くかで、読み込んでよい先（CSP）が変わるので、Webview を作り直す。
      if (event.affectsConfiguration(`${SECTION}.diagrams`) && panel) loadPage();
      // プレビューから直せるか
      else if (event.affectsConfiguration(`${SECTION}.editInPreview`)) send(false, true);
    }),
    vscode.window.onDidChangeActiveColorTheme(() => applyScheme()),
  );
  applyScheme();
}

function deactivate() {}

// ---- プレビューを開く・切り替える ----

async function open(uri) {
  const editor = vscode.window.activeTextEditor;
  let document = editor?.document;
  if (uri instanceof vscode.Uri) {
    try {
      document = await vscode.workspace.openTextDocument(uri);
    } catch {
      document = undefined;
    }
  }
  if (!document || document.languageId !== 'markdown') {
    vscode.window.showInformationMessage(vscode.l10n.t('Open a Markdown file first.'));
    return;
  }
  if (editor?.document === document) sourceColumn = editor.viewColumn ?? sourceColumn;
  if (panel) {
    panel.reveal(undefined, true);
    if (document !== shown) show(document);
    return;
  }
  shown = document;
  panel = vscode.window.createWebviewPanel(VIEW_TYPE, titleOf(document), { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, {
    enableScripts: true,
    retainContextWhenHidden: true,
    localResourceRoots: roots(document),
  });
  const icons = vscode.Uri.joinPath(extension.extensionUri, 'media', 'icons');
  panel.iconPath = { light: vscode.Uri.joinPath(icons, 'preview-light.svg'), dark: vscode.Uri.joinPath(icons, 'preview-dark.svg') };
  panel.webview.onDidReceiveMessage((message) => onMessage(message));
  panel.onDidDispose(() => {
    panel = undefined;
    shown = undefined;
    pendingHash = undefined;
    sentVersion = undefined;
    clearTimeout(timer);
  });
  loadPage();
}

/** Webview の HTML を入れる（入れると、Webview の中から ready が届き、中身を渡す）。 */
function loadPage() {
  const webview = panel.webview;
  const media = vscode.Uri.joinPath(extension.extensionUri, 'media');
  webview.html = previewHtml({
    cspSource: webview.cspSource,
    viewerUri: webview.asWebviewUri(vscode.Uri.joinPath(media, 'vendor', 'md-pages-viewer.js')),
    editUri: webview.asWebviewUri(vscode.Uri.joinPath(media, 'edit.js')),
    scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(media, 'preview.js')),
    styleUri: webview.asWebviewUri(vscode.Uri.joinPath(media, 'preview.css')),
    locale: viewerLocale(vscode.env.language),
    scheme: chosenScheme(),
    diagrams: settings().get('diagrams', true) !== false,
  });
}

/** プレビューする文書を替える（Webview が読める場所に、その文書のフォルダーも足す）。 */
function show(document) {
  shown = document;
  panel.title = titleOf(document);
  panel.webview.options = { ...panel.webview.options, localResourceRoots: roots(document) };
  send(true);
}

/**
 * 今の中身を Webview に渡す。top：先頭から見せる（文書が替わったとき）。
 * 書き換えでは、もう渡した版なら渡さない（保存しただけのときや、プレビューから書き込んだ後に重ねて
 * 描き直すと、読んでいた所や、続けて直し始めた表のマスが描き直しで消えるため）。force：版が同じでも渡す。
 */
function send(top, force = false) {
  if (!panel || !shown) return;
  const uri = shown.uri.toString();
  if (!top && !force && sentVersion && sentVersion.uri === uri && sentVersion.version === shown.version) return;
  sentVersion = { uri, version: shown.version };
  let hash = '';
  if (top && pendingHash && pendingHash.uri === shown.uri.toString()) hash = pendingHash.hash;
  if (top) pendingHash = undefined;
  const folder = vscode.Uri.joinPath(shown.uri, '..');
  panel.webview.postMessage({
    type: 'update',
    top,
    hash,
    title: headingOf(shown) || fileName(shown),
    md: shown.getText(),
    // プレビューから直すときに、書き込む前に同じ版かを確かめる
    version: shown.version,
    editable: canEdit(shown),
    // 本文の相対パス（画像・リンク）の基準。末尾は / にする。
    baseUrl: panel.webview.asWebviewUri(folder).toString().replace(/\/?$/, '/'),
  });
}

// ---- Webview からの知らせ ----

async function onMessage(message) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'ready') {
    postScheme();
    panel?.webview.postMessage({ type: 'texts', texts: editTexts() });
    send(true);
  } else if (message.type === 'openExternal') {
    openExternal(message.href);
  } else if (message.type === 'openFile') {
    await openFile(message.path);
  } else if (message.type === 'chooseScheme' && (message.scheme === 'light' || message.scheme === 'dark')) {
    // プレビューの中のツールバーの明るさのボタン（タブの右上のボタンと同じ）
    await chooseScheme(message.scheme);
  } else if (message.type === 'edit') {
    await applyEdits(message);
  } else if (message.type === 'select') {
    await selectInEditor(message);
  } else if (message.type === 'undo' || message.type === 'redo') {
    await undoInEditor(message.type);
  }
}

/** 外のサイトへのリンク：ブラウザー（メールなら、メールのアプリ）で開く。 */
function openExternal(href) {
  let uri;
  try {
    uri = vscode.Uri.parse(String(href), true);
  } catch {
    return;
  }
  if (EXTERNAL_SCHEMES.includes(uri.scheme)) vscode.env.openExternal(uri);
}

/**
 * 本文の相対パスのリンク：そのファイルを、文書のエディターの列で開く。Markdown なら、プレビューも
 * それに切り替わり、# の先の見出しへ移る。同じ文書の中への # は、プレビューの中で移る。
 */
async function openFile(path) {
  if (!shown || !panel) return;
  const [file, ...rest] = String(path).split('#');
  const hash = decode(rest.join('#'));
  const name = decode(file);
  if (name === null || hash === null) return;
  const target = name === '' ? shown.uri : vscode.Uri.joinPath(shown.uri, '..', ...name.split('/'));
  if (target.toString() === shown.uri.toString()) {
    if (hash) panel.webview.postMessage({ type: 'reveal', hash });
    return;
  }
  let stat;
  try {
    stat = await vscode.workspace.fs.stat(target);
  } catch {
    vscode.window.showWarningMessage(vscode.l10n.t('Could not open {0}', name));
    return;
  }
  if (stat.type & vscode.FileType.Directory) {
    await vscode.commands.executeCommand('revealInExplorer', target);
    return;
  }
  pendingHash = hash ? { uri: target.toString(), hash } : undefined;
  await vscode.commands.executeCommand('vscode.open', target, { viewColumn: sourceColumn, preview: false });
}

function decode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

// ---- プレビューから直す ----

/** プレビューから直せるか：設定がオンで、書き換えられる文書（Git の比較の画面などは書き換えられない）。 */
function canEdit(document) {
  if (settings().get('editInPreview', true) === false) return false;
  return document.uri.scheme === 'untitled' || vscode.workspace.fs.isWritableFileSystem(document.uri.scheme) === true;
}

const isPosition = (value) => Array.isArray(value) && value.length === 2 && value.every((n) => Number.isInteger(n) && n >= 0);

/**
 * プレビューで直した所を、文書に書き込む（元に戻すは1回分）。プレビューが描いたときと文書の版が違えば
 * 書き込まない。結果を先に知らせてから、新しい中身を渡す（プレビューは結果を待って、次の描き直しで光らせる）。
 */
async function applyEdits(message) {
  const document = shown;
  if (!panel || !document) return;
  const reply = (result) => panel?.webview.postMessage({ type: 'editResult', id: message.id, result });
  const edits = Array.isArray(message.edits) ? message.edits : [];
  const valid = edits.length > 0 && edits.every((e) => e && isPosition(e.start) && isPosition(e.end) && typeof e.text === 'string');
  if (!valid) return;
  if (!canEdit(document)) {
    reply('readonly');
    return;
  }
  const changed = () => {
    reply('changed');
    clearTimeout(timer);
    send(false);
  };
  if (message.version !== document.version) {
    changed();
    return;
  }
  // プレビューは改行を \n にそろえて数えるので、足す改行は文書に合わせる
  const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
  const edit = new vscode.WorkspaceEdit();
  for (const e of edits) {
    const range = new vscode.Range(e.start[0], e.start[1], e.end[0], e.end[1]);
    if (!document.validateRange(range).isEqual(range)) {
      changed();
      return;
    }
    edit.replace(document.uri, range, e.text.replace(/\n/g, eol));
  }
  if (!(await vscode.workspace.applyEdit(edit))) {
    reply('readonly');
    return;
  }
  reply('done');
  clearTimeout(timer);
  send(false);
  flash(document, Array.isArray(message.marks) ? message.marks : []);
}

/** 書き込んだ所を、その文書のエディターで少しの間光らせ、見えていなければ見える所まで動かす（フォーカスは移さない）。 */
function flash(document, marks) {
  const ranges = marks
    .filter((m) => m && isPosition(m.start) && isPosition(m.end))
    .map((m) => document.validateRange(new vscode.Range(m.start[0], m.start[1], m.end[0], m.end[1])));
  for (const editor of vscode.window.visibleTextEditors) {
    if (editor.document !== document) continue;
    editor.setDecorations(flashType, ranges);
    if (ranges[0]) editor.revealRange(ranges[0], vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    for (const editor of vscode.window.visibleTextEditors) editor.setDecorations(flashType, []);
  }, FLASH);
}

/** エディターで、その範囲を選ぶ（プレビューで直せない所を、エディターで直してもらう）。 */
async function selectInEditor(message) {
  if (!shown || !isPosition(message.start) || !isPosition(message.end)) return;
  const range = shown.validateRange(new vscode.Range(message.start[0], message.start[1], message.end[0], message.end[1]));
  const editor = await vscode.window.showTextDocument(shown, { viewColumn: sourceColumn, selection: new vscode.Selection(range.start, range.end), preserveFocus: false });
  editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

/** プレビューを選んだままの元に戻す・やり直し：その文書のエディターで動かし、プレビューに戻る。 */
async function undoInEditor(command) {
  if (!shown || !panel) return;
  await vscode.window.showTextDocument(shown, { viewColumn: sourceColumn, preserveFocus: false });
  await vscode.commands.executeCommand(command);
  panel?.reveal(undefined, false);
}

/** プレビューの中の、直すときの文言（{0} などは、プレビューで埋める）。 */
function editTexts() {
  const t = (message) => vscode.l10n.t(message, '{0}', '{1}', '{2}');
  return {
    edit: t('Edit Here'),
    editCell: t('Edit This Cell'),
    editCode: t('Edit Code'),
    editLabel: t('Edit Diagram Text'),
    editSummary: t('Edit Summary'),
    check: t('Check'),
    uncheck: t('Uncheck'),
    rowAbove: t('Insert Row Above'),
    rowBelow: t('Insert Row Below'),
    rowDelete: t('Delete Row'),
    columnLeft: t('Insert Column Left'),
    columnRight: t('Insert Column Right'),
    columnDelete: t('Delete Column'),
    tableBelow: t('Insert Table Below {0}'),
    kindHeading: t('Heading'),
    kindParagraph: t('Paragraph'),
    kindList: t('List'),
    kindTable: t('Table'),
    kindQuote: t('Quote'),
    kindCallout: t('Callout'),
    kindCode: t('Code Block'),
    kindDiagram: t('Diagram'),
    kindImage: t('Image'),
    kindRule: t('Horizontal Rule'),
    select: t('Select in Editor'),
    nestedTable: t('Rows and columns of a table in a quote or list are edited in the editor.'),
    replaced: t('Line {0}: "{1}" was changed to "{2}".'),
    inserted: t('Line {0}: "{1}" was added.'),
    deleted: t('Line {0}: "{1}" was deleted.'),
    changedMany: t('{1} places were changed, starting at line {0}.'),
    cellFilled: t('Line {0}: "{1}" was entered in the cell.'),
    headingLinks: t('{0} links point to this heading. Update the part after # as well.'),
    checked: t('Line {0}: checked.'),
    unchecked: t('Line {0}: unchecked.'),
    rowInserted: t('Line {0}: a table row was added.'),
    rowDeleted: t('Line {0}: the table row was deleted.'),
    columnInserted: t('Column {0} was added to the table.'),
    columnDeleted: t('Column {0} of the table was deleted.'),
    tableInserted: t('Line {0}: a table was added.'),
    failPlace: t('The place in the Markdown could not be pinned down (for example, the change crosses formatting or a link), so the lines are selected in the editor.'),
    failDiagram: t("The place in the diagram's code could not be pinned down (for example, the same text appears more than once), so its code is selected in the editor."),
    failSymbol: t("Symbols used by the diagram's syntax are edited in the editor. Its code is selected."),
    failEmpty: t("Text can't be emptied here. Delete it in the editor; the lines are selected."),
    failNested: t('Parts that contain other blocks are edited in the editor. The lines are selected.'),
    unknown: t("Where this is in the Markdown is unknown, so it can't be edited here."),
    diagramShape: t('Diagram shapes are edited in the editor. Its code is selected.'),
    codeHint: t('Enter adds a line break, {0}+Enter confirms, and Esc cancels.'),
    changed: t('The Markdown changed before the edit was written. The preview has been updated; make the change again.'),
    readonly: t("This document can't be changed."),
  };
}

// ---- プレビューの明るさ ----

function settings() {
  return vscode.workspace.getConfiguration(SECTION);
}

/** 設定で選んでいる明るさ：auto（VS Code のテーマに合わせる）・light（白）・dark（黒）。 */
function chosenScheme() {
  const value = settings().get('colorScheme', 'auto');
  return value === 'light' || value === 'dark' ? value : 'auto';
}

/** VS Code のテーマの明暗。 */
function themeScheme() {
  const kind = vscode.window.activeColorTheme.kind;
  return kind === vscode.ColorThemeKind.Dark || kind === vscode.ColorThemeKind.HighContrast ? 'dark' : 'light';
}

/** 今プレビューに出ている明るさ。 */
function shownScheme() {
  const chosen = chosenScheme();
  return chosen === 'auto' ? themeScheme() : chosen;
}

/**
 * ボタンで白・黒を選ぶ。選んだものは設定（ユーザー）に覚えるので、次に開いたときも同じ。
 * テーマと同じ明るさに戻したときは「テーマに合わせる」に戻す（あとでテーマを替えても、それに付いていく）。
 */
async function chooseScheme(scheme) {
  const value = scheme === themeScheme() ? 'auto' : scheme;
  await settings().update('colorScheme', value, vscode.ConfigurationTarget.Global);
  applyScheme();
}

/** ボタンの向き（白にする・黒にする）を決め、開いているプレビューに今の明るさを知らせる。 */
function applyScheme() {
  vscode.commands.executeCommand('setContext', 'mdPagesViewer.previewIsLight', shownScheme() === 'light');
  postScheme();
}

function postScheme() {
  panel?.webview.postMessage({ type: 'scheme', scheme: chosenScheme() });
}

// ---- 小さな道具 ----

function roots(document) {
  return [
    vscode.Uri.joinPath(extension.extensionUri, 'media'),
    vscode.Uri.joinPath(document.uri, '..'),
    ...(vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri),
  ];
}

const fileName = (document) => document.uri.path.split('/').pop().replace(/\.(md|markdown)$/i, '');

/** 文書の最初の # の見出し（コードブロックの中は見ない）。 */
function headingOf(document) {
  let fence = null;
  for (const line of document.getText().split(/\r?\n/)) {
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (open) {
      if (!fence) fence = open[1];
      else if (open[1][0] === fence[0] && open[1].length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    const heading = line.match(/^\s{0,3}#\s+(.+?)(?:\s+#+)?\s*$/);
    if (heading) return heading[1];
  }
  return '';
}

const titleOf = (document) => vscode.l10n.t('Preview: {0}', fileName(document));

module.exports = { activate, deactivate };
