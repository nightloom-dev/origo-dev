import { expect, test } from '@playwright/test';

test('the page starts the verifier on the device', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('The verifier runs on this device');
});
