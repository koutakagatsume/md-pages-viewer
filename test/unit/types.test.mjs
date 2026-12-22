// The types (src/md-pages-viewer.d.ts) name every option, word and event the
// element has, and nothing else. They are written by hand, so this is what
// notices one that was added to the element only.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveTexts } from '../../src/texts.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const types = read('src/md-pages-viewer.d.ts');
const element = read('src/element.js');

/** The members of an interface: [name, type] in order. */
function members(name) {
  const body = types.match(new RegExp(`export interface ${name}[^{]*\\{\\n([\\s\\S]*?)\\n\\}`))[1];
  return [...body.matchAll(/^ {2}'?([\w-]+)'?\??: (.*);$/gm)].map((m) => [m[1], m[2]]);
}

test('[配布/型] the options are those of the element', () => {
  const options = JSON.parse(element.match(/export const OPTION_KEYS = (\[.*?\]);/)[1].replace(/'/g, '"'));
  assert.deepEqual(members('MdPagesViewerOptions').map(([key]) => key).sort(), [...options].sort());
});

test('[配布/型] the words are those of texts, functions where the viewer has functions', () => {
  const words = Object.entries(resolveTexts('ja', undefined, assert.fail)).map(([key, value]) => [key, typeof value]);
  assert.deepEqual(members('MdPagesViewerTexts').map(([key, type]) => [key, type.includes('=>') ? 'function' : type]), words);
});

test('[配布/型] the events are those the element sends', () => {
  const sent = [...new Set([...element.matchAll(/#emit\('(mpv-[\w-]+)'/g)].map((m) => m[1]))];
  assert.deepEqual(members('MdPagesViewerEventMap').map(([key]) => key).sort(), sent.sort());
});
