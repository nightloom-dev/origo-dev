import { expect, test } from '@playwright/test';
import { ADDRESS, TOTAL, serveRelay } from './relay';

test.fixme('the coins of an address are verified on the device', async ({ page }) => {
  await serveRelay(page);
  await page.goto(`/app/#address-${ADDRESS}`);
  await expect(page.getByText(/your device checked/i).first()).toBeVisible();
  await expect(page.getByText(TOTAL).first()).toBeVisible();
  await expect(page.getByText(/block [\d,]+/i).first()).toBeVisible();
  await expect(page.getByText(/ago/).first()).toBeVisible();
  await expect(page.getByText(/server may have left coins out/i)).toBeVisible();
});
