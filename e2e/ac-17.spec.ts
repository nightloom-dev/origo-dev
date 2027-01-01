import { expect, test } from '@playwright/test';
import { ADDRESS } from './relay';

test.fixme('the landing page is readable without scripts and opens the app', async ({ browser, page }) => {
  await page.goto('/');
  await page.getByRole('textbox').first().fill(ADDRESS);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/app\/#(find|address)-o1/);

  const plain = await browser.newContext({ javaScriptEnabled: false });
  const still = await plain.newPage();
  await still.goto('/');
  await expect(still.getByRole('heading').first()).toBeVisible();
  await expect(still.getByRole('link', { name: /open/i }).first()).toBeVisible();
  await plain.close();
});
