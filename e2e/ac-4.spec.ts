import { expect, test } from '@playwright/test';
import { drop, fact, fixture } from './document';
import { serveRelay } from './relay';

// It waits for a receipt of the main network and the headers after its block.
test.fixme('a receipt of the main network is confirmed', async ({ page }) => {
  await serveRelay(page);
  await page.goto('/app/');
  await drop(page, fixture('mainnet_receipt'));
  await expect(fact(page, 'Block')).toContainText('in the main chain');
  for (const name of ['Paid to', 'Paid from', 'Paid on']) await expect(fact(page, name)).toHaveAttribute('data-ink', 'proven');
});
