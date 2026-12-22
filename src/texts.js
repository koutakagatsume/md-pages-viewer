// The words on the viewer's own screen (spec 5.10): built in for a few
// languages, chosen with `locale`, and any of them replaced one by one with
// `texts`. Page titles and bodies are the host's and are never translated.

/**
 * Every key a locale has. A function takes the number or the search words
 * it shows (`toggle` takes the page's title, `zoomImage` the image's
 * alternative text, "" when it has none, `footnoteRef` the footnote's number,
 * `copyLink` the heading's words,
 * `updated` the date, already written the way of the language, `searchHits`
 * an object with the search words as typed and how many places are marked,
 * `{ query, count }`); every other value is a string.
 */
const JA = {
  loading: '読み込み中…',
  failed: '読み込めませんでした',
  retry: '再読み込み',
  notFound: 'ページが見つかりません',
  noPages: 'ページがありません',
  pageList: 'ページ一覧',
  columnPages: 'ページ',
  columnContent: '内容',
  toc: '目次',
  breadcrumb: 'パンくずリスト',
  toggle: (title) => `${title} 開閉`,
  chapters: (count) => `${count}章`,
  childPages: (count) => `${count}ページ`,
  search: '検索',
  searchLabel: 'ページを検索',
  searching: '検索しています…',
  noResults: (query) => `「${query}」に一致するページはありません`,
  sidebarClose: 'ページ一覧を閉じる',
  sidebarOpen: 'ページ一覧を開く',
  tocClose: '目次を閉じる',
  tocOpen: '目次を開く',
  viewCard: 'カード表示',
  viewList: '一覧表示',
  pager: '前後のページ',
  previous: '前へ',
  next: '次へ',
  calloutNote: '補足',
  calloutTip: 'ヒント',
  calloutImportant: '重要',
  calloutWarning: '注意',
  calloutCaution: '警告',
  footnotes: '脚注',
  footnoteRef: (number) => `脚注 ${number}`,
  footnoteBack: '本文に戻る',
  zoomImage: (alt) => (alt ? `画像を拡大：${alt}` : '画像を拡大'),
  zoomDiagram: (name) => (name ? `図を拡大：${name}` : '図を拡大'),
  zoomed: '拡大した画像',
  zoomClose: '閉じる',
  copyLink: (title) => `「${title}」へのリンクをコピー`,
  linkCopied: 'リンクをコピーしました',
  copyFailed: 'コピーできませんでした',
  copyCode: 'コードをコピー',
  codeCopied: 'コピーしました',
  backToTop: 'ページの先頭へ',
  detailsOpenAll: 'すべて開く',
  detailsCloseAll: 'すべて閉じる',
  diagramLoading: '図を読み込んでいます…',
  updated: (date) => `最終更新：${date}`,
  related: '関連リソース',
  newTab: '（新しいタブで開く）',
  printPage: 'PDF に保存・印刷する',
  printMenu: 'PDF に保存・印刷するページ',
  printThisPage: 'このページ',
  printSection: (title) => `「${title}」のページをまとめて`,
  printAll: 'すべてのページ',
  printPageCount: (count) => `${count} ページ`,
  printPreparing: ({ done, total }) => `ページを用意しています（${done} / ${total}）…`,
  printContents: '目次',
  downloadMarkdown: 'このページの Markdown をダウンロード',
  feedbackQuestion: 'このページは役に立ちましたか？',
  feedbackYes: 'はい',
  feedbackNo: 'いいえ',
  feedbackThanks: 'ご意見ありがとうございました。',
  searchHits: ({ query, count }) => `「${query}」に一致する所に印を付けています（${count}か所）`,
  searchHitsPrevious: '前へ',
  searchHitsNext: '次へ',
  searchHitsClear: '印を消す',
};

const EN = {
  loading: 'Loading…',
  failed: 'Could not load',
  retry: 'Try again',
  notFound: 'Page not found',
  noPages: 'No pages',
  pageList: 'Pages',
  columnPages: 'Pages',
  columnContent: 'Description',
  toc: 'Contents',
  breadcrumb: 'Breadcrumb',
  toggle: (title) => `Toggle ${title}`,
  chapters: (count) => (count === 1 ? '1 chapter' : `${count} chapters`),
  childPages: (count) => (count === 1 ? '1 page' : `${count} pages`),
  search: 'Search',
  searchLabel: 'Search pages',
  searching: 'Searching…',
  noResults: (query) => `No pages match “${query}”`,
  sidebarClose: 'Hide pages',
  sidebarOpen: 'Show pages',
  tocClose: 'Hide contents',
  tocOpen: 'Show contents',
  viewCard: 'Card view',
  viewList: 'List view',
  pager: 'Previous and next pages',
  previous: 'Previous',
  next: 'Next',
  calloutNote: 'Note',
  calloutTip: 'Tip',
  calloutImportant: 'Important',
  calloutWarning: 'Warning',
  calloutCaution: 'Caution',
  footnotes: 'Footnotes',
  footnoteRef: (number) => `Footnote ${number}`,
  footnoteBack: 'Back to the text',
  zoomImage: (alt) => (alt ? `Enlarge image: ${alt}` : 'Enlarge image'),
  zoomDiagram: (name) => (name ? `Enlarge diagram: ${name}` : 'Enlarge diagram'),
  zoomed: 'Enlarged image',
  zoomClose: 'Close',
  copyLink: (title) => `Copy link to “${title}”`,
  linkCopied: 'Link copied',
  copyFailed: 'Could not copy',
  copyCode: 'Copy code',
  codeCopied: 'Copied',
  backToTop: 'Back to top',
  detailsOpenAll: 'Expand all',
  detailsCloseAll: 'Collapse all',
  diagramLoading: 'Loading the diagram…',
  updated: (date) => `Last updated: ${date}`,
  related: 'Related resources',
  newTab: ' (opens in a new tab)',
  printPage: 'Save as PDF or print',
  printMenu: 'Pages to save as PDF or print',
  printThisPage: 'This page',
  printSection: (title) => `All pages in “${title}”`,
  printAll: 'All pages',
  printPageCount: (count) => (count === 1 ? '1 page' : `${count} pages`),
  printPreparing: ({ done, total }) => `Preparing the pages (${done} of ${total})…`,
  printContents: 'Contents',
  downloadMarkdown: 'Download this page as Markdown',
  feedbackQuestion: 'Was this page helpful?',
  feedbackYes: 'Yes',
  feedbackNo: 'No',
  feedbackThanks: 'Thank you for your feedback.',
  searchHits: ({ query, count }) => `Highlighting “${query}” (${count} ${count === 1 ? 'match' : 'matches'})`,
  searchHitsPrevious: 'Previous',
  searchHitsNext: 'Next',
  searchHitsClear: 'Clear highlights',
};

const ZH_CN = {
  loading: '加载中…',
  failed: '无法加载',
  retry: '重新加载',
  notFound: '找不到页面',
  noPages: '没有页面',
  pageList: '页面列表',
  columnPages: '页面',
  columnContent: '内容',
  toc: '目录',
  breadcrumb: '面包屑导航',
  toggle: (title) => `展开或折叠${title}`,
  chapters: (count) => `${count} 章`,
  childPages: (count) => `${count} 个页面`,
  search: '搜索',
  searchLabel: '搜索页面',
  searching: '正在搜索…',
  noResults: (query) => `没有与“${query}”匹配的页面`,
  sidebarClose: '隐藏页面列表',
  sidebarOpen: '显示页面列表',
  tocClose: '隐藏目录',
  tocOpen: '显示目录',
  viewCard: '卡片视图',
  viewList: '列表视图',
  pager: '上一页和下一页',
  previous: '上一页',
  next: '下一页',
  calloutNote: '备注',
  calloutTip: '提示',
  calloutImportant: '重要',
  calloutWarning: '注意',
  calloutCaution: '警告',
  footnotes: '脚注',
  footnoteRef: (number) => `脚注 ${number}`,
  footnoteBack: '返回正文',
  zoomImage: (alt) => (alt ? `放大图片：${alt}` : '放大图片'),
  zoomDiagram: (name) => (name ? `放大图表：${name}` : '放大图表'),
  zoomed: '放大的图片',
  zoomClose: '关闭',
  copyLink: (title) => `复制“${title}”的链接`,
  linkCopied: '已复制链接',
  copyFailed: '无法复制',
  copyCode: '复制代码',
  codeCopied: '已复制',
  backToTop: '返回顶部',
  detailsOpenAll: '全部展开',
  detailsCloseAll: '全部收起',
  diagramLoading: '正在加载图表…',
  updated: (date) => `最后更新：${date}`,
  related: '相关资源',
  newTab: '（在新标签页中打开）',
  printPage: '另存为 PDF 或打印',
  printMenu: '要另存为 PDF 或打印的页面',
  printThisPage: '此页',
  printSection: (title) => `“${title}”中的全部页面`,
  printAll: '全部页面',
  printPageCount: (count) => `${count} 页`,
  printPreparing: ({ done, total }) => `正在准备页面（${done} / ${total}）…`,
  printContents: '目录',
  downloadMarkdown: '下载此页的 Markdown',
  feedbackQuestion: '此页面对您有帮助吗？',
  feedbackYes: '是',
  feedbackNo: '否',
  feedbackThanks: '感谢您的反馈。',
  searchHits: ({ query, count }) => `已标记与“${query}”匹配的位置（${count} 处）`,
  searchHitsPrevious: '上一个',
  searchHitsNext: '下一个',
  searchHitsClear: '清除标记',
};

const ZH_TW = {
  loading: '載入中…',
  failed: '無法載入',
  retry: '重新載入',
  notFound: '找不到頁面',
  noPages: '沒有頁面',
  pageList: '頁面清單',
  columnPages: '頁面',
  columnContent: '內容',
  toc: '目錄',
  breadcrumb: '導覽路徑',
  toggle: (title) => `展開或收合${title}`,
  chapters: (count) => `${count} 章`,
  childPages: (count) => `${count} 個頁面`,
  search: '搜尋',
  searchLabel: '搜尋頁面',
  searching: '搜尋中…',
  noResults: (query) => `沒有符合「${query}」的頁面`,
  sidebarClose: '隱藏頁面清單',
  sidebarOpen: '顯示頁面清單',
  tocClose: '隱藏目錄',
  tocOpen: '顯示目錄',
  viewCard: '卡片檢視',
  viewList: '清單檢視',
  pager: '上一頁與下一頁',
  previous: '上一頁',
  next: '下一頁',
  calloutNote: '備註',
  calloutTip: '提示',
  calloutImportant: '重要',
  calloutWarning: '注意',
  calloutCaution: '警告',
  footnotes: '註腳',
  footnoteRef: (number) => `註腳 ${number}`,
  footnoteBack: '返回內文',
  zoomImage: (alt) => (alt ? `放大圖片：${alt}` : '放大圖片'),
  zoomDiagram: (name) => (name ? `放大圖表：${name}` : '放大圖表'),
  zoomed: '放大的圖片',
  zoomClose: '關閉',
  copyLink: (title) => `複製「${title}」的連結`,
  linkCopied: '已複製連結',
  copyFailed: '無法複製',
  copyCode: '複製程式碼',
  codeCopied: '已複製',
  backToTop: '回到頁首',
  detailsOpenAll: '全部展開',
  detailsCloseAll: '全部收合',
  diagramLoading: '正在載入圖表…',
  updated: (date) => `最後更新：${date}`,
  related: '相關資源',
  newTab: '（在新分頁中開啟）',
  printPage: '另存為 PDF 或列印',
  printMenu: '要另存為 PDF 或列印的頁面',
  printThisPage: '此頁',
  printSection: (title) => `「${title}」中的全部頁面`,
  printAll: '全部頁面',
  printPageCount: (count) => `${count} 頁`,
  printPreparing: ({ done, total }) => `正在準備頁面（${done} / ${total}）…`,
  printContents: '目錄',
  downloadMarkdown: '下載此頁的 Markdown',
  feedbackQuestion: '這個頁面對您有幫助嗎？',
  feedbackYes: '是',
  feedbackNo: '否',
  feedbackThanks: '感謝您的意見。',
  searchHits: ({ query, count }) => `已標示與「${query}」相符的位置（${count} 處）`,
  searchHitsPrevious: '上一個',
  searchHitsNext: '下一個',
  searchHitsClear: '清除標示',
};

const KO = {
  loading: '불러오는 중…',
  failed: '불러올 수 없습니다',
  retry: '다시 불러오기',
  notFound: '페이지를 찾을 수 없습니다',
  noPages: '페이지가 없습니다',
  pageList: '페이지 목록',
  columnPages: '페이지',
  columnContent: '내용',
  toc: '목차',
  breadcrumb: '이동 경로',
  toggle: (title) => `${title} 펼치기/접기`,
  chapters: (count) => `${count}장`,
  childPages: (count) => `${count}개 페이지`,
  search: '검색',
  searchLabel: '페이지 검색',
  searching: '검색 중…',
  noResults: (query) => `“${query}”에 해당하는 페이지가 없습니다`,
  sidebarClose: '페이지 목록 닫기',
  sidebarOpen: '페이지 목록 열기',
  tocClose: '목차 닫기',
  tocOpen: '목차 열기',
  viewCard: '카드 보기',
  viewList: '목록 보기',
  pager: '이전 페이지와 다음 페이지',
  previous: '이전',
  next: '다음',
  calloutNote: '참고',
  calloutTip: '팁',
  calloutImportant: '중요',
  calloutWarning: '주의',
  calloutCaution: '경고',
  footnotes: '각주',
  footnoteRef: (number) => `각주 ${number}`,
  footnoteBack: '본문으로 돌아가기',
  zoomImage: (alt) => (alt ? `이미지 확대: ${alt}` : '이미지 확대'),
  zoomDiagram: (name) => (name ? `다이어그램 확대: ${name}` : '다이어그램 확대'),
  zoomed: '확대한 이미지',
  zoomClose: '닫기',
  copyLink: (title) => `“${title}” 링크 복사`,
  linkCopied: '링크를 복사했습니다',
  copyFailed: '복사할 수 없습니다',
  copyCode: '코드 복사',
  codeCopied: '복사했습니다',
  backToTop: '맨 위로',
  detailsOpenAll: '모두 펼치기',
  detailsCloseAll: '모두 접기',
  diagramLoading: '다이어그램을 불러오는 중…',
  updated: (date) => `마지막 업데이트: ${date}`,
  related: '관련 리소스',
  newTab: ' (새 탭에서 열림)',
  printPage: 'PDF로 저장하거나 인쇄',
  printMenu: 'PDF로 저장하거나 인쇄할 페이지',
  printThisPage: '이 페이지',
  printSection: (title) => `'${title}'의 모든 페이지`,
  printAll: '모든 페이지',
  printPageCount: (count) => `${count}페이지`,
  printPreparing: ({ done, total }) => `페이지를 준비하는 중 (${done} / ${total})…`,
  printContents: '목차',
  downloadMarkdown: '이 페이지의 Markdown 다운로드',
  feedbackQuestion: '이 페이지가 도움이 되었나요?',
  feedbackYes: '예',
  feedbackNo: '아니요',
  feedbackThanks: '의견을 보내 주셔서 감사합니다.',
  searchHits: ({ query, count }) => `“${query}”에 해당하는 곳을 표시하고 있습니다(${count}곳)`,
  searchHitsPrevious: '이전',
  searchHitsNext: '다음',
  searchHitsClear: '표시 지우기',
};

export const DEFAULT_LOCALE = 'ja';
export const LOCALES = { ja: JA, en: EN, 'zh-CN': ZH_CN, 'zh-TW': ZH_TW, ko: KO };

/**
 * The built-in locale a language tag names, or null. Case and "_" for "-"
 * do not matter; a longer tag finds its language ("en-US" is "en"). Chinese
 * in traditional characters ("zh-Hant", "zh-HK", "zh-MO") is "zh-TW"; any
 * other Chinese ("zh", "zh-Hans", "zh-SG") is "zh-CN".
 * @param {string} tag
 */
export function findLocale(tag) {
  const lower = tag.trim().replace(/_/g, '-').toLowerCase();
  const subtags = lower.split('-');
  if (subtags[0] === 'zh') {
    return subtags.some((subtag) => ['hant', 'tw', 'hk', 'mo'].includes(subtag)) ? 'zh-TW' : 'zh-CN';
  }
  return Object.keys(LOCALES).find((name) => name.toLowerCase() === subtags[0]) ?? null;
}

/**
 * The words to show: those of `locale` (Japanese when it is not given or
 * not built in), with each entry of `texts` in place of the same key. An
 * entry that is not a key, or not a string where the locale has a string
 * and a function where it has a function, is warned about and skipped. A
 * function that throws or does not return a string gives the locale's
 * words for that call instead.
 * @param {unknown} locale
 * @param {unknown} texts
 * @param {(message: string) => void} warn
 * @returns {Record<string, string | ((value: unknown) => string)>}
 */
export function resolveTexts(locale, texts, warn) {
  let name = DEFAULT_LOCALE;
  if (typeof locale === 'string') {
    if (locale.trim() !== '') {
      const found = findLocale(locale);
      if (found) name = found;
      else warn(`locale "${locale}" is not built in; ${DEFAULT_LOCALE} is used. Built in: ${Object.keys(LOCALES).join(', ')}.`);
    }
  } else if (locale !== undefined && locale !== null) {
    warn('locale must be a string.');
  }
  const base = LOCALES[name];
  const words = { ...base };
  if (texts === undefined || texts === null) return words;
  if (typeof texts !== 'object' || Array.isArray(texts)) {
    warn('texts must be an object.');
    return words;
  }
  for (const [key, value] of Object.entries(texts)) {
    if (!Object.prototype.hasOwnProperty.call(base, key)) {
      warn(`texts has no "${key}".`);
      continue;
    }
    if (typeof base[key] === 'function') {
      if (typeof value !== 'function') {
        warn(`texts.${key} must be a function.`);
        continue;
      }
      words[key] = (arg) => {
        try {
          const result = value(arg);
          if (typeof result === 'string') return result;
          warn(`texts.${key} must return a string.`);
        } catch (error) {
          warn(`texts.${key} failed: ${error.message}`);
        }
        return base[key](arg);
      };
    } else if (typeof value === 'string') {
      words[key] = value;
    } else {
      warn(`texts.${key} must be a string.`);
    }
  }
  return words;
}
