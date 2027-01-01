import { expect, test } from '@playwright/test';
import { ADDRESS, serveRelay } from './relay';

test.fixme('a coin added by the server is rejected', async ({ page }) => {
  await serveRelay(page, { addCoin: true });
  await page.goto('/');
  await page.getByRole('textbox').fill(ADDRESS);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Forged or damaged' })).toBeVisible();
  await expect(page.getByText('Verified on this device')).toHaveCount(0);
});
