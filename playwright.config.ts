import { defineConfig } from '@playwright/test';

// One file per scenario. The port is $PORT or derived from the path: several checkouts can run e2e at once.
const port = Number(process.env.PORT) || 4000 + [...process.cwd()].reduce((h, c) => (h * 31 + (c.codePointAt(0) ?? 0)) % 1000, 7);

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}` },
  // port, not url: Playwright does not take a 404 on / for a ready server.
  // The start builds the WebAssembly module first.
  webServer: {
    command: 'npm run start',
    port,
    env: { PORT: String(port) },
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
