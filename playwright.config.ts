import { defineConfig } from '@playwright/test';

// One file per scenario. The port is $PORT or derived from the path: several checkouts can run e2e at once.
const port = Number(process.env.PORT) || 4000 + [...process.cwd()].reduce((h, c) => (h * 31 + (c.codePointAt(0) ?? 0)) % 1000, 7);
const relay = port + 10_000;
process.env.E2E_RELAY_URL ??= `http://127.0.0.1:${relay}`;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}` },
  webServer: [
    {
      // port, not url: Playwright does not take a 404 on / for a ready server.
      // The start builds the WebAssembly module first.
      command: 'npm run start',
      port,
      env: { PORT: String(port) },
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
    },
    {
      // There is no node behind it: what it refuses, it refuses by itself.
      command: 'cargo run --locked -p relay',
      port: relay,
      env: { RELAY_LISTEN: `127.0.0.1:${relay}` },
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
    },
  ],
});
