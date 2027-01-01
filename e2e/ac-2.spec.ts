import { expect, test } from '@playwright/test';
import { ADDRESS, serveRelay } from './relay';

test.fixme('a coin added by the server is rejected', async ({ page }) => {
  await serveRelay(page, { addCoin: true });
  await page.goto(`/app/#address-${ADDRESS}`);
  await expect(page.getByText(/state root/i).first()).toBeVisible();
  await expect(page.getByText(/your device checked/i)).toHaveCount(0);
});
