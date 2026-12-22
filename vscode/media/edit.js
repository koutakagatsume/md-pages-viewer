// プレビューから Markdown を直す：文・見出し・項目・表のマス・コード・Mermaid の図の文字をダブルクリックで
// その場で直し、右クリックのメニューで表の行・列を足し消しし、表を足す。タスクリストのチェックは押すと切り替わる。
// 書き込むのは変えた文字だけで、拡張機能の本体に送り、本体がエディターの文書に書き込む（元に戻すは1回分）。
// 元の Markdown のどこかは、ライブラリが本文の塊に付ける行の番号（data-mpv-lines、sourceLines）で知り、
// 塊の中では、前後の文字を手がかりに探す。1か所に決まらないときは書き込まず、エディターでその行を選ぶ。
(() => {
  'use strict';

  // 文言（英語）。拡張機能の本体が、VS Code の表示言語の文言を texts の知らせで送ってくる。
  const DEFAULT_TEXTS = {
    edit: 'Edit Here',
    editCell: 'Edit This Cell',
    editCode: 'Edit Code',
    editLabel: 'Edit Diagram Text',
    editSummary: 'Edit Summary',
    check: 'Check',
    uncheck: 'Uncheck',
    rowAbove: 'Insert Row Above',
    rowBelow: 'Insert Row Below',
    rowDelete: 'Delete Row',
    columnLeft: 'Insert Column Left',
    columnRight: 'Insert Column Right',
    columnDelete: 'Delete Column',
    tableBelow: 'Insert Table Below {0}',
    kindHeading: 'Heading',
    kindParagraph: 'Paragraph',
    kindList: 'List',
    kindTable: 'Table',
    kindQuote: 'Quote',
    kindCallout: 'Callout',
    kindCode: 'Code Block',
    kindDiagram: 'Diagram',
    kindImage: 'Image',
    kindRule: 'Horizontal Rule',
    select: 'Select in Editor',
    nestedTable: 'Rows and columns of a table in a quote or list are edited in the editor.',
    replaced: 'Line {0}: "{1}" was changed to "{2}".',
    inserted: 'Line {0}: "{1}" was added.',
    deleted: 'Line {0}: "{1}" was deleted.',
    changedMany: '{1} places were changed, starting at line {0}.',
    cellFilled: 'Line {0}: "{1}" was entered in the cell.',
    headingLinks: '{0} links point to this heading. Update the part after # as well.',
    checked: 'Line {0}: checked.',
    unchecked: 'Line {0}: unchecked.',
    rowInserted: 'Line {0}: a table row was added.',
    rowDeleted: 'Line {0}: the table row was deleted.',
    columnInserted: 'Column {0} was added to the table.',
    columnDeleted: 'Column {0} of the table was deleted.',
    tableInserted: 'Line {0}: a table was added.',
    failPlace: 'The place in the Markdown could not be pinned down (for example, the change crosses formatting or a link), so the lines are selected in the editor.',
    failDiagram: "The place in the diagram's code could not be pinned down (for example, the same text appears more than once), so its code is selected in the editor.",
    failSymbol: "Symbols used by the diagram's syntax are edited in the editor. Its code is selected.",
    failEmpty: "Text can't be emptied here. Delete it in the editor; the lines are selected.",
    failNested: 'Parts that contain other blocks are edited in the editor. The lines are selected.',
    unknown: "Where this is in the Markdown is unknown, so it can't be edited here.",
    diagramShape: 'Diagram shapes are edited in the editor. Its code is selected.',
    codeHint: 'Enter adds a line break, {0}+Enter confirms, and Esc cancels.',
    changed: 'The Markdown changed before the edit was written. The preview has been updated; make the change again.',
    readonly: "This document can't be changed.",
  };

  // ビューアーの中に足す CSS（直せる所の印・直している所・書き込んだ所）
  const STYLES = `
    :host([data-editable]) .mpv-content :is(p, li, h1, h2, h3, h4, h5, h6):not(.mpv-callout-title, .mpv-diagram p):hover {
      outline: 1px dashed color-mix(in srgb, currentColor 30%, transparent);
      outline-offset: 3px;
      border-radius: 2px;
    }
    :host([data-editable]) .mpv-content :is(th, td):hover,
    :host([data-editable]) .mpv-content .mpv-code:hover pre {
      outline: 1px dashed color-mix(in srgb, currentColor 30%, transparent);
      outline-offset: -3px;
    }
    :host([data-editable]) .mpv-content li > input[type='checkbox'] {
      cursor: pointer;
    }
    .mpv-content .edit-active,
    .mpv-content .edit-active:hover {
      outline: 2px solid var(--edit-focus, #0078d4);
      outline-offset: 3px;
      border-radius: 2px;
      background: color-mix(in srgb, var(--edit-focus, #0078d4) 12%, transparent);
    }
    .mpv-content :is(th, td).edit-active,
    .mpv-content code.edit-active {
      outline-offset: -2px;
    }
    .mpv-content code.edit-active {
      display: block;
    }
    .mpv-content .edit-code .mpv-code-copy {
      display: none;
    }
    .mpv-content .edit-flash {
      animation: edit-flash 2.6s ease-out;
    }
    @keyframes edit-flash {
      0%,
      45% {
        background: rgba(234, 179, 8, 0.28);
      }
      100% {
        background: transparent;
      }
    }
  `;

  const LINES = 'data-mpv-lines';
  const EDITABLE = 'p, li, h1, h2, h3, h4, h5, h6, th, td';
  const BLOCKISH = 'ul, ol, p, pre, div, blockquote, table, details, hr, h1, h2, h3, h4, h5, h6';
  const INLINE_OWNER = 'a, strong, b, em, i, del, s, code, kbd';
  // 脚注の番号と「↩」：ビューアーが付けた文字で、Markdown には無い
  const NOTE_REF = '.mpv-footnote-ref';
  const NOTE_BACK = '.mpv-footnote-back';
  // 直す前と後の文を比べるときに、脚注の番号の代わりに置く1文字（文書には使われない文字）。
  // 番号の「1」のまま探すと、文の中の別の「1」に当たる。
  const REF_MARK = '\ufdd0';
  const REF_SOURCE = '\\[\\^[^\\]\\s]+\\]'; // Markdown での書き方（[^名前]）
  const LIST_MARKER = /^([ \t]*)([-+*]|\d{1,9}[.)])(?:[ \t]|$)/;

  /**
   * プレビューに、直す仕組みを付ける。
   *   viewer：md-pages-viewer の要素、post：拡張機能の本体に知らせる関数、mac：Mac か（Cmd を使う）
   * 返す物：update（中身が届いたとき）、setTexts（文言が届いたとき）、result（書き込みの結果が届いたとき）、
   *   styles（ビューアーに足す CSS）、isEditing（直している途中か）
   */
  window.mdPagesViewerEditing = function setUpEditing({ viewer, post, mac }) {
    const root = viewer.shadowRoot;
    const content = root.querySelector('.mpv-content');
    let texts = { ...DEFAULT_TEXTS };
    const t = (key, ...args) => (texts[key] ?? DEFAULT_TEXTS[key] ?? key).replace(/\{(\d)\}/g, (all, i) => (args[i] !== undefined ? String(args[i]) : all));

    let src = ''; // 今の Markdown（改行は \n にそろえる）
    let starts = [0]; // 各行の先頭の位置
    let version = null; // 文書の版（書き込むときに、拡張機能の本体が同じ版かを確かめる）
    let editable = false;
    let sending = null; // 送って結果を待っている書き込み
    let waiting = null; // 書き込めた後、次の描き直しを待っていること
    let afterRender = null; // 次の描き直しの後にすること（光らせる・次のマスを直す）
    let nextId = 1;
    let editing = null;

    // ---- 知らせとメニュー（ビューアーの外、ページの上に重ねる） ----

    const toastBox = document.createElement('div');
    toastBox.className = 'edit-toast';
    toastBox.setAttribute('role', 'status');
    toastBox.hidden = true;
    const menu = document.createElement('div');
    menu.className = 'edit-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    document.body.append(toastBox, menu);

    let toastTimer = 0;
    function toast(message, kind = '') {
      toastBox.textContent = message;
      toastBox.className = `edit-toast ${kind}`.trim();
      toastBox.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => (toastBox.hidden = true), kind === 'warn' ? 7000 : 4000);
    }
    const short = (s) => (s.length > 16 ? `${s.slice(0, 15)}…` : s);

    // ---- 行と位置 ----

    function setSource(md) {
      src = String(md).replace(/\r\n|\r/g, '\n');
      starts = lineStarts(src);
    }
    function lineStarts(text) {
      const list = [0];
      for (let i = 0; i < text.length; i++) if (text[i] === '\n') list.push(i + 1);
      return list;
    }
    /** その位置の行（0 から）。 */
    function lineIndex(list, pos) {
      let low = 0;
      let high = list.length - 1;
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        if (list[mid] <= pos) low = mid;
        else high = mid - 1;
      }
      return low;
    }
    const lineOf = (pos) => lineIndex(starts, pos) + 1;
    const position = (list, pos) => {
      const line = lineIndex(list, pos);
      return [line, pos - list[line]];
    };
    const lineEnd = (n) => (n < starts.length ? starts[n] - 1 : src.length); // n 行目（1 から）の終わり

    // ---- 本文の要素と、元の Markdown の範囲 ----

    function typeOf(el) {
      if (/^h[1-6]$/.test(el.localName)) return 'heading';
      if (el.localName === 'p') return 'paragraph';
      if (el.localName === 'ul' || el.localName === 'ol') return 'list';
      if (el.localName === 'table') return 'table';
      if (el.localName === 'blockquote' || el.classList.contains('mpv-callout')) return 'blockquote';
      if (el.localName === 'pre' || el.classList.contains('mpv-diagram')) return 'code';
      if (el.localName === 'hr') return 'hr';
      return 'html';
    }

    /** その要素を含む塊：{ el, type, start, end }（end は最後の行の終わり）。分からなければ null。 */
    function blockOf(node) {
      const el = node instanceof Element ? node.closest(`[${LINES}]`) : null;
      if (!el || !content.contains(el)) return null;
      const match = /^(\d+)-(\d+)$/.exec(el.getAttribute(LINES) || '');
      if (!match) return null;
      const first = Number(match[1]);
      const last = Number(match[2]);
      if (first < 1 || last < first || last > starts.length) return null;
      return { el, type: typeOf(el), start: starts[first - 1], end: lineEnd(last) };
    }

    // 塊の中の行（空の行は除く）
    function linesOf(start, end) {
      const out = [];
      let s = start;
      while (s < end) {
        let e = src.indexOf('\n', s);
        if (e < 0 || e > end) e = end;
        if (e > s) out.push({ start: s, end: e });
        s = e + 1;
      }
      return out;
    }

    // ---- 表 ----

    // 表の1行を「|」で分ける（「\|」は区切りでない）
    function splitRow(line) {
      const text = src.slice(line.start, line.end);
      const pipes = [];
      for (let i = 0; i < text.length; i++) {
        if (text[i] === '\\') i++;
        else if (text[i] === '|') pipes.push(i);
      }
      const first = text.length - text.trimStart().length;
      const last = text.trimEnd().length - 1;
      const lead = pipes[0] === first;
      const trail = pipes.length > (lead ? 1 : 0) && pipes[pipes.length - 1] === last;
      const bounds = [-1, ...pipes, text.length];
      const cells = [];
      for (let i = 0; i + 1 < bounds.length; i++) cells.push({ start: line.start + bounds[i] + 1, end: line.start + bounds[i + 1] });
      if (lead) cells.shift();
      if (trail) cells.pop();
      return { cells, lead, trail };
    }

    // マスの、表の中での行（0 が見出し、1 が区切り、2 から本体）と列
    function rowCol(cell) {
      const tr = cell.parentElement;
      const section = tr.parentElement;
      const row = section.localName === 'thead' ? 0 : 2 + [...section.children].indexOf(tr);
      return [row, [...tr.children].indexOf(cell)];
    }

    function cellAt(table, row, col) {
      const tr = row === 0 ? table.tHead?.rows[0] : table.tBodies[0]?.rows[row - 2];
      return tr?.cells[col] || null;
    }

    /** 本文の一番上の表で、元の行の数が本文の行の数と合うとき、その行の並び。合わなければ null。 */
    function tableLines(block) {
      if (block.type !== 'table') return null;
      const lines = linesOf(block.start, block.end);
      const rows = block.el.rows.length;
      return lines.length === rows + 1 && lines.every((line) => src.slice(line.start, line.end).includes('|')) ? lines : null;
    }

    // ---- リストの項目 ----

    const indentOf = (text) => text.replace(/\t/g, '    ').length;

    /** 範囲の中で、字下げが min より深いリストの印の行のうち、いちばん浅いものの並び。 */
    function markerLines(area, min) {
      const found = [];
      for (let line = lineOf(area.start); line <= starts.length; line++) {
        const s = starts[line - 1];
        if (s >= area.end) break;
        const e = Math.min(lineEnd(line), area.end);
        const match = LIST_MARKER.exec(src.slice(s, e));
        if (!match) continue;
        const indent = indentOf(match[1]);
        if (indent > min) found.push({ start: s + match[1].length, lineEnd: e, indent });
      }
      const level = Math.min(...found.map((m) => m.indent));
      return found.filter((m) => m.indent === level);
    }

    /** 項目の元の範囲 { start（印の所）, end（次の項目の前）, firstEnd（1行目の終わり） }。入れ子の項目も。 */
    function itemRange(li, block) {
      if (block.type !== 'list') return null;
      const chain = [];
      for (let n = li; n && n !== block.el; n = n.parentElement) if (n.localName === 'li') chain.unshift(n);
      let area = { start: block.start, end: block.end };
      let min = -1;
      let result = null;
      for (let level = 0; level < chain.length; level++) {
        const node = chain[level];
        const siblings = level === 0 ? [...block.el.children].filter((c) => c.localName === 'li') : [...chain[level - 1].querySelectorAll(':scope > ul > li, :scope > ol > li')];
        const index = siblings.indexOf(node);
        const items = markerLines(area, min);
        const item = items[index];
        if (index < 0 || !item) return null;
        let end = items[index + 1] ? starts[lineOf(items[index + 1].start) - 1] : area.end;
        while (end > item.start && src[end - 1] === '\n') end--;
        result = { start: item.start, end, firstEnd: item.lineEnd };
        area = { start: item.lineEnd, end };
        min = item.indent;
      }
      return result;
    }

    // 項目の自分の文（チェックと、入れ子のリストなどを除く）を、直すために包む
    function ownSpan(li) {
      const nodes = [...li.childNodes];
      const firstBlock = nodes.findIndex((n) => n.nodeType === 1 && n.matches(BLOCKISH));
      const run = (firstBlock < 0 ? nodes : nodes.slice(0, firstBlock)).filter((n) => !(n.nodeType === 1 && n.matches('input')));
      if (run.length === nodes.length) return li;
      if (run.length === 0) return null;
      const span = document.createElement('span');
      span.className = 'edit-own';
      run[0].before(span);
      span.append(...run);
      return span;
    }

    // ---- 書き込む ----

    /** 書き換えを本体に送る（いくつあっても、元に戻す1回分）。結果が届いたら、知らせを出す。 */
    function apply(edits, message, after = {}) {
      if (sending || version === null) return;
      edits.sort((a, b) => a.start - b.start);
      let out = '';
      let cursor = 0;
      const marks = [];
      for (const edit of edits) {
        out += src.slice(cursor, edit.start);
        if (edit.text) marks.push([out.length, out.length + edit.text.length]);
        out += edit.text;
        cursor = edit.end;
      }
      out += src.slice(cursor);
      const outStarts = lineStarts(out);
      const id = nextId++;
      sending = { id, version, message, warn: Boolean(after.warn), at: marks.length ? marks[0][0] : edits[0].start, cell: after.cell || null, edit: after.edit || null };
      // 結果が届かないまま（本体が止まったなど）にならないように
      setTimeout(() => {
        if (sending && sending.id === id) sending = null;
      }, 5000);
      post({
        type: 'edit',
        id,
        version,
        edits: edits.map((edit) => ({ start: position(starts, edit.start), end: position(starts, edit.end), text: edit.text })),
        marks: marks.map(([s, e]) => ({ start: position(outStarts, s), end: position(outStarts, e) })),
      });
    }

    /** エディターでその範囲を選ぶ（行の終わりの改行は含めない）。 */
    function selectInEditor(start, end, message) {
      while (end > start && src[end - 1] === '\n') end--;
      post({ type: 'select', start: position(starts, start), end: position(starts, end) });
      if (message) toast(message, 'warn');
    }

    // ---- 押した所 ----

    // 押した所で直せる物と、その種類。viaMenu：右クリックから（リンクの文と折りたたみの見出しも直せる）
    function editTarget(path, viaMenu = false) {
      const els = path.filter((n) => n instanceof Element && n !== content && content.contains(n));
      if (els.length === 0) return null;
      const blocked = viaMenu ? 'img, .mpv-drawio, .mpv-callout-title' : 'a, img, button, input, summary, [data-mpv-zoom], .mpv-drawio, .mpv-callout-title';
      if (els.some((n) => n.matches(blocked))) return null;
      const diagram = els.find((n) => n.matches('.mpv-diagram'));
      if (diagram) {
        const label = els.find((n) => n.localName === 'p' && diagram.contains(n));
        return label ? { el: label, kind: 'label' } : null;
      }
      const code = els.find((n) => n.matches('.mpv-code'));
      if (code) return code.querySelector('code') ? { el: code.querySelector('code'), kind: 'code' } : null;
      if (viaMenu) {
        const summary = els.find((n) => n.localName === 'summary');
        if (summary) return { el: summary, kind: 'html' };
      }
      const el = els.find((n) => n.matches(EDITABLE));
      if (!el) return null;
      return { el, kind: /^t[hd]$/.test(el.localName) ? 'cell' : 'text' };
    }

    root.addEventListener('dblclick', (event) => {
      if (!editable) return;
      const path = event.composedPath();
      if (editing && path.includes(editing.host)) return;
      const target = editTarget(path);
      if (target) {
        startEdit(target.el, target.kind);
        return;
      }
      // Mermaid の図の何もない所：エディターでそのコードを選ぶ
      const diagram = path.find((n) => n instanceof Element && n.matches('.mpv-diagram:not(.mpv-drawio)'));
      const block = diagram && blockOf(diagram);
      if (block) selectInEditor(block.start, block.end, t('diagramShape'));
    });

    // タスクリストのチェックを押す
    root.addEventListener(
      'click',
      (event) => {
        const box = event.composedPath()[0];
        if (!editable || !(box instanceof HTMLInputElement) || box.type !== 'checkbox' || !content.contains(box)) return;
        event.preventDefault();
        toggleTask(box);
      },
      true,
    );

    function toggleTask(box) {
      if (sending) return;
      const li = box.closest('li');
      const block = blockOf(li);
      const range = block && itemRange(li, block);
      const match = range && /^((?:[-+*]|\d{1,9}[.)])[ \t]+\[)([ xX])\]/.exec(src.slice(range.start, range.firstEnd));
      if (!match) {
        toast(t('unknown'), 'warn');
        return;
      }
      const at = range.start + match[1].length;
      const checked = match[2] !== ' ';
      apply([{ start: at, end: at + 1, text: checked ? ' ' : 'x' }], t(checked ? 'unchecked' : 'checked', lineOf(at)));
    }

    // ---- その場で直す ----

    const selection = () => (root.getSelection ? root.getSelection() : document.getSelection());

    /** 直している所の文（脚注の番号は REF_MARK）と、1文字ごとの、入っている書式やリンクの要素。 */
    function readText(host) {
      let text = '';
      const owners = [];
      const walk = (parent) => {
        for (const node of parent.childNodes) {
          if (node.nodeType === Node.TEXT_NODE) {
            const owner = parent.closest(INLINE_OWNER);
            const own = owner && owner !== host && host.contains(owner) ? owner : null;
            text += node.data;
            for (let i = 0; i < node.data.length; i++) owners.push(own);
          } else if (node.nodeType === Node.ELEMENT_NODE && node.matches(NOTE_REF)) {
            text += REF_MARK;
            owners.push(node);
          } else {
            walk(node);
          }
        }
      };
      walk(host);
      return { text, owners };
    }

    // 直している間は、脚注の番号の中にカーソルを入れず、注の終わりの「↩」とその前の空白を外す
    // （注の終わりに書き足せるように）。取り消したときは、元の中身（saved）に戻る。
    function holdNotes(host) {
      for (const ref of host.querySelectorAll(NOTE_REF)) ref.contentEditable = 'false';
      for (const back of host.querySelectorAll(NOTE_BACK)) {
        const space = back.previousSibling;
        if (space?.nodeType === Node.TEXT_NODE) space.data = space.data.replace(/ $/, '');
        back.remove();
      }
    }

    function startEdit(el, kind, { selectAll = false } = {}) {
      if (editing) finishEdit(true);
      if (!editable || sending) return;
      const block = blockOf(el);
      if (!block) {
        toast(t('unknown'), 'warn');
        return;
      }
      const container = el;
      const saved = [...container.childNodes].map((node) => node.cloneNode(true));
      let host = el;
      if (kind === 'text' && el.localName === 'li') {
        host = ownSpan(el);
        if (!host) {
          selectInEditor(block.start, block.end, t('failNested'));
          return;
        }
      }
      if (kind !== 'code' && host.querySelector(BLOCKISH)) {
        container.replaceChildren(...saved);
        selectInEditor(block.start, block.end, t('failNested'));
        return;
      }
      // 元の Markdown の中で探す範囲：リストの中なら、その項目に絞る
      let range = { start: block.start, end: block.end };
      const li = host.closest('li');
      if (li && block.el !== li && block.el.contains(li)) {
        const item = itemRange(li, block);
        if (item) range = host.classList.contains('edit-own') ? { start: item.start, end: item.firstEnd } : { start: item.start, end: item.end };
      }

      holdNotes(host);
      const sel = selection();
      const keep = !selectAll && sel && sel.rangeCount && host.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0).cloneRange() : null;
      const { text: before, owners } = readText(host);
      editing = {
        host,
        container,
        saved,
        block,
        kind,
        range,
        before,
        owners,
        codeRanges: kind === 'code' ? [] : codeRanges(owners),
        headingId: /^h[1-6]$/.test(host.localName) ? host.id : null,
      };
      host.contentEditable = 'plaintext-only';
      host.spellcheck = false;
      host.classList.add('edit-active');
      if (kind === 'code') host.closest('.mpv-code')?.classList.add('edit-code');
      host.focus({ preventScroll: true });
      if (sel) {
        sel.removeAllRanges();
        if (keep) {
          sel.addRange(keep);
        } else {
          const all = document.createRange();
          all.selectNodeContents(host);
          if (!selectAll) all.collapse(false);
          sel.addRange(all);
        }
      }
      host.addEventListener('keydown', onEditKey);
      host.addEventListener('blur', onEditBlur);
      host.addEventListener('paste', onEditPaste);
      host.addEventListener('click', onEditClick);
      if (kind === 'code') toast(t('codeHint', mac ? 'Cmd' : 'Ctrl'));
    }

    // インラインのコードの中の文字の範囲 [s, e]
    function codeRanges(owners) {
      const ranges = [];
      owners.forEach((owner, i) => {
        if (!owner || !owner.closest('code')) return;
        const last = ranges[ranges.length - 1];
        if (last && last[1] === i && last[2] === owner) last[1] = i + 1;
        else ranges.push([i, i + 1, owner]);
      });
      return ranges;
    }

    function onEditBlur() {
      if (editing) finishEdit(true);
    }

    // 折りたたみの見出しを直している間は、押しても開閉しない
    function onEditClick(event) {
      if (editing && editing.kind === 'html') event.preventDefault();
    }

    // 貼り付けは文字だけ。コード以外は改行を空白にする
    function onEditPaste(event) {
      if (!editing) return;
      event.preventDefault();
      let text = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
      if (editing.kind !== 'code') text = text.replace(/\n+/g, ' ');
      document.execCommand('insertText', false, text);
    }

    function onEditKey(event) {
      if (event.isComposing || event.keyCode === 229 || !editing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        finishEdit(false);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const confirm = mac ? event.metaKey : event.ctrlKey;
        if (editing.kind === 'code' && !confirm) document.execCommand('insertText', false, '\n');
        else finishEdit(true);
      } else if (event.key === 'Tab' && editing.kind === 'cell' && tableLines(editing.block)) {
        event.preventDefault();
        const [row, col] = rowCol(editing.host);
        finishEdit(true, nextCell(editing.block, row, col, event.shiftKey ? -1 : 1));
      }
    }

    // Tab で移る先のマス（行の端では次の行へ。区切りの行は飛ばす）
    function nextCell(block, row, col, step) {
      const rows = tableLines(block);
      if (!rows) return null;
      const width = splitRow(rows[0]).cells.length;
      let r = row;
      let c = col + step;
      if (c >= width) {
        r = r === 0 ? 2 : r + 1;
        c = 0;
      } else if (c < 0) {
        r = r === 2 ? 0 : r - 1;
        c = width - 1;
      }
      return r >= 0 && r < rows.length && r !== 1 ? { line: lineOf(block.start), row: r, col: c } : null;
    }

    function stopEditing(state) {
      const { host } = state;
      host.removeEventListener('keydown', onEditKey);
      host.removeEventListener('blur', onEditBlur);
      host.removeEventListener('paste', onEditPaste);
      host.removeEventListener('click', onEditClick);
      host.removeAttribute('contenteditable');
      host.removeAttribute('spellcheck');
      host.classList.remove('edit-active');
      if (host.classList.length === 0) host.removeAttribute('class');
      host.closest('.mpv-code')?.classList.remove('edit-code');
      for (const ref of host.querySelectorAll(NOTE_REF)) ref.removeAttribute('contenteditable');
    }

    function finishEdit(commit, next = null) {
      const state = editing;
      if (!state) return;
      editing = null;
      stopEditing(state);
      const { host, container, saved, block, kind, before, range } = state;
      const after = readText(host).text;
      const restore = () => container.replaceChildren(...saved);
      if (!commit || after === before) {
        restore();
        if (next) {
          const target = cellAt(block.el, next.row, next.col);
          if (target) startEdit(target, 'cell', { selectAll: true });
        }
        return;
      }
      if (kind !== 'cell' && kind !== 'code' && after.trim() === '') {
        restore();
        selectInEditor(range.start, range.end, t('failEmpty'));
        return;
      }
      const result = writeBack(state, after, next);
      if (result.noop) {
        restore();
      } else if (!result.ok) {
        restore();
        selectInEditor(result.start, result.end, result.message);
      }
    }

    // 前と後の文の違いを見つけ、元の Markdown のその文字だけを書き換える
    function writeBack(state, after, next) {
      const { host, block, kind, codeRanges: inCodeRanges } = state;
      let { before } = state;
      // コードの最後の改行は、閉じの「```」の行の前の改行なので、比べるときは外す
      if (kind === 'code') {
        before = before.replace(/\n$/, '');
        after = after.replace(/\n$/, '');
        if (before === after) return { ok: false, noop: true };
      }
      let range = state.range;
      let cell = null;
      const fail = (message) => ({ ok: false, start: range.start, end: range.end, message });

      const rows = kind === 'cell' ? tableLines(block) : null;
      if (rows) {
        const [row, col] = rowCol(host);
        const found = rows[row] && splitRow(rows[row]).cells[col];
        if (!found) return fail(t('failPlace'));
        range = found;
        cell = { row, col };
        // 空のマスは、マスの中身をまるごと入れる
        if (before.trim() === '') {
          const text = escapeText(after.trim(), 'cell', false);
          apply([{ start: found.start, end: found.end, text: ` ${text} ` }], t('cellFilled', lineOf(found.start), short(after.trim())), { cell, edit: next });
          return { ok: true };
        }
      }

      const hunks = diffHunks(before, after);
      if (kind === 'label' && hunks.some((h) => /[[\]{}()|"<>#;`]/.test(h.text))) return fail(t('failSymbol'));
      const segment = src.slice(range.start, range.end);
      const edits = [];
      const afterOwners = readText(host).owners;
      let shift = 0;
      for (const h of hunks) {
        // 脚注の番号を消す直し：注をどうするかも決めることになるので、エディターで行う
        if ((before.slice(h.a, h.b) + h.text).includes(REF_MARK)) return fail(t('failPlace'));
        // 書式の境目に足した文字は、プレビューで入った側（リンクの中か外か）に書き込む
        let prefer = null;
        if (h.text && kind !== 'code') {
          const inserted = afterOwners[h.a + shift];
          const left = h.a > 0 ? state.owners[h.a - 1] : undefined;
          const right = state.owners[h.b];
          if (inserted === right && inserted !== left) prefer = 'right';
          else if (inserted === left && inserted !== right) prefer = 'left';
        }
        shift += h.text.length - (h.b - h.a);
        const at = locate(segment, before, h.a, h.b, prefer);
        if (at < 0) return fail(t(kind === 'label' ? 'failDiagram' : 'failPlace'));
        const start = range.start + at;
        let text = h.text;
        if (kind === 'code') {
          text = text.replace(/\n/g, `\n${linePrefix(start, before, h.a)}`);
        } else if (kind !== 'label') {
          const inCode = inCodeRanges.some(([s, e]) => s <= h.a && h.b <= e);
          const context = kind === 'html' ? 'html' : inCode ? (kind === 'cell' ? 'cellcode' : 'code') : kind === 'cell' ? 'cell' : 'text';
          text = escapeText(text, context, atLineStart(start));
        }
        edits.push({ start, end: start + (h.b - h.a), text, removed: before.slice(h.a, h.b) });
      }
      edits.sort((a, b) => a.start - b.start);
      for (let i = 1; i < edits.length; i++) if (edits[i].start < edits[i - 1].end) return fail(t('failPlace'));

      const first = edits[0];
      const line = lineOf(first.start);
      let message =
        edits.length > 1
          ? t('changedMany', line, edits.length)
          : !first.removed
            ? t('inserted', line, short(first.text))
            : !first.text
              ? t('deleted', line, short(first.removed))
              : t('replaced', line, short(first.removed), short(first.text));
      let warn = false;
      if (state.headingId) {
        const id = state.headingId;
        const count = [`#${id})`, `#${encodeURIComponent(id)})`, `#${id}"`].reduce((n, needle) => n + src.split(needle).length - 1, 0);
        if (count > 0) {
          message = `${message} ${t('headingLinks', count)}`;
          warn = true;
        }
      }
      apply(
        edits.map(({ start, end, text }) => ({ start, end, text })),
        message,
        { cell, edit: next, warn },
      );
      return { ok: true };
    }

    // 文字の違い：変わった所の並び [{ a, b（前の文の中の範囲）, text（後の文字） }]。
    // 2文字以内の間しかない変更は1つにまとめる（間に脚注の番号があるときは、まとめない）。
    function diffHunks(a, b) {
      let p = 0;
      while (p < a.length && p < b.length && a[p] === b[p]) p++;
      let s = 0;
      while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
      const A = a.slice(p, a.length - s);
      const B = b.slice(p, b.length - s);
      if (!A.length || !B.length || A.length * B.length > 4e6) return [{ a: p, b: a.length - s, text: B }];
      const n = A.length;
      const m = B.length;
      const w = m + 1;
      const dp = new Uint32Array((n + 1) * w);
      for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) dp[i * w + j] = A[i] === B[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
      }
      const hunks = [];
      let i = 0;
      let j = 0;
      let cur = null;
      while (i < n || j < m) {
        if (i < n && j < m && A[i] === B[j]) {
          if (cur) hunks.push(cur);
          cur = null;
          i++;
          j++;
        } else if (j < m && (i === n || dp[i * w + j + 1] >= dp[(i + 1) * w + j])) {
          cur = cur || { a: p + i, b: p + i, text: '' };
          cur.text += B[j];
          j++;
        } else {
          cur = cur || { a: p + i, b: p + i, text: '' };
          cur.b = p + i + 1;
          i++;
        }
      }
      if (cur) hunks.push(cur);
      const merged = [];
      for (const h of hunks) {
        const last = merged[merged.length - 1];
        const between = last && a.slice(last.b, h.a);
        if (last && between.length <= 2 && !between.includes(REF_MARK)) {
          last.text += between + h.text;
          last.b = h.b;
        } else {
          merged.push({ ...h });
        }
      }
      return merged;
    }

    // 変わった所を、前後の文字を手がかりに Markdown の中から探す。
    // 前後の文字が書式の印などで途切れるときは、手がかりを短くして探し直す。1か所に決まらなければ -1。
    // 脚注の番号（REF_MARK）は、Markdown の「[^名前]」と合わせる。
    // prefer：書式の境目に足すとき、右（'right'）か左（'left'）の文字を先に手がかりにする。
    function locate(segment, before, a, b, prefer = null) {
      const removed = before.slice(a, b);
      const pattern = (text) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&').replaceAll(REF_MARK, REF_SOURCE);
      const find = (useLeft, useRight, k) => {
        const l = useLeft ? before.slice(Math.max(0, a - k), a) : '';
        const r = useRight ? before.slice(b, b + k) : '';
        if (!(l + removed + r)) return -1;
        const needle = new RegExp(`(${pattern(l)})${pattern(removed + r)}`, 'g');
        const match = needle.exec(segment);
        if (!match) return -1;
        needle.lastIndex = match.index + 1;
        return needle.test(segment) ? -1 : match.index + match[1].length;
      };
      if (prefer) {
        const passes = prefer === 'right' ? [[false, true], [true, true], [true, false]] : [[true, false], [true, true], [false, true]];
        for (const [useLeft, useRight] of passes) {
          for (let k = 24; k >= 0; k--) {
            const at = find(useLeft, useRight, k);
            if (at >= 0) return at;
          }
        }
        return -1;
      }
      for (let k = 24; k >= 0; k--) {
        for (const [useLeft, useRight] of [[true, true], [true, false], [false, true]]) {
          const at = find(useLeft, useRight, k);
          if (at >= 0) return at;
        }
      }
      return -1;
    }

    // 打った文字が書式にならないように「\」を付ける（コードの中はそのまま）
    function escapeText(text, context, lineStart) {
      if (context === 'code') return text;
      // 表のマスの中のコード：コードの中でも「|」はマスの区切りになるので「\|」にする
      if (context === 'cellcode') return text.replace(/\|/g, '\\|');
      if (context === 'html') return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      let s = text
        .replace(/[\\`*[\]~]/g, '\\$&')
        .replace(/(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])/g, '\\_')
        .replace(/<(?=[A-Za-z/!?])/g, '\\<')
        .replace(/&(?=#?[A-Za-z0-9]+;)/g, '&amp;');
      if (context === 'cell') s = s.replace(/\|/g, '\\|');
      if (lineStart) s = s.replace(/^([#>+=-])/, '\\$1').replace(/^(\d+)([.)])/, '$1\\$2');
      return s;
    }

    // その場所が行の頭か（引用の「>」、リストの印、見出しの「#」の後ろも、行の頭と見る）
    function atLineStart(pos) {
      const start = src.lastIndexOf('\n', pos - 1) + 1;
      return /^[ \t]*(?:>[ \t]?|(?:[-+*]|\d{1,9}[.)])[ \t]+|#{1,6}[ \t]+)*(?:\[[ xX]\][ \t]+)?$/.test(src.slice(start, pos));
    }

    // コードに改行を足すとき、元の行の頭にある字下げや「>」を、新しい行にも付ける
    function linePrefix(pos, before, a) {
      const sourceLine = src.slice(src.lastIndexOf('\n', pos - 1) + 1, pos);
      const codeLine = before.slice(before.lastIndexOf('\n', a - 1) + 1, a);
      return sourceLine.endsWith(codeLine) ? sourceLine.slice(0, sourceLine.length - codeLine.length) : '';
    }

    // ---- 右クリックのメニュー ----

    function kindName(block) {
      const el = block.el;
      if (block.type === 'heading') return t('kindHeading');
      if (block.type === 'list') return t('kindList');
      if (block.type === 'table') return t('kindTable');
      if (block.type === 'hr') return t('kindRule');
      if (block.type === 'blockquote') return t(el.classList.contains('mpv-callout') ? 'kindCallout' : 'kindQuote');
      if (block.type === 'code') return t(el.classList.contains('mpv-diagram') ? 'kindDiagram' : 'kindCode');
      if (block.type === 'paragraph') return t(el.querySelector('img') && el.textContent.trim() === '' ? 'kindImage' : 'kindParagraph');
      return null;
    }

    const EDIT_LABEL = { text: 'edit', cell: 'editCell', code: 'editCode', label: 'editLabel', html: 'editSummary' };

    root.addEventListener('contextmenu', (event) => {
      if (!editable) return;
      const path = event.composedPath();
      if (!path.includes(content)) return;
      const target = path.find((n) => n instanceof Element && n !== content && content.contains(n));
      if (!target || !target.isConnected) return;
      if (editing) {
        // 直している所の中は、ふだんのメニュー（切り取り・コピー・貼り付け）
        if (path.includes(editing.host)) return;
        finishEdit(true);
        event.preventDefault();
        return;
      }
      const block = blockOf(target);
      if (!block || sending) return;
      event.preventDefault();

      const items = [];
      const cell = target.closest('th, td');
      const edit = editTarget(path, true);
      if (cell) items.push(...tableItems(block, cell));
      else if (edit) items.push({ label: t(EDIT_LABEL[edit.kind]), run: () => startEdit(edit.el, edit.kind) });
      const li = target.closest('li');
      const box = li && [...li.children].find((c) => c.matches('input[type="checkbox"]'));
      if (box) items.push({ label: t(box.checked ? 'uncheck' : 'check'), run: () => toggleTask(box) });

      // エディターで選ぶ所：表の行、リストの項目、それ以外は塊
      let select = { start: block.start, end: block.end };
      const rows = cell ? tableLines(block) : null;
      if (rows) select = rows[rowCol(cell)[0]] || select;
      else if (li && block.el.contains(li) && block.el !== li) {
        const item = itemRange(li, block);
        if (item) select = { start: item.start, end: item.firstEnd };
      }
      const name = kindName(block);
      if (items.length) items.push('-');
      if (name) items.push({ label: t('tableBelow', name), run: () => addTable(block) });
      items.push({ label: t('select'), run: () => selectInEditor(select.start, select.end) });
      showMenu(event.clientX, event.clientY, items);
    });

    function tableItems(block, cell) {
      const edit = { label: t('editCell'), run: () => startEdit(cell, 'cell', { selectAll: true }) };
      const rows = tableLines(block);
      if (!rows) return [edit, '-', { note: t('nestedTable') }];
      const [row, col] = rowCol(cell);
      const width = splitRow(rows[0]).cells.length;
      return [
        edit,
        '-',
        { label: t('rowAbove'), disabled: row === 0, run: () => addRow(block, row, -1) },
        { label: t('rowBelow'), run: () => addRow(block, row, 1) },
        { label: t('rowDelete'), disabled: row === 0, run: () => deleteRow(block, row) },
        '-',
        { label: t('columnLeft'), run: () => addColumn(block, col, -1) },
        { label: t('columnRight'), run: () => addColumn(block, col, 1) },
        { label: t('columnDelete'), disabled: width <= 1, run: () => deleteColumn(block, col) },
      ];
    }

    function showMenu(x, y, items) {
      menu.replaceChildren();
      for (const item of items) {
        if (item === '-') {
          if (menu.lastElementChild && menu.lastElementChild.localName !== 'hr') menu.append(document.createElement('hr'));
          continue;
        }
        if (item.note) {
          const note = document.createElement('div');
          note.className = 'edit-menu-note';
          note.textContent = item.note;
          menu.append(note);
          continue;
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'menuitem');
        button.textContent = item.label;
        button.disabled = Boolean(item.disabled);
        button.addEventListener('click', () => {
          hideMenu();
          item.run();
        });
        menu.append(button);
      }
      if (menu.lastElementChild?.localName === 'hr') menu.lastElementChild.remove();
      menu.hidden = false;
      const box = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(4, Math.min(x, innerWidth - box.width - 4))}px`;
      menu.style.top = `${Math.max(4, Math.min(y, innerHeight - box.height - 4))}px`;
      menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    }

    function hideMenu() {
      // 閉じたメニューのボタンにフォーカスを残さない（Enter で、もう一度押されないように）
      if (menu.contains(document.activeElement)) document.activeElement.blur();
      menu.hidden = true;
    }

    document.addEventListener(
      'pointerdown',
      (event) => {
        if (!menu.hidden && !menu.contains(event.target)) hideMenu();
      },
      true,
    );
    document.addEventListener(
      'keydown',
      (event) => {
        if (menu.hidden) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          hideMenu();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const buttons = [...menu.querySelectorAll('button:not(:disabled)')];
          const i = buttons.indexOf(document.activeElement);
          const step = event.key === 'ArrowDown' ? 1 : -1;
          buttons[(i + step + buttons.length) % buttons.length]?.focus();
        }
      },
      true,
    );
    addEventListener('blur', hideMenu);
    addEventListener('resize', hideMenu);
    // ホイールで動かしたら閉じる（スクロールの出来事では閉じない：描き直したあとに、読んでいた位置へ戻す動きでも起きるため）
    addEventListener('wheel', hideMenu, { capture: true, passive: true });

    // ---- 表を足す・行と列を足す・消す ----

    function emptyRow(rows, refLine) {
      const width = splitRow(rows[0]).cells.length;
      const ref = splitRow(refLine);
      return `${ref.lead ? '|' : ''}${Array(width).fill('  ').join('|')}${ref.trail ? '|' : ''}`;
    }

    function addRow(block, row, side) {
      const rows = tableLines(block);
      if (!rows) return;
      const text = emptyRow(rows, rows[row]);
      const line = lineOf(block.start);
      if (side < 0) {
        apply([{ start: rows[row].start, end: rows[row].start, text: `${text}\n` }], t('rowInserted', lineOf(rows[row].start)), { edit: { line, row, col: 0 } });
      } else {
        // 見出しの下に足すときは、区切りの行の下に入れる
        const ref = rows[row === 0 ? 1 : row];
        apply([{ start: ref.end, end: ref.end, text: `\n${text}` }], t('rowInserted', lineOf(ref.end) + 1), { edit: { line, row: row === 0 ? 2 : row + 1, col: 0 } });
      }
    }

    function deleteRow(block, row) {
      const rows = tableLines(block);
      if (!rows || row < 2) return;
      const line = rows[row];
      const edit = src[line.end] === '\n' ? { start: line.start, end: line.end + 1, text: '' } : { start: line.start - 1, end: line.end, text: '' };
      apply([edit], t('rowDeleted', lineOf(line.start)));
    }

    function addColumn(block, col, side) {
      const rows = tableLines(block);
      if (!rows) return;
      const edits = rows.map((line, i) => {
        const { cells } = splitRow(line);
        const cell = cells[Math.min(col, cells.length - 1)];
        const pad = i === 1 ? ' --- ' : '  ';
        return side < 0 ? { start: cell.start, end: cell.start, text: `${pad}|` } : { start: cell.end, end: cell.end, text: `|${pad}` };
      });
      const newCol = side < 0 ? col : col + 1;
      apply(edits, t('columnInserted', newCol + 1), { edit: { line: lineOf(block.start), row: 0, col: newCol } });
    }

    function deleteColumn(block, col) {
      const rows = tableLines(block);
      if (!rows) return;
      const edits = rows
        .map((line) => {
          const { cells, lead } = splitRow(line);
          const cell = cells[col];
          if (!cell) return null;
          if ((lead || col > 0) && src[cell.start - 1] === '|') return { start: cell.start - 1, end: cell.end, text: '' };
          return { start: cell.start, end: Math.min(cell.end + 1, line.end), text: '' };
        })
        .filter(Boolean);
      if (edits.length) apply(edits, t('columnDeleted', col + 1));
    }

    function addTable(block) {
      const pos = block.end;
      const rest = src.slice(pos);
      // 表の後ろには空の行を1つ置く（ファイルの終わりなら置かない）
      const tail = rest.trim() === '' || rest.startsWith('\n\n') ? '' : rest.startsWith('\n') ? '\n' : '\n\n';
      const table = '|  |  |\n| --- | --- |\n|  |  |';
      apply([{ start: pos, end: pos, text: `\n\n${table}${tail}` }], t('tableInserted', lineOf(pos) + 2), { edit: { line: lineOf(pos) + 2, row: 0, col: 0 } });
    }

    // ---- 描き直したあと ----

    function prepare() {
      // タスクリストのチェックは、直せるときだけ押せるようにする
      for (const box of content.querySelectorAll('li > input[type="checkbox"]')) box.disabled = !editable;
      const task = afterRender;
      afterRender = null;
      if (!task) return;
      const blocks = [...content.querySelectorAll(`[${LINES}]`)].map(blockOf).filter(Boolean);
      const block = blocks.find((b) => b.start <= task.at && task.at <= b.end) || blocks.find((b) => b.start >= task.at);
      if (block) {
        const target = task.cell && block.type === 'table' ? cellAt(block.el, task.cell.row, task.cell.col) : block.el;
        if (target) {
          target.classList.remove('edit-flash');
          void target.offsetWidth;
          target.classList.add('edit-flash');
        }
      }
      if (task.edit) {
        const table = blocks.find((b) => b.type === 'table' && lineOf(b.start) === task.edit.line);
        const target = table && cellAt(table.el, task.edit.row, task.edit.col);
        if (target) startEdit(target, 'cell', { selectAll: true });
      }
    }
    new MutationObserver(prepare).observe(content, { childList: true });

    // プレビューを選んだままの Ctrl+Z・Ctrl+Y（Mac は Cmd+Z・Cmd+Shift+Z）：エディターの元に戻す・やり直し
    document.addEventListener(
      'keydown',
      (event) => {
        if (!editable || editing || !menu.hidden) return;
        const active = root.activeElement;
        if (active && (active.matches('input, textarea') || active.isContentEditable)) return;
        const modifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
        if (!modifier || event.altKey) return;
        const redo = (event.keyCode === 89 && !mac) || (event.keyCode === 90 && event.shiftKey);
        if (event.keyCode !== 90 && !redo) return;
        event.preventDefault();
        event.stopPropagation();
        post({ type: redo ? 'redo' : 'undo' });
      },
      true,
    );

    return {
      styles: STYLES,
      isEditing: () => editing !== null,
      /** 中身が届いたとき（プレビューを描き直す前に呼ぶ） */
      update(data) {
        if (editing) {
          // 描き直すと、直していた所はなくなる
          stopEditing(editing);
          editing = null;
        }
        hideMenu();
        setSource(typeof data.md === 'string' ? data.md : '');
        version = Number.isInteger(data.version) ? data.version : null;
        editable = data.editable === true && version !== null;
        viewer.toggleAttribute('data-editable', editable);
        if (waiting && version !== null && version > waiting.version) {
          afterRender = waiting;
          waiting = null;
        }
      },
      setTexts(value) {
        if (value && typeof value === 'object') texts = { ...DEFAULT_TEXTS, ...value };
      },
      /** 書き込みの結果：done（書き込めた）・changed（文書が変わっていた）・readonly（書き換えられない） */
      result(data) {
        if (!sending || data.id !== sending.id) return;
        const done = sending;
        sending = null;
        if (data.result === 'done') {
          toast(done.message, done.warn ? 'warn' : '');
          waiting = done;
        } else {
          toast(t(data.result === 'readonly' ? 'readonly' : 'changed'), 'warn');
        }
      },
    };
  };
})();
