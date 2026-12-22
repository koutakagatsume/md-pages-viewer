// 仕様書 9章「表示」の「脚注」の行のテスト（本書 5.4・5.7・5.8）。
// [^名前] を番号のリンクに、[^名前]: の注を本文の最後の一覧にする（書き方は GitHub と同じ）。
// 番号で注へ、↩ で元の場所へ移り、移った先を少しの間だけ目立たせる。印刷・まとめて PDF・検索・目次でも崩れない。

import { test, expect } from '@playwright/test';
import { BLANK, mount, content, toc } from './helpers.mjs';

const one = (md, more = {}) => ({ pages: [{ id: 'p', parentId: null, title: 'P', md }], urlParam: false, ...more });
const refs = (viewer) => content(viewer).locator('[part~="footnote-ref"]');
const backs = (viewer) => content(viewer).locator('[part~="footnote-back"]');
const list = (viewer) => content(viewer).locator('[part~="footnotes"]');
const notes = (viewer) => list(viewer).locator('ol > li').evaluateAll((items) => items.map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
const focused = (viewer) => viewer.evaluate((el) => el.shadowRoot.activeElement?.closest('li')?.id || el.shadowRoot.activeElement?.id || null);

const LONG = ['# 予約', '', '最初の文[^期間]。', '', '次の文[^1]。', '', ...Array.from({ length: 40 }, (_, i) => `段落${i}\n`), '最後の文[^期間]。', '', '[^1]: 一つ目に**書いた**注', '[^期間]: 期間の注'].join('\n');

test('[表示/脚注] 番号は本文に出た順に付き、注は最後に番号の順で並ぶ。同じ注を何度参照しても番号は1つで、戻る先は参照の数だけある', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: one(LONG) });
  await expect(refs(viewer)).toHaveText(['1', '2', '1']);
  expect(await notes(viewer)).toEqual(['期間の注 ↩ ↩2', '一つ目に書いた注 ↩']);
  await expect(list(viewer).locator('strong')).toHaveText('書いた');
  expect(await content(viewer).evaluate((el) => el.lastElementChild.matches('.mpv-footnotes'))).toBe(true);
  // 読み上げ用の名前
  await expect(list(viewer)).toHaveAttribute('aria-label', '脚注');
  await expect(refs(viewer).first()).toHaveAttribute('aria-label', '脚注 1');
  await expect(backs(viewer).first()).toHaveAttribute('aria-label', '本文に戻る');
  await viewer.evaluate((el) => (el.locale = 'en'));
  await expect(list(viewer)).toHaveAttribute('aria-label', 'Footnotes');
  await expect(refs(viewer).first()).toHaveAttribute('aria-label', 'Footnote 1');
  await expect(backs(viewer).first()).toHaveAttribute('aria-label', 'Back to the text');
});

test('[表示/脚注] 番号で注へ、↩ で元の番号へ、ビューアーの中だけで移る。フォーカスも移り、移った先は少しの間だけ印が付く。URL は変えない', async ({ page }) => {
  await page.goto(BLANK);
  await page.evaluate(() => document.body.prepend(Object.assign(document.createElement('div'), { style: 'height: 300px' })));
  const viewer = await mount(page, { options: one(LONG, { urlParam: 'page' }), style: 'height: 400px' });
  await expect(refs(viewer)).toHaveCount(3);
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('div'), { style: 'height: 2000px' })));
  const url = page.url();
  const inView = (locator) =>
    locator.evaluate((el) => {
      const view = el.getRootNode().querySelector('.mpv-main').getBoundingClientRect();
      const at = el.getBoundingClientRect();
      return at.top >= view.top && at.bottom <= view.bottom;
    });
  const target = content(viewer).locator('[part~="target-footnote"]');
  const hostTop = () => page.evaluate(() => window.scrollY);

  await refs(viewer).nth(1).click();
  await expect(target).toHaveAttribute('id', 'mpv-footnote-2');
  await expect.poll(() => inView(list(viewer).locator('li').nth(1))).toBe(true);
  expect(await focused(viewer)).toBe('mpv-footnote-2');
  await expect(target).toHaveCount(0, { timeout: 5000 });
  expect(await hostTop()).toBe(0);

  // キーボードで戻る
  await page.keyboard.press('Enter');
  await expect(target).toHaveAttribute('id', 'mpv-footnote-ref-2');
  await expect.poll(() => inView(refs(viewer).nth(1))).toBe(true);
  expect(await focused(viewer)).toBe('mpv-footnote-ref-2');

  expect(await hostTop()).toBe(0);

  // 2回目の参照へ戻る（Playwright の click は、見えていない ↩ を出すために組み込み先のページも動かすので、要素の click() で押す）
  await backs(viewer).nth(1).evaluate((el) => el.click());
  await expect(target).toHaveAttribute('id', 'mpv-footnote-ref-1-2');
  await expect.poll(() => inView(refs(viewer).nth(2))).toBe(true);
  expect(page.url()).toBe(url);
  await expect(target).toHaveCount(0, { timeout: 5000 });
  expect(await hostTop()).toBe(0);
});

test('[表示/脚注] 長いページでは、移った先が見えてから印が付く', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: one(LONG.replaceAll(/段落\d+/g, '$&\n\n---\n\n' + '長い文。'.repeat(200))), style: 'height: 400px' });
  await expect(refs(viewer)).toHaveCount(3);
  const seen = await viewer.evaluate(async (el) => {
    const root = el.shadowRoot;
    const note = root.querySelector('#mpv-footnote-2');
    const inView = () => note.getBoundingClientRect().top < root.querySelector('.mpv-main').getBoundingClientRect().bottom;
    root.querySelector('#mpv-footnote-ref-2').click();
    const marked = [];
    for (const start = performance.now(); performance.now() - start < 4000 && marked.length === 0; ) {
      await new Promise((done) => requestAnimationFrame(done));
      if (note.part.contains('target-footnote')) marked.push(inView());
    }
    return marked;
  });
  expect(seen).toEqual([true]);
});

test('[表示/脚注] 動きを減らす設定では、すぐに移り、背景の色だけを少しの間付ける', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(BLANK);
  const viewer = await mount(page, { options: one(LONG), style: 'height: 400px' });
  await refs(viewer).nth(1).click();
  const target = content(viewer).locator('[part~="target-footnote"]');
  await expect(target).toHaveAttribute('id', 'mpv-footnote-2');
  expect(await target.evaluate((el) => [getComputedStyle(el).animationName, getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'])).toEqual(['none', true]);
  await expect(target).toHaveCount(0, { timeout: 5000 });
  expect(await content(viewer).locator('#mpv-footnote-2').evaluate((el) => el.hasAttribute('class') || el.hasAttribute('part'))).toBe(false);
});

test('[表示/脚注] 書き方：複数の段落・コードのある注、注の中の参照、表・見出し・リスト・注意の囲みの中の参照。参照のない注は出さず、注のない [^名前] とコードの中は書いたまま', async ({ page }) => {
  await page.goto(BLANK);
  const md = [
    '## 見出し[^h]',
    '',
    '- 項目[^multi]',
    '',
    '| 列 |',
    '| --- |',
    '| 値[^NEST] |',
    '',
    '> [!NOTE]',
    '> 囲み[^h]',
    '',
    '注がない[^none]と `[^h]` と [^h](https://example.com) と [文[^h]](https://example.com/2) と ![絵[^h]](/x.png)',
    '',
    '```',
    '[^h]',
    '```',
    '',
    '段落のすぐ下の注',
    '[^h]: 見出しの注',
    '[^multi]: 1つ目の段落',
    '',
    '    2つ目の段落',
    '',
    '    ```js',
    '    const a = 1;',
    '    ```',
    '[^nest]: 中の参照[^inner]',
    '[^inner]: 奥の注',
    '[^unused]: 使わない注',
    '[^h]: 二度目の定義は使わない',
    '',
    '注の後の段落',
  ].join('\n');
  const viewer = await mount(page, { options: one(md) });
  await expect(refs(viewer).first()).toBeVisible();
  const items = await list(viewer).locator('ol > li').evaluateAll((all) => all.map((li) => [...li.children].map((el) => el.localName).join('+')));
  expect(items).toEqual(['p', 'p+p+div+a', 'p', 'p']);
  const words = await notes(viewer);
  expect(words[0]).toMatch(/^見出しの注 ↩ ↩2/);
  expect(words[2]).toBe('中の参照\u20604 ↩');
  expect(words[3]).toBe('奥の注 ↩');
  expect(words.join()).not.toContain('使わない');
  await expect(content(viewer)).toContainText('注がない[^none]と [^h] と');
  await expect(content(viewer).locator('p', { hasText: '注の後の段落' })).toHaveCount(1);
  // リンクの文字と画像の代わりの文では、番号にせず書いたまま
  await expect(content(viewer).locator('a[href="https://example.com/2"]')).toHaveText('文[^h]');
  await expect(content(viewer).locator('img')).toHaveAttribute('alt', '絵[^h]');
  // 見出しの番号は、見出しの ID・目次に入らない
  await expect(content(viewer).locator('h2')).toHaveAttribute('id', '見出し');
  await expect(toc(viewer).locator('a').first()).toHaveText('見出し');
});

test('[表示/脚注] 見出しに番号があっても、見出しへのリンク・検索の結果・リンクのコピーは見出しの文字だけで扱い、番号をまたぐ語も見つかる', async ({ page }) => {
  await page.goto(BLANK);
  const md = '# 題\n\n[移る](#手順)\n\n## 手順[^a]\n\n店舗[^a]の設定\n\n[^a]: めずらしい語の注';
  const viewer = await mount(page, { options: one(md, { urlParam: 'page' }) });
  await expect(content(viewer).locator('h2')).toHaveAttribute('id', '手順');
  await expect(content(viewer).locator('h2 .mpv-heading-link')).toHaveAttribute('aria-label', /手順(?!.*1)/);
  const result = viewer.locator('[part~="search-result"]');
  await viewer.locator('.mpv-search').fill('手順');
  await expect(result.first()).toContainText('手順');
  expect(await result.first().textContent()).not.toContain('1');
  await viewer.locator('.mpv-search').fill('店舗の設定');
  await expect(result).toHaveCount(1);
  await viewer.locator('.mpv-search').fill('めずらしい');
  await expect(result).toHaveCount(1);
  await result.click();
  await expect(content(viewer).locator('mark')).toHaveText(['めずらしい']);
});

test('[表示/脚注] 本文の HTML から番号や注のふりはできず、閉じていないタグがあっても注は一覧に出る', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BLANK);
  const md = [
    '<section data-mpv-note="list" class="mpv-footnotes" part="footnotes"><p>偽</p></section>',
    '<a data-mpv-note="back" data-mpv-link="note" data-mpv-hash="x" href="https://example.com/">偽2</a>',
    '',
    '<a href="https://example.com/">',
    '',
    '開いたままのリンク[^a]',
    '',
    '[^a]: 注 <script>window.__bad = 1</script><img src="x" onerror="window.__bad = 1">',
    '',
    '<div><p>',
  ].join('\n');
  const viewer = await mount(page, { options: one(md) });
  await expect(list(viewer)).toHaveCount(1);
  expect((await notes(viewer))[0]).toMatch(/^注/);
  expect(await list(viewer).evaluate((el) => el.parentElement.matches('.mpv-content'))).toBe(true);
  await expect(content(viewer).locator('a', { hasText: '偽2' })).toHaveAttribute('data-mpv-link', 'external');
  await expect(content(viewer).locator('[data-mpv-note]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__bad)).toBeUndefined();
  expect(errors).toEqual([]);
});

test('[表示/脚注] sourceLines では、注の行の番号が一覧の項目に付く', async ({ page }) => {
  await page.goto(BLANK);
  const viewer = await mount(page, { options: one('文[^a]と[^b]\n\n[^b]: 一つ目\n[^a]: 二つ目\n\n    続き\n\n後の文', { sourceLines: true }) });
  await expect(refs(viewer)).toHaveCount(2);
  expect(await content(viewer).evaluate((el) => [...el.querySelectorAll('[data-mpv-lines]')].map((child) => `${child.localName}:${child.dataset.mpvLines}`))).toEqual(['p:1-1', 'p:8-8', 'li:4-6', 'li:3-3']);
});

test('[表示/脚注] 印刷では ↩ を出さず、番号と注は残る。まとめて PDF では、番号のリンクが同じページの注を指す', async ({ page, context }) => {
  await context.addInitScript(() => (window.print = () => {}));
  await page.goto(BLANK);
  const pages = [
    { id: 'a', parentId: null, title: 'A', order: 1, md: '# A\n\nAの文[^1]\n\n[^1]: Aの注' },
    { id: 'b', parentId: null, title: 'B', order: 2, md: '# B\n\nBの文[^1]\n\n[^1]: Bの注' },
  ];
  const viewer = await mount(page, { options: { pages, urlParam: false } });
  await expect(refs(viewer)).toHaveCount(1);
  await page.emulateMedia({ media: 'print' });
  await expect(backs(viewer)).toBeHidden();
  await expect(refs(viewer)).toBeVisible();
  await expect(list(viewer)).toBeVisible();
  await page.emulateMedia({ media: 'screen' });

  await viewer.locator('[part~="print-button"]').click();
  const [doc] = await Promise.all([context.waitForEvent('page'), viewer.locator('[part~="print-menu-item"]', { hasText: 'すべてのページ' }).click()]);
  await expect(doc.locator('.mpv-book-page')).toHaveCount(2);
  const found = await doc.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((el) => el.id);
    return {
      twice: ids.filter((id, i) => ids.indexOf(id) !== i),
      goes: [...document.querySelectorAll('.mpv-footnote-ref a')].map((a) => document.getElementById(a.getAttribute('href').slice(1))?.textContent.replace(/\s+/g, ' ').trim()),
      back: [...document.querySelectorAll('.mpv-footnote-back')].map((a) => getComputedStyle(a).display),
    };
  });
  expect(found).toEqual({ twice: [], goes: ['Aの注 ↩', 'Bの注 ↩'], back: ['none', 'none'] });
});
