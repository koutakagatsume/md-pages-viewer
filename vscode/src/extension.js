// md-pages-viewer の VS Code の拡張機能：開いている Markdown を、目次付きのプレビューで横に開く。
// プレビューは、書き換えると少し待ってから新しくなり、別の Markdown のエディターに移るとそれに切り替わる。
'use strict';
const vscode = require('vscode');
const { previewHtml, viewerLocale } = require('./webview');

const VIEW_TYPE = 'mdPagesViewer.preview';
const SECTION = 'mdPagesViewer';
const WAIT = 300; // 書き換えてから、プレビューを新しくするまで（ミリ秒）
const EXTERNAL_SCHEMES = ['http', 'https', 'mailto', 'tel'];

let extension; // この拡張機能の context
let panel; // 開いているプレビュー（ウィンドウごとに1つ）
let shown; // プレビューしている文書
let sourceColumn = vscode.ViewColumn.One; // その文書のエディターの列
let timer;
let pendingHash; // リンクで別の文書を開いたときの、移る先の見出し：{ uri, hash }

function activate(context) {
  extension = context;
  context.subscriptions.push(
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

/** 今の中身を Webview に渡す。top：先頭から見せる（文書が替わったとき）。 */
function send(top) {
  if (!panel || !shown) return;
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
    // 本文の相対パス（画像・リンク）の基準。末尾は / にする。
    baseUrl: panel.webview.asWebviewUri(folder).toString().replace(/\/?$/, '/'),
  });
}

// ---- Webview からの知らせ ----

async function onMessage(message) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'ready') {
    postScheme();
    send(true);
  } else if (message.type === 'openExternal') {
    openExternal(message.href);
  } else if (message.type === 'openFile') {
    await openFile(message.path);
  } else if (message.type === 'chooseScheme' && (message.scheme === 'light' || message.scheme === 'dark')) {
    // プレビューの中のツールバーの明るさのボタン（タブの右上のボタンと同じ）
    await chooseScheme(message.scheme);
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
