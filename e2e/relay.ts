// A relay for the browser tests: answers from recorded files, and can lie on request.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

interface Recording {
  address: string;
  /** In NOID, as the page prints it. */
  total: string;
  /** Path with query → body; binary answers are base64 with `binary: true`. */
  answers: Record<string, { binary?: boolean; body: string }>;
}

const load = (): Recording => JSON.parse(readFileSync('e2e/fixtures/address.json', 'utf8')) as Recording;
const recording = ((): Recording => {
  try {
    return load();
  } catch {
    return { address: '', total: '', answers: {} }; // the recording comes with the first synchronized node
  }
})();

export const ADDRESS = recording.address;
export const TOTAL = recording.total;

/** Answers `/checkpoint.json` and `/v1/…` from the recording. `addCoin` doubles the first coin of every answer. */
export async function serveRelay(page: Page, { addCoin = false } = {}): Promise<void> {
  await page.route(/\/(v1\/|checkpoint\.json)/, (route) => {
    const url = new URL(route.request().url());
    const answer = recording.answers[url.pathname + url.search];
    if (!answer) return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: url.pathname } } });
    if (answer.binary) return route.fulfill({ body: Buffer.from(answer.body, 'base64'), contentType: 'application/octet-stream' });
    if (!addCoin) return route.fulfill({ body: answer.body, contentType: 'application/json' });
    const json = JSON.parse(answer.body) as { slots?: { slotIndex: number }[] };
    const first = json.slots?.[0];
    if (first) json.slots?.push({ ...first, slotIndex: (json.slots.at(-1)?.slotIndex ?? 0) + 1 });
    return route.fulfill({ json });
  });
}
