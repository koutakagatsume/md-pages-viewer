// プレビューの Webview の中：拡張機能の本体から届いた Markdown を、md-pages-viewer の1ページにして出す。
(() => {
  'use strict';
  const vscode = acquireVsCodeApi();
  const script = document.currentScript;
  const locale = script?.dataset.locale || 'en';
  const diagrams = script?.dataset.diagrams !== 'off';

  // ビューアーの中に足す CSS。
  const STYLES = `
    /* 1つのファイルだけなので、左のページ一覧と、その開閉のボタンは出さない */
    .mpv-sidebar,
    .mpv-sidebar-toggle {
      display: none !important;
    }
    .mpv-main {
      border-left: 0;
    }
    /* コードは、エディターと同じ字体にする */
    .mpv-content :is(pre, code) {
      font-family: var(--vscode-editor-font-family, ui-monospace, monospace);
    }
    /* 横に開いたプレビューは幅が狭いことが多いので、560px までは右に目次を残す
       （ライブラリは、幅が 768px より狭いと、目次を本文の上に畳む） */
    @container (min-width: 560px) and (max-width: 767.98px) {
      .mpv-layout {
        grid-template-columns: 0 minmax(0, 1fr) auto;
      }
      .mpv-main {
        grid-column: 2;
      }
      .mpv-toc {
        display: block;
        width: 200px;
        /* 左の線の 1px 分、中身がはみ出して横のスクロールバーが出ないように
           （ライブラリも、幅が 768px 以上のときは同じにしている） */
        overflow-x: hidden;
      }
      .mpv-toc > * {
        box-sizing: border-box;
        width: 200px;
      }
      .mpv-toc-mobile {
        display: none;
      }
    }
  `;

  const viewer = document.createElement('md-pages-viewer');
  viewer.urlParam = false; // Webview には URL の欄がない
  viewer.printButton = false; // Webview の中では印刷できない
  viewer.markdownButton = false; // 中身はエディターにある
  viewer.locale = locale;
  viewer.styles = STYLES;
  // 本文の塊に、元の Markdown の行の番号を付ける（プレビューから直すときに、元の場所を知るため）
  viewer.sourceLines = true;
  if (!diagrams) {
    // 図は描かない（ネットから読み込まない）：コードのまま出す
    viewer.mermaidSrc = false;
    viewer.drawioSrc = false;
  }
  document.body.append(viewer);

  let base = null; // 本文の相対パスの基準（URL）
  let editing = null; // プレビューから直す仕組み（edit.js）
  const scroller = () => viewer.shadowRoot?.querySelector('.mpv-main');

  // 本文のリンク：ほかのファイルへの相対パスはエディターで開き、外のサイトはブラウザーで開く。
  // ビューアーの中のリンク（見出しへ・目次）は、ビューアーに任せる。
  viewer.addEventListener(
    'click',
    (event) => {
      if (event.button !== 0) return;
      // 直している所の中のリンクは開かない（文字のカーソルを動かすだけ）
      if (event.composedPath().some((node) => node instanceof HTMLElement && node.isContentEditable)) return;
      const link = event.composedPath().find((node) => node instanceof HTMLAnchorElement && node.hasAttribute('href'));
      // 本文の外のリンク（検索の結果・目次）はビューアーの物。その行き先はこのページのアドレスなので、
      // アドレスが https の環境（ブラウザーで使う VS Code など）では、外のサイトと取り違えてしまう。
      if (!link || !link.closest('.mpv-content') || ['page', 'hash'].includes(link.dataset.mpvLink)) return;
      const raw = link.getAttribute('href');
      if (raw.startsWith('#') || raw.startsWith('?')) return;
      let url;
      try {
        url = new URL(link.href);
      } catch {
        return;
      }
      // 文字列のままでは比べない：拡張機能から届く基準は「file%2B.vscode-resource…」の形で、
      // ブラウザーはリンクの URL のホストを「file+.vscode-resource…」に直すため。
      if (base && url.origin === base.origin && url.pathname.startsWith(base.pathname)) {
        event.preventDefault();
        event.stopPropagation();
        vscode.postMessage({ type: 'openFile', path: url.pathname.slice(base.pathname.length) + url.hash });
      } else if (/^(https?|mailto|tel):$/i.test(url.protocol)) {
        event.preventDefault();
        event.stopPropagation();
        vscode.postMessage({ type: 'openExternal', href: url.href });
      }
    },
    true,
  );

  window.addEventListener('message', ({ data }) => {
    if (!data || typeof data !== 'object') return;
    if (data.type === 'scheme') setScheme(data.scheme);
    else if (data.type === 'update') {
      editing?.update(data);
      update(data);
    } else if (data.type === 'reveal') keep(headingAnchor(data.hash));
    else if (data.type === 'texts') editing?.setTexts(data.texts);
    else if (data.type === 'editResult') editing?.result(data);
  });

  // ---- ツールバーの明るさのボタン ----
  // 検索の欄の右（目次の開閉の左）に、ツールバーのほかのボタンと同じ見た目で置く。
  // 今が黒なら太陽（押すと白）、今が白なら月（押すと黒）。押すと拡張機能に知らせ、
  // 拡張機能が設定に覚えてから、scheme の知らせで明るさを返す（タブの右上のボタンと同じ流れ）。
  const SCHEME_LABELS = {
    ja: { light: 'プレビューを白で表示', dark: 'プレビューを黒で表示' },
    en: { light: 'Show Preview in Light', dark: 'Show Preview in Dark' },
    'zh-CN': { light: '以浅色显示预览', dark: '以深色显示预览' },
    'zh-TW': { light: '以淺色顯示預覽', dark: '以深色顯示預覽' },
    ko: { light: '미리 보기를 밝게 표시', dark: '미리 보기를 어둡게 표시' },
  };
  const SVG_NS = 'http://www.w3.org/2000/svg';
  // ライブラリのアイコンと同じ描き方（24 の枠・18px・線の太さ 1.8・丸い端）
  function icon(shapes) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    const base = { viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' };
    for (const [name, value] of Object.entries(base)) svg.setAttribute(name, value);
    for (const [tag, attributes] of shapes) {
      const shape = document.createElementNS(SVG_NS, tag);
      for (const [name, value] of Object.entries(attributes)) shape.setAttribute(name, value);
      svg.append(shape);
    }
    return svg;
  }
  const SUN = () => icon([['circle', { cx: '12', cy: '12', r: '4' }], ['path', { d: 'M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4' }]]);
  const MOON = () => icon([['path', { d: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z' }]]);
  let schemeButton = null;

  function addSchemeButton() {
    const toolbar = viewer.shadowRoot?.querySelector('.mpv-toolbar');
    if (!toolbar) return;
    schemeButton = document.createElement('button');
    schemeButton.type = 'button';
    schemeButton.className = 'mpv-tool mpv-scheme-toggle';
    schemeButton.setAttribute('part', 'scheme-toggle');
    schemeButton.addEventListener('click', () => vscode.postMessage({ type: 'chooseScheme', scheme: schemeButton.dataset.next }));
    toolbar.insertBefore(schemeButton, toolbar.querySelector('.mpv-print-button'));
    // VS Code のテーマが替わったとき（body の class）と、白・黒を選んだとき（data-scheme）に、向きを直す
    new MutationObserver(updateSchemeButton).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-scheme'] });
    updateSchemeButton();
  }

  /** 今プレビューに出ている明るさ：白・黒を選んでいればそれ、なければ VS Code のテーマ。 */
  function shownScheme() {
    const chosen = document.body.dataset.scheme;
    if (chosen === 'light' || chosen === 'dark') return chosen;
    const light = document.body.classList.contains('vscode-light') || document.body.classList.contains('vscode-high-contrast-light');
    return light ? 'light' : 'dark';
  }

  function updateSchemeButton() {
    if (!schemeButton) return;
    const next = shownScheme() === 'dark' ? 'light' : 'dark';
    const labels = SCHEME_LABELS[locale] || SCHEME_LABELS.en;
    schemeButton.dataset.next = next;
    schemeButton.title = labels[next];
    schemeButton.setAttribute('aria-label', labels[next]);
    schemeButton.replaceChildren(next === 'light' ? SUN() : MOON());
  }

  // ---- Ctrl+F（Mac は Cmd+F）で検索の欄へ ----
  // ライブラリは、Web ページでは Ctrl+F をブラウザーのページ内検索に任せ、検索の欄へは「/」で移す。
  // Webview にはページ内検索がない（VS Code は、Ctrl+F でブラウザーの検索が開かないように止めて、
  // VS Code のキーの割り当てに渡すだけ）ので、プレビューを選んでいるときの Ctrl+F は検索の欄へ移す。
  // 欄に語が入っていれば、その語を選ぶ（続けて打つと、書き替えられる）。
  const MAC = /^(Mac|iPhone|iPad)/.test(navigator.platform);

  function isFindKey(event) {
    const modifier = MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    // F の判定は、VS Code の Webview の土台と同じ（keyCode 70）
    return modifier && !event.altKey && !event.shiftKey && !event.isComposing && event.keyCode === 70;
  }

  function addFindKey() {
    const search = viewer.shadowRoot?.querySelector('.mpv-search');
    if (!search) return;
    // 読み上げにも、使えるキーを知らせる（ライブラリが入れている「/」に足す）
    const keys = (search.getAttribute('aria-keyshortcuts') || '').split(' ').filter(Boolean);
    search.setAttribute('aria-keyshortcuts', [...keys, MAC ? 'Meta+F' : 'Control+F'].join(' '));
    document.addEventListener(
      'keydown',
      (event) => {
        if (!isFindKey(event)) return;
        search.focus();
        // 大きく出した図の上など、欄へ移れないときは何もしない
        if (viewer.shadowRoot.activeElement !== search) return;
        event.preventDefault();
        search.select();
      },
      true,
    );
  }

  // プレビューの明るさ：白・黒を選んだときは body に印を付け、VS Code に合わせるときは外す。
  // ビューアーは body の属性が変わると明暗を見直し、Mermaid の図もその色で描き直す。
  function setScheme(scheme) {
    if (scheme === 'light' || scheme === 'dark') document.body.dataset.scheme = scheme;
    else delete document.body.dataset.scheme;
  }

  function update(data) {
    // 書き換えで描き直すときは読んでいた位置を、文書が替わったときは # の先の見出しか先頭を出す
    // （ビューアーは、同じページの中身を差し替えたときはスクロールの位置を残すので、先頭へは自分で戻す）。
    const anchor = data.top ? headingAnchor(data.hash) ?? { id: null, y: 0 } : readingAnchor();
    base = new URL(data.baseUrl);
    viewer.baseUrl = data.baseUrl;
    viewer.pages = [{ id: 'doc', parentId: null, title: data.title, md: data.md }];
    if (anchor) keep(anchor);
  }

  const HEADINGS = '.mpv-content :is(h1, h2, h3, h4, h5, h6)[id]';

  // 読んでいる位置：画面の上端にいちばん近い見出し（画面の上半分まで）と、上端からの距離。
  // スクロールの量（数値）では覚えない：描き直した直後は図がまだ描かれておらず、
  // 図が描かれて高さが変わると、同じ数値でも別の所が出るため。
  function readingAnchor() {
    const main = scroller();
    if (!main) return null;
    const top = main.getBoundingClientRect().top;
    let anchor = { id: null, y: -main.scrollTop };
    let best = Infinity;
    for (const heading of viewer.shadowRoot.querySelectorAll(HEADINGS)) {
      const y = heading.getBoundingClientRect().top - top;
      if (y > main.clientHeight / 2) break;
      if (Math.abs(y) < best) {
        best = Math.abs(y);
        anchor = { id: heading.id, y };
      }
    }
    return anchor;
  }

  // # の先の見出し：画面の上端に少しだけ間をあけて出す（目次でもその見出しが選ばれる所）。
  function headingAnchor(hash) {
    return hash ? { id: String(hash), y: 8 } : null;
  }

  // 図が描き終わって高さが落ち着くまで、その見出しを同じ所に合わせ続ける。
  // 途中でユーザーがスクロールしたら、そこでやめる。
  let keeping = 0; // 合わせ続けている回の番号（新しい回が始まったら、前の回はやめる）
  function keep(anchor) {
    if (!anchor) return;
    const turn = ++keeping;
    const started = performance.now();
    let height = -1;
    let still = started;
    let placed = null; // 前の回で合わせたスクロールの位置
    let stopped = false;
    const stop = () => (stopped = true);
    const breakers = ['wheel', 'keydown', 'pointerdown', 'touchstart'];
    for (const type of breakers) window.addEventListener(type, stop, { capture: true });
    const step = () => {
      const main = scroller();
      if (turn !== keeping) stopped = true;
      if (main && !stopped) {
        const total = main.scrollHeight;
        // 高さが変わっていないのに、合わせた所から動いていたら、ユーザーが（スクロールバーなどで）スクロールした
        if (placed !== null && total === height && Math.abs(main.scrollTop - placed) > 1) {
          stopped = true;
        } else {
          const heading = anchor.id === null ? null : findHeading(anchor.id);
          if (heading) main.scrollTop += heading.getBoundingClientRect().top - main.getBoundingClientRect().top - anchor.y;
          else if (anchor.id === null) main.scrollTop = -anchor.y;
          placed = main.scrollTop;
          if (total !== height) {
            height = total;
            still = performance.now();
          }
        }
      }
      const now = performance.now();
      if (!stopped && now - still < 600 && now - started < 5000) {
        requestAnimationFrame(step);
        return;
      }
      for (const type of breakers) window.removeEventListener(type, stop, { capture: true });
      // 高さが変わっただけではスクロールの出来事が起きず、ビューアーが目次の強調を
      // 決め直さないので、決め直させる。
      main?.dispatchEvent(new Event('scroll'));
    };
    requestAnimationFrame(step);
  }

  function findHeading(id) {
    for (const heading of viewer.shadowRoot?.querySelectorAll(HEADINGS) ?? []) if (heading.id === id) return heading;
    return null;
  }

  // プレビューから直す仕組み（edit.js が先に読み込まれている）
  if (typeof window.mdPagesViewerEditing === 'function') {
    editing = window.mdPagesViewerEditing({ viewer, post: (message) => vscode.postMessage(message), mac: MAC });
    viewer.styles = STYLES + editing.styles;
  }

  addSchemeButton();
  addFindKey();
  vscode.postMessage({ type: 'ready' });
})();
