// md-pages-viewer の TypeScript の型。ビルドで dist/ に写す。
// オプション・文言・イベントを足したときは、ここにも足す（test/unit/types.test.mjs が抜けを見つける）。

/** 1ページ分のデータ */
export interface MdPage {
  /** ページの一意な ID */
  id: string | number;
  /** 親ページの ID。最上位は null */
  parentId: string | number | null;
  /** パンくず・サイドバーに表示する名前 */
  title: string;
  /** 子ページ一覧と検索の結果に出す説明文 */
  description?: string | null;
  /** 子ページ一覧をカードの形にしたとき、カードの上に出す画像のパスまたは URL */
  thumbnail?: string | null;
  /** 本文の Markdown */
  md?: string | null;
  /** md ファイルの URL */
  src?: string | null;
  /** 同じ階層内の並び順（小さい順） */
  order?: number | null;
  /** 別の呼び方。検索で、この語でも見つかります */
  keywords?: string[] | null;
  /** 関連リソース */
  related?: { href: string; title?: string }[] | null;
  /** 最終更新日。`"2026-11-14"` か `"2026-11-14T10:30:00+09:00"` の形、または Date */
  updatedAt?: string | Date | null;
}

/** 画面の文言（`texts` で1つずつ置き換えられます） */
export interface MdPagesViewerTexts {
  loading: string;
  failed: string;
  retry: string;
  notFound: string;
  noPages: string;
  pageList: string;
  columnPages: string;
  columnContent: string;
  toc: string;
  breadcrumb: string;
  toggle: (title: string) => string;
  chapters: (count: number) => string;
  childPages: (count: number) => string;
  search: string;
  searchLabel: string;
  searching: string;
  noResults: (query: string) => string;
  sidebarClose: string;
  sidebarOpen: string;
  tocClose: string;
  tocOpen: string;
  viewCard: string;
  viewList: string;
  pager: string;
  previous: string;
  next: string;
  calloutNote: string;
  calloutTip: string;
  calloutImportant: string;
  calloutWarning: string;
  calloutCaution: string;
  footnotes: string;
  /** 脚注の番号を受け取ります */
  footnoteRef: (number: number) => string;
  footnoteBack: string;
  /** 代わりの文字のない画像では、空の文字を受け取ります */
  zoomImage: (alt: string) => string;
  /** 名前のない図では、空の文字を受け取ります */
  zoomDiagram: (name: string) => string;
  zoomed: string;
  zoomClose: string;
  copyLink: (title: string) => string;
  linkCopied: string;
  copyFailed: string;
  copyCode: string;
  codeCopied: string;
  backToTop: string;
  detailsOpenAll: string;
  detailsCloseAll: string;
  diagramLoading: string;
  /** 表示する言語の書き方にした日付を受け取ります */
  updated: (date: string) => string;
  related: string;
  newTab: string;
  printPage: string;
  printMenu: string;
  printThisPage: string;
  printSection: (title: string) => string;
  printAll: string;
  printPageCount: (count: number) => string;
  printPreparing: (progress: { done: number; total: number }) => string;
  printContents: string;
  downloadMarkdown: string;
  feedbackQuestion: string;
  feedbackYes: string;
  feedbackNo: string;
  feedbackThanks: string;
  searchHits: (hits: { query: string; count: number }) => string;
  searchHitsPrevious: string;
  searchHitsNext: string;
  searchHitsClear: string;
}

/** `new MdPagesViewer()` のオプション。要素のプロパティとしても使えます */
export interface MdPagesViewerOptions {
  /** ページのデータ、またはそれを返す URL */
  pages?: MdPage[] | string;
  /** 表示するページの ID。`"login#手順"` のように書くと、そのページの見出しを開きます */
  currentId?: string | number | null;
  /** `md` のページの相対パスの基準（初期値は組み込み先ページの URL） */
  baseUrl?: string;
  /** 画像のパスとページのデータを受け取り、表示用の URL を返す関数 */
  imageResolver?: (path: string, page: MdPage) => string;
  /** ページの一覧と本文の取得に使う関数 */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** URL に反映するクエリの名前（初期値は `"page"`）。`false` で反映しません */
  urlParam?: string | false;
  /** 表示領域の中に追加する CSS */
  styles?: string;
  /** 画面の文言の言語（初期値は `"ja"`） */
  locale?: 'ja' | 'en' | 'zh-CN' | 'zh-TW' | 'ko' | (string & {});
  /** 画面の文言を1つずつ置き換えます */
  texts?: Partial<MdPagesViewerTexts>;
  /** `true` で、本文の最後に「このページは役に立ちましたか？」を出します（初期値は出さない） */
  feedback?: boolean;
  /** `false` で、ツールバーの PDF のボタンを出しません */
  printButton?: boolean;
  /** `false` で、ツールバーの Markdown のボタンを出しません */
  markdownButton?: boolean;
  /** 検索の結果を選んだとき、本文の語に付ける印の形（初期値は `"bar"`） */
  searchMark?: 'bar' | 'nav' | 'mark' | 'off' | false;
  /** `false` で、コードのコピーボタンを出しません */
  codeCopyButton?: boolean;
  /** `false` で、検索のために `src` のページの本文を取得しません */
  searchSrc?: boolean;
  /** `false` で、上へ戻るボタンを出しません */
  backToTopButton?: boolean;
  /** `false` で、← → キーで前後のページへ移りません */
  arrowKeys?: boolean;
  /** `false` で、コードを言語に合わせて色分けしません */
  codeHighlight?: boolean;
  /** 図（mermaid）を描く Mermaid の ES モジュールの URL。`false` で図にしません */
  mermaidSrc?: string | false;
  /** draw.io の図を描くビューアーの URL。`false` で図にしません */
  drawioSrc?: string | false;
  /** `true` で、本文の塊に元の Markdown の行の番号を付けます（初期値は付けない） */
  sourceLines?: boolean;
}

/** 要素が送るイベントと、その `event.detail` */
export interface MdPagesViewerEventMap extends HTMLElementEventMap {
  /** 表示するページが変わったとき（最初の表示を含む） */
  'mpv-pagechange': CustomEvent<{ id: string; title: string | null; previousId: string | null; found: boolean }>;
  /** 検索の語が決まったときと、結果を選んだとき */
  'mpv-search': CustomEvent<{ query: string; resultCount: number }>;
  /** 見出しへのリンクのボタンを押したとき。`preventDefault()` で取り消せます */
  'mpv-copylink': CustomEvent<{ id: string; hash: string; url: string }>;
  /** コードのコピーボタンを押したとき。`preventDefault()` で取り消せます */
  'mpv-copycode': CustomEvent<{ id: string; language: string | null; code: string }>;
  /** 印刷する範囲を選んだとき。`preventDefault()` で取り消せます */
  'mpv-print': CustomEvent<{ id: string | null; scope: 'page' | 'section' | 'all'; pageIds: string[] }>;
  /** Markdown のボタンを押したとき。`preventDefault()` で取り消せます */
  'mpv-download': CustomEvent<{ id: string; fileName: string; markdown: string }>;
  /** 「このページは役に立ちましたか？」に答えたとき */
  'mpv-feedback': CustomEvent<{ id: string; title: string; helpful: boolean }>;
}

/** `<md-pages-viewer>` の要素 */
export interface MdPagesViewerElement extends HTMLElement, MdPagesViewerOptions {
  addEventListener<K extends keyof MdPagesViewerEventMap>(type: K, listener: (this: MdPagesViewerElement, event: MdPagesViewerEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof MdPagesViewerEventMap>(type: K, listener: (this: MdPagesViewerElement, event: MdPagesViewerEventMap[K]) => unknown, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

/** 指定した要素の中身を `<md-pages-viewer>` に置き換えます */
export class MdPagesViewer {
  /**
   * @param target 要素またはセレクタ。中身が置き換わります
   * @param options 最初のオプション。表示後の変更は `element` のプロパティで行います
   */
  constructor(target: Element | string, options?: MdPagesViewerOptions);
  /** 作った要素 */
  element: MdPagesViewerElement;
}

declare global {
  interface HTMLElementTagNameMap {
    'md-pages-viewer': MdPagesViewerElement;
  }
}
