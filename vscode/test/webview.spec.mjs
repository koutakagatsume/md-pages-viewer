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
async function openPreview(page, { theme = 'dark', scheme = 'auto', diagrams = true } = {}) {
  const html = previewHtml({
    cspSource: RESOURCE,
    viewerUri: `${RESOURCE}/media/vendor/md-pages-viewer.js`,
    scriptUri: `${RESOURCE}/media/preview.js`,
    styleUri: `${RESOURCE}/media/preview.css`,
    locale: 'en',
    scheme,
    diagrams,
  })
    .replace('<html lang="en">', `<html lang="en" style='${themeStyle(theme)}'>`)
    .replace(/<body([^>]*)>/, `<body class="${THEMES[theme].kind}"$1>`);
  const mermaid = readFileSync(new URL('test/fixtures/mermaid/fake-mermaid.mjs', REPO));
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
