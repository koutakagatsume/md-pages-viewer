// Markdown -> sanitized DOM (spec 5.4, 5.9). Order follows spec 7.8:
// convert, resolve image/link paths, then sanitize. Heading ids are added by
// the caller after the result is inserted.

import { Marked, Renderer } from 'marked';
import createDOMPurify from 'dompurify';
import { resolveSrcset } from './paths.js';
import { highlightCode } from './highlight.js';

const escapeHtml = (value) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Where each block at the top of the body was written (sourceLines, spec 5.4):
// "first-last", the lines of the Markdown counted from 1. The renderers below
// put it on the block's first tag, after a key made for that one render, so
// the body's own HTML cannot pass a value off as ours (renderMarkdown keeps
// only the values with the key, and takes the key off).
export const LINES_ATTRIBUTE = 'data-mpv-lines';
const LINES = Symbol('lines');
// Marks the parts of footnotes (spec 5.4) the same way, until they are sanitized.
const NOTE_ATTRIBUTE = 'data-mpv-note';
const BLOCKS_WITH_LINES = ['heading', 'paragraph', 'table', 'list', 'blockquote', 'code', 'hr', 'html'];
// marked's own renderers, for the HTML the block would have had anyway.
const plain = new Renderer();

function withLines(type) {
  return function render(token) {
    const lines = token[LINES];
    if (!lines) return false;
    plain.options = this.options;
    plain.parser = this.parser;
    const html = plain[type](token);
    // Only a block that starts with a tag of its own (an HTML block may start
    // with a closing tag or a comment).
    return html.replace(/^(\s*<[a-zA-Z][\w:-]*)(?=[\s/>])/, `$1 ${LINES_ATTRIBUTE}="${lines}"`);
  };
}

const marked = new Marked({
  gfm: true,
  renderer: {
    // marked's own image renderer percent-encodes the path. imageResolver
    // must get the path exactly as written (spec 5.3), so keep it raw here;
    // it is resolved and sanitized afterwards.
    image({ href, title, text, tokens }) {
      const alt = tokens ? this.parser.parseInline(tokens, this.parser.textRenderer) : text;
      return `<img src="${escapeHtml(href)}" alt="${escapeHtml(alt)}"${title ? ` title="${escapeHtml(title)}"` : ''}>`;
    },
    ...Object.fromEntries(BLOCKS_WITH_LINES.map((type) => [type, withLines(type)])),
  },
});

// ---- footnotes: "[^1]" and "[^1]: the note", written as on GitHub (spec 5.4) ----

/**
 * The footnotes of the Markdown being rendered: `defs` as written, by name;
 * `used`, those referred to, in the order of their first references (their
 * numbers). marked's extensions below have no other place for it: a render
 * is one synchronous run, and starts it anew.
 */
let notes = { key: '', defs: new Map(), used: new Map() };
const noteName = (name) => name.toLowerCase();

marked.use({
  extensions: [
    {
      name: 'footnoteDef',
      level: 'block',
      // Ends a paragraph written right above.
      start(src) {
        const at = src.search(/\n {0,3}\[\^[^\]\s]+\]:/);
        return at < 0 ? undefined : at + 1;
      },
      // The note goes on in the lines indented by four spaces or a tab.
      tokenizer(src) {
        const match = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*([^\n]*(?:\n(?: {4}|\t)[^\n]*|\n[ \t]*(?=\n(?: {4}|\t)))*)(?:\n+|$)/.exec(src);
        if (!match) return undefined;
        const token = { type: 'footnoteDef', raw: match[0], tokens: [] };
        this.lexer.blockTokens(match[2].replace(/^(?: {4}|\t)/gm, ''), token.tokens);
        const name = noteName(match[1]);
        if (!notes.defs.has(name)) notes.defs.set(name, token);
        return token;
      },
      renderer: () => '',
    },
    {
      name: 'footnoteRef',
      level: 'inline',
      start(src) {
        const at = src.indexOf('[^');
        return at < 0 ? undefined : at;
      },
      // Without a note of that name it is not a reference: "[^1](url)" stays a
      // link. The notes are all known here: marked reads the text inside
      // blocks after all the blocks. Nor is it one in the text of a link or an
      // image (inLink).
      tokenizer(src) {
        const match = /^\[\^([^\]\s]+)\]/.exec(src);
        if (!match || this.lexer.state.inLink || !notes.defs.has(noteName(match[1]))) return undefined;
        return { type: 'footnoteRef', raw: match[0], name: noteName(match[1]) };
      },
      renderer({ name }) {
        let note = notes.used.get(name);
        if (!note) notes.used.set(name, (note = { number: notes.used.size + 1, refs: 0 }));
        note.refs += 1;
        // The word joiner keeps the number on the line of the word before it.
        return `<sup ${NOTE_ATTRIBUTE}="${notes.key}ref">\u2060<a id="${refId(note.number, note.refs)}" href="#${noteId(note.number)}">${note.number}</a></sup>`;
      },
    },
  ],
});

const noteId = (number) => `mpv-footnote-${number}`;
const refId = (number, ref) => `mpv-footnote-ref-${number}${ref > 1 ? `-${ref}` : ''}`;

/** The notes referred to, for the end of the body, each with a way back to every place that refers to it. */
function footnoteList() {
  let items = '';
  // A note may refer to others: `used` grows while they are rendered.
  const bodies = [];
  for (const [name, note] of notes.used) bodies.push([note, notes.defs.get(name)[LINES], marked.parser(notes.defs.get(name).tokens)]);
  for (const [{ number, refs }, lines, html] of bodies) {
    let back = '';
    for (let ref = 1; ref <= refs; ref++) back += ` <a ${NOTE_ATTRIBUTE}="${notes.key}back" href="#${refId(number, ref)}">\u21a9${ref > 1 ? `<sup>${ref}</sup>` : ''}</a>`;
    const end = html.search(/<\/p>\s*$/);
    items += `<li id="${noteId(number)}"${lines ? ` ${LINES_ATTRIBUTE}="${lines}"` : ''}>${end < 0 ? html + back : html.slice(0, end) + back + html.slice(end)}</li>`;
  }
  return items && `<section ${NOTE_ATTRIBUTE}="${notes.key}list"><ol>${items}</ol></section>`;
}

/** Our classes, parts and words on the footnotes, once sanitized. */
function finishFootnotes(root, labels) {
  for (const el of root.querySelectorAll(`[${NOTE_ATTRIBUTE}]`)) {
    const kind = el.getAttribute(NOTE_ATTRIBUTE);
    el.removeAttribute(NOTE_ATTRIBUTE);
    if (kind === 'list') {
      el.className = 'mpv-footnotes';
      el.setAttribute('part', 'footnotes');
      el.setAttribute('aria-label', labels.list ?? 'Footnotes');
      continue;
    }
    const link = kind === 'ref' ? el.querySelector('a') : el;
    // After an <a> left open in the body, the parser moves the number out of its <sup>.
    if (!link) continue;
    el.classList.add(`mpv-footnote-${kind}`);
    link.setAttribute('part', `footnote-${kind}`);
    link.setAttribute('aria-label', kind === 'ref' ? (labels.ref?.(Number(link.textContent)) ?? link.textContent) : (labels.back ?? 'Back'));
    const id = link.getAttribute('href').slice(1);
    link.setAttribute(`${MARK}link`, 'note');
    link.setAttribute(`${MARK}hash`, id);
  }
}

// ---- front matter: settings for other tools at the top of a file (spec 5.4) ----

const SETTING = /^["']?[A-Za-z_][\w.-]*["']?[ \t]*:(?:[ \t]|$)/;

/**
 * The Markdown without the settings ("title: ...") between two "---" at its
 * top, left as that many empty lines so the lines after them keep their
 * numbers. Only when the first line is one, right after "---", and every
 * other is one too or belongs to one (indented, a list item, a comment):
 * a body that begins with a rule stays as it is.
 */
function hideFrontMatter(markdown) {
  if (!/^\ufeff?---[ \t]*[\r\n]/.test(markdown)) return markdown;
  const lines = markdown.split(/\r\n|\r|\n/);
  const end = lines.findIndex((line, i) => i > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(line));
  if (end < 2) return markdown;
  const settings = lines.slice(1, end).filter((line, i) => i === 0 || !/^(?:[ \t]|#|- |$)/.test(line));
  return settings.every((line) => SETTING.test(line)) ? '\n'.repeat(end + 1) + lines.slice(end + 1).join('\n') : markdown;
}

/**
 * The HTML of the Markdown, with the lines of each block at the top (sourceLines).
 * marked reads "\r\n" and "\r" as one line break, as the lines are counted here.
 * Should a block's text not be found as written (marked joined it to the one
 * before), the blocks from there on get no lines rather than wrong ones.
 */
function parseWithLines(markdown, key) {
  const tokens = marked.lexer(markdown);
  const src = markdown.replace(/\r\n|\r/g, '\n');
  const breaks = (text) => (text.match(/\n/g) || []).length;
  let offset = 0;
  let line = 1;
  for (const token of tokens) {
    const start = src.indexOf(token.raw, offset);
    if (start < 0) break;
    line += breaks(src.slice(offset, start));
    const body = token.raw.replace(/\n+$/, '');
    if (body && (BLOCKS_WITH_LINES.includes(token.type) || token.type === 'footnoteDef')) token[LINES] = `${key}${line}-${line + breaks(body)}`;
    line += breaks(token.raw);
    offset = start + token.raw.length;
  }
  return marked.parser(tokens);
}

/** A key for one render's marks (lines, footnotes): nothing in the Markdown can know it. */
function renderKey() {
  const values = new Uint32Array(2);
  crypto.getRandomValues(values);
  return `${values[0].toString(36)}${values[1].toString(36)}:`;
}

// A page that enforces Trusted Types refuses plain strings for innerHTML.
// The string only goes into an inert <template> (nothing runs or loads there)
// and is sanitized before it reaches the page, so the policy can pass it
// through. The policy object stays private to this module.
const POLICY_NAME = 'md-pages-viewer';
let policy;
function trustedHtml(html) {
  if (policy === undefined) {
    policy = null;
    if (window.trustedTypes) {
      try {
        policy = window.trustedTypes.createPolicy(POLICY_NAME, { createHTML: (value) => value });
      } catch {
        console.warn(`[${POLICY_NAME}] Could not create the Trusted Types policy "${POLICY_NAME}". Add it to the trusted-types directive of the page's CSP.`);
      }
    }
  }
  return policy ? policy.createHTML(html) : html;
}

// Our own DOMPurify instance, so the hook below does not reach a copy the
// host page might use. None on a server, where nothing is rendered (spec 8).
const purify = typeof window === 'undefined' ? null : createDOMPurify(window);

// Attributes that open the top layer (popover, command/commandfor that can
// open a modal dialog, interest invokers). The top layer ignores the body's
// clipping, so content could cover the host page with them.
const TOP_LAYER_ATTRIBUTE = /^(popover|command|interest)/;
const IMAGE_SOURCE = { img: ['src', 'srcset'], source: ['srcset'], input: ['src'], image: ['href', 'xlink:href'] };
// Images loaded from CSS would skip imageResolver and the src/baseUrl rules.
// A backslash means a CSS escape (e.g. "u\rl(") that the browser decodes
// before reading the value, so such values are refused outright.
const CSS_IMAGE = /(url|image-set|image|src|element|cross-fade)\s*\(/i;
// SVG presentation attributes are read as CSS too; url() in them can load
// an outside image or SVG. A reference inside the document ("url(#id)") is fine.
const CSS_URL_ATTRIBUTES = new Set(['fill', 'stroke', 'mask', 'filter', 'clip-path', 'marker', 'marker-start', 'marker-mid', 'marker-end', 'cursor']);
const loadsOutside = (value) =>
  value.includes('\\') || [...value.matchAll(/url\s*\(\s*['"]?\s*([^'")\s]*)/gi)].some((m) => !m[1].startsWith('#'));

purify?.addHook('uponSanitizeAttribute', (node, data) => {
  const name = data.attrName;
  const value = data.attrValue;
  if (TOP_LAYER_ATTRIBUTE.test(name)) {
    data.keepAttr = false;
    return;
  }
  if (name === 'style' && (value.includes('\\') || CSS_IMAGE.test(value))) {
    data.keepAttr = false;
    return;
  }
  if (CSS_URL_ATTRIBUTES.has(name) && loadsOutside(value)) {
    data.keepAttr = false;
    return;
  }
  // imageResolver may return blob: URLs (images fetched with credentials).
  // DOMPurify drops unknown schemes, so keep blob: on image sources only.
  if ((IMAGE_SOURCE[node.localName] || []).includes(data.attrName) && data.attrValue.trim().startsWith('blob:')) {
    data.forceKeepAttr = true;
  }
});

/**
 * Colours each code block ("```js" and so on) whose language is known
 * (spec 5.4): its text becomes spans with hljs-* classes. Done before
 * sanitizing, so what highlight.js makes is sanitized like the rest.
 */
function highlightBlocks(root) {
  for (const code of root.querySelectorAll('pre > code[class*="language-"]')) {
    const language = (code.className.match(/(?:^|\s)language-(\S+)/) || [])[1];
    const html = highlightCode(code.textContent, language);
    if (html === null) continue;
    const parsed = root.ownerDocument.createElement('template');
    parsed.innerHTML = trustedHtml(html);
    code.replaceChildren(parsed.content);
  }
}

// Markers that tell the element how a link behaves. Any that come from the
// Markdown itself are removed first so content cannot forge them; ours are
// added after sanitizing, so DOMPurify's value checks (it drops values such
// as "-->") cannot strip them.
const MARK = 'data-mpv-';

// The most characters (spaces not counted) a table cell may have and still
// be kept on one line on a Chinese page: "电子邮件地址" (e-mail address).
const SHORT_CELL = 6;

/**
 * @param {string} markdown
 * @param {{
 *   image: (path: string) => string,
 *   link: (href: string) => {type: string, id?: string, hash?: string, url?: string},
 *   pageHref: (id: string, hash: string) => string,
 * }} resolve
 * @param {{inert?: boolean, calloutLabels?: Record<string, string>, footnoteLabels?: {list?: string, ref?: (number: number) => string, back?: string}, highlight?: boolean, sourceLines?: boolean}} [options]
 *   inert: keep the result in the template's document, which has no browsing
 *   context, so nothing in it ever loads (for reading text only). Otherwise
 *   the result belongs to the page's document. calloutLabels: the heading of
 *   each kind of callout (note, tip, important, warning, caution), in the
 *   viewer's language; a kind not given is headed by its name.
 *   footnoteLabels: the names, for screen readers, of the list of footnotes,
 *   of a reference to one and of the way back. highlight:
 *   colour the code blocks whose language is known (spec 5.4). sourceLines:
 *   mark each block at the top with the lines it was written on (spec 5.4).
 * @returns {DocumentFragment}
 */
export function renderMarkdown(markdown, resolve, { inert = false, calloutLabels = {}, footnoteLabels = {}, highlight = false, sourceLines = false } = {}) {
  const template = document.createElement('template');
  const key = renderKey();
  const shown = hideFrontMatter(markdown);
  notes = { key, defs: new Map(), used: new Map() };
  template.innerHTML = trustedHtml(sourceLines ? parseWithLines(shown, key) : marked.parse(shown));
  // Everything below works on this one tree and it is never serialized and
  // parsed again, so what we resolve is exactly what gets sanitized.
  const root = template.content.ownerDocument.createElement('div');
  root.append(template.content);
  // Parsed on its own, so a tag left open in the body does not take it in.
  template.innerHTML = trustedHtml(footnoteList());
  root.append(template.content);
  if (highlight) highlightBlocks(root);

  for (const el of root.querySelectorAll('*')) {
    for (const { name, value } of [...el.attributes]) {
      if (!name.startsWith(MARK)) continue;
      if ((name === LINES_ATTRIBUTE || name === NOTE_ATTRIBUTE) && value.startsWith(key)) el.setAttribute(name, value.slice(key.length));
      else el.removeAttribute(name);
    }
    // Our parts are found by these class names; content must not pose as
    // them (class names ignore case in quirks mode).
    for (const name of [...el.classList]) if (name.toLowerCase().startsWith('mpv-')) el.classList.remove(name);
    // SVG links may use xlink:href; move it to href so they are judged too.
    if (el.localName === 'a' && el.hasAttribute('xlink:href')) {
      if (!el.hasAttribute('href')) el.setAttribute('href', el.getAttribute('xlink:href'));
      el.removeAttribute('xlink:href');
    }
  }

  // source[src] belongs to video/audio, not images; picture uses srcset.
  for (const img of root.querySelectorAll('img[src], input[type="image" i][src]')) {
    img.setAttribute('src', resolve.image(img.getAttribute('src')));
  }
  for (const img of root.querySelectorAll('img[srcset], source[srcset]')) {
    img.setAttribute('srcset', resolveSrcset(img.getAttribute('srcset'), resolve.image));
  }
  for (const image of root.querySelectorAll('image')) {
    for (const name of ['href', 'xlink:href']) {
      if (image.hasAttribute(name)) image.setAttribute(name, resolve.image(image.getAttribute(name)));
    }
  }

  // How each link behaves, keyed by the element (it survives sanitizing in place).
  const links = new WeakMap();
  for (const a of root.querySelectorAll('a[href], area[href]')) {
    const link = resolve.link(a.getAttribute('href'));
    if (link.type === 'page') a.setAttribute('href', resolve.pageHref(link.id, link.hash));
    if (link.type === 'navigate' || link.type === 'external') a.setAttribute('href', link.url);
    links.set(a, link);
  }

  purify.sanitize(root, {
    IN_PLACE: true,
    // In place, DOMPurify parses no strings, so it needs no policy of its own
    // (a page limiting policy names has to allow only ours).
    TRUSTED_TYPES_POLICY: null,
    // style: would restyle our parts. dialog: opens in the top layer.
    // slot: would pull the host's children into the body. feImage: an image
    // outside imageResolver. form: would post its inputs elsewhere and move
    // the host's tab away (links to other origins open in a new tab instead).
    FORBID_TAGS: ['style', 'dialog', 'slot', 'feimage', 'form'],
    // part/exportparts: the host's ::part() rules would reach the body.
    // poster/background: images outside imageResolver.
    FORBID_ATTR: ['part', 'exportparts', 'poster', 'background'],
  });

  // A table wider than the body scrolls sideways in a box of its own, not
  // the whole body (spec 5.4). Added after sanitizing, so the class is ours;
  // the table itself stays a table (its role is kept for screen readers).
  for (const table of root.querySelectorAll('table')) {
    if (table.parentElement.closest('table')) continue;
    const box = root.ownerDocument.createElement('div');
    box.className = 'mpv-table-scroll';
    table.replaceWith(box);
    box.append(table);
  }

  // Browsers break Chinese anywhere, inside a short word too ("必填" as
  // 必 / 填): auto-phrase does nothing for it. A cell of a few characters is
  // marked so that, on a Chinese page, it does not break at all (styles.css,
  // spec 6); longer cells break as before, as is usual for Chinese.
  for (const cell of root.querySelectorAll('th, td')) {
    const length = [...cell.textContent.replace(/\s+/g, '')].length;
    if (length > 0 && length <= SHORT_CELL) cell.classList.add('mpv-short-cell');
  }

  makeCallouts(root, calloutLabels);

  for (const a of root.querySelectorAll('a, area')) {
    const link = links.get(a);
    if (!link) continue;
    // These hrefs are built by us (the host page URL, "#" + an encoded id,
    // or a resolved http(s) URL), so they are set back even if DOMPurify
    // dropped the raw value.
    if (link.type === 'page') {
      a.setAttribute('href', resolve.pageHref(link.id, link.hash));
      a.setAttribute(`${MARK}link`, 'page');
      a.setAttribute(`${MARK}id`, link.id);
      if (link.hash) a.setAttribute(`${MARK}hash`, link.hash);
    } else if (link.type === 'hash') {
      a.setAttribute('href', `#${encodeURIComponent(link.hash)}`);
      a.setAttribute(`${MARK}link`, 'hash');
      a.setAttribute(`${MARK}hash`, link.hash);
    } else if (link.type === 'external') {
      a.setAttribute(`${MARK}link`, 'external');
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  }
  finishFootnotes(root, footnoteLabels);
  // Moving the nodes into the page's document is what starts images and
  // media loading.
  const fragment = (inert ? root.ownerDocument : document).createDocumentFragment();
  fragment.append(...root.childNodes);
  return fragment;
}

// ---- callouts: "> [!NOTE]" and the like, written as on GitHub (spec 5.4) ----

// Line icons on a 24x24 grid, drawn with currentColor: [tag, attributes] pairs.
const CALLOUT_ICON = {
  note: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 11v5M12 8h.01' }]],
  tip: [['path', { d: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z' }]],
  important: [['path', { d: 'M4 5h16v11H9l-5 4z' }], ['path', { d: 'M12 8v4M12 14.5h.01' }]],
  warning: [['path', { d: 'M12 4 2.5 20h19z' }], ['path', { d: 'M12 10v4M12 17h.01' }]],
  caution: [['path', { d: 'M8.2 3h7.6L21 8.2v7.6L15.8 21H8.2L3 15.8V8.2z' }], ['path', { d: 'M12 8v5M12 16h.01' }]],
};
const SVG_NS = 'http://www.w3.org/2000/svg';
// The marker alone on the quote's first line (any case), e.g. "[!NOTE]".
const CALLOUT_MARKER = /^[ \t]*\[!(note|tip|important|warning|caution)\][ \t]*(?:\r?\n|$)/i;

function calloutIcon(doc, type) {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  for (const [name, value] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) {
    svg.setAttribute(name, String(value));
  }
  for (const [tag, attributes] of CALLOUT_ICON[type]) {
    const shape = doc.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) shape.setAttribute(name, String(value));
    svg.append(shape);
  }
  return svg;
}

/**
 * A quote whose first line is only "[!NOTE]", "[!TIP]", "[!IMPORTANT]",
 * "[!WARNING]" or "[!CAUTION]" becomes a box with a heading of its kind; the
 * marker itself is taken out. Anything else (an unknown kind, more text on
 * the marker's line, a quote inside a quote) stays a quote. Run after
 * sanitizing: the box and its heading are ours.
 */
function makeCallouts(root, labels) {
  const doc = root.ownerDocument;
  for (const quote of root.querySelectorAll('blockquote')) {
    if (quote.parentElement && quote.parentElement.closest('blockquote')) continue;
    const first = quote.firstElementChild;
    const text = first && first.localName === 'p' ? first.firstChild : null;
    if (!text || text.nodeType !== 3) continue;
    const match = CALLOUT_MARKER.exec(text.data);
    if (!match) continue;
    // "[!NOTE]  " with a hard break: the marker's line ends at the <br>.
    const rest = text.data.slice(match[0].length);
    if (rest === '' && text.nextSibling && text.nextSibling.nodeType === 1 && text.nextSibling.localName !== 'br' && !/\n$/.test(match[0])) continue;
    const type = match[1].toLowerCase();
    if (rest === '') {
      const next = text.nextSibling;
      text.remove();
      if (next && next.nodeType === 1 && next.localName === 'br') next.remove();
    } else {
      text.data = rest;
    }
    if (first.textContent.trim() === '' && !first.querySelector('img, svg, video, audio, iframe, object, picture')) first.remove();

    const box = doc.createElement('div');
    box.className = `mpv-callout mpv-callout-${type}`;
    box.setAttribute('part', `callout ${type}`);
    if (quote.hasAttribute(LINES_ATTRIBUTE)) box.setAttribute(LINES_ATTRIBUTE, quote.getAttribute(LINES_ATTRIBUTE));
    const title = doc.createElement('p');
    title.className = 'mpv-callout-title';
    title.setAttribute('part', 'callout-title');
    title.append(calloutIcon(doc, type), labels[type] ?? type);
    box.append(title, ...quote.childNodes);
    quote.replaceWith(box);
  }
}

/**
 * An image URL as the body's sanitizing would keep it on an <img src>, or ''
 * when it would be dropped (e.g. javascript:). For images we place ourselves
 * (card thumbnails), so they follow the same rules as images in a body. The
 * check runs in a document without a browsing context: nothing loads.
 * @param {string} url
 */
export function safeImageUrl(url) {
  const doc = document.implementation.createHTMLDocument('');
  const root = doc.createElement('div');
  const img = doc.createElement('img');
  img.setAttribute('src', url);
  root.append(img);
  purify.sanitize(root, { IN_PLACE: true, TRUSTED_TYPES_POLICY: null });
  return img.getAttribute('src') ?? '';
}

/** A draw.io file (its XML) read in a document of its own, or null when it is not XML. */
function parseDrawio(xml) {
  try {
    const doc = new DOMParser().parseFromString(trustedHtml(xml), 'text/xml');
    return doc.getElementsByTagName('parsererror').length > 0 ? null : doc;
  } catch {
    return null;
  }
}

/**
 * The names of the pages of a draw.io file (spec 5.4), in order: one per
 * <diagram> ("" for one without a name). A file without them (a single
 * <mxGraphModel>), or not read as XML, is one page.
 * @param {string} xml
 * @returns {string[]}
 */
export function drawioPages(xml) {
  const doc = parseDrawio(xml);
  const diagrams = doc ? [...doc.getElementsByTagName('diagram')] : [];
  return diagrams.length > 0 ? diagrams.map((diagram) => (diagram.getAttribute('name') ?? '').trim()) : [''];
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/**
 * The words of a draw.io file, for the search (spec 5.4): the names of its
 * pages and the labels of its shapes and lines, their HTML taken off. A
 * page saved compressed shows its name only. Never the XML itself.
 * @param {string} xml
 * @returns {string}
 */
export function drawioWords(xml) {
  const doc = parseDrawio(xml);
  if (!doc) return '';
  const words = [];
  for (const diagram of doc.getElementsByTagName('diagram')) {
    const name = (diagram.getAttribute('name') ?? '').trim();
    if (name) words.push(name);
  }
  for (const cell of doc.querySelectorAll('mxCell[value], UserObject[label], object[label]')) {
    const html = cell.getAttribute(cell.localName === 'mxCell' ? 'value' : 'label');
    const text = html
      .replace(/<br\s*\/?>|<\/(div|p|li)>/gi, ' ')
      .replace(/<[^>]*>/g, '')
      .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, name) => {
        if (name[0] === '#') return String.fromCodePoint(name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
        return ENTITIES[name.toLowerCase()] ?? all;
      })
      .replace(/\s+/g, ' ')
      .trim();
    if (text) words.push(text);
  }
  return words.join('\n');
}

/**
 * A diagram Mermaid drew (spec 5.4), as nodes for the page. Sanitized like a
 * body (the same hooks: nothing opens the top layer or loads from outside),
 * except that its <style> stays: Mermaid's rules, all under the diagram's id.
 * @param {string} svg
 * @returns {DocumentFragment}
 */
export function diagramFragment(svg) {
  const template = document.createElement('template');
  template.innerHTML = trustedHtml(svg);
  const root = template.content.ownerDocument.createElement('div');
  root.append(template.content);
  purify.sanitize(root, {
    IN_PLACE: true,
    TRUSTED_TYPES_POLICY: null,
    USE_PROFILES: { svg: true, svgFilters: true, html: true },
    ADD_TAGS: ['style', 'foreignObject'],
    HTML_INTEGRATION_POINTS: { foreignobject: true },
    FORBID_TAGS: ['dialog', 'slot', 'feimage', 'form'],
    FORBID_ATTR: ['part', 'exportparts', 'poster', 'background'],
  });
  const fragment = document.createDocumentFragment();
  fragment.append(...root.childNodes);
  return fragment;
}
