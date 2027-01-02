import { expect, test } from '@playwright/test';
import { drop, fact, fixture, shortChain } from './document';

test('a receipt whose block is not in the chain holds together and is not confirmed', async ({ page }) => {
  await shortChain(page);
  await page.goto('/app/');
  await drop(page, fixture('payment_receipt'));
  await expect(page.getByText(/the receipt holds together,\s+but/i)).toBeVisible();
  await expect(fact(page, 'Block')).toContainText('not checked');
  await expect(page.locator('main')).not.toContainText(/your device checked it|in the main chain|verified|confirmed/i);
});

test('a receipt is read without a network once the page is open', async ({ page, context }) => {
  const core = page.waitForResponse((response) => response.url().endsWith('.wasm'));
  await page.goto('/app/');
  await (await core).finished();
  await context.setOffline(true);
  await drop(page, fixture('payment_receipt'));
  await expect(page.getByText(/the receipt holds together,\s+but/i)).toBeVisible();
  await expect(fact(page, 'Block')).toContainText('not checked');
});
