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
  if (!diagrams) {
    // 図は描かない（ネットから読み込まない）：コードのまま出す
    viewer.mermaidSrc = false;
    viewer.drawioSrc = false;
  }
  document.body.append(viewer);

  let base = null; // 本文の相対パスの基準（URL）
  const scroller = () => viewer.shadowRoot?.querySelector('.mpv-main');

  // 本文のリンク：ほかのファイルへの相対パスはエディターで開き、外のサイトはブラウザーで開く。
  // ビューアーの中のリンク（見出しへ・目次）は、ビューアーに任せる。
  viewer.addEventListener(
    'click',
    (event) => {
      if (event.button !== 0) return;
      const link = event.composedPath().find((node) => node instanceof HTMLAnchorElement && node.hasAttribute('href'));
      if (!link || link.dataset.mpvToc !== undefined || ['page', 'hash'].includes(link.dataset.mpvLink)) return;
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
    else if (data.type === 'update') update(data);
    else if (data.type === 'reveal') keep(headingAnchor(data.hash));
  });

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

  vscode.postMessage({ type: 'ready' });
})();
