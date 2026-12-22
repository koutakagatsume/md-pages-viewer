// 仕様書 9章「組み込み」の「currentId で見出しを開く」「組み込み先を動かさない」の行のテスト（本書 5.1・5.5・5.6）。
// currentId に「ページの ID#見出しの ID」を渡すと、そのページの見出しを開く。高さを指定したビューアーでは、
// 見出しへ移っても本文の場所の中だけがスクロールし、組み込み先のページは動かない。

import { test, expect } from '@playwright/test';
import { BLANK, mount, content, currentSidebar, scrolledTop, urlState } from './helpers.mjs';

const LONG = Array.from({ length: 25 }, (_, i) => `段落${i + 1}`).join('\n\n');
const PAGES = [
  { id: 'start', parentId: null, title: 'はじめに', md: `# はじめに\n\n${LONG}` },
  { id: 'login', parentId: null, title: 'ログイン方法', md: `# ログイン方法\n\n${LONG}\n\n## 手順\n\n${LONG}\n\n## 決まり\n\n[手順へ](#手順)\n\n${LONG}` },
];
const heading = (viewer, text) => content(viewer).locator('h1, h2', { hasText: new RegExp(`^${text}$`) });
/** 見出しの上端の、本文の場所の上端からの位置（高さを指定したビューアー） */
const inColumn = (viewer, text) =>
  viewer.evaluate((el, text) => {
    const r = el.shadowRoot;
    const h = [...r.querySelectorAll('.mpv-content :is(h1, h2)')].find((x) => x.textContent.trim() === text);
    return Math.round(h.getBoundingClientRect().top - r.querySelector('.mpv-main').getBoundingClientRect().top);
  }, text);
const columnTop = (viewer) => viewer.evaluate((el) => el.shadowRoot.querySelector('.mpv-main').scrollTop);
/** 組み込み先のページを縦に長くする（ビューアーの上と下に余白を足す） */
const tallHost = (page) => page.addStyleTag({ content: 'md-pages-viewer { display: block; margin: 300px 0 2500px; }' });

test('[組み込み/currentIdで見出しを開く] 最初の表示で属性 current-id の見出しを開く。URL は書き換えない', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES }, attributes: { 'current-id': 'login#手順' }, style: 'height: 400px' });
  await expect(currentSidebar(viewer)).toHaveText('ログイン方法');
  await expect.poll(() => inColumn(viewer, '手順')).toBe(0);
  expect(await urlState(page)).toMatchObject({ param: null, hash: '' });
});

test('[組み込み/currentIdで見出しを開く] 表示した後に設定すると、ページを切り替えて（履歴あり）見出しへ、同じページなら見出しへ移る（履歴なし）。同じ値を設定し直すと、また移る', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES }, style: 'height: 400px' });
  await expect(heading(viewer, 'はじめに')).toBeVisible();
  const { length } = await urlState(page);
  const changes = await viewer.evaluateHandle((el) => {
    const list = [];
    el.addEventListener('mpv-pagechange', (e) => list.push(e.detail.id));
    return list;
  });
  const set = (value) => viewer.evaluate((el, value) => (el.currentId = value), value);

  await set('login#手順');
  await expect.poll(() => inColumn(viewer, '手順')).toBe(0);
  expect(await urlState(page)).toEqual({ param: 'login', hash: '手順', length: length + 1 });

  await set('login#決まり');
  await expect.poll(() => inColumn(viewer, '決まり')).toBe(0);
  expect(await urlState(page)).toEqual({ param: 'login', hash: '決まり', length: length + 1 });

  // 読み進めた後に、同じ値を設定し直す
  await viewer.evaluate((el) => (el.shadowRoot.querySelector('.mpv-main').scrollTop = 0));
  await set('login#決まり');
  await expect.poll(() => inColumn(viewer, '決まり')).toBe(0);

  // 見出しを付けない値では、表示中のページは動かない（これまでどおり）
  const before = await columnTop(viewer);
  await set('login');
  await page.waitForTimeout(100);
  expect(await columnTop(viewer)).toBe(before);

  // ない見出しは、ページの先頭
  await set('login#ない');
  await expect.poll(() => columnTop(viewer)).toBe(0);
  // 知らせるのは、ページが変わったときだけ
  expect(await changes.jsonValue()).toEqual(['login']);
});

test('[組み込み/currentIdで見出しを開く] URL の ?page= があるときは、最初の表示ではそちらを開く。% の形の見出しも開く。ページがなければ「ページが見つかりません」', async ({ page }) => {
  await page.goto(`${BLANK}?page=start`);
  const viewer = await mount(page, { options: { pages: PAGES, currentId: 'login#手順' }, style: 'height: 400px' });
  await expect(currentSidebar(viewer)).toHaveText('はじめに');
  expect(await columnTop(viewer)).toBe(0);
  await viewer.evaluate((el) => (el.currentId = `login#${encodeURIComponent('決まり')}`));
  await expect.poll(() => inColumn(viewer, '決まり')).toBe(0);
  await viewer.evaluate((el) => (el.currentId = 'none#手順'));
  await expect(viewer.locator('.mpv-body-status')).toContainText('ページが見つかりません');
});

test('[組み込み/currentIdで見出しを開く] 「#」を含む ID のページがあれば、そのページを開く。src のページでは本文が届いてから見出しへ移る。urlParam が false でも開く', async ({ page }) => {
  await page.goto(BLANK);
  await page.route('**/late.md', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({ contentType: 'text/markdown; charset=utf-8', body: `# 後から\n\n${LONG}\n\n## 届いた見出し\n\n${LONG}` });
  });
  const pages = [...PAGES, { id: 'login#手順', parentId: null, title: 'シャープのページ', md: '# シャープのページ' }, { id: 'late', parentId: null, title: '後から', src: '/late.md' }];
  const viewer = await mount(page, { options: { pages, currentId: 'login#手順', urlParam: false }, style: 'height: 400px' });
  await expect(heading(viewer, 'シャープのページ')).toBeVisible();
  await viewer.evaluate((el) => (el.currentId = 'late#届いた見出し'));
  await expect(heading(viewer, '後から')).toBeAttached();
  await expect.poll(() => inColumn(viewer, '届いた見出し')).toBe(0);
  expect(await urlState(page)).toMatchObject({ param: null, hash: '' });
});

test('[組み込み/currentIdで見出しを開く] pages と同時に変えると、新しい一覧でその見出しを開く（表示中と同じページでも）。表示中のページがなくなったときも', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES, currentId: 'login' }, style: 'height: 400px' });
  await expect(currentSidebar(viewer)).toHaveText('ログイン方法');
  await viewer.evaluate((el, pages) => { el.pages = pages; el.currentId = 'login#手順'; }, PAGES);
  await expect.poll(() => inColumn(viewer, '手順')).toBe(0);
  expect((await urlState(page)).hash).toBe('手順');

  await viewer.evaluate((el) => (el.shadowRoot.querySelector('.mpv-tree a[data-mpv-nav="start"]').click()));
  await expect(currentSidebar(viewer)).toHaveText('はじめに');
  await viewer.evaluate((el, pages) => (el.pages = pages), PAGES.slice(1));
  await expect.poll(() => inColumn(viewer, '手順')).toBe(0);
  expect(await urlState(page)).toMatchObject({ param: 'login', hash: '手順' });
});

test('[組み込み/組み込み先を動かさない] 高さを指定したビューアーでは、currentId・目次・本文のリンクで見出しへ移っても、組み込み先のページは動かない', async ({ page }) => {
  await page.goto(BLANK);
  await tallHost(page);
  const viewer = await mount(page, { options: { pages: PAGES, currentId: 'login' }, style: 'height: 400px' });
  await expect(currentSidebar(viewer)).toHaveText('ログイン方法');
  await page.evaluate(() => window.scrollTo(0, 120));
  const host = () => page.evaluate(() => window.scrollY);

  await viewer.evaluate((el) => (el.currentId = 'login#手順'));
  await expect.poll(() => inColumn(viewer, '手順')).toBe(0);
  expect(await host()).toBe(120);

  // 目次（なめらかに）
  await viewer.evaluate((el) => [...el.shadowRoot.querySelectorAll('.mpv-toc .mpv-toc-list a')].find((a) => a.textContent === '決まり').click());
  await expect.poll(() => inColumn(viewer, '決まり')).toBe(0);
  expect(await host()).toBe(120);

  // 本文のリンク
  await viewer.evaluate((el) => el.shadowRoot.querySelector('.mpv-content a[href]').click());
  await expect.poll(() => inColumn(viewer, '手順')).toBe(0);
  expect(await host()).toBe(120);
});

test('[組み込み/組み込み先を動かさない] 幅の広い表の中の ID へのリンクでは、表も横に動かす。高さを指定しないときは、これまでどおり組み込み先のページを動かす', async ({ page }) => {
  await page.goto(BLANK);
  await tallHost(page);
  const wide = `<table><tr>${Array.from({ length: 30 }, (_, i) => `<td${i === 25 ? ' id="far"' : ''}>とても長いマス${i}</td>`).join('')}</tr></table>`;
  const pages = [{ id: 'wide', parentId: null, title: '表', md: `# 表\n\n[右のマスへ](#far)\n\n${LONG}\n\n${wide}\n\n${LONG}\n\n## 後の見出し\n\n${LONG}` }];
  const viewer = await mount(page, { options: { pages }, style: 'height: 400px' });
  await viewer.evaluate((el) => el.shadowRoot.querySelector('.mpv-content a[href]').click());
  const cell = () =>
    viewer.evaluate((el) => {
      const r = el.shadowRoot;
      const at = r.querySelector('#far').getBoundingClientRect();
      const box = r.querySelector('.mpv-table-scroll').getBoundingClientRect();
      return { top: Math.round(at.top - r.querySelector('.mpv-main').getBoundingClientRect().top), inside: at.left >= box.left - 1 && at.right <= box.right + 1 };
    });
  await expect.poll(cell).toEqual({ top: 0, inside: true });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await viewer.evaluate((el) => { el.style.height = ''; el.currentId = 'wide#後の見出し'; });
  await expect.poll(async () => Math.abs(await scrolledTop(heading(viewer, '後の見出し')))).toBeLessThan(1);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
});
