// Dropping a document on the page, the way a reader does it.
import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';

/** A document of the Rust tests, as bytes. */
export const fixture = (name: string): Buffer =>
  Buffer.from(readFileSync(`crates/documents/tests/fixtures/${name}.hex`, 'utf8').trim(), 'hex');

export async function drop(page: Page, file: Buffer): Promise<void> {
  const dataTransfer = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], 'document'));
    return data;
  }, [...file]);
  await page.dispatchEvent('main', 'drop', { dataTransfer });
}

/** A chain that is too short to hold the block of any receipt here, so that block is made up. */
export const shortChain = (page: Page): Promise<unknown> =>
  page.route('**/v1/tip', (route) => route.fulfill({ json: { height: '400', hash: 'ab'.repeat(32), logSlots: 24, difficultyTarget: 'ff'.repeat(32) } }));

/** What the sheet says under a name. */
export const fact = (page: Page, name: string): Locator => page.locator('.facts span').getByText(name, { exact: true }).locator('xpath=following-sibling::*[1]');
