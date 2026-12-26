import { defineConfig } from '@playwright/test';

const PORT = 8123;
// Mac では GPU を使う。GPU の無い環境（CI など）ではソフトウェア描画に落とす。
const gl = { args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 3,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}`, channel: 'chrome', launchOptions: gl },
  projects: [
    { name: 'pc', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
  ],
  webServer: { command: 'node scripts/serve.mjs', url: `http://127.0.0.1:${PORT}/index.html`, env: { PORT: String(PORT) }, reuseExistingServer: false },
});
