import { expect, test } from '@playwright/test';
import { serveRelay } from './relay';

test.fixme('the newest block is verified, and the page names the checkpoint', async ({ page }) => {
  await serveRelay(page);
  await page.goto('/app/');
  await expect(page.getByText(/checkpoint/i).first()).toBeVisible();
  await expect(page.getByText(/ago/).first()).toBeVisible();
  await expect(page.getByText(/checked it in/i).first()).toBeVisible();
  await expect(page.getByText(/from block 0|no server was trusted/i)).toHaveCount(0);
});
