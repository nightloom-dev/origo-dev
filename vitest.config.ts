import { defineConfig } from 'vitest/config';

// Unit tests live in src/ and tests/ only. Playwright runs e2e/.
export default defineConfig({
  test: { include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'] },
});
