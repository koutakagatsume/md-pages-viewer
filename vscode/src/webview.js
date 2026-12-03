// プレビューの Webview の HTML。拡張機能の本体と、Webview のテストの両方が使う。
//   cspSource：Webview が拡張機能やワークスペースのファイルを読む元（webview.cspSource）
//   viewerUri・editUri・scriptUri・styleUri：md-pages-viewer.js・edit.js・preview.js・preview.css の URL
//   locale：ビューアーの文言の言語（ja・en・zh-CN・zh-TW・ko）
//   scheme：プレビューの明るさ（auto：VS Code のテーマに合わせる・light：白・dark：黒）
//   diagrams：Mermaid と draw.io の図を描くか（描くときは、それぞれをネットから読み込む）
'use strict';

// 図を描くときに読み込む先（ライブラリの mermaidSrc・drawioSrc の初期値の置き場所）
const DIAGRAM_ORIGINS = ['https://cdn.jsdelivr.net', 'https://viewer.diagrams.net'];

function previewHtml({ cspSource, viewerUri, editUri, scriptUri, styleUri, locale, scheme = 'auto', diagrams = true }) {
  const remote = diagrams ? DIAGRAM_ORIGINS : [];
  const csp = [
    "default-src 'none'",
    `img-src ${cspSource} https: data: blob:`,
    `style-src ${cspSource} 'unsafe-inline'`,
    `font-src ${cspSource} https: data:`,
    `script-src ${[cspSource, ...remote].join(' ')}`,
    `connect-src ${remote.length ? remote.join(' ') : "'none'"}`,
  ].join('; ');
  return `<!doctype html>
<html lang="${attr(locale)}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${attr(csp)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${attr(styleUri)}">
<script src="${attr(viewerUri)}"></script>
<script src="${attr(editUri)}" defer></script>
<script src="${attr(scriptUri)}" data-locale="${attr(locale)}" data-diagrams="${diagrams ? 'on' : 'off'}" defer></script>
</head>
<body${schemeAttribute(scheme)}></body>
</html>`;
}

/** 白・黒を選んでいるときは、最初から body に印を付けておく（開いた直後にテーマの色がちらつかない）。 */
function schemeAttribute(scheme) {
  return scheme === 'light' || scheme === 'dark' ? ` data-scheme="${scheme}"` : '';
}

function attr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** VS Code の表示言語を、ビューアーの言語にする。 */
function viewerLocale(language) {
  const lang = String(language || '').toLowerCase();
  if (lang === 'zh-cn' || lang === 'zh-hans' || lang === 'zh-sg') return 'zh-CN';
  if (lang === 'zh-tw' || lang === 'zh-hant' || lang === 'zh-hk' || lang === 'zh-mo') return 'zh-TW';
  if (lang.startsWith('ko')) return 'ko';
  if (lang.startsWith('ja')) return 'ja';
  return 'en';
}

module.exports = { previewHtml, viewerLocale, DIAGRAM_ORIGINS };
