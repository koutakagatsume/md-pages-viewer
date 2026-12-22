// 仕様書 9章「表示」の「ひらがな・カタカナと、別の呼び方の検索」の行のテスト（本書 4・5.4）。
// 検索では、ひらがなとカタカナを同じ文字として比べる。
// ページのデータの keywords（別の呼び方）でも見つかり、その呼び方を結果に出す。

import { test, expect } from '@playwright/test';
import { BLANK, mount, content } from './helpers.mjs';

const PAGES = [
  { id: 'home', parentId: null, title: 'はじめに', md: '# はじめに\n\n使い方をまとめています。' },
  { id: 'login', parentId: null, title: 'ログイン方法', keywords: ['サインイン', 'ログオン'], description: '画面の開き方', md: '# ログイン方法\n\nパスワードを入力します。' },
  { id: 'group', parentId: null, title: 'グループの設定', md: '# グループの設定\n\n## めもを残す\n\nヴァイオリン教室のページ' },
];
const field = (viewer) => viewer.locator('.mpv-search');
const results = (viewer) =>
  viewer.locator('[part~="search-result"]').evaluateAll((list) => list.map((el) => [el.dataset.mpvNav, [...el.querySelectorAll('mark')].map((mark) => mark.textContent).join('|')]));

test('[表示/ひらがな・カタカナと、別の呼び方の検索] ひらがなでカタカナの語を、カタカナでひらがなの語を見つけ、印は書かれたままの文字に付く', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES, urlParam: false } });
  await expect(content(viewer).locator('h1')).toHaveText('はじめに');
  for (const [word, found] of [
    ['ぐるーぷ', [['group', 'グループ'], ['group', 'グループ']]],
    ['ぱすわーど', [['login', 'パスワード']]],
    ['メモ', [['group', 'めも']]],
    ['ゔぁいおりん', [['group', 'ヴァイオリン']]],
    ['ｸﾞﾙｰﾌﾟ', [['group', 'グループ'], ['group', 'グループ']]],
  ]) {
    await field(viewer).fill(word);
    await expect.poll(async () => (await results(viewer)).map(([id]) => id), { message: word }).toEqual(expect.arrayContaining([found[0][0]]));
    for (const [id, marked] of await results(viewer)) expect([id, marked], word).toEqual(found[0]);
  }
  // 開いたページの本文の印も同じ
  await field(viewer).fill('ぱすわーど');
  await expect.poll(async () => (await results(viewer)).length).toBe(1);
  await viewer.locator('[part~="search-result"]').click();
  await expect(content(viewer).locator('h1')).toHaveText('ログイン方法');
  await expect(content(viewer).locator('mark')).toHaveText(['パスワード']);
});

test('[表示/ひらがな・カタカナと、別の呼び方の検索] keywords の語でページが見つかり、結果に出すのは一致した呼び方だけ。題名だけで一致するときは出さない', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: PAGES, urlParam: false } });
  await expect(content(viewer).locator('h1')).toHaveText('はじめに');
  const texts = () => viewer.locator('[part~="search-result"]').evaluateAll((list) => list.map((el) => [...el.children].map((child) => child.textContent.trim())));

  await field(viewer).fill('サインイン');
  await expect.poll(texts).toEqual([['ログイン方法', 'サインイン']]);
  expect(await results(viewer)).toEqual([['login', 'サインイン']]);
  await field(viewer).fill('さいんいん');
  await expect.poll(texts).toEqual([['ログイン方法', 'サインイン']]);
  // 題名の語と、別の呼び方の語を合わせても見つかる
  await field(viewer).fill('方法 ろぐおん');
  await expect.poll(texts).toEqual([['ログイン方法', 'ログオン']]);
  // 説明文で一致したときは、これまでどおり説明文を出す
  await field(viewer).fill('開き方');
  await expect.poll(texts).toEqual([['ログイン方法', '画面の開き方']]);
  // 題名だけで一致するとき
  await field(viewer).fill('ログイン');
  await expect.poll(async () => (await texts())[0]).toEqual(['ログイン方法']);
  // keywords は、本文・サイドバー・目次には出ない
  await field(viewer).fill('');
  expect(await viewer.evaluate((el) => el.shadowRoot.textContent.includes('サインイン'))).toBe(false);
});
