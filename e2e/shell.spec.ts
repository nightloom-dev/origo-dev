import { expect, test } from '@playwright/test';

test('the page starts the verifier on the device', async ({ page }) => {
  await page.goto('/app/');
  await expect(page.locator('main .note')).toContainText('The verifier runs on this device');
});

test('the landing page opens the app', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /open/i }).first().click();
  await expect(page).toHaveURL(/\/app\/$/);
});
