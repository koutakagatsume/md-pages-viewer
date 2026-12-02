// ライブラリをビルドし（リポジトリの scripts/build.mjs）、その dist/ の md-pages-viewer.js と
// THIRD_PARTY_LICENSES.txt を、拡張機能の media/vendor/ に写す。
// vsce package の前（vscode:prepublish）と、Webview のテストの前に動く。
//   node vscode/scripts/copy-viewer.mjs
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const vendor = new URL('../media/vendor/', import.meta.url);
const FILES = ['md-pages-viewer.js', 'THIRD_PARTY_LICENSES.txt'];

execFileSync(process.execPath, [fileURLToPath(new URL('scripts/build.mjs', root))], { stdio: 'inherit' });
mkdirSync(vendor, { recursive: true });
for (const file of FILES) copyFileSync(new URL(`dist/${file}`, root), new URL(file, vendor));
const { version } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
console.log(`md-pages-viewer ${version} を media/vendor/ に写しました`);
