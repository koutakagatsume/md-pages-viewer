// 仕様書 9章「表示」の「draw.io の図」の行のテスト（本書 5.4・5.6・5.7・5.9・5.10・6）。
// 本文の ```drawio（draw.io のファイルの中身）を、draw.io のビューアーで描いた図にする。ビューアーは図のあるページを開いたときだけ
// drawioSrc（初期値は viewer.diagrams.net）から、組み込み先のページの見えない枠に1回だけ読み込み、描いた図だけを本文に写す。
// ページが複数あればタブで切り替え、押すと大きく出す。読み込めないとき・描けないときはコードのまま。検索は図の中の文字だけ。
// 本物のビューアーの代わりに、同じ形の test/fixtures/drawio/fake-viewer.js を使う（インターネットにつながなくてよい）。

import { test, expect } from '@playwright/test';
import { BLANK, mount, content } from './helpers.mjs';

const FAKE = '/test/fixtures/drawio/fake-viewer.js';
const DEFAULT_SRC = 'https://viewer.diagrams.net/js/viewer-static.min.js';
/** draw.io のファイル。names はページの名前（null は名前なし）。どのページにも「受付 する」と書いた図形が1つある */
const FILE = (...names) =>
  `<mxfile>${names
    .map(
      (name) =>
        `<diagram${name === null ? '' : ` name="${name}"`}><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" value="受付&lt;br&gt;する" style="rounded=1;html=1;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell></root></mxGraphModel></diagram>`,
    )
    .join('')}</mxfile>`;
const block = (xml) => `\`\`\`drawio\n${xml}\n\`\`\``;
const PAGES = [
  { id: 'plain', parentId: null, title: '図なし', order: 1, md: '# 図なし\n\n```js\nconst a = 1;\n```' },
  { id: 'one', parentId: null, title: '1ページ', order: 2, md: `# 1ページ\n\n${block(FILE('流れ'))}\n\n\`\`\`js\nconst b = 2;\n\`\`\`` },
  { id: 'many', parentId: null, title: '3ページ', order: 3, md: `# 3ページ\n\n${block(FILE('全体', '詳細', null))}` },
  { id: 'broken', parentId: null, title: '壊れた図', order: 4, md: `# 壊れた図\n\n${block('<mxfile>broken</mxfile>')}` },
];

const diagrams = (viewer) => viewer.locator('[part~="diagram"]');
const log = (page) => page.evaluate(() => window.__drawio ?? { loads: 0, draws: [] });
/** 本物のビューアーの URL（初期値）に来た読み込みを、代わりのものの中身で答える */
async function serveDefault(page) {
  const requests = [];
  const body = await (await page.request.get(FAKE)).text();
  await page.route(DEFAULT_SRC, (route) => {
    requests.push(route.request().url());
    route.fulfill({ status: 200, contentType: 'text/javascript', body });
  });
  return requests;
}

test('[表示/draw.io の図] ```drawio を draw.io のビューアーで描いた図にする。ビューアーは図のあるページを開いたときだけ、初期値では diagrams.net から、見えない枠に1回だけ読み込み、組み込み先の window を汚さない', async ({ page }) => {
  await page.goto(BLANK);
  const requests = await serveDefault(page);
  const viewer = await mount(page, { options: { pages: PAGES, currentId: 'plain', urlParam: false } });
  await expect(content(viewer).locator('h1')).toHaveText('図なし');
  await page.waitForTimeout(200);
  expect(requests).toEqual([]);
  expect(await page.locator('iframe').count()).toBe(0);

  await viewer.evaluate((el) => (el.currentId = 'one'));
  const svg = diagrams(viewer).locator('svg');
  await expect(svg).toHaveCount(1);
  expect(requests).toEqual([DEFAULT_SRC]);
  // 大きさ（min-width・min-height）の viewBox が付き、本文の幅に合わせて縮められる
  await expect(svg).toHaveAttribute('viewBox', '0 0 640 320');
  await expect(svg).toHaveAttribute('width', '640');
  expect(await svg.evaluate((el) => el.getAttribute('style'))).toBeNull();
  await expect(diagrams(viewer).locator('.label')).toHaveText('流れ');
  // 1ページだけなのでタブはない。コードのかたまりは残らず、ほかのコードはコピーボタン付きのまま
  await expect(viewer.locator('[part~="diagram-tab"]')).toHaveCount(0);
  await expect(content(viewer).locator('code.language-drawio')).toHaveCount(0);
  await expect(content(viewer).locator('.mpv-code')).toHaveCount(1);
  await expect(diagrams(viewer)).not.toHaveAttribute('aria-busy', /./);
  // 描き方の設定：暗い画面では暗い色（ビューアーのダーク）、縮めずにもとの大きさ
  expect((await log(page)).draws).toEqual([{ page: 0, dark: true, autoFit: false }]);
  // 見えない枠：組み込み先のページの body の最後。組み込み先の window には何も足さない
  const frame = await page.evaluate(() => {
    const f = document.querySelector('iframe');
    return { hidden: f.getAttribute('aria-hidden'), tab: f.tabIndex, visibility: f.style.visibility, inBody: f.parentElement === document.body };
  });
  expect(frame).toEqual({ hidden: 'true', tab: -1, visibility: 'hidden', inBody: true });
  expect(await page.evaluate(() => typeof window.GraphViewer)).toBe('undefined');
  // 描くときに取りに行く図形の定義・画像・数式は、ビューアーの js の1つ上のフォルダーから
  expect(await page.evaluate(() => {
    const win = document.querySelector('iframe').contentWindow;
    return [win.STENCIL_PATH, win.SHAPES_PATH, win.GRAPH_IMAGE_PATH, win.DRAW_MATH_URL];
  })).toEqual(['https://viewer.diagrams.net/stencils', 'https://viewer.diagrams.net/shapes', 'https://viewer.diagrams.net/img', 'https://viewer.diagrams.net/math4/es5']);

  // 図のある別のページ：読み込み直さず、枠も1つのまま
  await viewer.evaluate((el) => (el.currentId = 'many'));
  await expect(diagrams(viewer).locator('svg')).toHaveCount(3);
  expect(requests).toHaveLength(1);
  expect((await log(page)).loads).toBe(1);
  expect(await page.locator('iframe').count()).toBe(1);
});

test('[表示/draw.io の図] ページが2つ以上あるファイルは、図の上にページの名前のタブを出し、押す・← → で切り替える。名前のないページは番号', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES, currentId: 'many', urlParam: false, drawioSrc: FAKE } });
  const tabs = viewer.locator('[part~="diagram-tab"]');
  await expect(tabs).toHaveText(['全体', '詳細', '3']);
  await expect(viewer.locator('[part~="diagram-tabs"]')).toHaveAttribute('role', 'tablist');
  const shown = () => viewer.evaluate((el) => [...el.shadowRoot.querySelectorAll('[part~="diagram-page"]')].filter((p) => !p.hidden).map((p) => p.querySelector('.label').textContent));
  expect(await shown()).toEqual(['全体']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await tabs.nth(1).click();
  expect(await shown()).toEqual(['詳細']);
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'false');
  // ← → で隣へ（端から反対の端へ）。前後のページへは移らない
  await page.keyboard.press('ArrowRight');
  expect(await shown()).toEqual(['page 2']);
  await expect(tabs.nth(2)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  expect(await shown()).toEqual(['全体']);
  await page.keyboard.press('ArrowLeft');
  expect(await shown()).toEqual(['page 2']);
  await expect(content(viewer).locator('h1')).toHaveText('3ページ');
  expect((await page.evaluate(() => window.__drawio.draws)).map((d) => d.page)).toEqual([0, 1, 2]);
});

test('[表示/draw.io の図] 図を押す（Enter でも）と、画面いっぱいにもとの大きさで出し、ページの名前を添える。Esc で閉じて図に戻る', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES, currentId: 'many', urlParam: false, drawioSrc: FAKE } });
  await expect(viewer.locator('[part~="diagram-tab"]')).toHaveCount(3);
  const zoom = viewer.locator('[part~="image-zoom"]');
  const panel = viewer.locator('[part~="diagram-page"]').first();
  await expect(panel).toHaveAttribute('role', 'button');
  await expect(panel).toHaveAttribute('aria-label', '図を拡大：全体');
  await panel.click();
  await expect(zoom).toBeVisible();
  const big = viewer.locator('[part~="image-zoom-diagram"] svg');
  await expect(big).toHaveCount(1);
  expect(await big.evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(640);
  await expect(viewer.locator('[part~="image-zoom-image"]')).toBeHidden();
  await expect(viewer.locator('[part~="image-zoom-caption"]')).toHaveText('全体');
  // 図の中を押しても閉じない。Esc で閉じて、押した図に戻る
  await big.click();
  await expect(zoom).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(zoom).toBeHidden();
  await expect(panel).toBeFocused();
  await expect(viewer.locator('[part~="image-zoom-diagram"] svg')).toHaveCount(0);
  // Enter で開き、閉じるボタンで閉じる
  await page.keyboard.press('Enter');
  await expect(zoom).toBeVisible();
  await viewer.locator('[part~="image-zoom-close"]').click();
  await expect(zoom).toBeHidden();
});

test('[表示/draw.io の図] ビューアーを読み込めないとき・描けないときは、コードのまま（コピーボタン付き）出し、コンソールに警告を出す。図もサニタイズする', async ({ page }) => {
  const warnings = [];
  page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()));
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES, currentId: 'one', urlParam: false, drawioSrc: '/test/fixtures/drawio/none.js' } });
  await expect(content(viewer).locator('code.language-drawio')).toHaveCount(1);
  await expect(diagrams(viewer)).toHaveCount(0);
  await expect(content(viewer).locator('.mpv-code')).toHaveCount(2);
  await expect.poll(() => warnings.filter((w) => w.includes('Could not load the draw.io viewer')).length).toBe(1);
  await viewer.evaluate((el) => (el.currentId = 'many'));
  await expect(content(viewer).locator('code.language-drawio')).toHaveCount(1);
  await page.waitForTimeout(200);
  expect(warnings.filter((w) => w.includes('Could not load the draw.io viewer'))).toHaveLength(1);

  // 描けないファイル
  await viewer.evaluate((el) => {
    el.drawioSrc = '/test/fixtures/drawio/fake-viewer.js';
    el.currentId = 'broken';
  });
  await expect.poll(() => warnings.some((w) => w.includes('Could not draw a draw.io diagram'))).toBe(true);
  await expect(content(viewer).locator('code.language-drawio')).toHaveText('<mxfile>broken</mxfile>');
  await expect(content(viewer).locator('[part~="code-copy-button"]')).toHaveCount(1);

  // サニタイズ：イベント属性は残らない
  await viewer.evaluate((el) => (el.currentId = 'one'));
  await expect(diagrams(viewer).locator('svg')).toHaveCount(1);
  expect(await diagrams(viewer).evaluate((box) => box.querySelectorAll('[onmouseover]').length)).toBe(0);
  await diagrams(viewer).locator('.page-name').hover();
  expect(await page.evaluate(() => window.__ran)).toBeUndefined();
});

test('[表示/draw.io の図] 検索は図の中の文字（ラベルとページの名前）だけを対象にし、XML は対象にしない。結果を選んでも図の中には印を付けない', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES, currentId: 'plain', urlParam: false, drawioSrc: FAKE } });
  await expect(content(viewer).locator('h1')).toHaveText('図なし');
  const search = viewer.locator('[part~="search-input"]');
  const results = viewer.locator('[part~="search-result"]');
  await search.fill('mxGeometry');
  await expect(viewer.locator('[part~="search-results"]')).toContainText('一致するページはありません');
  await search.fill('詳細');
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText('3ページ');
  await search.fill('受付 する');
  await expect(results.filter({ hasText: '1ページ' })).toHaveCount(1);
  await results.filter({ hasText: '1ページ' }).click();
  await expect(diagrams(viewer).locator('svg')).toHaveCount(1);
  await expect(diagrams(viewer).locator('mark')).toHaveCount(0);
});

test('[表示/draw.io の図] 印刷では、タブを出さずに全部のページを名前付きで並べる（PDF のボタンのタブでも）', async ({ page, context }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES, currentId: 'many', urlParam: false, drawioSrc: FAKE } });
  await expect(viewer.locator('[part~="diagram-tab"]')).toHaveCount(3);
  const printed = (doc) =>
    doc.evaluate((root) => {
      const scope = root ?? document;
      return {
        tabs: getComputedStyle(scope.querySelector('.mpv-drawio-tabs')).display,
        pages: [...scope.querySelectorAll('.mpv-drawio-panel')].map((p) => `${getComputedStyle(p).display}:${getComputedStyle(p, '::before').content}`),
      };
    }, null);
  await page.emulateMedia({ media: 'print' });
  const inPlace = await viewer.evaluate((el) => {
    const root = el.shadowRoot;
    return {
      tabs: getComputedStyle(root.querySelector('.mpv-drawio-tabs')).display,
      pages: [...root.querySelectorAll('.mpv-drawio-panel')].map((p) => `${getComputedStyle(p).display}:${getComputedStyle(p, '::before').content}`),
    };
  });
  expect(inPlace).toEqual({ tabs: 'none', pages: ['block:"全体"', 'block:"詳細"', 'block:"3"'] });
  await page.emulateMedia({ media: 'screen' });

  await context.addInitScript(() => {
    window.print = () => {};
  });
  await viewer.locator('[part~="print-button"]').click();
  const [tab] = await Promise.all([context.waitForEvent('page'), viewer.locator('[part~="print-menu-item"]', { hasText: 'このページ' }).click()]);
  await tab.waitForLoadState();
  expect(await printed(tab)).toEqual({ tabs: 'none', pages: ['block:"全体"', 'block:"詳細"', 'block:"3"'] });
});

test('[表示/draw.io の図] drawioSrc に false を指定すると図にせず、ビューアーも読み込まない。後から変えるとすぐ描画し直す。属性・new MdPagesViewer でも指定できる', async ({ page }) => {
  await page.goto(BLANK);
  const requests = await serveDefault(page);
  const viewer = await mount(page, { options: { pages: PAGES, currentId: 'one', urlParam: false, drawioSrc: false } });
  await expect(content(viewer).locator('h1')).toHaveText('1ページ');
  await expect(content(viewer).locator('code.language-drawio')).toHaveCount(1);
  await expect(diagrams(viewer)).toHaveCount(0);
  expect(await page.locator('iframe').count()).toBe(0);
  await viewer.evaluate((el) => (el.drawioSrc = '/test/fixtures/drawio/fake-viewer.js'));
  await expect(diagrams(viewer).locator('svg')).toHaveCount(1);
  await viewer.evaluate((el) => {
    el.drawioSrc = undefined;
    el.setAttribute('drawio-src', 'false');
  });
  await expect(content(viewer).locator('code.language-drawio')).toHaveCount(1);
  // 属性を外すと初期値（diagrams.net）
  await viewer.evaluate((el) => el.removeAttribute('drawio-src'));
  await expect(diagrams(viewer).locator('svg')).toHaveCount(1);
  expect(requests).toEqual([DEFAULT_SRC]);

  await page.goto(BLANK);
  await page.evaluate((pages) => {
    document.body.insertAdjacentHTML('beforeend', '<div id="target"></div>');
    new window.MdPagesViewer('#target', { pages, currentId: 'one', urlParam: false, drawioSrc: false });
  }, PAGES);
  const created = page.locator('#target md-pages-viewer');
  await expect(content(created).locator('h1')).toHaveText('1ページ');
  await expect(content(created).locator('code.language-drawio')).toHaveCount(1);
});
