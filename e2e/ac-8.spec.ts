import { expect, test } from '@playwright/test';
import { drop, fact, fixture, shortChain } from './document';

test('the receipt of a call says which checks hold, and that its recursive proof was not checked', async ({ page }) => {
  await shortChain(page);
  await page.goto('/app/');
  await drop(page, fixture('contract_receipt'));
  await expect(page.getByText(/the receipt says a contract\s+was called in this block/i)).toBeVisible();
  await expect(fact(page, 'Its block')).toContainText('not checked');
  await expect(fact(page, 'Proof inside the file')).toContainText('Not checked');
  await page.getByRole('button', { name: 'Show the proof' }).last().click();
  const proof = page.locator('.proof');
  await expect(proof).toContainText('Contract call against its rules');
  await expect(proof).toContainText('Inclusion of the transaction in its block');
  await expect(proof).toContainText('The recursive proof inside the file was not checked.');
});
