// 仕様書 9章「表示」の「ファイル先頭の設定」の行のテスト（本書 5.4）。
// ほかの道具のための設定（--- で囲んだ「名前: 値」）が Markdown の先頭にあるとき、本文・目次・検索に出さない。
// 設定の形でないもの（区切り線で始まる文書など）は、これまでどおり表示する。

import { test, expect } from '@playwright/test';
import { BLANK, mount, content } from './helpers.mjs';

const REST = '# 題名\n\n本文の文';
const shown = (viewer) => content(viewer).evaluate((el) => [...el.children].filter((child) => !child.matches('nav')).map((child) => `${child.localName}:${child.textContent.trim()}`));
const show = async (page, viewer, md) => {
  await viewer.evaluate((el, md) => (el.pages = [{ id: 'p', parentId: null, title: 'P', md }]), md);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
};

test('[表示/ファイル先頭の設定] 先頭の設定は本文に出さない（コメント・空の行・字下げ・箇条書き・「...」での終わり・CR LF・BOM でも同じ）', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: [], urlParam: false } });
  for (const head of [
    '---\ntitle: 題名\norder: 2\n---\n',
    '---\ntitle: 題名\n\n# コメント\ntags:\n  - a\n  - b\nlist:\n- c\ntext: |\n  2行の\n  文\n"quoted-key": 1\n---\n',
    '---\ntitle: 題名\n...\n',
    '\ufeff---  \ntitle: 題名\n---  \n',
    '---\ntitle:\n---\n',
  ]) {
    for (const md of [`${head}\n${REST}`, `${head}\n${REST}`.replace(/\n/g, '\r\n')]) {
      await show(page, viewer, md);
      expect(await shown(viewer), JSON.stringify(md)).toEqual(['h1:題名', 'p:本文の文']);
    }
  }
});

test('[表示/ファイル先頭の設定] 設定の形でないものは、そのまま表示する', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { pages: [], urlParam: false } });
  for (const [md, first] of [
    [`---\n\n店舗の決まり\n\n---\n\n${REST}`, 'hr:'], // 区切り線で始まる文書
    [`---\nNote: 読んでください\nふつうの文\n---\n\n${REST}`, 'hr:'],
    [`---\n題名: 値\n---\n\n${REST}`, 'hr:'], // 名前が英数字でない
    [`---\ntitle: 閉じていない\n\n${REST}`, 'hr:'],
    [`---\n---\n\n${REST}`, 'hr:'], // 中身がない
    [`---\nhttp://example.com\n---\n\n${REST}`, 'hr:'],
    [`\n---\ntitle: 1行目でない\n---\n\n${REST}`, 'hr:'],
    [`前の文\n\n---\ntitle: 途中\n---\n\n${REST}`, 'p:前の文'],
  ]) {
    await show(page, viewer, md);
    const list = await shown(viewer);
    expect(list[0], JSON.stringify(md)).toBe(first);
    expect(list.length, JSON.stringify(md)).toBeGreaterThan(2);
  }
});

test('[表示/ファイル先頭の設定] 隠した設定は、目次・検索に出ず、sourceLines の行の番号はファイルのまま', async ({ page }) => {
  await page.goto(BLANK);
  const md = `---\ntitle: ひみつの設定\n---\n\n${REST}\n\n## 節\n\n節の文`;
  const viewer = await mount(page, { options: { pages: [{ id: 'p', parentId: null, title: 'P', md }], urlParam: false, sourceLines: true } });
  await expect(content(viewer).locator('h1')).toHaveText('題名');
  expect(await content(viewer).evaluate((el) => [...el.querySelectorAll('[data-mpv-lines]')].map((child) => `${child.localName}:${child.dataset.mpvLines}`))).toEqual(['h1:5-5', 'p:7-7', 'h2:9-9', 'p:11-11']);
  await viewer.locator('.mpv-search').fill('ひみつ');
  await expect(viewer.locator('[part~="search-empty"]')).toContainText('ひみつ');
  await expect(viewer.locator('[part~="search-result"]')).toHaveCount(0);
});
