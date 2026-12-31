// VS Code の拡張機能のプレビュー（Webview の中身）のテスト。リポジトリの先頭で npm run test:vscode。
// 拡張機能と同じ HTML・CSP（src/webview.js）でページを作り、拡張機能の本体の代わりに、テストが
// acquireVsCodeApi と postMessage を受け持つ。VS Code と同じく、Webview のページ・拡張機能のファイル・
// 文書のフォルダーは別のオリジンにする（文書のフォルダーは asWebviewUri と同じ「file%2B.vscode-resource…」の形）。
// Mermaid と draw.io は、ライブラリのテストと同じ偽物を使う（インターネットにつながなくてよい）。

import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname } from 'node:path';

const require = createRequire(import.meta.url);
const { previewHtml, viewerLocale } = require('../src/webview.js');

const EXT = new URL('../', import.meta.url); // vscode/
const REPO = new URL('../../', import.meta.url);
const PAGE = 'http://webview.test/preview.html';
const RESOURCE = 'http://resource.test'; // webview.cspSource の代わり
const DOCS_HOST = 'file+.vscode-resource.vscode-cdn.net';
const DOCS = 'https://file%2B.vscode-resource.vscode-cdn.net/docs/'; // 文書のフォルダー（拡張機能が渡す baseUrl）
const ELEMENT = readFileSync(new URL('src/element.js', REPO), 'utf8');
const MERMAID = ELEMENT.match(/const DEFAULT_MERMAID_SRC = '([^']+)'/)[1];
const DRAWIO = ELEMENT.match(/const DEFAULT_DRAWIO_SRC = '([^']+)'/)[1];
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.md': 'text/markdown' };

// VS Code のテーマ（Light Modern・Dark Modern に近い色）。VS Code は色を html の style に、種類を body の class に入れる。
const THEMES = {
  light: { kind: 'vscode-light', vars: { 'editor-background': '#ffffff', 'editor-foreground': '#3b3b3b', 'textLink-foreground': '#005fb8', 'panel-border': '#e5e5e5' } },
  dark: { kind: 'vscode-dark', vars: { 'editor-background': '#1f1f1f', 'editor-foreground': '#cccccc', 'textLink-foreground': '#4daafc', 'panel-border': '#2b2b2b' } },
};
const themeStyle = (theme) =>
  [...Object.entries(THEMES[theme].vars).map(([k, v]) => `--vscode-${k}:${v}`), '--vscode-font-family:"Segoe WPC","Segoe UI",sans-serif', '--vscode-editor-font-family:Consolas,"Courier New",monospace'].join(';');

const doc = (name) => readFileSync(new URL(`test/fixtures/docs/${name}`, EXT), 'utf8');
const DESIGN = doc('design.md');
const GLOSSARY = doc('glossary.md');

test.beforeAll(() => {
  if (!existsSync(new URL('media/vendor/md-pages-viewer.js', EXT))) {
    throw new Error('vscode/media/vendor/md-pages-viewer.js がありません。npm run test:vscode で動かしてください（先にライブラリを写します）');
  }
});

/**
 * プレビューを開く。theme：VS Code のテーマ、scheme・diagrams：拡張機能が HTML に入れる設定。
 * 返す requests は、ページが読み込もうとした URL。
 */
async function openPreview(page, { theme = 'dark', scheme = 'auto', diagrams = true, mermaidBody = null } = {}) {
  const html = previewHtml({
    cspSource: RESOURCE,
    viewerUri: `${RESOURCE}/media/vendor/md-pages-viewer.js`,
    editUri: `${RESOURCE}/media/edit.js`,
    scriptUri: `${RESOURCE}/media/preview.js`,
    styleUri: `${RESOURCE}/media/preview.css`,
    locale: 'en',
    scheme,
    diagrams,
  })
    .replace('<html lang="en">', `<html lang="en" style='${themeStyle(theme)}'>`)
    .replace(/<body([^>]*)>/, `<body class="${THEMES[theme].kind}"$1>`);
  const mermaid = mermaidBody ?? readFileSync(new URL('test/fixtures/mermaid/fake-mermaid.mjs', REPO));
  const drawio = readFileSync(new URL('test/fixtures/drawio/fake-viewer.js', REPO));
  const requests = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    requests.push(url.href);
    if (url.href === PAGE) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    if (url.href === MERMAID) return route.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: mermaid });
    if (url.href === DRAWIO) return route.fulfill({ contentType: 'text/javascript', body: drawio });
    if (url.origin === RESOURCE) return serveFile(route, new URL(`.${url.pathname}`, EXT));
    if (url.host === DOCS_HOST) return serveFile(route, new URL(`test/fixtures${decodeURIComponent(url.pathname)}`, EXT));
    return route.fulfill({ status: 404, body: '' });
  });
  await page.addInitScript(() => {
    window.__sent = [];
    window.__csp = [];
    window.acquireVsCodeApi = () => ({ postMessage: (m) => window.__sent.push(m), getState: () => undefined, setState: () => {} });
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.goto(PAGE);
  await expect.poll(() => page.evaluate(() => window.__sent.some((m) => m.type === 'ready'))).toBe(true);
  return { requests, problems, viewer: page.locator('md-pages-viewer') };
}

function serveFile(route, file) {
  if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ contentType: TYPES[extname(file.pathname)] || 'application/octet-stream', body: readFileSync(file) });
}

/** 拡張機能の本体の代わりに、Webview に知らせる */
const post = (page, message) => page.evaluate((m) => window.postMessage(m, '*'), message);
const update = (page, md, { top = true, hash = '', title = 'Design' } = {}) => post(page, { type: 'update', top, hash, title, md, baseUrl: DOCS });
const sent = (page) => page.evaluate(() => window.__sent.filter((m) => m.type !== 'ready'));

/** 本文が出て、図（Mermaid 1つ・draw.io 1つ）が描き終わるまで待つ */
async function rendered(viewer) {
  await expect(viewer.locator('.mpv-content h1')).toBeVisible();
  await expect(viewer.locator('.mpv-diagram:not(.mpv-drawio) svg')).toHaveCount(1);
  await expect(viewer.locator('.mpv-drawio [part~="diagram-page"] svg').first()).toBeVisible();
}

/** 見出しの、本文の枠の上端からの位置 */
const headingY = (viewer, text) =>
  viewer.evaluate((el, text) => {
    const r = el.shadowRoot;
    const heading = [...r.querySelectorAll('.mpv-content :is(h1, h2, h3)')].find((h) => h.textContent.trim() === text);
    return Math.round(heading.getBoundingClientRect().top - r.querySelector('.mpv-main').getBoundingClientRect().top);
  }, text);
const currentToc = (viewer) => viewer.evaluate((el) => el.shadowRoot.querySelector('.mpv-toc a[aria-current]')?.textContent.trim() ?? null);
/** 見出しを本文の枠の上端から y の所へ、ユーザーがホイールでスクロールしたように動かす */
const scrollHeadingTo = (viewer, text, y) =>
  viewer.evaluate(
    (el, [text, y]) => {
      const r = el.shadowRoot;
      const main = r.querySelector('.mpv-main');
      const heading = [...r.querySelectorAll('.mpv-content :is(h1, h2, h3)')].find((h) => h.textContent.trim() === text);
      main.dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true, deltaY: 1 }));
      main.scrollTop += heading.getBoundingClientRect().top - main.getBoundingClientRect().top - y;
    },
    [text, y],
  );
const shown = (viewer, selector) =>
  viewer.evaluate((el, selector) => {
    const node = el.shadowRoot.querySelector(selector);
    return !!node && getComputedStyle(node).display !== 'none' && node.getBoundingClientRect().width > 0;
  }, selector);

test('[表示] VS Code と同じ HTML・CSP で、文書を目次付きで表示する。ページ一覧・印刷・Markdown のボタンは出さず、図・画像も表示する', async ({ page }) => {
  const { viewer, problems } = await openPreview(page);
  await update(page, DESIGN);
  await rendered(viewer);
  await expect(viewer.locator('.mpv-content h1')).toHaveText('Design');
  await expect(viewer.locator('.mpv-breadcrumb')).toHaveText('Design');
  expect(await shown(viewer, '.mpv-toc')).toBe(true);
  await expect(viewer.locator('.mpv-toc a', { hasText: 'Overview' })).toBeVisible();
  expect(await shown(viewer, '.mpv-sidebar')).toBe(false);
  expect(await shown(viewer, '.mpv-sidebar-toggle')).toBe(false);
  await expect(viewer.locator('[part~="print-button"]')).toBeHidden();
  await expect(viewer.locator('[part~="markdown-button"]')).toBeHidden();
  // draw.io のページのタブ、文書のフォルダーからの画像
  await expect(viewer.locator('[part~="diagram-tab"]')).toHaveText(['System', 'Flow']);
  const image = viewer.locator('.mpv-content img[alt="Booking screen"]');
  await expect.poll(() => image.evaluate((img) => img.naturalWidth)).toBe(240);
  // コードは、エディターと同じ字体
  expect(await viewer.locator('.mpv-content pre code').first().evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Consolas');
  // 偽物の図は、サニタイズを確かめるためにイベント属性と <img src="x"> を含み、図を描く見えない枠の中で
  // CSP がそれを止める。それ以外（ビューアー・図・画像・文書の読み込み）は止められない
  const violations = await page.evaluate(() => window.__csp);
  expect(violations.filter((v) => v !== 'script-src-attr inline' && v !== 'img-src http://webview.test/x')).toEqual([]);
  // コンソールの CSP の知らせは、上で確かめたものと同じなので除く
  expect(problems.filter((p) => !p.includes('Content Security Policy'))).toEqual([]);
});

test('[表示] 幅が 560〜767px でも右に目次を残し、目次の列に横のスクロールバーを出さない。560px より狭いと目次を本文の上に畳む', async ({ page }) => {
  const { viewer } = await openPreview(page);
  await update(page, DESIGN);
  await rendered(viewer);
  for (const width of [700, 600]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => shown(viewer, '.mpv-toc')).toBe(true);
    expect(await shown(viewer, '.mpv-toc-mobile')).toBe(false);
    // 目次の列は左の線の分だけ中身が 1px 広いので、横は隠す（横のスクロールバーの高さが 0）
    const toc = await viewer.evaluate((el) => {
      const toc = el.shadowRoot.querySelector('.mpv-toc');
      return { width: Math.round(toc.getBoundingClientRect().width), overflowX: getComputedStyle(toc).overflowX, scrollbar: toc.offsetHeight - toc.clientHeight };
    });
    expect(toc).toEqual({ width: 200, overflowX: 'hidden', scrollbar: 0 });
  }
  await page.setViewportSize({ width: 500, height: 800 });
  await expect.poll(() => shown(viewer, '.mpv-toc')).toBe(false);
  expect(await shown(viewer, '.mpv-toc-mobile')).toBe(true);
});

test('[リンク] 本文の相対パスのリンクは openFile で、外のサイトとメールは openExternal で拡張機能に知らせ、Webview の中では移らない。同じ文書の見出しへのリンクと目次はビューアーが扱う', async ({ page }) => {
  const { viewer } = await openPreview(page);
  await update(page, DESIGN);
  await rendered(viewer);
  const link = (text) => viewer.locator('.mpv-content a').getByText(text, { exact: true });
  for (const text of ['Glossary', 'Time slot in the glossary', 'A note in a Japanese folder', 'API in this document, by its file name', 'Example site', 'Mail']) {
    await link(text).click();
  }
  const messages = await sent(page);
  expect(messages).toEqual([
    { type: 'openFile', path: 'glossary.md' },
    { type: 'openFile', path: 'glossary.md#Time-slot' },
    { type: 'openFile', path: expect.stringMatching(/^%E3/) },
    { type: 'openFile', path: 'design.md#API' },
    { type: 'openExternal', href: 'https://example.com/path?q=1#part' },
    { type: 'openExternal', href: 'mailto:someone@example.com' },
  ]);
  // 拡張機能は、パスを decodeURIComponent してからファイルの場所にする
  expect(decodeURIComponent(messages[2].path)).toBe('メモ/日本語のメモ.md');
  expect(page.url()).toBe(PAGE);

  // 同じ文書の見出しへのリンクと目次：知らせず、ビューアーがその見出しへ移る
  await page.evaluate(() => (window.__sent.length = 0));
  await link('Data in this document').click();
  await expect.poll(() => headingY(viewer, 'Data')).toBeLessThan(60);
  await viewer.locator('.mpv-toc a', { hasText: 'Flow' }).click();
  await expect.poll(() => headingY(viewer, 'Flow')).toBeLessThan(60);
  expect(await sent(page)).toEqual([]);
});

test('[書き換え] 書き換えで描き直すときは、図があとから描かれて高さが変わっても、読んでいた見出しの位置を保ち、目次の強調もその見出しにする', async ({ page }) => {
  const { viewer } = await openPreview(page);
  await update(page, DESIGN);
  await rendered(viewer);
  await scrollHeadingTo(viewer, 'Data', 4);
  await expect.poll(() => currentToc(viewer)).toBe('Data');
  const before = await headingY(viewer, 'Data');

  // 図より上と、読んでいる所の両方を書き換える。Mermaid は描くのを待たせ、あとから高さが変わるようにする
  await page.evaluate(() => {
    window.__mermaidWait = new Promise((resolve) => (window.__mermaidGo = resolve));
  });
  const changed = DESIGN.replace('## Overview\n', '## Overview\n\nAdded above the diagrams.\n').replace('## Data\n', '## Data\n\nAdded under the heading being read.\n');
  await update(page, changed, { top: false });
  await expect(viewer.locator('.mpv-content')).toContainText('Added under the heading being read.');
  const waiting = await viewer.evaluate((el) => el.shadowRoot.querySelector('.mpv-main').scrollHeight);
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__mermaidGo());
  await expect(viewer.locator('.mpv-diagram:not(.mpv-drawio) svg')).toHaveCount(1);
  await page.waitForTimeout(1000);
  const drawn = await viewer.evaluate((el) => el.shadowRoot.querySelector('.mpv-main').scrollHeight);
  expect(drawn).not.toBe(waiting); // 図があとから描かれて、高さが変わった
  expect(Math.abs((await headingY(viewer, 'Data')) - before)).toBeLessThanOrEqual(1);
  expect(await currentToc(viewer)).toBe('Data');
});

test('[書き換え] 文書が替わったとき（top）は先頭から出す。# の先があれば、その見出しへ移る。reveal でも同じ文書の見出しへ移る', async ({ page }) => {
  const { viewer } = await openPreview(page);
  await update(page, DESIGN);
  await rendered(viewer);
  await scrollHeadingTo(viewer, 'API', 0);

  await update(page, GLOSSARY, { title: 'Glossary' });
  await expect(viewer.locator('.mpv-content h1')).toHaveText('Glossary');
  await expect.poll(() => viewer.evaluate((el) => el.shadowRoot.querySelector('.mpv-main').scrollTop)).toBe(0);

  await update(page, DESIGN);
  await rendered(viewer);
  await update(page, GLOSSARY, { title: 'Glossary', hash: 'Time-slot' });
  await expect.poll(() => headingY(viewer, 'Time slot')).toBe(8);
  await expect.poll(() => currentToc(viewer)).toBe('Time slot');

  await post(page, { type: 'reveal', hash: 'Booking' });
  await expect.poll(() => headingY(viewer, 'Booking')).toBe(8);
  await expect.poll(() => currentToc(viewer)).toBe('Booking');
  // ない見出しなら、どこへも移らない
  await post(page, { type: 'reveal', hash: 'Nowhere' });
  await page.waitForTimeout(300);
  expect(await headingY(viewer, 'Booking')).toBe(8);
});

test('[明るさ] scheme の知らせで、プレビューだけを白・黒にし、Mermaid の図もその色で描き直す。auto で VS Code のテーマの色に戻る', async ({ page }) => {
  const { viewer } = await openPreview(page, { theme: 'dark' });
  await update(page, DESIGN);
  await rendered(viewer);
  const look = () =>
    viewer.evaluate((el) => ({
      body: getComputedStyle(document.body).backgroundColor,
      text: getComputedStyle(el.shadowRoot.querySelector('.mpv-content p')).color,
      scheme: getComputedStyle(document.body).colorScheme,
      mermaid: el.shadowRoot.querySelector('.mpv-diagram:not(.mpv-drawio) svg')?.getAttribute('data-theme'),
    }));
  const DARK = { body: 'rgb(31, 31, 31)', text: 'rgb(204, 204, 204)', scheme: 'dark', mermaid: 'dark' };
  const LIGHT = { body: 'rgb(255, 255, 255)', text: 'rgb(31, 35, 40)', scheme: 'light', mermaid: 'default' };
  expect(await look()).toEqual(DARK);
  await post(page, { type: 'scheme', scheme: 'light' });
  await expect.poll(look).toEqual(LIGHT);
  await post(page, { type: 'scheme', scheme: 'auto' });
  await expect.poll(look).toEqual(DARK);
});

test('[明るさ] 白・黒を選んだまま開くと、本文が届く前から、その色で表示する。VS Code がライトのときも黒にできる', async ({ page }) => {
  await openPreview(page, { theme: 'dark', scheme: 'light' });
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)');
  await page.unrouteAll();

  const { viewer } = await openPreview(page, { theme: 'light' });
  await update(page, DESIGN);
  await rendered(viewer);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)');
  await post(page, { type: 'scheme', scheme: 'dark' });
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(31, 31, 31)');
  await expect(viewer.locator('.mpv-diagram:not(.mpv-drawio) svg')).toHaveAttribute('data-theme', 'dark');
});

test('[明るさ] ツールバーの検索の欄の右に、明るさのボタンを置く。押すと、今が黒なら白・白なら黒にする知らせ（chooseScheme）を拡張機能に送り、scheme の知らせやテーマが替わると向きを直す', async ({ page }) => {
  const { viewer } = await openPreview(page, { theme: 'dark' });
  await update(page, DESIGN);
  await expect(viewer.locator('.mpv-content h1')).toBeVisible();
  const tools = await viewer.evaluate((el) =>
    [...el.shadowRoot.querySelector('.mpv-toolbar').children].filter((n) => !n.hidden && getComputedStyle(n).display !== 'none').map((n) => n.getAttribute('part')),
  );
  expect(tools).toEqual(['breadcrumb', 'search', 'scheme-toggle', 'toc-toggle']);
  const button = viewer.locator('[part~="scheme-toggle"]');
  // ほかのツールのボタンと同じ見た目
  await expect(button).toHaveClass(/mpv-tool/);
  // 今は黒：太陽で、押すと白
  await expect(button).toHaveAttribute('title', 'Show Preview in Light');
  await expect(button).toHaveAttribute('aria-label', 'Show Preview in Light');
  await expect(button.locator('svg circle')).toHaveCount(1);
  await button.click();
  expect(await sent(page)).toEqual([{ type: 'chooseScheme', scheme: 'light' }]);
  // 拡張機能が設定に覚えて、明るさを返すと、月（押すと黒）になる
  await post(page, { type: 'scheme', scheme: 'light' });
  await expect(button).toHaveAttribute('title', 'Show Preview in Dark');
  await expect(button.locator('svg circle')).toHaveCount(0);
  await page.evaluate(() => (window.__sent.length = 0));
  await button.click();
  expect(await sent(page)).toEqual([{ type: 'chooseScheme', scheme: 'dark' }]);
  // テーマに合わせる（auto）に戻したあと、VS Code のテーマがライトに替わったら、月（押すと黒）
  await post(page, { type: 'scheme', scheme: 'auto' });
  await expect(button).toHaveAttribute('title', 'Show Preview in Light');
  await page.evaluate(() => (document.body.className = 'vscode-light'));
  await expect(button).toHaveAttribute('title', 'Show Preview in Dark');
});

test('[検索] 濁点・半濁点の付いた半角カナでも、全角で書いた語が見つかる（逆も）。結果を選ぶと、その語に印が付く', async ({ page }) => {
  const { viewer } = await openPreview(page);
  await update(page, '# 予約\n\n## 通知の宛先\n\nグループごとに設定します。\n\n## 集計\n\n前ｸﾞﾙｰﾌﾟ後');
  await expect(viewer.locator('.mpv-content h1')).toHaveText('予約');
  const found = () => viewer.locator('[part~="search-result"]').evaluateAll((list) => list.map((el) => el.dataset.mpvNavHash));
  for (const word of ['ｸﾞﾙｰﾌﾟ', 'グループ']) {
    await viewer.locator('.mpv-search').fill(word);
    await expect.poll(found, { message: word }).toEqual(['通知の宛先', '集計']);
  }
  await viewer.locator('[part~="search-result"]').first().click();
  await expect(viewer.locator('.mpv-content mark')).toHaveText(['グループ', 'ｸﾞﾙｰﾌﾟ']);
  // 結果はビューアーのリンク：拡張機能に、外のサイトやファイルとして開かせない（このテストのページのアドレスは http）
  await expect(viewer.locator('.mpv-search')).toHaveValue('');
  expect((await sent(page)).filter((m) => m.type === 'openExternal' || m.type === 'openFile')).toEqual([]);
});

test('[検索] プレビューを選んでいるときの Ctrl+F で、検索の欄へ移る（欄に語があれば選ぶ）。Shift や Alt と一緒のとき、F だけのときは移らない', async ({ page }) => {
  const { viewer } = await openPreview(page);
  await update(page, DESIGN);
  await expect(viewer.locator('.mpv-content h1')).toBeVisible();
  const search = viewer.locator('.mpv-search');
  const inSearch = () => viewer.evaluate((el) => el.shadowRoot.activeElement?.classList.contains('mpv-search') ?? false);
  // VS Code の Webview の土台と同じく、ページの処理のあとで、キーが止められたか（preventDefault）を見る
  await page.evaluate(() => window.addEventListener('keydown', (e) => (window.__prevented = e.defaultPrevented)));
  const prevented = () => page.evaluate(() => window.__prevented);
  const body = viewer.locator('.mpv-content p').first();
  // 読み上げにも、ライブラリの「/」と並べて知らせる（テストは Windows で動かす）
  await expect(search).toHaveAttribute('aria-keyshortcuts', '/ Control+F');

  // 移らないキー：F だけ、Ctrl+Shift+F（VS Code のフォルダーを指定して検索）、Ctrl+Alt+F
  await body.click();
  for (const key of ['f', 'Control+Shift+F', 'Control+Alt+f']) {
    await page.keyboard.press(key);
    expect(await inSearch(), key).toBe(false);
    expect(await prevented(), key).toBe(false);
  }

  // 本文を読んでいるときの Ctrl+F：検索の欄へ移り、キーは止める
  await page.keyboard.press('Control+f');
  expect(await inSearch()).toBe(true);
  expect(await prevented()).toBe(true);

  // 語を入れて本文に戻ったあとの Ctrl+F：欄へ戻り、入れていた語を選ぶ
  await page.keyboard.type('予約');
  await body.click();
  expect(await inSearch()).toBe(false);
  await page.keyboard.press('Control+f');
  expect(await inSearch()).toBe(true);
  expect(await search.evaluate((input) => [input.value, input.selectionStart, input.selectionEnd])).toEqual(['予約', 0, 2]);
  // 欄にいるときの Ctrl+F も、語を選び直す
  await search.evaluate((input) => input.setSelectionRange(2, 2));
  await page.keyboard.press('Control+f');
  expect(await search.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([0, 2]);
});

test('[検索] 幅が 768px より狭いと、検索の欄は虫眼鏡のボタンになる。押すか Ctrl+F で広がり、外を押すと戻って語は残る。明るさのボタンは動かない', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 600 });
  const { viewer, problems } = await openPreview(page);
  await update(page, '# Design\n\n## Overview\n\nA booking.\n\n'.concat('Text.\n\n'.repeat(30)));
  await expect(viewer.locator('.mpv-content h1')).toBeVisible();
  const field = viewer.locator('.mpv-search');
  const button = viewer.locator('.mpv-scheme-toggle');
  const width = () => field.evaluate((el) => el.getBoundingClientRect().width);
  const left = () => button.evaluate((el) => el.getBoundingClientRect().left);
  const buttonLeft = await left();
  expect(await width()).toBeLessThan(40);

  await page.keyboard.press('Control+f');
  await expect(field).toBeFocused();
  expect(await width()).toBeGreaterThan(300);
  expect(await left()).toBeCloseTo(buttonLeft, 0);
  await page.keyboard.type('booking');
  await expect(viewer.locator('.mpv-search-result').first()).toBeVisible();

  await page.mouse.click(200, 560);
  await expect(field).not.toBeFocused();
  expect(await width()).toBeLessThan(40);

  await field.click();
  await expect(field).toHaveValue('booking');
  await expect(viewer.locator('.mpv-search-result').first()).toBeVisible();
  expect(await left()).toBeCloseTo(buttonLeft, 0);

  // 768px 以上では、いつも欄のまま
  await page.mouse.click(200, 560);
  await page.setViewportSize({ width: 768, height: 600 });
  await expect.poll(width).toBeGreaterThan(150);
  expect(problems).toEqual([]);
});

for (const [name, size] of [['幅の狭い', { width: 360, height: 640 }], ['高さの低い', { width: 640, height: 260 }], ['幅が広く高さの低い', { width: 1000, height: 260 }]]) {
  test(`[検索] ${name}プレビューでも、検索の結果が切れない`, async ({ page }) => {
    await page.setViewportSize(size);
    const { viewer } = await openPreview(page);
    await update(page, '# Design\n\n'.concat(...Array.from({ length: 12 }, (_, i) => `## Booking ${i}\n\nA booking.\n\n`)));
    await expect(viewer.locator('.mpv-content h1')).toBeVisible();
    await page.keyboard.press('Control+f');
    await page.keyboard.type('booking');
    await expect(viewer.locator('.mpv-search-result').first()).toBeVisible();
    const box = await viewer.locator('.mpv-search-results').evaluate((el) => el.getBoundingClientRect().toJSON());
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(size.width);
    expect(box.bottom).toBeLessThanOrEqual(size.height);
    // 最後の結果まで、結果の中でスクロールして見える
    const last = viewer.locator('.mpv-search-result').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 0.9 });
  });
}

test('[図] diagrams が off のときは、Mermaid と draw.io をネットから読み込まず（CSP でも許さず）、コードのまま表示する', async ({ page }) => {
  const { viewer, requests, problems } = await openPreview(page, { diagrams: false });
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).not.toContain('cdn.jsdelivr.net');
  expect(csp).not.toContain('viewer.diagrams.net');
  expect(csp).toContain("connect-src 'none'");
  await update(page, DESIGN);
  await expect(viewer.locator('.mpv-content h1')).toHaveText('Design');
  await page.waitForTimeout(500);
  await expect(viewer.locator('.mpv-content pre code', { hasText: 'graph TD' })).toBeVisible();
  await expect(viewer.locator('[part~="diagram"]')).toHaveCount(0);
  expect(requests.filter((url) => url === MERMAID || url === DRAWIO)).toEqual([]);
  expect(problems).toEqual([]);
});

test('[HTML] HTML の属性の値はエスケープし、図を描くときだけ jsDelivr と diagrams.net を許す。VS Code の表示言語をビューアーの言語にする', () => {
  const html = previewHtml({ cspSource: 'x', viewerUri: 'a"b', scriptUri: 's', styleUri: 'c', locale: 'en' });
  expect(html).toContain('src="a&quot;b"');
  expect(html).toContain('script-src x https://cdn.jsdelivr.net https://viewer.diagrams.net;');
  expect(html).toContain('<body>');
  expect(previewHtml({ cspSource: 'x', viewerUri: 'a', scriptUri: 's', styleUri: 'c', locale: 'en', scheme: 'dark' })).toContain('<body data-scheme="dark">');
  expect(previewHtml({ cspSource: 'x', viewerUri: 'a', scriptUri: 's', styleUri: 'c', locale: 'en', scheme: 'other' })).toContain('<body>');
  const locales = Object.fromEntries(['ja', 'en', 'en-us', 'zh-cn', 'zh-tw', 'zh-hk', 'ko', 'fr', ''].map((lang) => [lang, viewerLocale(lang)]));
  expect(locales).toEqual({ ja: 'ja', en: 'en', 'en-us': 'en', 'zh-cn': 'zh-CN', 'zh-tw': 'zh-TW', 'zh-hk': 'zh-TW', ko: 'ko', fr: 'en', '': 'en' });
});

test('[文言] package.json の %…% と、実行中に出す文言（vscode.l10n.t）が、5つの言語すべてにある。コマンドの名前はメニューと合う', () => {
  const pkg = JSON.parse(readFileSync(new URL('package.json', EXT), 'utf8'));
  const keys = [...JSON.stringify(pkg).matchAll(/"%([^%"]+)%"/g)].map((m) => m[1]);
  expect(keys.length).toBeGreaterThan(0);
  const nlsFiles = readdirSync(EXT).filter((name) => /^package\.nls(\.[\w-]+)?\.json$/.test(name));
  expect(nlsFiles.sort()).toEqual(['package.nls.ja.json', 'package.nls.json', 'package.nls.ko.json', 'package.nls.zh-cn.json', 'package.nls.zh-tw.json']);
  for (const name of nlsFiles) {
    const nls = JSON.parse(readFileSync(new URL(name, EXT), 'utf8'));
    expect(keys.filter((key) => !nls[key]), name).toEqual([]);
  }
  const source = readFileSync(new URL('src/extension.js', EXT), 'utf8');
  const strings = [...source.matchAll(/l10n\.t\('([^']+)'/g)].map((m) => m[1]);
  expect(strings.length).toBeGreaterThan(0);
  for (const lang of ['ja', 'zh-cn', 'zh-tw', 'ko']) {
    const bundle = JSON.parse(readFileSync(new URL(`l10n/bundle.l10n.${lang}.json`, EXT), 'utf8'));
    expect(strings.filter((s) => !bundle[s]), lang).toEqual([]);
  }
  // プレビューの中の明るさのボタンの文言は、タブの右上のボタン（コマンドの名前）と同じ
  const preview = readFileSync(new URL('media/preview.js', EXT), 'utf8');
  for (const name of nlsFiles) {
    const nls = JSON.parse(readFileSync(new URL(name, EXT), 'utf8'));
    expect([nls['command.showLight'], nls['command.showDark']].filter((s) => !preview.includes(`'${s}'`)), name).toEqual([]);
  }
  const commands = pkg.contributes.commands.map((c) => c.command);
  const menuCommands = Object.values(pkg.contributes.menus).flat().map((m) => m.command);
  expect(menuCommands.filter((c) => !commands.includes(c))).toEqual([]);
  const registered = [...source.matchAll(/registerCommand\('([^']+)'/g)].map((m) => m[1]);
  expect(registered.sort()).toEqual([...commands].sort());
});

// ---- プレビューから直す（edit.js） ----

// 直す試しの文書。行の番号は、左の数（1から）
const EDIT_DOC = [
  /*  1 */ '# 会議室の予約',
  /*  2 */ '',
  /*  3 */ '利用時間は平日の9時から21じまでです。',
  /*  4 */ '詳しくは[案内](https://example.com/)と**総務**へ。',
  /*  5 */ '',
  /*  6 */ '## 使える会議室',
  /*  7 */ '',
  /*  8 */ '| 部屋 | 定員 |',
  /*  9 */ '| :--- | ---: |',
  /* 10 */ '| 会議質B\\* | 6名 |',
  /* 11 */ '| 応接室 | `なし` |',
  /* 12 */ '',
  /* 13 */ '- 1回の予約は2時間まで',
  /* 14 */ '  - 取り消した予約は数えません',
  /* 15 */ '- [ ] プロジェクターを使うか',
  /* 16 */ '',
  /* 17 */ '> [!NOTE]',
  /* 18 */ '> 予約しても使わないときは取り消してください。[使える会議室](#使える会議室)',
  /* 19 */ '',
  /* 20 */ '```mermaid',
  /* 21 */ 'flowchart LR',
  /* 22 */ '  A[部屋を選ぶ] --> B[予約を確低]',
  /* 23 */ '```',
  /* 24 */ '',
  /* 25 */ '```bash',
  /* 26 */ 'rooms exprot',
  /* 27 */ '```',
  '',
].join('\n');

// 本物の Mermaid と同じく、箱の文字を <p> で描く偽物（「A[文字]」の文字を描く）
const LABEL_MERMAID = `export default {
  initialize() {},
  async render(id, text) {
    const labels = [...text.matchAll(/\\[([^\\]]*)\\]/g)].map((m) => m[1].replace(/&/g, '&amp;').replace(/</g, '&lt;'));
    const nodes = labels.map((label, i) => '<g class="node"><rect x="' + (10 + i * 140) + '" y="10" width="120" height="40"></rect><foreignObject x="' + (10 + i * 140) + '" y="10" width="120" height="40"><div xmlns="http://www.w3.org/1999/xhtml"><span class="nodeLabel"><p>' + label + '</p></span></div></foreignObject></g>').join('');
    return { svg: '<svg id="' + id + '" xmlns="http://www.w3.org/2000/svg" width="400" height="60" viewBox="0 0 400 60">' + nodes + '</svg>' };
  },
};`;

/** 直せる中身を渡す（拡張機能の本体の代わり） */
const updateDoc = (page, md, version, extra = {}) => post(page, { type: 'update', top: false, hash: '', title: '会議室の予約', md, baseUrl: DOCS, version, editable: true, ...extra });
const sentOf = (page, type) => page.evaluate((type) => window.__sent.filter((m) => m.type === type), type);
const lastSent = async (page, type) => (await sentOf(page, type)).at(-1);

/** 行と文字の位置（0から）の書き換えを、\n にそろえた文に当てる */
function applyEdits(md, edits) {
  const text = md.replace(/\r\n|\r/g, '\n');
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  const offset = ([line, ch]) => starts[line] + ch;
  let out = text;
  for (const e of [...edits].sort((a, b) => offset(b.start) - offset(a.start))) out = out.slice(0, offset(e.start)) + e.text + out.slice(offset(e.end));
  return out;
}

/** 最後に届いた書き込みを受け入れたことにする：結果を返し、書き換えた中身を次の版で渡す。書き換えた文を返す */
async function accept(page, md, version) {
  const edit = await lastSent(page, 'edit');
  await post(page, { type: 'editResult', id: edit.id, result: 'done' });
  const next = applyEdits(md, edit.edits);
  await updateDoc(page, next, version + 1);
  return next;
}

/** 直している所の中で、その文字を選ぶ（n 番目に出てくるもの） */
const selectInEditing = (viewer, text, nth = 0) =>
  viewer.evaluate(
    (el, [text, nth]) => {
      const host = el.shadowRoot.querySelector('.edit-active');
      const all = host.textContent;
      let idx = -1;
      for (let k = 0; k <= nth; k++) idx = all.indexOf(text, idx + 1);
      if (idx < 0) throw new Error(`not found: ${text}`);
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let off = 0;
      let start;
      let end;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const len = n.data.length;
        if (!start && idx >= off && idx < off + len) start = [n, idx - off];
        if (start && idx + text.length >= off && idx + text.length <= off + len) {
          end = [n, idx + text.length - off];
          break;
        }
        off += len;
      }
      const range = document.createRange();
      range.setStart(...start);
      range.setEnd(...end);
      const sel = el.shadowRoot.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    },
    [text, nth],
  );

/** 文書の行（1から）の、その文字の位置 [行（0から）, 文字] */
const at = (md, line, text) => [line - 1, md.split('\n')[line - 1].indexOf(text)];

async function openDoc(page, options = {}) {
  const opened = await openPreview(page, { mermaidBody: LABEL_MERMAID, ...options });
  await updateDoc(page, EDIT_DOC, 1);
  await expect(opened.viewer.locator('.mpv-content h1')).toHaveText('会議室の予約');
  await expect(opened.viewer.locator('.mpv-diagram:not(.mpv-drawio) p')).toHaveCount(2);
  return opened;
}

const menuLabels = (page) => page.locator('.edit-menu button').evaluateAll((list) => list.map((b) => (b.disabled ? `[${b.textContent}]` : b.textContent)));
const toast = (page) => page.locator('.edit-toast');

test('[直す] 文をダブルクリックして直すと、変えた文字だけを、行と文字の位置で送る。書き込めたら知らせを出し、描き直した所を光らせる', async ({ page }) => {
  const { viewer, problems } = await openDoc(page);
  // 本文の塊には、元の行の番号が付いている
  await expect(viewer.locator('.mpv-content p[data-mpv-lines="3-4"]')).toHaveCount(1);
  const paragraph = viewer.locator('.mpv-content p', { hasText: '21じ' });
  await paragraph.dblclick({ position: { x: 4, y: 4 } });
  await expect(viewer.locator('.mpv-content p.edit-active')).toHaveCount(1);
  await selectInEditing(viewer, 'じ');
  await page.keyboard.insertText('時');
  await page.keyboard.press('Enter');
  const edit = await lastSent(page, 'edit');
  expect(edit).toMatchObject({ version: 1, edits: [{ start: at(EDIT_DOC, 3, 'じ'), end: [2, at(EDIT_DOC, 3, 'じ')[1] + 1], text: '時' }] });
  expect(edit.marks).toEqual([{ start: at(EDIT_DOC, 3, 'じ'), end: [2, at(EDIT_DOC, 3, 'じ')[1] + 1] }]);
  // 書き込めるまでは、直した文のまま
  await expect(viewer.locator('.mpv-content p.edit-active')).toHaveCount(0);
  const next = await accept(page, EDIT_DOC, 1);
  expect(next.split('\n')[2]).toBe('利用時間は平日の9時から21時までです。');
  await expect(toast(page)).toHaveText('Line 3: "じ" was changed to "時".');
  await expect(viewer.locator('.mpv-content p.edit-flash', { hasText: '21時' })).toHaveCount(1);
  expect(problems).toEqual([]);
});

test('[直す] 1回で何か所も直すと、まとめて送る。打った記号には \\ を付ける。書式の境目をまたぐ直しは送らず、エディターでその行を選ぶ', async ({ page }) => {
  const { viewer } = await openDoc(page);
  const paragraph = viewer.locator('.mpv-content p', { hasText: '利用時間' });
  await paragraph.dblclick({ position: { x: 4, y: 4 } });
  await selectInEditing(viewer, '9時');
  await page.keyboard.insertText('8時');
  await selectInEditing(viewer, '21じ');
  await page.keyboard.insertText('*21時*');
  await page.keyboard.press('Enter');
  let edit = await lastSent(page, 'edit');
  expect(edit.edits).toHaveLength(2);
  let md = applyEdits(EDIT_DOC, edit.edits);
  expect(md.split('\n')[2]).toBe('利用時間は平日の8時から\\*21時\\*までです。');
  await post(page, { type: 'editResult', id: edit.id, result: 'done' });
  await expect(toast(page)).toHaveText('2 places were changed, starting at line 3.');
  await updateDoc(page, md, 2);

  // リンクの終わりと太字の始まりをまたいで消す
  await paragraph.dblclick({ position: { x: 4, y: 4 } });
  await selectInEditing(viewer, '案内と総');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Enter');
  expect(await sentOf(page, 'edit')).toHaveLength(1);
  const select = await lastSent(page, 'select');
  expect(select).toEqual({ type: 'select', start: [2, 0], end: [3, md.split('\n')[3].length] });
  await expect(toast(page)).toHaveClass(/warn/);
  await expect(toast(page)).toContainText('could not be pinned down');
  // 元の文に戻っている
  await expect(paragraph.locator('a')).toHaveText('案内');

  // 全部消すと、送らずにエディターでその行を選ぶ
  await viewer.locator('.mpv-content h2').dblclick();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Enter');
  expect(await sentOf(page, 'edit')).toHaveLength(1);
  expect(await lastSent(page, 'select')).toEqual({ type: 'select', start: [5, 0], end: [5, '## 使える会議室'.length] });
  await expect(toast(page)).toContainText("can't be emptied");
});

test('[直す] 改行が CR LF の文書でも、同じ行と文字の位置を送る。見出しを直すと、その見出しへのリンクの数を知らせる', async ({ page }) => {
  const { viewer } = await openPreview(page, { mermaidBody: LABEL_MERMAID });
  await updateDoc(page, EDIT_DOC.replace(/\n/g, '\r\n'), 7);
  await expect(viewer.locator('.mpv-content h2')).toHaveText('使える会議室');
  await viewer.locator('.mpv-content h2').dblclick();
  await selectInEditing(viewer, '会議室');
  await page.keyboard.insertText('部屋');
  await page.keyboard.press('Enter');
  const edit = await lastSent(page, 'edit');
  expect(edit).toMatchObject({ version: 7, edits: [{ start: at(EDIT_DOC, 6, '会議室'), end: [5, at(EDIT_DOC, 6, '会議室')[1] + 3], text: '部屋' }] });
  await post(page, { type: 'editResult', id: edit.id, result: 'done' });
  await expect(toast(page)).toHaveText('Line 6: "会議室" was changed to "部屋". 1 links point to this heading. Update the part after # as well.');
  await expect(toast(page)).toHaveClass(/warn/);
});

test('[直す] 表：マスを直す。右クリックで行・列を足し消しし、足した行は最初のマスから直せて Tab で次のマスへ移る', async ({ page }) => {
  const { viewer } = await openDoc(page);
  let md = EDIT_DOC;
  await viewer.locator('.mpv-content td', { hasText: '会議質B' }).dblclick();
  await selectInEditing(viewer, '質');
  await page.keyboard.insertText('室');
  await page.keyboard.press('Enter');
  let edit = await lastSent(page, 'edit');
  expect(edit.edits).toEqual([{ start: at(md, 10, '質'), end: [9, at(md, 10, '質')[1] + 1], text: '室' }]);
  md = await accept(page, md, 1);
  await expect(viewer.locator('.mpv-content td', { hasText: '会議室B' })).toHaveCount(1);

  // インラインのコードのマス：記号はそのまま、| は \| にする
  await viewer.locator('.mpv-content td', { hasText: 'なし' }).dblclick();
  await selectInEditing(viewer, 'なし');
  await page.keyboard.insertText('a*b|c');
  await page.keyboard.press('Enter');
  md = await accept(page, md, 2);
  expect(md.split('\n')[10]).toBe('| 応接室 | `a*b\\|c` |');

  await viewer.locator('.mpv-content td', { hasText: '応接室' }).click({ button: 'right' });
  expect(await menuLabels(page)).toEqual(['Edit This Cell', 'Insert Row Above', 'Insert Row Below', 'Delete Row', 'Insert Column Left', 'Insert Column Right', 'Delete Column', 'Insert Table Below Table', 'Select in Editor']);
  await page.locator('.edit-menu button', { hasText: 'Insert Row Below' }).click();
  md = await accept(page, md, 3);
  expect(md.split('\n')[11]).toBe('|  |  |');
  // 足した行の最初のマスを直している
  await expect(viewer.locator('.mpv-content td.edit-active')).toHaveCount(1);
  await page.keyboard.insertText('会議室C');
  await page.keyboard.press('Tab');
  md = await accept(page, md, 4);
  await expect(viewer.locator('.mpv-content td.edit-active')).toHaveCount(1);
  await page.keyboard.insertText('8名');
  await page.keyboard.press('Enter');
  md = await accept(page, md, 5);
  expect(md.split('\n')[11]).toBe('| 会議室C | 8名 |');
  await expect(toast(page)).toHaveText('Line 12: "8名" was entered in the cell.');

  // 見出しの行では、上に足す・消すは使えない。右に列を足すと、区切りの行にも足す
  await viewer.locator('.mpv-content th', { hasText: '定員' }).click({ button: 'right' });
  expect(await menuLabels(page)).toContain('[Delete Row]');
  expect(await menuLabels(page)).toContain('[Insert Row Above]');
  await page.locator('.edit-menu button', { hasText: 'Insert Column Right' }).click();
  edit = await lastSent(page, 'edit');
  expect(edit.edits).toHaveLength(5);
  md = await accept(page, md, 6);
  expect(md.split('\n').slice(7, 9)).toEqual(['| 部屋 | 定員 |  |', '| :--- | ---: | --- |']);
  // 足した列の見出しのマスを直している
  await expect(viewer.locator('.mpv-content th.edit-active')).toHaveCount(1);
  await page.keyboard.insertText('予約');
  await page.keyboard.press('Enter');
  md = await accept(page, md, 7);
  expect(md.split('\n')[7]).toBe('| 部屋 | 定員 | 予約 |');

  await viewer.locator('.mpv-content th', { hasText: '予約' }).click({ button: 'right' });
  await page.locator('.edit-menu button', { hasText: 'Delete Column' }).click();
  md = await accept(page, md, 8);
  expect(md.split('\n').slice(7, 9)).toEqual(['| 部屋 | 定員 |', '| :--- | ---: |']);
  await viewer.locator('.mpv-content td', { hasText: '会議室C' }).click({ button: 'right' });
  await page.locator('.edit-menu button', { hasText: 'Delete Row' }).click();
  md = await accept(page, md, 9);
  expect(md.includes('会議室C')).toBe(false);
  expect(md.split('\n')[11]).toBe('');
});

test('[直す] リストの項目（入れ子も）・タスクリストのチェック・囲みの中の文を直す。囲みの種類の見出しは直さない', async ({ page }) => {
  const { viewer } = await openDoc(page);
  let md = EDIT_DOC;
  await viewer.locator('.mpv-content li li').dblclick();
  await selectInEditing(viewer, '数え');
  await page.keyboard.insertText('含め');
  await page.keyboard.press('Enter');
  let edit = await lastSent(page, 'edit');
  expect(edit.edits).toEqual([{ start: at(md, 14, '数え'), end: [13, at(md, 14, '数え')[1] + 2], text: '含め' }]);
  md = await accept(page, md, 1);

  // 入れ子を持つ項目は、自分の文だけを直す
  await viewer.locator('.mpv-content li', { hasText: '1回の予約' }).first().dblclick({ position: { x: 4, y: 4 } });
  await expect(viewer.locator('.mpv-content .edit-own.edit-active')).toHaveText('1回の予約は2時間まで');
  await selectInEditing(viewer, '2時間');
  await page.keyboard.insertText('3時間');
  await page.keyboard.press('Enter');
  md = await accept(page, md, 2);
  expect(md.split('\n').slice(12, 14)).toEqual(['- 1回の予約は3時間まで', '  - 取り消した予約は含めません']);

  // チェックを押すと、[ ] の中の1文字だけを書き換える
  await viewer.locator('.mpv-content li input[type="checkbox"]').click();
  edit = await lastSent(page, 'edit');
  expect(edit.edits).toEqual([{ start: [14, 3], end: [14, 4], text: 'x' }]);
  md = await accept(page, md, 3);
  await expect(toast(page)).toHaveText('Line 15: checked.');
  await expect(viewer.locator('.mpv-content li input[type="checkbox"]')).toBeChecked();

  await viewer.locator('.mpv-callout-title').dblclick();
  await expect(viewer.locator('.edit-active')).toHaveCount(0);
  await viewer.locator('.mpv-callout p:not(.mpv-callout-title)').dblclick({ position: { x: 4, y: 4 } });
  await selectInEditing(viewer, '取り消して');
  await page.keyboard.insertText('早めに取り消して');
  await page.keyboard.press('Enter');
  md = await accept(page, md, 4);
  expect(md.split('\n')[17]).toBe('> 予約しても使わないときは早めに取り消してください。[使える会議室](#使える会議室)');
});

test('[直す] コードは Enter で改行し Ctrl+Enter で確定する。Mermaid の図の文字を直せ、図の記号を打ったときと図の何もない所はエディターでコードを選ぶ', async ({ page }) => {
  const { viewer } = await openDoc(page);
  let md = EDIT_DOC;
  await viewer.locator('.mpv-code code', { hasText: 'exprot' }).dblclick();
  await expect(toast(page)).toHaveText('Enter adds a line break, Ctrl+Enter confirms, and Esc cancels.');
  await selectInEditing(viewer, 'exprot');
  await page.keyboard.insertText('export');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('rooms list');
  await page.keyboard.press('Control+Enter');
  md = await accept(page, md, 1);
  expect(md.split('\n').slice(24, 28)).toEqual(['```bash', 'rooms export', 'rooms list', '```']);

  const label = viewer.locator('.mpv-diagram p', { hasText: '予約を確低' });
  await label.dblclick();
  await selectInEditing(viewer, '低');
  await page.keyboard.insertText('定');
  await page.keyboard.press('Enter');
  const edit = await lastSent(page, 'edit');
  expect(edit.edits).toEqual([{ start: at(md, 22, '低'), end: [21, at(md, 22, '低')[1] + 1], text: '定' }]);
  md = await accept(page, md, 2);
  await expect(viewer.locator('.mpv-diagram p', { hasText: '予約を確定' })).toHaveCount(1);

  await viewer.locator('.mpv-diagram p', { hasText: '予約を確定' }).dblclick();
  await selectInEditing(viewer, '確定');
  await page.keyboard.insertText('確定(本)');
  await page.keyboard.press('Enter');
  expect(await sentOf(page, 'edit')).toHaveLength(2);
  expect(await lastSent(page, 'select')).toEqual({ type: 'select', start: [19, 0], end: [22, 3] });
  await expect(toast(page)).toContainText("diagram's syntax");

  await viewer.locator('.mpv-diagram rect').first().dispatchEvent('dblclick');
  await expect(toast(page)).toHaveText('Diagram shapes are edited in the editor. Its code is selected.');
});

test('[直す] 右クリックのメニューは、押した所に合わせて出す。文言は texts の知らせで替わる。Esc で取り消すと何も送らない', async ({ page }) => {
  const { viewer } = await openDoc(page);
  await viewer.locator('.mpv-content p', { hasText: '21じ' }).click({ button: 'right', position: { x: 4, y: 4 } });
  expect(await menuLabels(page)).toEqual(['Edit Here', 'Insert Table Below Paragraph', 'Select in Editor']);
  await page.keyboard.press('Escape');
  await expect(page.locator('.edit-menu')).toBeHidden();
  await viewer.locator('.mpv-content li', { hasText: 'プロジェクター' }).click({ button: 'right', position: { x: 40, y: 4 } });
  expect(await menuLabels(page)).toEqual(['Edit Here', 'Check', 'Insert Table Below List', 'Select in Editor']);
  await page.locator('.edit-menu button', { hasText: 'Select in Editor' }).click();
  expect(await lastSent(page, 'select')).toEqual({ type: 'select', start: [14, 0], end: [14, '- [ ] プロジェクターを使うか'.length] });

  // 文の下に表を足すと、空の表を足して見出しの最初のマスを直す
  await viewer.locator('.mpv-content p', { hasText: '21じ' }).click({ button: 'right', position: { x: 4, y: 4 } });
  await page.locator('.edit-menu button', { hasText: 'Insert Table Below Paragraph' }).click();
  const md = await accept(page, EDIT_DOC, 1);
  expect(md.split('\n').slice(3, 9)).toEqual(['詳しくは[案内](https://example.com/)と**総務**へ。', '', '|  |  |', '| --- | --- |', '|  |  |', '']);
  await expect(viewer.locator('.mpv-content th.edit-active')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(viewer.locator('.edit-active')).toHaveCount(0);
  expect(await sentOf(page, 'edit')).toHaveLength(1);

  await post(page, { type: 'texts', texts: { edit: 'ここを直す', tableBelow: '{0}の下に表を追加', kindParagraph: '文', select: 'エディターでこの行を選ぶ' } });
  await viewer.locator('.mpv-content p', { hasText: '21じ' }).click({ button: 'right', position: { x: 4, y: 4 } });
  expect(await menuLabels(page)).toEqual(['ここを直す', '文の下に表を追加', 'エディターでこの行を選ぶ']);
});

test('[直す] 書き込む前に文書が変わっていたら知らせる。直せない文書（editable が false）では、ダブルクリック・右クリック・チェックはふだんどおり', async ({ page }) => {
  const { viewer } = await openDoc(page);
  await viewer.locator('.mpv-content p', { hasText: '21じ' }).dblclick({ position: { x: 4, y: 4 } });
  await selectInEditing(viewer, 'じ');
  await page.keyboard.insertText('時');
  await page.keyboard.press('Enter');
  const edit = await lastSent(page, 'edit');
  await post(page, { type: 'editResult', id: edit.id, result: 'changed' });
  await expect(toast(page)).toContainText('The Markdown changed before the edit was written.');

  await updateDoc(page, EDIT_DOC, 2, { editable: false });
  await expect(viewer.locator('.mpv-content li input[type="checkbox"]')).toBeDisabled();
  await viewer.locator('.mpv-content p', { hasText: '21じ' }).dblclick({ position: { x: 4, y: 4 } });
  await expect(viewer.locator('.edit-active')).toHaveCount(0);
  const prevented = await viewer.locator('.mpv-content p', { hasText: '21じ' }).evaluate((p) => {
    const event = new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true });
    p.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(false);
  await expect(page.locator('.edit-menu')).toBeHidden();
  expect(await sentOf(page, 'edit')).toHaveLength(1);
});

test('[直す] プレビューを選んだままの Ctrl+Z・Ctrl+Y・Ctrl+Shift+Z で、元に戻す・やり直しを送る。検索の欄の中と、直している間は送らない', async ({ page }) => {
  const { viewer } = await openDoc(page);
  await viewer.locator('.mpv-content h1').click();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  await page.keyboard.press('Control+Shift+z');
  expect((await sent(page)).filter((m) => m.type === 'undo' || m.type === 'redo').map((m) => m.type)).toEqual(['undo', 'redo', 'redo']);
  await viewer.locator('.mpv-search').fill('予約');
  await page.keyboard.press('Control+z');
  await viewer.locator('.mpv-content h2').dblclick();
  await page.keyboard.press('Control+z');
  expect((await sent(page)).filter((m) => m.type === 'undo' || m.type === 'redo')).toHaveLength(3);
});

// 先頭の設定と脚注のある文書。行の番号は、左の数（1から）
const NOTES_DOC = [
  /*  1 */ '---',
  /*  2 */ 'title: 会議室の予約',
  /*  3 */ 'tags:',
  /*  4 */ '  - soumu',
  /*  5 */ '---',
  /*  6 */ '',
  /*  7 */ '# 会議室の予約',
  /*  8 */ '',
  /*  9 */ '取り消しは前日の17じまでです[^期限]。プロジェクターも返しまス。',
  /* 10 */ '',
  /* 11 */ '## 使える会議質[^部屋]',
  /* 12 */ '',
  /* 13 */ '応接室は来客のときだけ使えます。',
  /* 14 */ '',
  /* 15 */ '[^期限]: 部門ごとに変えられまス。',
  /* 16 */ '',
  /* 17 */ '    変えるときは総務へ連らくしてください。',
  /* 18 */ '[^部屋]: 定員は入口の掲示にあります。',
  '',
].join('\n');

test('[脚注] 先頭の設定は本文と検索に出さない。脚注の番号と ↩ はプレビューの中で行き来し、拡張機能に開かせない。検索はひらがなとカタカナを区別しない', async ({ page }) => {
  const { viewer, problems } = await openPreview(page);
  await updateDoc(page, NOTES_DOC, 1);
  await expect(viewer.locator('.mpv-content h1')).toHaveText('会議室の予約');
  await expect(viewer.locator('.mpv-content')).not.toContainText('soumu');
  await expect(viewer.locator('.mpv-content hr')).toHaveCount(0);
  await expect(viewer.locator('.mpv-footnote-ref')).toHaveText([/1$/, /2$/]);
  await expect(viewer.locator('.mpv-footnotes > ol > li')).toHaveCount(2);
  await expect(viewer.locator('.mpv-toc a', { hasText: '使える会議質' })).toHaveText('使える会議質');

  const focused = () => viewer.evaluate((el) => el.shadowRoot.activeElement?.getAttribute('href'));
  await viewer.locator('.mpv-footnote-ref a').first().click();
  await expect(viewer.locator('.mpv-target-footnote')).toHaveAttribute('id', 'mpv-footnote-1');
  expect(await focused()).toBe('#mpv-footnote-ref-1');
  await viewer.locator('.mpv-footnote-back').first().click();
  await expect(viewer.locator('.mpv-target-footnote')).toHaveAttribute('id', 'mpv-footnote-ref-1');
  expect(await focused()).toBe('#mpv-footnote-1');

  const results = viewer.locator('[part~="search-result"]');
  await viewer.locator('.mpv-search').fill('ぷろじぇくたー');
  await expect(results).toHaveCount(1);
  await viewer.locator('.mpv-search').fill('soumu');
  await expect(results).toHaveCount(0);
  expect(await sent(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test('[脚注] 先頭の設定と脚注のある文書でも、番号の前と後・番号の付いた見出し・注・注の2つ目の段落を直すと、元の行と文字の位置を送る', async ({ page }) => {
  const { viewer, problems } = await openPreview(page);
  await updateDoc(page, NOTES_DOC, 1);
  await expect(viewer.locator('.mpv-content h1')).toHaveText('会議室の予約');
  let md = NOTES_DOC;
  let version = 1;
  const fix = async (block, line, from, to) => {
    await block.dblclick({ position: { x: 4, y: 6 } });
    await expect(viewer.locator('.mpv-content .edit-active')).toHaveCount(1);
    await selectInEditing(viewer, from);
    await page.keyboard.insertText(to);
    await page.keyboard.press('Enter');
    const edit = await lastSent(page, 'edit');
    const [row, ch] = at(md, line, from);
    expect(edit, `${line} 行目`).toMatchObject({ version, edits: [{ start: [row, ch], end: [row, ch + from.length], text: to }] });
    md = await accept(page, md, version);
    version += 1;
    await expect(viewer.locator('.mpv-content .edit-active')).toHaveCount(0);
  };
  const paragraph = viewer.locator('.mpv-content > p, .mpv-content p').filter({ hasText: '取り消し' });
  await fix(paragraph, 9, 'じ', '時');
  await fix(paragraph, 9, 'ス', 'す');
  await fix(viewer.locator('.mpv-content h2'), 11, '質', '室');
  await fix(viewer.locator('.mpv-footnotes p', { hasText: '部門ごと' }), 15, 'ス', 'す');
  await fix(viewer.locator('.mpv-footnotes p', { hasText: '変えるとき' }), 17, 'らく', '絡');
  expect(md).toBe(
    NOTES_DOC.replace('17じ', '17時').replace('返しまス', '返します').replace('会議質', '会議室').replace('変えられまス', '変えられます').replace('連らく', '連絡'),
  );
  expect(problems).toEqual([]);
});

// 番号と同じ数字が文の中にもある文書：番号は Markdown に無い文字なので、文の中の「1」「2」と取り違えない
const NUMBERS_DOC = [
  /* 1 */ '受付は1階で11時からです[^a]。2回目は12時までです[^b]',
  /* 2 */ '',
  /* 3 */ '- 1人1回[^a]まで[^b]',
  /* 4 */ '',
  /* 5 */ '| 時間[^b] | 1号室[^a] |',
  /* 6 */ '| --- | --- |',
  /* 7 */ '| 1時 | 12名[^a] |',
  /* 8 */ '',
  /* 9 */ '[^a]: 祝日は12時からです。',
  /* 10 */ '[^b]: 1分前に締め切ります',
  '',
].join('\n');

test('[脚注] 番号の直前・直後・段落の終わり・注の終わりに書き足すと、[^名前] の前か後に入れる。番号の両側を1回で直せる。Esc で取り消すと番号と ↩ が元に戻る', async ({ page }) => {
  const { viewer, problems } = await openPreview(page);
  let version = 1;
  // どの直しも、元の文書から始める。終わりに版を書いた段落を足し、描き直しが終わるのを待つ
  const open = async () => {
    await updateDoc(page, `${NUMBERS_DOC}\n第${version}版\n`, version);
    await expect(viewer.locator('.mpv-content p', { hasText: `第${version}版` })).toHaveCount(1);
  };
  const write = async (block, act, line, expected) => {
    await open();
    const count = (await sentOf(page, 'edit')).length;
    await block.dblclick({ position: { x: 4, y: 6 } });
    await expect(viewer.locator('.mpv-content .edit-active')).toHaveCount(1);
    await act();
    await page.keyboard.press('Enter');
    expect(await sentOf(page, 'edit'), expected).toHaveLength(count + 1);
    const edit = await lastSent(page, 'edit');
    const lines = applyEdits(NUMBERS_DOC, edit.edits).split('\n');
    expect(lines[line - 1]).toBe(expected);
    expect(lines.toSpliced(line - 1, 1)).toEqual(NUMBERS_DOC.split('\n').toSpliced(line - 1, 1));
    await post(page, { type: 'editResult', id: edit.id, result: 'done' });
    version += 1;
  };
  /** n 番目の番号の前（-1）か後（1）にカーソルを置いて打つ */
  const typeBeside = (nth, side, text) => async () => {
    await viewer.evaluate(
      (el, [nth, side]) => {
        const ref = el.shadowRoot.querySelectorAll('.edit-active .mpv-footnote-ref')[nth];
        const range = document.createRange();
        if (side < 0) range.setStartBefore(ref);
        else range.setStartAfter(ref);
        const sel = el.shadowRoot.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      },
      [nth, side],
    );
    await page.keyboard.insertText(text);
  };
  const typeAtEnd = (text) => async () => {
    await page.keyboard.press('End');
    await page.keyboard.insertText(text);
  };
  const paragraph = viewer.locator('.mpv-content p', { hasText: '受付' });
  await write(paragraph, typeBeside(0, -1, '（平日）'), 1, '受付は1階で11時からです（平日）[^a]。2回目は12時までです[^b]');
  await write(paragraph, typeBeside(0, 1, '（平日）'), 1, '受付は1階で11時からです[^a]（平日）。2回目は12時までです[^b]');
  await write(paragraph, typeAtEnd('。'), 1, '受付は1階で11時からです[^a]。2回目は12時までです[^b]。');
  await write(paragraph, async () => {
    await selectInEditing(viewer, 'す');
    await page.keyboard.insertText('した');
    await selectInEditing(viewer, '。');
    await page.keyboard.insertText('、');
  }, 1, '受付は1階で11時からでした[^a]、2回目は12時までです[^b]');
  const item = viewer.locator('.mpv-content ul > li', { hasText: '1人' });
  await write(item, typeBeside(1, 1, '！'), 3, '- 1人1回[^a]まで[^b]！');
  await write(viewer.locator('.mpv-content td', { hasText: '12名' }), typeAtEnd('まで'), 7, '| 1時 | 12名[^a]まで |');
  await write(viewer.locator('.mpv-content th', { hasText: '1号室' }), typeBeside(0, -1, '（小）'), 5, '| 時間[^b] | 1号室（小）[^a] |');
  // a は4か所、b は3か所から参照している：注の終わりには「↩」が並ぶ
  await write(viewer.locator('.mpv-footnotes p', { hasText: '祝日' }), typeAtEnd('土日も同じです。'), 9, '[^a]: 祝日は12時からです。土日も同じです。');
  await write(viewer.locator('.mpv-footnotes p', { hasText: '締め切ります' }), typeAtEnd('。'), 10, '[^b]: 1分前に締め切ります。');

  await open();
  const before = await viewer.locator('.mpv-footnotes').innerHTML();
  const note = viewer.locator('.mpv-footnotes p', { hasText: '祝日' });
  await note.dblclick({ position: { x: 4, y: 6 } });
  await expect(note.locator('.mpv-footnote-back')).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(await viewer.locator('.mpv-footnotes').innerHTML()).toBe(before);
  await paragraph.dblclick({ position: { x: 4, y: 6 } });
  await page.keyboard.press('Escape');
  await expect(viewer.locator('.mpv-content [contenteditable]')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('[脚注] 番号を消す直しは書き込まず、エディターでその行を選ぶ。文の中の同じ数字は消さない', async ({ page }) => {
  const { viewer } = await openPreview(page);
  // 番号と同じ数字が、文の中に1回だけある（何回もあると、取り違えても場所が決まらず、書き込まれない）
  const line = '受付は1階で、朝9時からです[^a]。昼は2時からです[^b]';
  await updateDoc(page, `${line}\n\n[^a]: 祝日を除く\n[^b]: 土曜を除く\n`, 1);
  const paragraph = viewer.locator('.mpv-content p', { hasText: '受付' });
  const refs = viewer.locator('.mpv-content p .mpv-footnote-ref a');
  const place = (nth, whole) =>
    viewer.evaluate(
      (el, [nth, whole]) => {
        const ref = el.shadowRoot.querySelectorAll('.edit-active .mpv-footnote-ref')[nth];
        const range = document.createRange();
        if (whole) range.selectNode(ref);
        else range.setStartAfter(ref);
        const sel = el.shadowRoot.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      },
      [nth, whole],
    );
  const acts = {
    選んで消す: async () => {
      await place(0, true);
      await page.keyboard.press('Delete');
    },
    後ろから消す: async () => {
      await place(0, false);
      await page.keyboard.press('Backspace');
    },
    選んで打つ: async () => {
      await place(1, true);
      await page.keyboard.insertText('2');
    },
    前の文字と一緒に消す: async () => {
      await place(0, false);
      await page.keyboard.press('Shift+ArrowLeft');
      await page.keyboard.press('Shift+ArrowLeft');
      await page.keyboard.press('Delete');
    },
  };
  let selects = 0;
  for (const [name, act] of Object.entries(acts)) {
    await paragraph.dblclick({ position: { x: 4, y: 6 } });
    await expect(viewer.locator('.mpv-content .edit-active')).toHaveCount(1);
    await act();
    await page.keyboard.press('Enter');
    expect(await sentOf(page, 'edit'), name).toEqual([]);
    expect(await sentOf(page, 'select'), name).toHaveLength(++selects);
    expect(await lastSent(page, 'select')).toEqual({ type: 'select', start: [0, 0], end: [0, line.length] });
    await expect(refs).toHaveText(['1', '2']);
  }
});

test('[文言] プレビューの中の直すときの文言（edit.js）は、拡張機能が送る文言と同じ英語で、5つの言語すべてにある', () => {
  const source = readFileSync(new URL('src/extension.js', EXT), 'utf8');
  const block = source.slice(source.indexOf('function editTexts()'));
  const sent = Object.fromEntries([...block.matchAll(/^\s+(\w+): t\((['"])(.*?)\2\),$/gm)].map((m) => [m[1], m[3]]));
  const edit = readFileSync(new URL('media/edit.js', EXT), 'utf8');
  const defaults = edit.slice(edit.indexOf('const DEFAULT_TEXTS'), edit.indexOf('};', edit.indexOf('const DEFAULT_TEXTS')));
  const english = Object.fromEntries([...defaults.matchAll(/^\s+(\w+): (['"])(.*?)\2,$/gm)].map((m) => [m[1], m[3]]));
  expect(Object.keys(sent).length).toBeGreaterThan(40);
  expect(sent).toEqual(english);
  for (const lang of ['ja', 'zh-cn', 'zh-tw', 'ko']) {
    const bundle = JSON.parse(readFileSync(new URL(`l10n/bundle.l10n.${lang}.json`, EXT), 'utf8'));
    expect(Object.values(sent).filter((s) => !bundle[s]), lang).toEqual([]);
    // {0} などの数は、どの言語でも同じ
    for (const s of Object.values(sent)) expect((bundle[s].match(/\{\d\}/g) || []).sort(), `${lang}: ${s}`).toEqual((s.match(/\{\d\}/g) || []).sort());
  }
});
