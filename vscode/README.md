# md-pages-viewer：目次付きの Markdown プレビュー

開いている Markdown をエディターの横に目次付きでプレビューする VS Code の拡張機能です。表示には、Web ページに Markdown の文書を組み込むライブラリ [md-pages-viewer](https://github.com/koutakagatsume/md-pages-viewer) を使っています。

![左に Markdown のエディター、右に目次付きのプレビューを並べた VS Code の画面](https://raw.githubusercontent.com/koutakagatsume/md-pages-viewer/main/vscode/images/preview-dark.png)

## できること

- エディターの横にプレビューを開き、右に目次を表示します。目次では今読んでいる見出しを強調します。
- 書き換えると、少し待ってからプレビューに反映します。読んでいた位置はそのまま保ちます。
- 別の Markdown のエディターに移ると、プレビューもその文書に切り替わります。
- 本文のリンクは次のように開きます。
  - ほかのファイルへの相対パス：エディターで開きます。Markdown なら、プレビューもその文書に切り替わり、`#` の先の見出しへ移ります。
  - 外のサイト（http・https）とメール（mailto）：ブラウザーやメールのアプリで開きます。
- 表、コードの色付け、`> [!NOTE]` などの注記、相対パスの画像、Mermaid と draw.io の図を表示します。
- プレビューだけを白か黒で表示できます。エディターのテーマはそのままです。
- 画面の文言は、VS Code の表示言語に合わせて、日本語・英語・中国語（簡体字・繁体字）・韓国語で表示します。

表に行を書き足すと、プレビューは読んでいる所のまま新しくなります。

![エディターで表に行を書き足すと、プレビューの表にもその行が増える様子](https://raw.githubusercontent.com/koutakagatsume/md-pages-viewer/main/vscode/images/edit.gif)

用語集の見出しへのリンクを押すと、エディターに用語集が開き、プレビューもその見出しへ移ります。

![プレビューのリンクを押すと、エディターに用語集が開き、プレビューが「予約枠」の見出しへ移る様子](https://raw.githubusercontent.com/koutakagatsume/md-pages-viewer/main/vscode/images/link.gif)

## 使い方

1. Markdown のファイルを開きます。
2. エディターの右上の目次のボタン（「目次付きのプレビューを横に開く」）を押します。

エクスプローラーで Markdown のファイルを右クリックしても開けます。コマンドパレットでは「md-pages-viewer: 目次付きのプレビューを横に開く」を実行します。

プレビューの幅が 560px より狭いときは、目次を本文の上に畳んで表示します。

プレビューを選んでいるときに Ctrl+F（Mac は Cmd+F）を押すと、ツールバーの検索の欄にカーソルが移動します。欄に語が入っているときは、その語を選択します。エディターを選んでいるときは、これまでどおり Ctrl+F でエディターの検索が開きます。

### プレビューの明るさ

プレビューの上のツールバーで、検索の欄の右にある明るさのボタンを押すと、プレビューが白と黒で切り替わります。アイコンは、黒のときは太陽、白のときは月です。プレビューのタブを選んでいるときは、タブの並びの右端にも同じボタンが表示されます。選んだ明るさは設定の `mdPagesViewer.colorScheme` に保存されるため、次に開いたときも同じ明るさで表示します。

VS Code のテーマと同じ明るさに戻すと、設定も「VS Code のテーマに合わせる」に戻ります。

![VS Code はダークのまま、プレビューだけを白にした画面](https://raw.githubusercontent.com/koutakagatsume/md-pages-viewer/main/vscode/images/preview-light.png)

## 設定

| 設定 | 既定値 | 内容 |
| --- | --- | --- |
| `mdPagesViewer.colorScheme` | `auto` | プレビューの明るさ。`auto`（VS Code のテーマに合わせる）・`light`（白）・`dark`（黒） |
| `mdPagesViewer.diagrams` | `true` | 言語が `mermaid` と `drawio` のコードブロックを図にするか。`false` にすると、コードのまま表示します |

## ネットからの読み込み

図を描くために、図のある文書を開いたときだけ、次のファイルをネットから読み込みます。

- Mermaid：cdn.jsdelivr.net
- draw.io のビューアー：viewer.diagrams.net

オフラインのときは、図を描けず、コードのまま表示します。図のための読み込みをしたくない場合は、`mdPagesViewer.diagrams` を `false` にします。

本文の画像に https の URL を書いた場合は、その画像も読み込みます。

## 制約

- エディターとプレビューのスクロールは連動しません。
- プレビューはウィンドウごとに1つです。
- VS Code を起動し直したときや、ウィンドウを読み込み直したときは、プレビューを開き直しません。

## 必要な環境

VS Code 1.90 以降

## ライセンス

MIT。同梱しているライブラリ（marked、DOMPurify、highlight.js）のライセンスは、拡張機能の中の `media/vendor/THIRD_PARTY_LICENSES.txt` にあります。
