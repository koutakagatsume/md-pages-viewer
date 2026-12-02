// VS Code の拡張機能の、プレビュー（Webview の中身）のテスト。リポジトリの先頭で npm run test:vscode。
// ページはテストが用意するので、サーバーは立てない。
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test',
  timeout: 30_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    // ライブラリのテストと同じく、この PC の Edge を使う
    channel: 'msedge',
    viewport: { width: 1000, height: 800 },
  },
});
