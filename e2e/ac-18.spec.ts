import { expect, test } from '@playwright/test';
import { serveRelay } from './relay';

test.fixme('the core rejects a forgery in the lab', async ({ page }) => {
  await serveRelay(page);
  await page.goto('/app/#lab');
  await page.getByRole('button', { name: 'Inflated balance' }).click();
  await expect(page.getByText(/your device/i).first()).toBeVisible();
  await expect(page.getByText(/state root/i).first()).toBeVisible();
});
