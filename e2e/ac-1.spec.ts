import { expect, test } from '@playwright/test';
import { ADDRESS, TOTAL, serveRelay } from './relay';

test.fixme('the coins of an address are verified on the device', async ({ page }) => {
  await serveRelay(page);
  await page.goto('/');
  await page.getByRole('textbox').fill(ADDRESS);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Verified on this device' })).toBeVisible();
  await expect(page.getByText(`${TOTAL} NOID`)).toBeVisible();
  await expect(page.getByText(/block [\d,]+/i).first()).toBeVisible();
  await expect(page.getByText(/ago/).first()).toBeVisible();
  await expect(page.getByText('The server may have left coins out')).toBeVisible();
});
