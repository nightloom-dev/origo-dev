import { expect, test } from '@playwright/test';

test.fixme('a frozen proof is checked without a server', async ({ page }) => {
  await page.route(/\/v1\//, (route) => route.abort());
  await page.goto('/app/#proof');
  await page.locator('input[type=file]').setInputFiles('e2e/fixtures/frozen-proof.json');
  await expect(page.getByText(/your device checked it/i).first()).toBeVisible();
  await page.locator('input[type=file]').setInputFiles('e2e/fixtures/frozen-proof-changed.json');
  await expect(page.getByText(/your device checked it/i)).toHaveCount(0);
});
