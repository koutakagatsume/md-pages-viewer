// 狭い表示幅のツールバー（仕様書 6）：高さはどのページでも同じで、検索欄は押すと広がる虫眼鏡のボタンになる。

import { test, expect } from '@playwright/test';
import { content, sidebarLink } from './helpers.mjs';

const PAGE = '/test/fixtures/phone-page.html';
const PAGES = [
  { id: 'top', parentId: null, title: '階層のないページ', order: 0, md: '# 階層のないページ\n\n## 見出し\n\n設定の段落' },
  { id: 'l1', parentId: null, title: '使用例：店舗管理のマニュアル', order: 1 },
  { id: 'l2', parentId: 'l1', title: '管理者向けの説明', order: 1 },
  { id: 'l3', parentId: 'l2', title: 'セキュリティ', order: 1 },
  { id: 'deep', parentId: 'l3', title: '2段階認証', order: 1, md: '# 2段階認証\n\n## 設定する\n\n設定の段落' },
];

async function open(page, currentId = 'deep') {
  await page.route(`**${PAGE}`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><style>body{margin:0}</style><script src="/dist/md-pages-viewer.js"></script><body></body></html>',
    }),
  );
  await page.goto(PAGE);
  await page.evaluate(
    ([pages, currentId]) => {
      const el = document.createElement('md-pages-viewer');
      el.pages = pages;
      el.currentId = currentId;
      document.body.append(el);
    },
    [PAGES, currentId],
  );
  const viewer = page.locator('md-pages-viewer');
  await expect(content(viewer).locator('h1')).toBeAttached();
  return viewer;
}

const field = (viewer) => viewer.locator('.mpv-search');
const width = (locator) => locator.evaluate((el) => el.getBoundingClientRect().width);
const height = (locator) => locator.evaluate((el) => el.getBoundingClientRect().height);
/** ツールバーのボタンと検索欄のうち、重なっている組と、ツールバーの外に出ている物。 */
const crossing = (viewer) =>
  viewer.locator('.mpv-toolbar').evaluate((bar) => {
    const box = bar.getBoundingClientRect();
    const items = [...bar.querySelectorAll('button, input')].map((el) => [el.className, el.getBoundingClientRect()]).filter(([, r]) => r.width > 0);
    const found = items.filter(([, r]) => r.left < box.left - 0.5 || r.right > box.right + 0.5).map(([name]) => `${name} が外`);
    items.forEach(([a, p], i) => items.slice(i + 1).forEach(([b, q]) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5 && found.push(`${a} と ${b}`)));
    return found;
  });
const results = (viewer) => viewer.locator('.mpv-search-result');

for (const size of [320, 390]) {
  test(`[表示/狭い表示幅のツールバー] 幅${size}pxで、どのページでも高さが同じで、上の階層は1行に収まり、ボタンが外に出ない`, async ({ page }) => {
    await page.setViewportSize({ width: size, height: 700 });
    const viewer = await open(page, 'top');
    const toolbar = viewer.locator('.mpv-toolbar');
    const before = await height(toolbar);
    expect(before).toBeLessThan(70);
    for (const id of ['l1', 'l2', 'l3', 'deep', 'top']) {
      await viewer.evaluate((el, id) => (el.currentId = id), id);
      await expect(viewer.locator('.mpv-crumb-current')).toHaveText(PAGES.find((p) => p.id === id).title);
      expect(await height(toolbar), id).toBeCloseTo(before, 0);
      const outside = await toolbar.evaluate((bar) => {
        const box = bar.getBoundingClientRect();
        return [...bar.querySelectorAll('button, input')].filter((el) => el.offsetWidth && (el.getBoundingClientRect().left < box.left || el.getBoundingClientRect().right > box.right)).map((el) => el.className);
      });
      expect(outside, id).toEqual([]);
    }
    // 階層が深くても、短いページ名は切れない
    await viewer.evaluate((el) => (el.currentId = 'deep'));
    const name = viewer.locator('.mpv-crumb-current');
    await expect(name).toHaveText('2段階認証');
    expect(await name.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });
}

for (const [name, touch] of [['マウス', false], ['タッチ', true]]) {
  test.describe(name, () => {
    test.use({ viewport: { width: 390, height: 700 }, hasTouch: touch, isMobile: touch });
    const press = (locator) => (touch ? locator.tap() : locator.click());

    test(`[表示/狭い表示幅のツールバー] ${name}：虫眼鏡を押すと検索欄が広がり、外を押すと戻る。もう一度押すと、入力した語と結果が残っている`, async ({ page }) => {
      const viewer = await open(page);
      const toolbar = viewer.locator('.mpv-toolbar');
      const before = await height(toolbar);
      expect(await width(field(viewer))).toBeCloseTo(await width(viewer.locator('.mpv-sidebar-toggle')), 0);

      await press(field(viewer));
      await expect(field(viewer)).toBeFocused();
      expect(await width(field(viewer))).toBeGreaterThan(200);
      expect(await height(toolbar)).toBeCloseTo(before, 0);
      await page.keyboard.type('設定');
      await expect(results(viewer).first()).toBeVisible();

      await (touch ? page.touchscreen.tap(200, 650) : page.mouse.click(200, 650));
      await expect(field(viewer)).not.toBeFocused();
      await expect(results(viewer).first()).toBeHidden();
      expect(await width(field(viewer))).toBeLessThan(40);
      expect(await height(toolbar)).toBeCloseTo(before, 0);

      await press(field(viewer));
      await expect(field(viewer)).toHaveValue('設定');
      await expect(results(viewer).first()).toBeVisible();

      await press(results(viewer).filter({ hasText: '階層のないページ' }).first());
      await expect(content(viewer).locator('h1')).toHaveText('階層のないページ');
      expect(await width(field(viewer))).toBeLessThan(40);
    });
  });
}

test.describe('そのほか', () => {
  test.use({ viewport: { width: 390, height: 700 } });

  test('[表示/狭い表示幅のツールバー] / キーと Tab で広がり、Esc で戻る', async ({ page }) => {
    const viewer = await open(page);
    await page.keyboard.press('/');
    await expect(field(viewer)).toBeFocused();
    expect(await width(field(viewer))).toBeGreaterThan(200);
    await page.keyboard.press('Escape');
    expect(await width(field(viewer))).toBeLessThan(40);
    // 上の階層の最後のリンクから Tab で移る
    await viewer.locator('.mpv-breadcrumb a').last().focus();
    await page.keyboard.press('Tab');
    await expect(field(viewer)).toBeFocused();
    expect(await width(field(viewer))).toBeGreaterThan(200);
    // 戻ると、隠れていたリンクが見える
    await page.keyboard.press('Shift+Tab');
    await expect(viewer.locator('.mpv-breadcrumb a').last()).toBeFocused();
    expect(await width(viewer.locator('.mpv-breadcrumb'))).toBeGreaterThan(100);
  });

  test('[表示/狭い表示幅のツールバー] ボタンを押してもフォーカスが検索欄に残るブラウザー（iPhone の Safari）でも、ほかのボタンを押すと戻る', async ({ page }) => {
    const viewer = await open(page);
    await field(viewer).click();
    await expect(field(viewer)).toBeFocused();
    // click() は、フォーカスを移さずにクリックだけを起こす
    await viewer.locator('.mpv-sidebar-toggle').evaluate((button) => button.click());
    await expect(field(viewer)).not.toBeFocused();
    expect(await width(field(viewer))).toBeLessThan(40);
    await expect(sidebarLink(viewer, '2段階認証')).toBeVisible();
  });

  for (const [name, css] of [
    ['search の幅', '::part(search) { width: 100%; }'],
    ['search の固定の幅', '::part(search) { width: 12em; flex: none; }'],
    ['search の最小の幅と余白', '::part(search) { min-width: 12em; padding: 0 0.5em; }'],
    ['search-input の幅', '::part(search-input) { width: 200px; min-width: 200px; }'],
    ['search-input の余白', '::part(search-input) { padding: 0 1em 0 2.4em; margin: 0 8px; text-indent: 0; }'],
    ['toolbar の間隔', '::part(toolbar) { gap: 2px; }'],
  ]) {
    test(`[表示/狭い表示幅のツールバー] 組み込み先が ::part() で変えても、虫眼鏡のボタンの大きさは変わらず、ほかのボタンに重ならない：${name}`, async ({ page }) => {
      const viewer = await open(page);
      const before = await width(field(viewer));
      await page.addStyleTag({ content: `md-pages-viewer${css}` });
      expect(await width(field(viewer))).toBeCloseTo(before, 0);
      expect(await crossing(viewer)).toEqual([]);
      await field(viewer).click();
      await expect(field(viewer)).toBeFocused();
      expect(await width(field(viewer))).toBeGreaterThan(150);
      expect(await crossing(viewer)).toEqual([]);
    });
  }

  test('[表示/狭い表示幅のツールバー] 組み込み先が決めた検索欄の幅は、広げたときに使う', async ({ page }) => {
    const viewer = await open(page);
    await page.addStyleTag({ content: 'md-pages-viewer::part(search) { width: 170px; flex: none; }' });
    expect(await width(field(viewer))).toBeLessThan(40);
    await field(viewer).click();
    expect(await width(field(viewer))).toBeCloseTo(170, 0);
  });

  test('[表示/狭い表示幅のツールバー] 広い表示幅では、検索欄はいつも開いていて、外を押してもフォーカスの扱いはこれまでどおり', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    const viewer = await open(page);
    const before = await width(field(viewer));
    expect(before).toBeGreaterThan(150);
    await field(viewer).click();
    expect(await width(field(viewer))).toBeCloseTo(before, 0);
    await viewer.locator('.mpv-toc-toggle').evaluate((button) => button.click());
    await expect(field(viewer)).toBeFocused();
  });
});
