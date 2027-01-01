import { expect, test } from '@playwright/test';

// Any well-formed address: nothing is checked here, the page only has to carry it over.
const ADDRESS = 'o1qurswpc8qurswpc8qurswpc8qurswpc8qurswpc8qurswpc8qursnp6gz8';

test('the landing page is readable without scripts and opens the app', async ({ browser, page }) => {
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
