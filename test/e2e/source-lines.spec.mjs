// 仕様書 9章「表示」の「元の行の番号」の行のテスト（本書 5.4・5.6・5.7）。
// sourceLines を指定すると、本文の一番上の塊の要素に、Markdown の何行目から何行目に書いたかを
// data-mpv-lines="開始-終了" で付ける。図・注意の囲みは、置き換えた枠に付ける。
// 本文の HTML に書いた data-mpv-lines は使わない。指定しないときと "false" では付けない。

import { test, expect } from '@playwright/test';
import { BLANK, mount, content } from './helpers.mjs';

const MERMAID = '/test/fixtures/mermaid/fake-mermaid.mjs';
const DRAWIO = '/test/fixtures/drawio/fake-viewer.js';
const FILE =
  '<mxfile><diagram name="図"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" value="受付" style="rounded=1;html=1;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>';

// 行の番号は、左の数（1から）
const LINES = [
  /*  1 */ '# 見出し',
  /*  2 */ '',
  /*  3 */ '段落の1行目',
  /*  4 */ '段落の2行目',
  /*  5 */ '',
  /*  6 */ '- 項目1',
  /*  7 */ '  - 入れ子',
  /*  8 */ '- 項目2',
  /*  9 */ '',
  /* 10 */ '| 列1 | 列2 |',
  /* 11 */ '| --- | --- |',
  /* 12 */ '| a | b |',
  /* 13 */ '',
  /* 14 */ '> 引用',
  /* 15 */ '',
  /* 16 */ '> [!NOTE]',
  /* 17 */ '> 補足の文',
  /* 18 */ '',
  /* 19 */ '```js',
  /* 20 */ 'const a = 1;',
  /* 21 */ '```',
  /* 22 */ '',
  /* 23 */ '```mermaid',
  /* 24 */ 'flowchart LR',
  /* 25 */ '  A --> B',
  /* 26 */ '```',
  /* 27 */ '',
  /* 28 */ '```drawio',
  /* 29 */ FILE,
  /* 30 */ '```',
  /* 31 */ '',
  /* 32 */ '---',
  /* 33 */ '',
  /* 34 */ '<details>',
  /* 35 */ '<summary>開く</summary>',
  /* 36 */ '',
  /* 37 */ '中の文',
  /* 38 */ '',
  /* 39 */ '</details>',
  /* 40 */ '',
  /* 41 */ '下線の見出し',
  /* 42 */ '----------',
];

// 本文の HTML に書いた偽の番号
const FORGED = ['<p data-mpv-lines="99-99">偽の番号</p>', '', '<div>', '<span data-mpv-lines="1-1">中</span>', '</div>', '', '文 <span data-mpv-lines="1-1">中</span>'].join('\n');

const page_ = (md) => [{ id: 'doc', parentId: null, title: '文書', md }];
const OPTIONS = { urlParam: false, mermaidSrc: MERMAID, drawioSrc: DRAWIO };

/** 本文の中の、番号の付いた要素：「要素の名前.最初のクラス 番号」 */
const marked = (viewer) =>
  content(viewer).evaluate((root) =>
    [...root.querySelectorAll('[data-mpv-lines]')].map((el) => `${el.localName}${el.classList.length ? `.${el.classList[0]}` : ''} ${el.getAttribute('data-mpv-lines')}`),
  );

const EXPECTED = [
  'h1 1-1',
  'p 3-4',
  'ul 6-8',
  'table 10-12',
  'blockquote 14-14',
  'div.mpv-callout 16-17',
  'pre 19-21',
  'div.mpv-diagram 23-26',
  'div.mpv-diagram 28-30',
  'hr 32-32',
  'details 34-35',
  'p 37-37',
  'h2 41-42',
];

test('[表示/元の行の番号] sourceLines を指定すると、本文の一番上の塊に、書いた行の番号を付ける（入れ子の中の要素には付けない）。図と注意の囲みは、置き換えた枠に付ける', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { ...OPTIONS, pages: page_(LINES.join('\n')), sourceLines: true } });
  await expect(content(viewer).locator('h1')).toHaveText('見出し');
  await expect(content(viewer).locator('.mpv-diagram:not(.mpv-drawio) svg')).toHaveCount(1);
  await expect(content(viewer).locator('.mpv-drawio svg').first()).toBeVisible();
  expect(await marked(viewer)).toEqual(EXPECTED);
  // 入れ子の中（項目・引用の中の文・囲みの中の文・表の行）には付けない
  await expect(content(viewer).locator('li[data-mpv-lines], tr[data-mpv-lines], blockquote p[data-mpv-lines], .mpv-callout p[data-mpv-lines]')).toHaveCount(0);
});

test('[表示/元の行の番号] 改行が CR LF・CR の Markdown でも、同じ行の番号になる', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { ...OPTIONS, pages: page_(LINES.join('\r\n')), sourceLines: true } });
  await expect(content(viewer).locator('.mpv-diagram:not(.mpv-drawio) svg')).toHaveCount(1);
  expect(await marked(viewer)).toEqual(EXPECTED);
  await viewer.evaluate((el, md) => (el.pages = [{ id: 'doc', parentId: null, title: '文書', md }]), LINES.join('\r'));
  await expect(content(viewer).locator('.mpv-diagram:not(.mpv-drawio) svg')).toHaveCount(1);
  expect(await marked(viewer)).toEqual(EXPECTED);
});

test('[表示/元の行の番号] 本文の HTML に書いた data-mpv-lines は使わない（その塊の本当の行の番号にし、中の要素からは取り除く）', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { ...OPTIONS, pages: page_(FORGED), sourceLines: true } });
  await expect(content(viewer).locator('p').first()).toHaveText('偽の番号');
  expect(await marked(viewer)).toEqual(['p 1-1', 'div 3-5', 'p 7-7']);
  await expect(content(viewer).locator('span[data-mpv-lines]')).toHaveCount(0);
});

test('[表示/元の行の番号] 指定しないとき・属性が "false" のときは付けない（本文の HTML に書いたものも取り除く）。属性の値なし・後からのプロパティの変更で、描画し直して付け外しする', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: { ...OPTIONS, pages: page_(`${LINES.join('\n')}\n\n${FORGED}`) } });
  await expect(content(viewer).locator('h1')).toHaveText('見出し');
  await expect(content(viewer).locator('[data-mpv-lines]')).toHaveCount(0);

  await viewer.evaluate((el) => el.setAttribute('source-lines', 'false'));
  await expect(content(viewer).locator('h1')).toHaveText('見出し');
  await expect(content(viewer).locator('[data-mpv-lines]')).toHaveCount(0);

  await viewer.evaluate((el) => el.setAttribute('source-lines', ''));
  await expect(content(viewer).locator('h1[data-mpv-lines="1-1"]')).toHaveCount(1);
  await expect(content(viewer).locator('span[data-mpv-lines]')).toHaveCount(0);

  await viewer.evaluate((el) => el.removeAttribute('source-lines'));
  await expect(content(viewer).locator('[data-mpv-lines]')).toHaveCount(0);

  await viewer.evaluate((el) => (el.sourceLines = true));
  await expect(content(viewer).locator('h1[data-mpv-lines="1-1"]')).toHaveCount(1);
  await viewer.evaluate((el) => (el.sourceLines = false));
  await expect(content(viewer).locator('[data-mpv-lines]')).toHaveCount(0);
});

test('[表示/元の行の番号] new MdPagesViewer のオプションでも指定できる', async ({ page }) => {
  await page.goto(BLANK);
  await page.evaluate(
    ({ md, options }) => {
      const host = document.createElement('div');
      host.id = 'host';
      document.body.append(host);
      window.viewer = new window.MdPagesViewer('#host', { ...options, pages: [{ id: 'doc', parentId: null, title: '文書', md }], sourceLines: true });
    },
    { md: '# 見出し\n\n本文', options: OPTIONS },
  );
  const viewer = page.locator('md-pages-viewer');
  await expect(content(viewer).locator('h1[data-mpv-lines="1-1"]')).toHaveCount(1);
  await expect(content(viewer).locator('p[data-mpv-lines="3-3"]')).toHaveCount(1);
});
