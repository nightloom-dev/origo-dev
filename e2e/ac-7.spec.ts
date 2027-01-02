import { expect, test } from '@playwright/test';
import { drop, fact, fixture } from './document';

test('the file of a vote says when the money comes back and to whom', async ({ page }) => {
  await page.goto('/app/');
  await drop(page, Buffer.concat([Buffer.from('a vote'), fixture('vault')]));
  await expect(fact(page, 'Opens')).toContainText('at block 900');
  await expect(fact(page, 'Comes back to')).toContainText(/^o1\w+…\w+$/);
  await expect(page.getByRole('heading', { name: 'How to get it back without any site' })).toBeVisible();
});
