// ページ一覧と目次の高さ：組み込み先の枠の中でスクロールする置き方でも、見えている範囲に収まり、
// 本文を動かさなくても、最後の項目までその中でスクロールできる（仕様書 6）。

import { test, expect } from '@playwright/test';
import { BLANK, content } from './helpers.mjs';

const long = (n) => Array.from({ length: n }, (_, i) => `段落 ${i}`).join('\n\n');
const pagesOf = (md) => [
  { id: 'a', parentId: null, title: 'A', order: 0, md },
  ...Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, parentId: null, title: `ページ${i}`, order: i + 1, md: `# ページ${i}` })),
];
const LONG = `# A\n\n${long(60)}`;

// 組み込み先の置き方。枠（#box）の上に 100px のヘッダー、枠の中のビューアーの上にも 60px の見出しがある
const HOSTS = {
  '枠の中でスクロール': { css: '#box{height:500px;overflow:auto}' },
  '枠の中でスクロールし、間に overflow: hidden の箱がある（列を手で動かす場合）': { css: '#box{height:500px;overflow:auto} #wrap{overflow:hidden}' },
  '画面全体でスクロール': { css: '' },
};

async function open(page, css, md = LONG) {
  await page.goto(BLANK);
  await page.addStyleTag({ content: `body{margin:0} #head{height:100px} #title{height:60px} ${css}` });
  await page.evaluate((pages) => {
    document.body.insertAdjacentHTML('beforeend', '<div id="head"></div><div id="box"><div id="title"></div><div id="wrap"></div></div>');
    const el = document.createElement('md-pages-viewer');
    el.pages = pages;
    document.getElementById('wrap').append(el);
  }, pagesOf(md));
  const viewer = page.locator('md-pages-viewer');
  await expect(content(viewer).locator('h1')).toHaveText('A');
  return viewer;
}

/** 本文を at（px。'end' なら最後）まで動かす */
const scrollTo = (page, at) =>
  page.evaluate(async (at) => {
    const box = document.getElementById('box');
    const scroller = getComputedStyle(box).overflowY === 'auto' ? box : document.scrollingElement;
    scroller.scrollTop = at === 'end' ? scroller.scrollHeight : at;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, at);

const measure = (viewer, column = '.mpv-sidebar') =>
  viewer.evaluate((el, column) => {
    const box = document.getElementById('box');
    const inner = getComputedStyle(box).overflowY === 'auto';
    const s = el.shadowRoot.querySelector(column);
    const r = s.getBoundingClientRect();
    const last = [...s.querySelectorAll('a')].at(-1).getBoundingClientRect();
    const viewBottom = inner ? box.getBoundingClientRect().top + box.clientHeight : innerHeight;
    return {
      left: r.left,
      top: r.top,
      bottom: r.bottom,
      bar: el.shadowRoot.querySelector('.mpv-toolbar').getBoundingClientRect().bottom,
      viewBottom,
      body: inner ? box.scrollTop : scrollY,
      list: s.scrollTop,
      lastSeen: last.bottom <= Math.min(r.bottom, viewBottom) + 1,
    };
  }, column);

test.describe('狭い表示幅', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true });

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

  for (const [name, { css }] of Object.entries(HOSTS)) {
    test(`[表示/一覧の高さ] ${name}：開いた一覧は、本文のどこで開いてもツールバーの下から見えている範囲の下端までに収まり、なぞると一覧だけが最後の項目まで動く`, async ({ page }) => {
      const viewer = await open(page, css);
      const toggle = viewer.locator('.mpv-sidebar-toggle');
      for (const at of [0, 30, 700, 'end']) {
        await scrollTo(page, at);
        await toggle.click();
        // 滑り終わる（左端が揃う）まで待つ：途中は、指の下にまだ一覧がない
        await expect.poll(async () => { const m = await measure(viewer); return [m.left, Math.abs(m.top - m.bar) < 1.5]; }, `${at}`).toEqual([0, true]);
        const opened = await measure(viewer);
        expect(opened.bottom, `${at}`).toBeLessThanOrEqual(opened.viewBottom + 1);
        expect(opened.bottom - opened.top, `${at}`).toBeGreaterThan(200);
        expect(opened.lastSeen).toBe(false);
        // 最後の項目が見えるまでなぞる。そのあとも続けてなぞる
        await expect(async () => {
          await swipe(page, 100, opened.bottom - 20, 180);
          expect((await measure(viewer)).lastSeen).toBe(true);
        }).toPass({ timeout: 10_000, intervals: [50] });
        await swipe(page, 100, opened.bottom - 20, 180);
        await page.waitForTimeout(150);
        expect((await measure(viewer)).body, `${at}`).toBe(opened.body);
        await toggle.click();
        await expect(viewer.locator('.mpv-sidebar')).toBeHidden();
        await viewer.evaluate((el) => (el.shadowRoot.querySelector('.mpv-sidebar').scrollTop = 0));
      }
    });
  }

  test('[表示/一覧の高さ] 一覧を開いたまま本文を動かしても、画面の高さが変わっても、見えている範囲に合わせ続ける', async ({ page }) => {
    const viewer = await open(page, HOSTS['枠の中でスクロール'].css.replace('500px', 'calc(100vh - 100px)'));
    await viewer.locator('.mpv-sidebar-toggle').click();
    const fits = async () => { const m = await measure(viewer); return [Math.abs(m.top - m.bar) < 1.5, Math.abs(m.bottom - m.viewBottom) < 1.5]; };
    await expect.poll(fits).toEqual([true, true]);
    await scrollTo(page, 40);
    await expect.poll(fits).toEqual([true, true]);
    await scrollTo(page, 500);
    await expect.poll(fits).toEqual([true, true]);
    for (const height of [560, 780]) {
      await page.setViewportSize({ width: 390, height });
      await expect.poll(fits, `${height}`).toEqual([true, true]);
    }
  });

  test('[表示/一覧の高さ] 本文が一覧より短いページでも、一覧は本文の長さで切れず、見えている範囲の下端まで出る', async ({ page }) => {
    const viewer = await open(page, HOSTS['枠の中でスクロール'].css, '# A\n\n短い本文');
    await viewer.locator('.mpv-sidebar-toggle').click();
    await expect.poll(async () => { const m = await measure(viewer); return Math.abs(m.bottom - m.viewBottom); }).toBeLessThan(1.5);
  });
});

test.describe('広い表示幅', () => {
  for (const [name, { css }] of Object.entries(HOSTS)) {
    test(`[表示/一覧の高さ] ${name}：サイドバーと目次は見えている範囲の下端を越えず、本文を動かさずに最後の項目までスクロールできる`, async ({ page }) => {
      const headings = Array.from({ length: 40 }, (_, i) => `## 見出し${i}\n\n${long(3)}`).join('\n\n');
      const viewer = await open(page, css, `# A\n\n${headings}`);
      await scrollTo(page, 1500);
      for (const column of ['.mpv-sidebar', '.mpv-toc']) {
        await expect.poll(async () => { const m = await measure(viewer, column); return [Math.abs(m.top - m.bar) < 1.5, m.bottom <= m.viewBottom + 1]; }, column).toEqual([true, true]);
        await viewer.evaluate((el, column) => (el.shadowRoot.querySelector(column).scrollTop = 1e6), column);
        expect(await measure(viewer, column), column).toMatchObject({ lastSeen: true, body: 1500 });
      }
    });
  }

  test('[表示/一覧の高さ] 高さの上限だけがある枠（ダイアログなど）に短い本文を置いても、一覧は枠に収まり、大きさが揺れ続けない。画面が高くなれば一覧も伸びる', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 700 });
    const viewer = await open(page, '#box{max-height:60vh;overflow:auto}', '# A\n\n短い本文');
    const column = () => viewer.evaluate((el) => {
      const box = document.getElementById('box');
      const bar = el.shadowRoot.querySelector('.mpv-toolbar').offsetHeight;
      return { list: el.shadowRoot.querySelector('.mpv-sidebar').offsetHeight + bar, box: box.clientHeight, limit: Math.round(innerHeight * 0.6) };
    });
    await expect.poll(async () => { const c = await column(); return Math.abs(c.list - c.limit); }).toBeLessThan(1.5);
    // 数えるのは、要素が高さの指定を書き換えた回数
    const changes = await viewer.evaluate(async (el) => {
      let count = 0;
      const observer = new MutationObserver((list) => (count += list.length));
      observer.observe(el.shadowRoot.querySelector('.mpv'), { attributes: true, attributeFilter: ['style'] });
      await new Promise((resolve) => setTimeout(resolve, 400));
      observer.disconnect();
      return count;
    });
    expect(changes).toBe(0);
    await page.setViewportSize({ width: 1100, height: 900 });
    await expect.poll(async () => { const c = await column(); return Math.abs(c.list - c.limit); }).toBeLessThan(1.5);
  });

  test('[表示/一覧の高さ] 枠の外へ移すと、画面の高さに戻る', async ({ page }) => {
    const viewer = await open(page, '#box{height:300px;overflow:auto}');
    const height = () => viewer.evaluate((el) => { const s = el.shadowRoot; return s.querySelector('.mpv-sidebar').offsetHeight + s.querySelector('.mpv-toolbar').offsetHeight; });
    await expect.poll(height).toBe(300);
    await page.evaluate(() => document.body.append(document.querySelector('md-pages-viewer')));
    await expect.poll(height).toBe(await page.evaluate(() => innerHeight));
  });
});
