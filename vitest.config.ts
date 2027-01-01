import { defineConfig } from 'vitest/config';

// Unit tests live in src/ and tests/ only. Playwright runs e2e/.
export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts'] },
});
