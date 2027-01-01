import { expect, test } from '@playwright/test';

test('a secret is erased and goes nowhere', async ({ page }) => {
  const secret = 'a1'.repeat(32);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(`${request.url()} ${request.postData() ?? ''}`));
  for (const path of ['/app/', '/']) {
    await page.goto(path);
    if (path === '/app/') await page.keyboard.press('/');
    const field = page.getByRole('textbox').first();
    await field.fill(secret);
    await expect(field).toHaveValue('');
    await expect(page.getByText(/secret key/i).filter({ visible: true }).first()).toBeVisible();
    expect(page.url()).not.toContain(secret);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(secret);
  }
  expect(requests.join()).not.toContain(secret);
});
