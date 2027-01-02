import { expect, test, type Page } from '@playwright/test';
import { drop, fact, fixture } from './document';

/** Where the key and the address of the payee stand in the 699 bytes. */
const PAYEE = [538, 610];

async function terms(page: Page, file: Buffer) {
  await page.goto('/app/');
  await drop(page, file);
  await expect(fact(page, 'Opens')).toContainText('at block 900');
  await expect(fact(page, 'Can anyone else take it?')).toContainText('Yes, the payee');
  const payee = page.getByRole('row', { name: /^Can anyone else take it/ });
  await expect(payee).toContainText('can take all of it.');
  return { payee: await payee.innerText(), address: await page.locator('h2.whole').innerText() };
}

test('a contract says who can take the money and when, and a copy with another payee has another address', async ({ page }) => {
  const contract = fixture('contract');
  expect(contract).toHaveLength(699);
  const copy = Buffer.from(contract);
  for (const at of PAYEE) copy.fill(3, at, at + 32);

  const [first, second] = [await terms(page, contract), await terms(page, copy)];
  expect(first.address).toMatch(/^o1[0-9a-z]{58}$/);
  expect(second.address).not.toBe(first.address);
  expect(second.payee).not.toBe(first.payee);
});
