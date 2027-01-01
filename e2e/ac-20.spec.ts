import { expect, test } from '@playwright/test';
import { serveRelay } from './relay';

test.fixme('nothing invented is shown on the first visit', async ({ page }) => {
  await serveRelay(page);
  await page.goto('/app/#portfolio');
  await expect(page.getByText(/\bo1[0-9a-z]{6,}/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: /vaults|funds|exchange|pools|votes/i })).toHaveCount(0);
  for (const hidden of ['#vaults', '#name']) {
    await page.goto(`/app/${hidden}`);
    await expect(page).toHaveURL(/\/app\/(#check)?$/);
  }
});
