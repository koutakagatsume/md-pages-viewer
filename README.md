# md-pages-viewer

[![npm](https://img.shields.io/npm/v/md-pages-viewer)](https://www.npmjs.com/package/md-pages-viewer)
[![license](https://img.shields.io/npm/l/md-pages-viewer)](https://github.com/koutakagatsume/md-pages-viewer/blob/main/LICENSE)

階層のある Markdown 文書をブラウザで表示するライブラリです。`<script>` を1行読み込むだけで、サーバー側の言語を問わず組み込めます。業務アプリや管理画面の中に、操作マニュアルやヘルプを置く使い方を想定しています。

**デモ：<https://koutakagatsume.github.io/md-pages-viewer/>**（架空の店舗管理アプリに組み込んだ例）

![管理画面の1ページにマニュアルを置いた例](https://raw.githubusercontent.com/koutakagatsume/md-pages-viewer/main/docs/images/embed-page.png)

- ページのデータから、上のツールバー（今の場所・検索欄）・サイドバー・ページ内目次・前後のページへのリンクを自動で作ります
- 本文は Markdown 文字列でも、md ファイルの URL（S3、サーバーのストレージ）でも渡せます
- 表示は Shadow DOM の中に作るので、組み込み先の CSS と互いに影響しません
- 表示する HTML はすべて DOMPurify でサニタイズします

データの保存やページ一覧を返す API は、利用側で用意します。下の[ページのデータ](#ページのデータ)の形で返せば、DB の種類やテーブル構造は問いません。

## どんなときに使うか

- 業務アプリや管理画面に、操作マニュアルやヘルプを組み込みたいとき
- マニュアルの本文を DB や S3 に置き、アプリを再デプロイせずに書き換えたいとき
- 開いている画面の説明を、その画面からすぐ開きたいとき（`currentId` で、開くページと見出しを指定します）

VitePress や Docusaurus のような静的サイトジェネレーターは、Markdown からマニュアル用の別のサイトを作ります。md-pages-viewer は、今あるアプリの画面の中に置き、ページのデータを実行時に受け取って表示します。

![画面の右にヘルプパネルとして置いた例](https://raw.githubusercontent.com/koutakagatsume/md-pages-viewer/main/docs/images/embed-panel.png)

## デモ

| デモ | 内容 |
| --- | --- |
| [埋め込みの例](https://koutakagatsume.github.io/md-pages-viewer/demo/embed.html) | 架空の店舗管理アプリに組み込んだ例。左のメニューの「ヘルプ」では管理画面の1ページに、ほかの画面ではヘッダーの「ヘルプ」で右のヘルプパネルにマニュアルを出します。中身はこのライブラリの使い方と、店舗管理のマニュアルの例です。テーマ（ライト・ダーク）と高さの指定を切り替えられます。ヘッダーの右上で、言語（日本語・英語・中国語の簡体字と繁体字・韓国語）も切り替えられます |
| [タグで置いた例](https://koutakagatsume.github.io/md-pages-viewer/demo/index.html) | このライブラリの説明を表示します。ページの一覧を JSON の URL で渡し、本文の多くは md ファイルの URL で渡しています |
| [`new MdPagesViewer()` の例](https://koutakagatsume.github.io/md-pages-viewer/demo/new.html) | 高さを指定した枠に入れた例。サイドバー・本文・目次がそれぞれの中でスクロールします |
| [CDN から読み込む例](https://koutakagatsume.github.io/md-pages-viewer/demo/cdn.html) | 1つの HTML ファイルで完結する例。ダウンロードして、そのまま開いても動きます |

## 読み込み

CDN から読み込みます。

```html
<script src="https://cdn.jsdelivr.net/npm/md-pages-viewer@1/dist/md-pages-viewer.js"></script>
```

外部の CDN に接続できない環境では、`md-pages-viewer.js` を自分のサーバーに置いて読み込みます。CSS はこのファイルに含まれているので、`<link>` は要りません。ファイルの大きさは約320KB（gzip で約100KB）で、Markdown の変換（marked）とサニタイズ（DOMPurify）とコードの色分け（highlight.js）を含みます。

ビルドするプロジェクトでは npm からインストールします。

```bash
npm install md-pages-viewer
```

```js
import { MdPagesViewer } from 'md-pages-viewer';
```

`import` するだけで `<md-pages-viewer>` タグも使えるようになります。TypeScript の型も入っています。React と Vue での書き方は「[React・Vue で使う](#reactvue-で使う)」にあります。

## 使い方

タグで置きます。

```html
<md-pages-viewer pages="/api/manual/pages" current-id="intro"></md-pages-viewer>
```

配列・関数・オブジェクト（`texts`）は、JS で要素のプロパティに設定します。

```js
const viewer = document.querySelector('md-pages-viewer');
viewer.imageResolver = (path) => `/api/manual/image?path=${encodeURIComponent(path)}`;
```

`new` でも作れます。指定した要素の中身が置き換わります。

```js
const viewer = new MdPagesViewer('#manual', {
  pages: '/api/manual/pages',
  currentId: 'intro',
});

// 表示後のオプションの変更は element のプロパティで
viewer.element.currentId = 'faq';
```

`currentId` には、ページの ID の後に `#` と見出しを付けて、開く見出しも指定できます。画面の項目の横に「?」を置き、その項目の説明を開くときなどに使います。

```js
viewer.element.currentId = 'login#手順';
```

- 書き方は本文のリンク（`?page=login#手順`）の `login#手順` の部分と同じです。属性でも `current-id="login#手順"` と書けます
- 同じページを表示しているときは、その見出しへ移ります。同じ値を設定し直しても、もう一度移ります
- 見出しがないときは、ページの先頭を表示します
- `#` を含む ID のページが一覧にあるときは、そのページを開きます

高さを指定したビューアーでは、見出しへ移っても本文の場所の中だけがスクロールし、組み込み先のページは動きません。

### React・Vue で使う

サーバー側で画面を描く構成（Next.js・Nuxt など）でも、そのまま `import` できます。サーバー側では何も描かず、ブラウザーで動き始めてから表示します。

React では、`useEffect` の中で作ります（Next.js 16.5・React 19.3 で確認）。

```tsx
'use client';

import { useEffect, useRef } from 'react';
import { MdPagesViewer, type MdPage } from 'md-pages-viewer';

export function Manual({ pages, currentId }: { pages: MdPage[]; currentId?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const viewer = useRef<MdPagesViewer>(null);

  useEffect(() => {
    if (!box.current) return;
    viewer.current ??= new MdPagesViewer(box.current, { pages });
    viewer.current.element.pages = pages;
    viewer.current.element.currentId = currentId;
  }, [pages, currentId]);

  return <div ref={box} style={{ height: 600 }} />;
}
```

JSX に `<md-pages-viewer>` タグを直接書く場合、サーバー側で描いた画面では、React が配列の `pages` を要素に渡さないため、何も表示されません。`pages` に URL を渡す場合は表示されます。

Vue ではタグをそのまま書けます（Nuxt 4.7 で確認）。配列は `.prop` を付けて渡します。

```vue
<script setup>
import 'md-pages-viewer';

const pages = [{ id: 'login', parentId: null, title: 'ログイン方法', md: '# ログイン方法' }];
</script>

<template>
  <md-pages-viewer :pages.prop="pages" current-id="login" />
</template>
```

Vue には、`md-pages-viewer` がタグであることを設定で知らせます。Nuxt では `nuxt.config.ts` に次のように書きます。

```ts
export default defineNuxtConfig({
  vue: { compilerOptions: { isCustomElement: (tag) => tag === 'md-pages-viewer' } },
});
```

## ページのデータ

ページはフラットな配列で渡し、`parentId` で階層を表します。`pages` に URL を渡す場合は、この配列そのものを JSON で返します。

| 項目 | 型 | 必須 | 内容 |
| --- | --- | --- | --- |
| `id` | string / number | 必須 | ページの一意な ID |
| `parentId` | string / number / null | 必須 | 親ページの ID。最上位は null |
| `title` | string | 必須 | パンくず・サイドバーに表示する名前 |
| `description` | string | 任意 | 子ページ一覧と検索の結果に出す説明文 |
| `keywords` | array | 任意 | 別の呼び方。`["サインイン", "ログオン"]` のような文字列の配列。この語でも検索で見つかる（下の「画面」の検索を参照） |
| `thumbnail` | string | 任意 | 子ページ一覧をカードの形にしたとき、カードの上に出す画像のパスまたは URL |
| `md` | string | 任意 | 本文の Markdown |
| `src` | string | 任意 | md ファイルの URL |
| `order` | number | 任意 | 同じ階層内の並び順（小さい順）。未指定のページは指定したページの後に配列の順で並ぶ |
| `related` | array | 任意 | 関連リソース。`{ "title": "名前", "href": "リンク先" }` の配列。右の列の目次の下に「関連リソース」として並べる（下を参照） |
| `updatedAt` | string | 任意 | 最終更新日。`"2026-11-14"`（日付だけ）か、`"2026-11-14T10:30:00+09:00"`（日付と時刻）の形。本文の最後の右に「最終更新：2026年11月14日」と出す |

`md` も `src` もないページは、本文の代わりに、直下の子ページの一覧を表の形で並べます。カテゴリのように子ページをまとめる親ページに使えます。各行には子ページの名前、`description`（2行まで）、章の数（`md` の h2 の数）または子ページの数が出ます。ツールバーのボタンでカードの形にも切り替えられます。カードの形では、`thumbnail` を指定したページのカードの上に、その画像を横長（16:9）で出します。`thumbnail` は本文の画像と同じ規則で解決し（下の「画像とリンク」）、`imageResolver` を指定していればそれを通します。画像は画面に近づいたときに読み込み、表の形では読み込みません。`src` のページは一覧のために本文を取得しません。

```json
[
  { "id": "intro", "parentId": null, "title": "はじめに", "md": "# はじめに", "order": 1 },
  { "id": "login", "parentId": "intro", "title": "ログイン方法", "keywords": ["サインイン", "ログオン"], "src": "/storage/manual/login.md", "order": 1 },
  { "id": "faq", "parentId": null, "title": "FAQ", "src": "https://xxx.s3.amazonaws.com/manual/faq.md", "order": 2 },
  { "id": "guide", "parentId": null, "title": "操作ガイド", "order": 3 },
  { "id": "guide-start", "parentId": "guide", "title": "始め方", "description": "最初に行う設定の流れ", "md": "# 始め方", "order": 1 }
]
```

`src` のページは開いたときに初めて取得し、画面を再読み込みするまで保持します。検索欄に入ったときにも、検索のために取得します（下の「画面」の検索を参照）。

`related` を指定したページは、右の列の目次の下に「関連リソース」の見出しを置き、登録したリンクを並べます。

```json
"related": [
  { "href": "?page=guide-staff" },
  { "title": "予約の受付の設定", "href": "?page=guide-booking#予約の受付を設定する" },
  { "title": "郵便番号の検索（日本郵便）", "href": "https://www.post.japanpost.jp/zipcode/" }
]
```

- `href` は本文のリンクと同じ書き方です（`?page=ID`、`?page=ID#見出し`、`#見出し`、md ファイルの相対パス、URL）。ほかに `mailto:` と `tel:` も使えます
- マニュアルの中のページは、`title` を省くとそのページの名前（`title`）を出します
- ほかのサイトの URL は、新しいタブで開き、名前の右に印を付けます
- 右の列がないとき（狭い表示幅・目次を閉じたとき・目次に出す見出しのないページ）は、本文の最後に枠で囲んで出します
- `related` のないページ・空の配列のページには、見出しごと出しません。存在しないページへのリンク、`javascript:` などの使えない書き方、`href` のないものは、コンソールに警告を出して出しません

`updatedAt` を指定したページは、本文の最後の右（前後のページへのリンクの上）に「最終更新：2026年11月14日」のように出します。日付の書き方は `locale` の言語に合わせます（英語なら「Last updated: November 14, 2026」）。日付だけの値は、見る人の時差によらず書いた日を出し、日付と時刻の値は、見る人の時差での日を出します。指定のないページと子ページ一覧のページには出しません。日付として読めない値（`2026/11/14` や、存在しない日）は、コンソールに警告を出して出しません。md ファイルの更新時刻は読みません。

## 画面

- 上のツールバーに、サイドバーを開閉するボタン（左端）、今の場所（上の階層と今のページの名前）、検索欄、PDF と Markdown のボタン、ページ内目次を開閉するボタン（右端）が並びます。子ページ一覧のページでは、右端が表とカードの切り替えボタンになります
- 検索欄では、ページ名・`description`・`keywords`（別の呼び方）・見出し・本文を探せます。全角・半角、大文字・小文字、ひらがな・カタカナは区別せず、空白で区切った語はすべてを含むものが出ます。`keywords` の語で見つかったページには、結果のページ名の下に、一致した呼び方を出します。結果は検索欄の下に出て、押すとそのページの見出しの位置へ移動します。`/` キーで検索欄に移り、↑↓ と Enter で結果を選べます。本文は検索欄に入ったときから少しずつ読むので、ページが多くても画面は止まりません。読み終えるまでは読んだページの分から結果を出し、「検索しています…」と表示します。`src` のページの本文は、検索欄に入ったときに取得して探します（サイドバーの順に、同時に4つまで）。取得した本文は、そのページを開くときにも使います。取得できなかったページは、ページ名・`description`・`keywords` だけが対象です。検索のために取得させたくないときは、`searchSrc` に `false` を指定します
- 検索の結果を選ぶと、開いたページの本文の、検索した語のある所すべてに黄色の印を付けます。本文の上の帯に「「（語）」に一致する所に印を付けています（○か所）」と［印を消す］のボタンを出します。ほかのページへ移ると消えます。印の付け方は、オプションの `searchMark` で選べます。`"nav"` は帯に［前へ］［次へ］も出し、帯はスクロールしても上に残ります。`"mark"` は印だけ、`"off"` は付けません
- ページ内目次は、読んでいる見出しをスクロールに合わせて強調し、h3 は読んでいる章の分だけを並べます。目次で選んだ見出しへは、なめらかにスクロールして移ります。移る間も、選んだ見出しを強調したままにします。着いたら、その見出しの文字と下線が強調色になって、1.5秒ほどで元に戻ります（途中で自分でスクロールしたときは付きません）。目次で選んだ見出しは、本文が短くて上端まで来られないときも強調されます
- 本文の最後（子ページ一覧のページでは一覧の下）に、サイドバーの順で前と次のページへのリンクが出ます
- 本文を読んでいるときは、← キーで前のページ、→ キーで次のページへ移れます。「前へ」「次へ」の横にキーの印が出ます（タッチの画面では出ません）。検索欄などの入力欄の中、Alt などとの組み合わせ、横にスクロールする表の中、画像を拡大している間、組み込み先の部品にフォーカスがあるときは移りません。使わないときは `arrowKeys` に `false` を指定します
- サイドバーと目次の開閉、サイドバーの子ページの開閉には短い動きが付きます（広い表示幅では列の幅が変わり、狭い表示幅ではサイドバーが要素の左端から滑り出ます。子ページの並びは高さが伸び縮みします。ページ名を押して子ページが開くときも同じです）。OS やブラウザで動きを減らす設定にしている利用者には付けず、目次で選んだ見出しへもすぐ移り、着いた見出しも示しません
- 組み込み先のページが日本語（`<html lang="ja">` など）なら、見出し・表のセル・ページ一覧の項目などを文節の切れ目で折り返し、「必須」「店舗コード」のような短い言葉を途中で折りません（Chrome・Edge。Safari・Firefox では通常の折り返し）。本文の段落は通常の折り返しのままです
- 組み込み先のページが中国語（`<html lang="zh-CN">`・`<html lang="zh-TW">` など）なら、本文の表で、空白を除いて6文字までのセルを折り返さず、「必填」「电话号码」のような短い言葉を途中で折りません。それより長いセルは、これまでどおり字の単位で折り返します
- 幅に収まらない表は、本文全体ではなく表の中だけが横にスクロールします
- 本文の見出し（h2〜h6）にマウスを置くと、見出しの右にリンクのボタンが出ます。押すと、そのページと見出しを指す URL（組み込み先の URL の `?page=` と `#` を差し替えたもの）をコピーし、「リンクをコピーしました」を1.5秒ほど出します。ページは動かず、URL も変わりません。Tab でボタンに移って押すこともでき、タッチの画面ではいつも薄く出ます。`urlParam` に `false` を指定したときは、その URL でページが開かないので出しません
- 本文のコードのかたまりの右上に、コードをコピーするボタンがあります。ふだんは見えず、コードにマウスを置く・Tab で移ると出ます（タッチの画面ではいつも薄く出ます）。押すとそのコードをコピーし、「コピーしました」を1.5秒ほど出します。出したくないときは `codeCopyButton` に `false` を指定します
- 言語を書いたコードのかたまり（```js など）は、言語に合わせて色分けします。対応する言語は HTML・CSS・JavaScript・TypeScript・JSON・bash・シェル・PowerShell・Python・SQL・YAML・Markdown・diff・PHP・Java・C#・Go・Ruby・ini の19で、別名（js・ts・html・sh・yml・md・py・cs・rb・ps1 など）でも書けます。言語を書いていないもの・ほかの言語は色を付けません。ダークの画面では暗い背景向けの色にします。色を付けたくないときは `codeHighlight` に `false` を指定します
- 本文に ```mermaid で書いた図（流れ図・順番の図など）は、[Mermaid](https://mermaid.js.org/) で描いた図にします。Mermaid はとても大きいので本ライブラリには含めず、図のあるページを開いたときだけ jsDelivr から読み込みます（同じ URL からは1回だけ）。描くまでは「図を読み込んでいます…」と出します。読み込めないとき（外につながらない、CSP で止められているなど）や、図の書き方に誤りがあるときは、コードのまま出して、コンソールに警告を出します。組み込み先がダークのときは暗い色で描き、明暗が変わると描き直します。読み込む先は `mermaidSrc` で変えられ、`false` を指定すると図にしません
- 本文に ```drawio で draw.io の図の中身（.drawio のファイルをテキストで開いた中身や、draw.io の「その他 › 図を編集」に出る中身。draw.io が保存する圧縮した形のままでもかまいません）を書くと、その図を出します。draw.io の公式のビューアーを、図のあるページを開いたときだけ読み込みます（約5MB、gzip で約1.1MB。初めての1回は数秒かかります）。組み込み先のページに影響しないよう、ページの見えない枠（iframe）の中で描き、描いた図だけを本文に写します。図は本文の幅に合わせて縮み、押す（Enter でも）と画面いっぱいにもとの大きさで出します。ファイルに2つ以上のページがあるときは、図の上のページの名前のタブ（← → でも移れます）で切り替えます。暗い画面では暗い色になり、印刷では全部のページを並べて出します。検索では、図の中の文字（ラベルとページの名前）だけを探します。読み込めないときや、中身に誤りがあるときは、コードのまま出して、コンソールに警告を出します。読み込む先は `drawioSrc` で変えられ、`false` を指定すると図にしません
- 本文を少しでも下へスクロールすると、本文の列の右下に、ページの先頭へ戻る丸いボタンが出ます。まわりの輪は、ページのどこまで下へ来たかを示します。押すと、ページの先頭へなめらかに戻り、ページの見出しに移ります。ボタンは前後のページの下に置き場を持つので、いちばん下までスクロールしても、前後のページには重なりません。出したくないときは `backToTopButton` に `false` を指定します
- 本文の `<details>` は、押すと開く枠のカードになります（下の「折りたたみ」を参照）
- ツールバーの右（検索欄の右）に、PDF と Markdown のアイコンのボタンが出ます（PDF は本文のあるページと子ページ一覧のページ、Markdown は本文のあるページだけ）。PDF のボタンを押すと、印刷する範囲のメニューが出ます。「このページ」は、そのページだけを新しいタブに出して印刷の画面を開きます。「「（親のページ）」のページをまとめて」（子ページのあるページや子ページ一覧のページでは、そのページの下）と「すべてのページ」は、表紙（名前・ページ数・日付）と目次を付け、ページごとに改ページした1つの文書を新しいタブに出して、印刷の画面を開きます（`src` のページは取得してから出します。本文の中のほかのページへのリンクは、文書の中のそのページへ移ります）。印刷先で「PDF として保存」を選ぶと PDF のファイルになります。ページが1つだけのときは、メニューを出さずにそのページを印刷します。Markdown のボタンは、そのページの Markdown を「ページ名.md」でダウンロードします（画像のファイルは入りません）。ボタンを出したくないときは、オプションの `printButton`・`markdownButton` に `false` を指定します（片方だけでも指定できます）
- Ctrl+P などで印刷するときは、今の場所（上の階層とページ名）と本文（最終更新日と関連リソースを含む）だけを、最後まで全部の幅で出します。ページ一覧・目次・検索欄・ボタン・検索語の印の帯・「役に立ちましたか」・前後のページは出しません。検索語の印は、ほかの文字と同じに出します。折りたたみ（`<details>`）は、全部を開いて出します。要素に高さを指定していても、本文を最後まで出します。表は切れず、ほかのサイトへのリンクには URL を添えます。組み込み先の画面の枠（ヘッダーやメニュー、中でスクロールする枠）は、組み込み先の CSS で印刷向けにしてください（下の「印刷するとき」を参照）
- 本文の画像のうち、元より小さく出ているもの（本文の幅に合わせて縮んだものなど）は、押すと画面全体に重ねて拡大します。元の大きさまで広げ、画面に収まらないときは収まる大きさにします。下に代わりの文字（`![ここ](...)`）を出し、右上のボタン・Esc キー・画像の外を押すと閉じます。キーボードでは Tab で画像に移り、Enter で開けます。押せる画像の上ではカーソルが虫眼鏡になり、ほかの見た目は変わりません。リンクの中の画像は、今までどおりリンク先へ移ります
- `feedback` を指定すると、本文の最後（前後のページへのリンクの上）に「このページは役に立ちましたか？」と「はい」「いいえ」のボタンを出します。押すと「ご意見ありがとうございました。」に変わり、組み込み先に `mpv-feedback` のイベントで知らせます（下の「イベント」を参照）。答えを貯めて数えるのは組み込み先です。答えたページは、ほかのページから戻っても、もう一度は聞きません（要素がある間）。子ページ一覧のページには出しません

## オプション

| オプション | タグの属性 | 型 | 内容 |
| --- | --- | --- | --- |
| `pages` | `pages`（URL のみ） | 配列 / URL | ページのデータ、またはそれを返す URL |
| `currentId` | `current-id` | string / number | 表示するページの ID。`"login#手順"` のように見出しも指定できます（「使い方」を参照）。最初の表示では URL の `?page=` を優先します。表示後に設定するとそのページに切り替わります |
| `baseUrl` | `base-url` | string | `md` のページの相対パスの基準。未指定時は組み込み先ページの URL |
| `imageResolver` | なし | 関数 | 画像のパスとページのデータを受け取り、表示用の URL を返す関数 |
| `fetch` | なし | 関数 | 一覧と本文の取得に使う関数（ブラウザの `fetch` と同じ引数・戻り値）。別オリジンの API に Cookie や認証ヘッダーを付けるときに使います |
| `urlParam` | `url-param` | string / false | URL に反映するクエリの名前（初期値 `page`）。`false` で反映しません |
| `styles` | なし | string | 表示領域の中に追加する CSS（「見た目の変更」を参照） |
| `locale` | `locale` | string | 画面の文言の言語（初期値 `ja`）。「画面の言語と文言」を参照 |
| `texts` | なし | オブジェクト | 画面の文言を1つずつ置き換えます。「画面の言語と文言」を参照 |
| `feedback` | `feedback` | boolean | `true`（属性は値なしか `"true"`）で、本文の最後に「このページは役に立ちましたか？」を出します（初期値は出さない）。「画面」と「イベント」を参照 |
| `printButton` | `print-button` | boolean | `false`（属性は `"false"`）で、ツールバーの PDF のボタンを出しません（初期値は出す）。「画面」を参照 |
| `markdownButton` | `markdown-button` | boolean | `false`（属性は `"false"`）で、ツールバーの Markdown のボタンを出しません（初期値は出す）。「画面」を参照 |
| `searchMark` | `search-mark` | string | 検索の結果を選んだとき、開いたページの本文の語に付ける印の形です。`"bar"`（初期値。印と、本文の上に件数と［印を消す］の帯）・`"nav"`（帯に［前へ］［次へ］も出し、帯は上に残る）・`"mark"`（印だけ）・`"off"`（付けない。`false` でも同じ）。「画面」を参照 |
| `codeCopyButton` | `code-copy-button` | boolean | `false`（属性は `"false"`）で、本文のコードのかたまりのコピーボタンを出しません（初期値は出す）。「画面」を参照 |
| `codeHighlight` | `code-highlight` | boolean | `false`（属性は `"false"`）で、本文のコードを言語に合わせて色分けしません（初期値は色分けする）。「画面」を参照 |
| `mermaidSrc` | `mermaid-src` | string / false | 本文の図（```mermaid）を描く Mermaid の ES モジュールの URL です（初期値は `https://cdn.jsdelivr.net/npm/mermaid@12.3.0/dist/mermaid.esm.min.mjs`）。外につながらない環境では、npm の `mermaid` パッケージの `dist` フォルダーを自分のサーバーに置き、その中の `mermaid.esm.min.mjs` の URL を指定します。`false`（属性は `"false"`）で図にせず、コードのまま出します。「画面」を参照 |
| `drawioSrc` | `drawio-src` | string / false | 本文の draw.io の図（```drawio）を描く、draw.io の公式のビューアー（`viewer-static.min.js`）の URL です（初期値は `https://viewer.diagrams.net/js/viewer-static.min.js`）。外につながらない環境では、[draw.io のリポジトリ](https://github.com/jgraph/drawio)の `src/main/webapp` の中身（`js`・`stencils`・`shapes`・`img` など）を自分のサーバーに置き、その中の `js/viewer-static.min.js` の URL を指定します。図形の定義や画像は、ビューアーの `js` の1つ上のフォルダーから取ります。`false`（属性は `"false"`）で図にせず、コードのまま出します。「画面」を参照 |
| `searchSrc` | `search-src` | boolean | `false`（属性は `"false"`）で、検索のために `src` のページの本文を取得せず、`src` のページはページ名・`description`・`keywords` だけを探します（初期値は取得する）。「画面」を参照 |
| `backToTopButton` | `back-to-top-button` | boolean | `false`（属性は `"false"`）で、本文の列の右下の上へ戻るボタンを出しません（初期値は出す）。「画面」を参照 |
| `arrowKeys` | `arrow-keys` | boolean | `false`（属性は `"false"`）で、← → キーで前後のページへ移らず、「前へ」「次へ」の横のキーの印も出しません（初期値は使う）。「画面」を参照 |
| `sourceLines` | `source-lines` | boolean | `true`（属性は値なしか `"true"`）で、本文の一番上の塊（見出し・段落・箇条書き・表など）の要素に、Markdown の何行目から何行目に書いたかを `data-mpv-lines="開始-終了"` で付けます（初期値は付けない）。エディターで、本文の要素から元の Markdown の場所を探すときに使います。本文の HTML に書いた `data-mpv-lines` は使いません |

`fetch` や `imageResolver` を使う場合は、`pages` を属性ではなくプロパティで、それらより後に設定してください。

## md ファイルの置き場所

| 保存場所 | 利用側で必要な対応 |
| --- | --- |
| S3（公開バケット） | CORS 設定（組み込み先のオリジンからの GET を許可） |
| S3（非公開バケット） | CORS 設定に加えて、サーバー側で署名付き URL を発行して `src` に渡す。期限があるため、ページ一覧を返すたびに発行する |
| サーバーのストレージ | ブラウザからアクセスできる URL にする（Laravel なら `storage:link`、または認証付きルート） |

`pages` を URL で渡している場合、本文の取得に失敗すると一覧を取得し直して1回だけ取得し直します。署名付き URL の期限が切れていても表示を続けられます。

### ファイルの先頭の設定

ほかのツールのための設定（フロントマター）が Markdown の先頭に書いてあるときは、その部分を本文に出しません。

```markdown
---
title: ログイン方法
order: 2
---

# ログイン方法
```

- 1行目が `---` で、次の `---`（または `...`）までがどれも「名前: 値」の形のときに隠します。名前は半角の英数字で書かれたものだけです。字下げした行・`- ` で始まる行・`#` のコメント・空の行は、間に入っていてもかまいません
- 区切り線で始まる文書や、間にふつうの文があるときは、これまでどおり表示します
- 設定の値はページの名前や並び順には使いません。ページのデータの `title`・`order` で指定します
- 検索にも出ません。Markdown のボタンでダウンロードするファイルには、設定も入ります

## 画像とリンク

相対パスの画像は、`src` のページでは md ファイルの場所を、`md` のページでは `baseUrl` を基準にします。

非公開の S3 では、署名付き URL を基準にすると署名の部分が外れて表示できません。`imageResolver` で利用側の API を経由させてください。`blob:` の URL を返すこともできます。

本文のリンクは次のように動きます。

| 書き方 | 動き |
| --- | --- |
| `?page=ID`、`?page=ID#見出しID` | このライブラリの中でページを切り替える |
| `#見出しID` | このページの見出しへスクロールする |
| md ファイルの相対パス（`login.md` など） | `src` と一致すれば、そのページに切り替える |
| そのほかの相対パス | `src` または `baseUrl` を基準に解決した URL へ移動する |
| 組み込み先とオリジンが異なる URL | 新しいタブで開く |

## 注意・ヒントの囲み

引用（`>`）の1行目に種類を書くと、その引用が色付きの枠になります。書き方は GitHub の Markdown と同じです。

```markdown
> [!WARNING]
> 1枠の長さを変えても、すでに入っている予約はそのまま残ります。
```

| 書き方 | 見出し（日本語のとき） | 色の CSS 変数（初期値） |
| --- | --- | --- |
| `[!NOTE]` | 補足 | `--mpv-color-note`（`#2563eb`） |
| `[!TIP]` | ヒント | `--mpv-color-tip`（`#16a34a`） |
| `[!IMPORTANT]` | 重要 | `--mpv-color-important`（`#7c3aed`） |
| `[!WARNING]` | 注意 | `--mpv-color-warning`（`#b45309`） |
| `[!CAUTION]` | 警告 | `--mpv-color-caution`（`#dc2626`） |

- 種類は大文字・小文字のどちらでも書けます。印（`[!NOTE]` など）の行には、ほかの文字を書きません
- 2行目からは、段落・箇条書き・表・リンクなど、ふつうの Markdown が書けます
- 知らない種類や、印の行にほかの文字がある場合は、ふつうの引用のまま表示します
- 色の初期値は白い背景で読みやすい色です。組み込み先の画面がダーク（`color-scheme` が `dark`）のときは、暗い背景で読みやすい明るめの色（順に `#60a5fa`・`#4ade80`・`#a78bfa`・`#fbbf24`・`#f87171`）になります（「見た目の変更」の「ダークの画面」を参照）。CSS 変数で指定した色は、ダークのときもそのまま使います

```css
md-pages-viewer {
  --mpv-color-note: #0369a1;
}
```

## 折りたたみ

Markdown の中に `<details>` と `<summary>` を書くと、押すと開く枠のカードになります。「よくある質問」の質問と答えなどに使えます。

```markdown
<details>
<summary>パスワードを忘れました</summary>

ログイン画面の「パスワードを忘れた方」から再設定できます。

</details>
```

- `<summary>` の行を押す（Tab で移って Enter・Space でも）と、なめらかに開きます。もう一度押すと閉じます。はじめから開いておくときは `<details open>` と書きます
- 答えの部分には、段落・箇条書き・表・コード・見出しなど、ふつうの Markdown が書けます（`<summary>` の行と答えの間、答えと `</details>` の間には空の行を入れます）
- 1つのページに2つ以上あるときは、最初の上の右に「すべて開く」「すべて閉じる」のボタンを出します。出したくないときは、`::part(details-buttons)` に `display: none` を指定します
- 検索の結果で開いたページの検索語の印や、目次・リンクで移る見出しが閉じた中にあるときは、自動で開きます
- 印刷・PDF では、全部を開いて出します
- `<summary>` の文は見出しではないので、目次には並びません

## 脚注

本文に `[^名前]` と書き、別の行に `[^名前]: 注の文` と書くと脚注になります。書き方は GitHub の Markdown と同じです。

```markdown
予約の取り消しは前日の17時までです[^期限]。

[^期限]: 店舗の設定で、期限を変えられます。
```

- 本文には番号のリンクを出し、注は本文の最後に番号の順で並べます。番号は名前によらず、本文に出た順に付きます
- 番号を押すと注へ、注の `↩` を押すと元の場所へ移ります。移った先は2秒ほど背景の色が変わります。URL は変わりません
- 同じ注を2か所以上から参照できます。注には参照した所の数だけ `↩` が付きます
- 注を2つ以上の段落に分けるときや、注に箇条書き・コードを入れるときは、2行目からを空白4つで字下げします
- 名前に空白は使えません。大文字・小文字は区別しません
- 注のない `[^名前]` は書いたまま表示し、どこからも参照していない注は出しません
- 印刷・PDF では、番号と注を出し、`↩` は出しません

## 画面の言語と文言

ボタンや検索欄などの文言の言語は、`locale` で選べます。日本語（`ja`、初期値）・英語（`en`）・中国語の簡体字（`zh-CN`）・繁体字（`zh-TW`）・韓国語（`ko`）が入っています。`locale` を指定するだけで、ボタンなどの文言はすべてその言語のものになります。`texts` は、変えたい文言があるときだけ使います。

```html
<md-pages-viewer pages="/api/manual/pages" locale="en"></md-pages-viewer>
```

`en-US` や `zh-Hant` のような書き方でも選べます。入っていない言語を指定すると、日本語で表示してコンソールに警告を出します。

文言は `texts` で1つずつ変えられます。書いたものだけが変わり、ほかは `locale` の言語のままです。数などを出す文言は、それを受け取る関数で書きます。

```js
viewer.texts = {
  search: '検索する！',
  chapters: (n) => `全${n}章`,
};
```

| キー | 使う場所 | 日本語の文言 |
| --- | --- | --- |
| `loading`・`failed`・`retry` | 読み込み中・読み込めなかったときの表示と、再読み込みのボタン | 読み込み中…・読み込めませんでした・再読み込み |
| `notFound`・`noPages` | 存在しないページ・ページが1つもないときの表示 | ページが見つかりません・ページがありません |
| `pageList` | サイドバーの読み上げ用の名前 | ページ一覧 |
| `columnPages`・`columnContent` | サイドバーの見出し、子ページ一覧の表の見出しの行 | ページ・内容 |
| `toc` | ページ内目次の見出し | 目次 |
| `breadcrumb` | パンくずの読み上げ用の名前 | パンくずリスト |
| `toggle` | サイドバーの開閉ボタンの読み上げ用の名前（関数。ページ名を受け取る） | （ページ名） 開閉 |
| `chapters`・`childPages` | 子ページ一覧の章の数・子ページの数（関数。数を受け取る） | N章・Nページ |
| `search`・`searchLabel` | 検索欄の薄い文字と、読み上げ用の名前 | 検索・ページを検索 |
| `searching` | 読み終えるまでの検索結果 | 検索しています… |
| `noResults` | 一致がないときの検索結果（関数。入力した語を受け取る） | 「（語）」に一致するページはありません |
| `sidebarClose`・`sidebarOpen` | サイドバーを閉じる・開くボタン | ページ一覧を閉じる・ページ一覧を開く |
| `tocClose`・`tocOpen` | 目次を閉じる・開くボタン | 目次を閉じる・目次を開く |
| `viewCard`・`viewList` | 子ページ一覧の形を切り替えるボタン | カード表示・一覧表示 |
| `printPage`・`downloadMarkdown` | ツールバーの PDF と Markdown のボタンの名前（マウスを置くと出る名前と、読み上げ用の名前） | PDF に保存・印刷する・このページの Markdown をダウンロード |
| `printMenu` | PDF のボタンのメニューの読み上げ用の名前 | PDF に保存・印刷するページ |
| `printThisPage`・`printSection`・`printAll` | PDF のボタンのメニューの項目（`printSection` は関数。親のページの名前を受け取る） | このページ・「（名前）」のページをまとめて・すべてのページ |
| `printPageCount` | メニューの項目とまとめた文書の表紙の、ページ数（関数。数を受け取る） | 3 ページ |
| `printPreparing` | まとめた文書を用意している間の表示（関数。`{ done, total }` を受け取る） | ページを用意しています（2 / 8）… |
| `printContents` | まとめた文書の表紙の目次の見出し | 目次 |
| `pager`・`previous`・`next` | 前後のページ（読み上げ用の名前と、前・次の文字） | 前後のページ・前へ・次へ |
| `calloutNote`・`calloutTip`・`calloutImportant`・`calloutWarning`・`calloutCaution` | 注意・ヒントの囲みの見出し | 補足・ヒント・重要・注意・警告 |
| `footnotes`・`footnoteBack` | 脚注の一覧と、`↩` の読み上げ用の名前 | 脚注・本文に戻る |
| `footnoteRef` | 脚注の番号の読み上げ用の名前（関数。番号を受け取る） | 脚注 （番号） |
| `zoomImage` | 押すと拡大する本文の画像の読み上げ用の名前（関数。画像の代わりの文字を受け取る。ないときは空の文字） | 画像を拡大：（代わりの文字）・画像を拡大 |
| `zoomDiagram` | 押すと拡大する draw.io の図の読み上げ用の名前（関数。ページの名前を受け取る） | 図を拡大：（ページの名前） |
| `zoomed`・`zoomClose` | 画像の拡大の表示の読み上げ用の名前と、閉じるボタン | 拡大した画像・閉じる |
| `copyLink` | 見出しへのリンクをコピーするボタンの名前（関数。見出しの文字を受け取る） | 「（見出し）」へのリンクをコピー |
| `linkCopied`・`copyFailed` | 見出しへのリンクをコピーしたとき・できなかったときの表示 | リンクをコピーしました・コピーできませんでした |
| `copyCode`・`codeCopied` | コードのコピーボタンの名前と、コピーしたときの表示（できなかったときは `copyFailed`） | コードをコピー・コピーしました |
| `backToTop` | 上へ戻るボタンの名前 | ページの先頭へ |
| `detailsOpenAll`・`detailsCloseAll` | 折りたたみを全部開く・閉じるボタン | すべて開く・すべて閉じる |
| `diagramLoading` | 図（```mermaid）を描くまでの表示 | 図を読み込んでいます… |
| `updated` | 本文の最後の最終更新日（関数。`locale` の書き方にした日付を受け取る） | 最終更新：（日付） |
| `related` | 関連リソースの見出しと、読み上げ用の名前 | 関連リソース |
| `newTab` | 関連リソースのほかのサイトへのリンクに付ける、読み上げ用の文字 | （新しいタブで開く） |
| `feedbackQuestion`・`feedbackYes`・`feedbackNo` | 本文の最後の問いと、答えのボタン（`feedback` を指定したとき） | このページは役に立ちましたか？・はい・いいえ |
| `feedbackThanks` | 答えた後のお礼 | ご意見ありがとうございました。 |
| `searchHits` | 検索語の印の帯の文（関数。`{ query, count }`（入力した語と、印の数）を受け取る） | 「（語）」に一致する所に印を付けています（○か所） |
| `searchHitsPrevious`・`searchHitsNext`・`searchHitsClear` | 検索語の印の帯のボタン | 前へ・次へ・印を消す |

- 表示した後に `locale` や `texts` を変えると、ページとスクロール位置はそのままで、文言がすぐ変わります。`texts` を変えるときは、新しいオブジェクトを設定してください
- 表にないキーや、関数のはずの文言に文字列を書いたものは、コンソールに警告を出して使いません
- ページの名前と本文は訳しません。言語を切り替えるときは、`locale` と一緒にその言語のページのデータを `pages` に渡してください。言語を切り替えるボタンは、組み込み先の画面に置きます

## URL への反映

ページを切り替えると、組み込み先の URL のクエリ `page` が切り替え先の ID になり、履歴に追加されます。ブラウザの戻る・進むとリンクの共有がそのまま使えます。ほかのクエリは書かれたまま残ります。

組み込み先が `page` を使っている場合は `urlParam` で名前を変えてください。同じ画面に2つ置く場合や、組み込み先が URL の `#` で画面を切り替えている場合は `urlParam` を `false` にしてください。

## イベント

画面で起きたことを、要素のイベントで組み込み先に知らせます。アクセス解析への記録や、ページ名を組み込み先の題名に出すときなどに使います。内容は `event.detail` に入ります。イベントは上の要素へ伝わるので、`document` で受け取ることもできます。

| イベント | 送るとき | `event.detail` |
| --- | --- | --- |
| `mpv-pagechange` | 表示するページが変わったとき（最初の表示を含む）。同じページの中の見出しへの移動では送りません。届いたときには、URL の `?page=` はもうそのページになっています | `id`・`title`（ページ名。一覧にない ID は `null`）・`previousId`（前のページの ID。最初は `null`）・`found`（一覧にあるか） |
| `mpv-search` | 検索欄の語が1秒変わらなかったとき（本文を取得している・読んでいる間は、終わるまで待ちます）と、検索の結果を選んだとき。同じ語は、検索欄を空にするまで続けて送りません | `query`（検索の語）・`resultCount`（見つかった全部の数） |
| `mpv-copylink` | 見出しへのリンクのボタンを押したとき | `id`・`hash`（見出しの ID）・`url`（コピーする URL） |
| `mpv-copycode` | 本文のコードのコピーボタンを押したとき | `id`・`language`（コードの言語。ないときは `null`）・`code`（コピーするコード） |
| `mpv-print` | PDF のボタンのメニューで印刷する範囲を選んだとき（ページが1つだけのときはボタンを押したとき） | `id`（表示中のページ）・`scope`（`"page"`・`"section"`・`"all"`）・`pageIds`（印刷するページの ID。本文のあるページだけ、サイドバーの順） |
| `mpv-download` | Markdown のボタンを押したとき | `id`・`fileName`（ファイル名）・`markdown`（ファイルの中身） |
| `mpv-feedback` | 「このページは役に立ちましたか？」の「はい」か「いいえ」を押したとき（`feedback` を指定したとき） | `id`・`title`・`helpful`（「はい」は `true`、「いいえ」は `false`） |

```html
<md-pages-viewer pages="./pages.json"></md-pages-viewer>
<script>
  const viewer = document.querySelector('md-pages-viewer');
  viewer.addEventListener('mpv-pagechange', (event) => {
    const { title } = event.detail;
    document.title = `${title ?? 'ページが見つかりません'} | マニュアル`;
    // アクセス解析に記録する（例：Google アナリティクス）
    gtag('event', 'page_view', { page_title: title, page_location: location.href });
  });
  viewer.addEventListener('mpv-search', (event) => {
    gtag('event', 'search', { search_term: event.detail.query });
  });
</script>
```

`feedback` を指定したときは、「役に立ちましたか」の答えが `mpv-feedback` で届きます。ライブラリは答えを送ったり貯めたりしないので、組み込み先のサーバーなどに貯めて、ページごとに数えてください。

```js
viewer.addEventListener('mpv-feedback', (event) => {
  const { id, helpful } = event.detail;
  // 例：組み込み先の API に貯める
  fetch('/api/manual/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page: id, helpful }),
  });
});
```

`new MdPagesViewer` で作った場合は、戻り値の `element` で受け取ります（`viewer.element.addEventListener(...)`）。作った直後に受け取り始めれば、最初のページの `mpv-pagechange` も届きます。

`mpv-copylink`・`mpv-copycode`・`mpv-print`・`mpv-download` は、`event.preventDefault()` で取り消せます。取り消すと、ライブラリはコピー・印刷・ダウンロードをしません。組み込み先が自分の方法で行うときに使います。

```js
viewer.addEventListener('mpv-download', (event) => {
  event.preventDefault();
  // 例：組み込み先の画面で保存する
  saveMarkdown(event.detail.fileName, event.detail.markdown);
});
```

Ctrl+P などブラウザの印刷は、ライブラリを通らないので `mpv-print` を送りません。組み込み先の `window` の `beforeprint` で受け取れます。

## 見た目の変更

次の CSS 変数で上書きできます。文字色とフォントは、指定しなければ組み込み先の設定を引き継ぎます。

| CSS 変数 | 内容 |
| --- | --- |
| `--mpv-font-family` | フォント |
| `--mpv-font-size` | 本文の文字の大きさ（初期値 16px） |
| `--mpv-color-text` | 文字色 |
| `--mpv-color-bg` | 背景色。指定しないと、表示領域は透明で、上に残るツールバーや重ねて出す部品はブラウザの既定の背景色（白など。ダークの画面では暗い色）になります。組み込み先の背景が白以外なら指定してください |
| `--mpv-color-accent` | リンクと現在のページの強調色（初期値 `#2563eb`。ダークの画面では `#60a5fa`） |
| `--mpv-color-border` | 区切り線の色 |
| `--mpv-sidebar-width` | サイドバーの幅 |
| `--mpv-spacing` | 余白の基準の大きさ |
| `--mpv-top-offset` | 組み込み先の固定ヘッダーの高さ（初期値 0）。下の「固定ヘッダーのあるページ」を参照 |
| `--mpv-color-note` ほか4つ | 注意・ヒントの囲みの色（下の「注意・ヒントの囲み」を参照） |

```css
md-pages-viewer {
  --mpv-color-accent: #8250df;
  --mpv-sidebar-width: 300px;
}
```

### ダークの画面

組み込み先のページの `color-scheme` を引き継ぎます。ページが `color-scheme: dark` なら、色を指定しなくても、ツールバーなどの背景とスクロールバーが暗くなり、リンクと注意・ヒントの囲みが暗い背景で読みやすい色になります。文字色は、今までどおり組み込み先から引き継ぎます。

```css
:root {
  color-scheme: dark; /* OS の設定に合わせるときは light dark */
}
```

- CSS 変数で指定した色は、ダークのときもそのまま使います
- ダークのページの中で、表示だけを明るくしたいときは、`md-pages-viewer { color-scheme: light; }` と指定し、`--mpv-color-text` と `--mpv-color-bg` も明るい表示向けに指定してください
- 印刷するときは、ダークの画面でも、白い紙に合う色で印刷します
- CSS の `light-dark()` に対応していないブラウザ（Chrome・Edge 123、Safari 17.5、Firefox 120 より前）では、リンクと囲みは今までの色のままです

### 固定ヘッダーのあるページ

組み込み先の画面の上に固定ヘッダー（`position: fixed` や `sticky` で上に残るヘッダー）があり、ページ全体がスクロールする場合は、そのヘッダーの高さを `--mpv-top-offset` に指定します。指定しないと、スクロールしたときにツールバーがヘッダーの裏に隠れます。

```css
md-pages-viewer {
  --mpv-top-offset: 64px; /* 固定ヘッダーの高さ */
}
```

- ツールバーはヘッダーのすぐ下に、サイドバー・目次と、狭い表示幅で開くページ一覧はその下に残ります
- 目次・本文のリンク・検索の結果・`#見出し` 付きの URL で移った見出しは、ツールバーのすぐ下に出ます（検索語の印の帯が上に残っているときは、その下）。ページを切り替えたときは、要素の上端をヘッダーのすぐ下に合わせます
- 組み込み先が `html` などに `scroll-padding-top` を指定しているときは、その分を差し引き、二重にはずらしません
- 要素に高さを指定したとき（中でスクロールするとき）は使いません

### 印刷するとき

印刷するときは、ライブラリの中は本文だけになります。組み込み先の画面の枠は、組み込み先の CSS で印刷向けにします。とくに、メニューの右の領域だけが中でスクロールする管理画面のような作りでは、その枠のスクロールをやめないと、1ページ目より先が印刷されません。

```css
@media print {
  /* ヘッダー・メニューを隠す */
  .app-header, .app-nav { display: none; }
  /* 中でスクロールする枠をやめ、高さを本文に合わせる */
  html, body, .app, .app-main { height: auto; overflow: visible; display: block; }
}
```

ツールバーの PDF のボタンは、組み込み先の画面の作りに左右されず、そのページだけや、まとめたページを印刷できます。ブラウザがポップアップを止めているときは、新しいタブの代わりに、「このページ」は今の画面を、まとめたページは見えない枠に出して印刷します。

### 部品ごとの見た目（`::part()`）

部品には次の part 名が付いていて、組み込み先の CSS から `::part()` で見た目を変えられます。本ライブラリの CSS より優先されます。

| part 名 | 部品 |
| --- | --- |
| `toolbar` | 上のツールバー |
| `sidebar-toggle` | ツールバーの左端の、サイドバーを開閉するボタン |
| `breadcrumb` | パンくず（今の場所） |
| `breadcrumb-item` | パンくずの各ページ。現在のページには `current` も付きます |
| `search` | 検索欄と結果を囲む場所。狭い表示幅で虫眼鏡のボタンになっている間は、幅と内側の余白の指定は使わず、押して広げると使います |
| `search-input` | 検索欄。幅と左右の余白は、`search` と同じく、虫眼鏡のボタンになっている間は使いません |
| `search-results` | 検索の結果の場所 |
| `search-result` | 検索の各結果のリンク |
| `search-mark` | 検索の結果の、一致した部分の印 |
| `search-empty` | 一致がないとき・検索中（「検索しています…」）の表示 |
| `search-hit` | 検索の結果で開いたページの、本文の語の印。`searchMark` が `"nav"` のとき、今の印には `current` も付きます |
| `search-hit-bar` | 本文の上の、検索語の印の帯 |
| `search-hit-text` | 帯の文（「（語）」に一致する所に…） |
| `search-hit-count` | 帯の今の印の番号（`"nav"` のとき。例：3 / 9） |
| `search-hit-button` | 帯のボタン。`previous`・`next`・`clear` も付きます |
| `toc-toggle` | ツールバーの右端の、ページ内目次を開閉するボタン |
| `print-button` | ツールバーの右の、ページを PDF に保存・印刷するボタン |
| `print-menu` | PDF のボタンのメニュー |
| `print-menu-item` | そのメニューの項目 |
| `markdown-button` | ツールバーの右の、ページの Markdown をダウンロードするボタン |
| `view-toggle` | ツールバーの右端の、子ページ一覧の表とカードを切り替えるボタン |
| `sidebar` | サイドバー |
| `page-link` | サイドバーの各ページのリンク。現在のページには `current` も付きます |
| `toggle` | サイドバーの子ページの開閉ボタン |
| `main` | 中央の列（本文・前後のページ） |
| `content` | 本文の場所 |
| `toc` | ページ内目次 |
| `toc-mobile` | 狭い表示幅で本文の上に出すページ内目次 |
| `toc-link` | ページ内目次の各見出しのリンク。`toc-h2`・`toc-h3`、読んでいる見出しには `current` も付きます |
| `child-list-head` | 子ページ一覧の表の見出しの行 |
| `child-list` | 子ページ一覧 |
| `child-link` | 子ページ一覧の各ページ（表の行・カード） |
| `child-thumbnail` | カードの上の子ページの画像（`thumbnail`） |
| `child-title` | 子ページの名前 |
| `child-description` | 子ページの説明文 |
| `child-meta` | 子ページの章の数・子ページの数 |
| `callout` | 本文の注意・ヒントの囲み。`note`・`tip`・`important`・`warning`・`caution` も付きます |
| `callout-title` | 注意・ヒントの囲みの見出し |
| `footnotes` | 本文の最後の脚注の一覧 |
| `footnote-ref` | 本文の脚注の番号 |
| `footnote-back` | 脚注の、元の場所へ戻る `↩` |
| `target-footnote` | 番号や `↩` で移った先の注・番号。背景の色が変わっている間だけ付きます |
| `target-heading` | 目次で選んで移った本文の見出し。文字と下線が強調色になっている間だけ付きます。`::part(target-heading)` で動きを消したときも、1.5秒ほどで外れます |
| `heading-link` | 本文の見出しの右の、見出しへのリンクをコピーするボタン |
| `updated` | 本文の最後の最終更新日 |
| `related` | 関連リソース（右の列の目次の下と、本文の最後の枠） |
| `related-head` | 関連リソースの見出し |
| `related-link` | 関連リソースの各リンク |
| `feedback` | 本文の最後の「このページは役に立ちましたか？」の枠 |
| `feedback-question` | 問いの文 |
| `feedback-button` | 「はい」「いいえ」のボタン。`yes`・`no` も付きます |
| `feedback-thanks` | 答えた後のお礼 |
| `heading-link-tip` | コピーしたときにボタンの横に出る「リンクをコピーしました」 |
| `code-copy-button` | 本文のコードのかたまりの右上の、コードをコピーするボタン |
| `diagram` | 本文の図（```mermaid・```drawio）の枠 |
| `diagram-tabs` | draw.io の図のページの名前のタブの並び（ページが2つ以上のとき） |
| `diagram-tab` | そのタブ |
| `diagram-page` | draw.io の図の各ページ（押すと拡大） |
| `code-copy-tip` | コピーしたときにボタンの横に出る「コピーしました」 |
| `back-to-top-button` | 本文の列の右下の、ページの先頭へ戻るボタン |
| `details-buttons` | 本文の最初の折りたたみの上の、「すべて開く」「すべて閉じる」のボタンの並び |
| `details-button` | そのボタン。`open`（すべて開く）・`close`（すべて閉じる）も付きます |
| `image-zoom` | 本文の画像の拡大の表示（画面全体）。後ろを暗くする部分は `::part(image-zoom)::backdrop` で変えられます |
| `image-zoom-image` | 拡大した画像 |
| `image-zoom-caption` | 拡大した画像の下の代わりの文字 |
| `image-zoom-diagram` | 拡大した draw.io の図の枠 |
| `image-zoom-close` | 拡大の表示の閉じるボタン |
| `pager` | 本文の最後の前後のページ |
| `pager-link` | 前後のページの各リンク。前は `previous`、次は `next` も付きます |
| `pager-key` | 「前へ」「次へ」の横の、← → キーの印 |
| `status` | 読み込み中・エラーの表示 |
| `retry-button` | 再読み込みボタン |

```css
md-pages-viewer::part(sidebar) {
  background: #f6f8fa;
}

md-pages-viewer::part(page-link current) {
  font-weight: 700;
}

md-pages-viewer::part(toolbar) {
  background: #f6f8fa;
}
```

### 本文の見た目（`styles`）

`::part()` は部品そのものにだけ効き、本文の見出しや表などは選べません。本文の見た目は、`styles` に CSS を文字列で渡して変えます。渡した CSS は表示領域の中にだけ効き、詳細度によらず本ライブラリの CSS より優先されます。要素は part 名から指定してください（クラス名は変わることがあります）。

```js
const viewer = document.querySelector('md-pages-viewer');
viewer.styles = `
  [part~="content"] h1 { font-size: 2.2em; }
  [part~="content"] th { background: #eef2ff; }
  [part~="content"] a { text-decoration: none; }
`;
```

`new MdPagesViewer('#manual', { pages, styles })` のように、`new` のオプションでも渡せます。style-src に `'unsafe-inline'` がない CSP のページでも効きます。

`styles` の CSS はサニタイズせずにそのまま使います。利用者が入力した文字列や DB の値など、自分で書いていない CSS は渡さないでください（部品を隠したり、別の部品に見せたり、`url()` で外部の画像を読み込んだりできるため）。

要素の高さを指定しなければ本文に合わせて伸び、スクロールしてもツールバーは画面の上に、サイドバーと目次はその下に残ります。サイドバーと目次は見えている範囲に収まる高さになり、項目が多いときはその中でスクロールします。高さを指定すると、ツールバーの下で、サイドバー・本文・目次がそれぞれの中でスクロールします。要素を置いた後で高さを付けても、そのとき表示しているページから効きます。読んでいる途中で高さを付けたり外したりしても、読んでいた所がそのまま見えます。要素の幅が 768px 未満になると、サイドバーはツールバーのボタンで本文の上に開く形になり、目次は本文の上に折りたたまれます。検索欄は虫眼鏡のボタンになり、押すと広がります。

## セキュリティ

Markdown を変換した HTML は、画面に入れる前に DOMPurify でサニタイズします（コードの色分けの結果も含みます）。スクリプトの実行につながるものに加えて、次のものも除去します。

- `<style>`、`<form>`、`<dialog>`、`<slot>`、`popover` などの属性（組み込み先の画面に影響するため）
- `imageResolver` を通らずに画像を読み込むもの（`poster`・`background` 属性、CSS の `url()` を含む `style` 属性など）

`styles` で渡す CSS はサニタイズしません（[本文の見た目](#本文の見た目styles)を参照）。

本文に図（```mermaid）があるページでは、図を描くために Mermaid を外から（初期値は jsDelivr から）読み込んで実行します。Mermaid はいちばん厳しい設定（`securityLevel: 'strict'`）で使い、描いた図もサニタイズします。読み込ませたくないときは、`mermaidSrc` に `false` か、自分のサーバーに置いた Mermaid の URL を指定してください。

本文に draw.io の図（```drawio）があるページでは、図を描くために draw.io の公式のビューアーを外から（初期値は diagrams.net から）読み込み、ページの見えない枠（iframe）の中で実行します。描いた図だけを本文に写し、それもサニタイズします。図に使われている図形によっては、ビューアーがその定義を同じ場所（ビューアーの `js` の1つ上のフォルダー）から取りに行きます（図の中身は送りません）。読み込ませたくないときは、`drawioSrc` に `false` か、自分のサーバーに置いたビューアーの URL を指定してください。

Content Security Policy を使うページでも動きます。

- `style-src` に `'unsafe-inline'` がなくても CSS は効きます
- 図（```mermaid）を描くには、`script-src` で Mermaid の読み込み先（初期値は `https://cdn.jsdelivr.net`）を許可します。許可しないときは、図をコードのまま出します
- draw.io の図を描くには、`script-src` でビューアーの読み込み先（初期値は `https://viewer.diagrams.net`）を許可します。Trusted Types を強制するページでは、ビューアーが動かないので、draw.io の図はコードのまま出します
- Trusted Types を強制するページでは、`md-pages-viewer` という名前のポリシーを1つ使います。`trusted-types` ディレクティブで許可する名前を限定している場合は、この名前を追加してください

```text
Content-Security-Policy: require-trusted-types-for 'script'; trusted-types md-pages-viewer
```

## 開発

```bash
npm install
```

```bash
npm run build
```

```bash
npm test
```

```bash
npm run serve
```

`npm run serve` のあと、<http://localhost:4173/demo/> でデモを確認できます。ブラウザのテストは Playwright でインストール済みの Microsoft Edge を使います。Firefox と Safari では確かめていません。

## ライセンス

MIT License。Copyright (c) 2026 Kota Kagatsume

同梱している marked と DOMPurify と highlight.js のライセンスは `dist/THIRD_PARTY_LICENSES.txt` にあります。
