// 本文の上に重ねて出す部品（検索の結果・ページ一覧・コピーの知らせ）が、狭い画面や低い画面でも
// 切れずに見えて、最後までスクロールできる（仕様書 5.4・6）。

import { test, expect } from '@playwright/test';
import { content } from './helpers.mjs';

// blank.html と違い、スマートフォンの幅で表示する指定（viewport）がある
const PHONE_PAGE = '/test/fixtures/phone-page.html';

const long = (n) => Array.from({ length: n }, (_, i) => `段落 ${i}`).join('\n\n');
const PAGES = [
  { id: 'a', parentId: null, title: 'A', order: 0, md: `# A\n\n${Array.from({ length: 12 }, (_, i) => `## 見出し${i}\n\n${long(4)}`).join('\n\n')}` },
  ...Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, parentId: null, title: `とても長い名前のページ その${i}`, order: i + 1, md: `# ページ${i}\n\n## 段落の節\n\n段落` })),
];

/** #head（60px）、#box > ビューアー、#foot の順に置く */
async function open(page, css = '', pages = PAGES) {
  await page.route(`**${PHONE_PAGE}`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><script src="/dist/md-pages-viewer.js"></script><body></body></html>',
    }),
  );
  await page.goto(PHONE_PAGE);
  await page.addStyleTag({ content: `body{margin:0} #head{height:60px} ${css}` });
  await page.evaluate((pages) => {
    document.body.insertAdjacentHTML('beforeend', '<div id="head"></div><div id="box"></div><div id="foot"></div>');
    const el = document.createElement('md-pages-viewer');
    el.pages = pages;
    document.getElementById('box').append(el);
  }, pages);
  const viewer = page.locator('md-pages-viewer');
  await expect(content(viewer).locator('h1')).toHaveText('A');
  return viewer;
}

async function search(viewer, words = '段落') {
  await viewer.locator('.mpv-search').fill(words);
  await expect(viewer.locator('.mpv-search-result').first()).toBeVisible();
}

const rect = (locator) => locator.evaluate((el) => { const { left, right, top, bottom, width, height } = el.getBoundingClientRect(); return { left, right, top, bottom, width, height }; });

/** 指で上へなぞる */
async function swipe(page, x, y, distance) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - (distance * i) / 8 }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test.describe('スマートフォン', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true });

  for (const width of [320, 390]) {
    test(`[表示/検索の結果] 幅${width}pxの画面で、検索の結果の左右が画面の外に出ない`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      const viewer = await open(page);
      await search(viewer);
      const results = await rect(viewer.locator('.mpv-search-results'));
      expect(results.left).toBeGreaterThanOrEqual(0);
      expect(results.right).toBeLessThanOrEqual(width);
      // 幅は、画面から左右の余白を引いた分まで使う
      expect(results.width).toBeGreaterThan(width - 40);
    });
  }

  test('[表示/検索の結果] 最後の結果までなぞれて、その先をなぞっても後ろの本文は動かない', async ({ page }) => {
    const viewer = await open(page);
    await page.evaluate(() => scrollTo(0, 300));
    await search(viewer);
    const results = viewer.locator('.mpv-search-results');
    const at = await rect(results);
    const left = () => results.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
    await expect(async () => {
      await swipe(page, 100, at.bottom - 30, 250);
      expect(await left()).toBeLessThan(2);
    }).toPass({ timeout: 20_000, intervals: [50] });
    await swipe(page, 100, at.bottom - 30, 250);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBe(300);
  });

  test('[表示/検索の結果] 画面のキーボードが出ると、その上に収まる高さになり、閉じると元に戻る', async ({ page }) => {
    const viewer = await open(page);
    await search(viewer);
    const results = viewer.locator('.mpv-search-results');
    const before = await rect(results);
    // キーボードは window.innerHeight を変えず、visualViewport だけを低くする
    const keyboard = (height) =>
      page.evaluate((height) => {
        Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => innerHeight - height });
        visualViewport.dispatchEvent(new Event('resize'));
      }, height);
    await keyboard(336);
    const during = await rect(results);
    expect(during.bottom).toBeLessThanOrEqual(700 - 336);
    expect(during.height).toBeGreaterThan(150);
    await keyboard(0);
    expect((await rect(results)).height).toBeCloseTo(before.height, 0);
  });

  test('[表示/検索の結果] 検索欄の文字は16px以上（iPhone の Safari が画面を拡大しない）で、高さは隣のボタンと同じ', async ({ page }) => {
    const viewer = await open(page);
    const field = viewer.locator('.mpv-search');
    expect(await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
    expect((await rect(field)).height).toBeCloseTo((await rect(viewer.locator('.mpv-sidebar-toggle'))).height, 0);
  });

  test('[表示/一覧の高さ] 高さを指定した要素でも、一覧の端の先をなぞって組み込み先のページが動かない', async ({ page }) => {
    const viewer = await open(page, 'md-pages-viewer{height:400px} body{padding-bottom:1500px}');
    await viewer.locator('.mpv-sidebar-toggle').click();
    const sidebar = viewer.locator('.mpv-sidebar');
    await expect.poll(async () => (await rect(sidebar)).left).toBe(0);
    await expect(async () => {
      await swipe(page, 100, 420, 250);
      expect(await sidebar.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(2);
    }).toPass({ timeout: 20_000, intervals: [50] });
    await swipe(page, 100, 420, 250);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('[表示/一覧の高さ] 下に組み込み先の長いフッターがあっても、開いた一覧の上がツールバーの裏に隠れない', async ({ page }) => {
    const viewer = await open(page, '#foot{height:450px}');
    await page.evaluate(() => scrollTo(0, 1e6));
    await viewer.locator('.mpv-sidebar-toggle').click();
    await expect.poll(async () => (await rect(viewer.locator('.mpv-sidebar'))).top - (await rect(viewer.locator('.mpv-toolbar'))).bottom).toBeGreaterThan(-1.5);
    expect((await rect(viewer.locator('.mpv-sidebar'))).height).toBeGreaterThan(100);
  });

  test('[表示/見出しのリンク] コピーの知らせが、左右に場所のない狭い本文でも切れない', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const viewer = await open(page, '#box{padding:0 16px}');
    const links = viewer.locator('.mpv-heading-link');
    const main = await rect(viewer.locator('.mpv-main'));
    for (const index of [0, 1, 11]) {
      await links.nth(index).click();
      const tip = await rect(links.nth(index).locator('.mpv-heading-link-tip'));
      expect(tip.left, `${index}`).toBeGreaterThanOrEqual(main.left - 0.5);
      expect(tip.right, `${index}`).toBeLessThanOrEqual(main.right + 0.5);
    }
  });
});

test.describe('パソコン', () => {
  test('[表示/検索の結果] 画面の右のパネル（幅480px）に置いても、左が切れない。検索欄の文字の大きさはこれまでどおり', async ({ page }) => {
    const viewer = await open(page, '#box{position:fixed;top:60px;right:0;bottom:0;width:480px;overflow:hidden;display:flex} md-pages-viewer{flex:1;min-width:0}');
    await search(viewer);
    const panel = await rect(page.locator('#box'));
    const results = await rect(viewer.locator('.mpv-search-results'));
    expect(results.left).toBeGreaterThanOrEqual(panel.left);
    expect(results.right).toBeLessThanOrEqual(panel.right);
    expect(await viewer.locator('.mpv-search').evaluate((el) => getComputedStyle(el).fontSize)).toBe('14px');
  });

  test('[表示/検索の結果] 広い表示幅では、結果の右端が検索欄の右端に揃う', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const viewer = await open(page);
    await search(viewer);
    expect((await rect(viewer.locator('.mpv-search-results'))).right).toBeCloseTo((await rect(viewer.locator('.mpv-search-box'))).right, 0);
  });

  for (const [name, css] of Object.entries({
    画面全体でスクロール: '',
    枠の中でスクロール: '#box{height:300px;overflow:auto}',
    高さを切る箱の中: '#box{height:300px;overflow:hidden} md-pages-viewer{height:300px}',
  })) {
    test(`[表示/検索の結果] 低い画面（${name}）で、結果の下端が見えている範囲に収まり、矢印キーで最後の結果まで見える`, async ({ page }) => {
      await page.setViewportSize({ width: 844, height: 390 });
      const viewer = await open(page, css);
      await search(viewer);
      const bottom = Math.min(390, css ? (await rect(page.locator('#box'))).bottom : 390);
      const results = await rect(viewer.locator('.mpv-search-results'));
      expect(results.bottom).toBeLessThanOrEqual(bottom);
      expect(results.height).toBeGreaterThan(100);
      await viewer.locator('.mpv-search').press('ArrowUp');
      const last = viewer.locator('.mpv-search-result').last();
      await expect(last).toHaveAttribute('aria-selected', 'true');
      expect((await rect(last)).bottom).toBeLessThanOrEqual(bottom);
      // 画面が高くなれば、元の高さまで伸びる
      if (!css) {
        await page.setViewportSize({ width: 844, height: 800 });
        await expect.poll(async () => (await rect(viewer.locator('.mpv-search-results'))).height).toBeCloseTo(352, 0);
      }
    });
  }
});
