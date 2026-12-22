// 仕様書 9章「表示」の「半角カナの検索」の行のテスト（本書 5.4）。
// 半角カナの濁点・半濁点（ｸﾞ・ﾌﾟ）は1文字に数えるが、全角では前の文字と合わせて1文字（グ・プ）になる。
// macOS のファイル名などの、濁点が別の文字になっている書き方（NFD）も同じ。どちらでも同じ語として見つける。

import { test, expect } from '@playwright/test';
import { BLANK, mount, content } from './helpers.mjs';

const PAGES = [
  { id: 'full', parentId: null, title: '全角のページ', md: '# 全角のページ\n\nグループとパスワードとアカウント' },
  { id: 'half', parentId: null, title: '半角のページ', md: '# 半角のページ\n\n前ｸﾞﾙｰﾌﾟ後' },
  { id: 'nfd', parentId: null, title: 'グループの名前'.normalize('NFD'), md: '# 分かれた濁点\n\n本文' },
  { id: 'odd', parentId: null, title: 'ほか', md: '# ほか\n\n前ｱﾞ後と㍻の年' },
];
const field = (viewer) => viewer.locator('.mpv-search');
const results = (viewer) => viewer.locator('[part~="search-result"]').evaluateAll((list) => [...new Set(list.map((el) => el.dataset.mpvNav))]);
const marksIn = (viewer, selector) => viewer.locator(`${selector} mark`).allTextContents();

test('[表示/半角カナの検索] 濁点・半濁点の付いた半角カナと、濁点が別の文字の書き方を、全角と同じ語として見つける', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES, urlParam: false } });
  await expect(content(viewer).locator('h1')).toHaveText('全角のページ');
  for (const word of ['グループ', 'ｸﾞﾙｰﾌﾟ', 'グループ'.normalize('NFD')]) {
    await field(viewer).fill(word);
    await expect.poll(() => results(viewer), { message: word }).toEqual(['nfd', 'full', 'half']);
  }
  await field(viewer).fill('ﾊﾟｽﾜｰﾄﾞ');
  await expect.poll(() => results(viewer)).toEqual(['full']);
  await field(viewer).fill('ｱｶｳﾝﾄ');
  await expect.poll(() => results(viewer)).toEqual(['full']);
});

test('[表示/半角カナの検索] 印は、書かれたままの文字の全体に付く（濁点だけが外れたり、空の印になったりしない）', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES, urlParam: false } });
  await expect(content(viewer).locator('h1')).toHaveText('全角のページ');
  await field(viewer).fill('グループ');
  await expect.poll(() => results(viewer)).toEqual(['nfd', 'full', 'half']);
  await viewer.locator('[part~="search-result"][data-mpv-nav="half"]').click();
  await expect(content(viewer).locator('h1')).toHaveText('半角のページ');
  expect(await marksIn(viewer, '.mpv-content')).toEqual(['ｸﾞﾙｰﾌﾟ']);

  // 全角で1文字にならない「ｱﾞ」や、そろえると2文字になる「㍻」でも、文字の全体に付く
  for (const [word, marked] of [['ア', 'ｱﾞ'], ['平', '㍻'], ['成の', '㍻の']]) {
    await field(viewer).fill(word);
    await expect.poll(() => results(viewer), { message: word }).toContain('odd');
    expect(await marksIn(viewer, '[part~="search-result"][data-mpv-nav="odd"]'), word).toEqual([marked]);
  }
});
