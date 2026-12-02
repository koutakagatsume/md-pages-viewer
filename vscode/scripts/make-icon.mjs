// Marketplace のアイコン（images/icon.png、256×256 の PNG）を、images/icon.svg から書き出す。
// Marketplace は SVG のアイコンを受け付けないので、絵を変えたらこれで書き出し直す。
//   node vscode/scripts/make-icon.mjs（リポジトリの先頭で。Playwright と Edge を使う）
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const images = fileURLToPath(new URL('../images/', import.meta.url));
const svg = readFileSync(`${images}icon.svg`, 'utf8');
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`);
await page.locator('svg').screenshot({ path: `${images}icon.png`, omitBackground: true });
await browser.close();
console.log('書き出しました：vscode/images/icon.png');
