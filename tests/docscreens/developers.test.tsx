// @vitest-environment jsdom
import { execFileSync, execSync } from 'node:child_process';
import { createHash, webcrypto } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Engine, Reason, TipResult, Trust } from '../../src/contracts';
import { DevelopersScreen } from '../../src/modules/docscreens';
import { createStore, REASON_TEXT } from '../../src/ui';
import { stubResizeObserver } from '../../src/ui/testing';

// Built by `npm run wasm:debug`.
const WASM = resolve('target/wasm32-unknown-unknown/debug/origo_core.wasm');
const bytes = new Uint8Array(readFileSync(WASM));
const CHECKPOINT: Trust = { kind: 'checkpoint', publisher: 'nightloom', publishedAt: 1_798_761_600n, height: 299_000n };

const tipWith = (trust: Trust): TipResult => ({
  block: { status: 'verified', reason: null, block: null, checked: [], notChecked: [], facts: null },
  trust, serverTip: 300_000n, cost: { headers: 1, bytes: 1, milliseconds: 1234 },
});
const page = () => document.body.textContent.replace(/\s+/g, ' ');
const code = () => document.querySelector('.code')?.textContent;
const copied = vi.fn<(text: string) => Promise<void>>(async () => {});

/** The page asks nobody but its own site, and there only for the checker. */
const open = async (tip: TipResult | null = null) => {
  render(<DevelopersScreen engine={{} as Engine} tip={tip} arg="" store={createStore()} />);
  await vi.waitFor(() => expect(screen.getByText('The checker weighs').nextElementSibling?.textContent).not.toBe(''));
};
const copy = async (id: string) => {
  await act(async () => { fireEvent.click(document.getElementById(`copy-${id}`) ?? expect.fail(id)); });
  return copied.mock.lastCall?.[0] ?? expect.fail(id);
};

beforeEach(() => {
  copied.mockClear();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('innerWidth', 1440);
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
    expect(url.pathname).toMatch(/\/src\/core\/origo_core\.wasm$/);
    return new Response(bytes);
  }));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copied } });
  stubResizeObserver();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('what the reader copies works', () => {
  const temp = mkdtempSync(join(tmpdir(), 'origo-developers-'));
  const run = (program: string) => {
    writeFileSync(join(temp, 'main.mjs'), program);
    return execFileSync(process.execPath, ['main.mjs'], { cwd: temp, encoding: 'utf8' }).trim();
  };
  beforeAll(() => writeFileSync(join(temp, 'package.json'), '{ "private": true }'));
  afterAll(() => rmSync(temp, { recursive: true, force: true }));

  test('the file is made and installed, and both examples give the answers of the page', async () => {
    await open();
    // The same command, with the debug module in the place of a release build that takes minutes.
    const [modules, make] = (await copy('make')).split(' && ');
    expect(modules).toBe('npm ci');
    execSync(`${make} --out "${temp}" --wasm "${WASM}"`, { stdio: 'pipe' });
    const install = await copy('command');
    expect(await copy('install')).toBe(install);
    execSync(`${install} --offline --no-audit --no-fund`, { cwd: temp, stdio: 'pipe' });

    const line = await copy('line');
    expect(line).toBe(code());
    expect(await copy('transport')).toBe(line);
    const number = '9007199254740993';
    const exact = run(`${line}
      const fetch = async (_, { body }) => new Response(\`{"jsonrpc":"2.0","id":"\${JSON.parse(body).id}","result":${number}}\`);
      console.log(await new JsonRpcTransport('https://node.example/rpc', { fetch }).call('paranoid_getSlot', []));`);
    expect(page()).toContain(`It reads ${number} as ${exact}, and JSON.parse as ${JSON.parse(number)}.`);
    expect(exact).toBe(`${number}n`);

    const fixture = resolve('crates/documents/tests/fixtures/contract.hex');
    const [status, reason] = run(`import { readFileSync } from 'node:fs';
      const file = new Uint8Array(Buffer.from(readFileSync(${JSON.stringify(fixture)}, 'utf8').trim(), 'hex'));
      ${await copy('example')}
      console.log(status, reason);`).split(' ');
    expect(page()).toContain(`A file of a contract alone gives the status ${status} and the reason ${reason}.`);
    expect(status).toBe('well_formed');
  }, 120_000);

  test('the command that makes the checker leaves it where its hash is taken', async () => {
    await open();
    const [build, hash] = (await copy('how')).split(' && ');
    const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
    expect(scripts[build?.replace('npm run ', '') ?? '']).toMatch(/ cp target\/\S+\/release\/origo_core\.wasm src\/core\/$/);
    expect(hash).toBe('sha256sum src/core/origo_core.wasm');
  });
});

describe('what stands on the page', () => {
  test('the size and the hash are of the file the page loads, the commit is the pinned one', async () => {
    await open();
    const hash = createHash('sha256').update(bytes).digest('hex');
    const { commit } = JSON.parse(readFileSync('vendor/upstream.json', 'utf8')) as { commit: string };
    expect(page()).toContain(`SHA-256 of the checker${hash}`);
    expect(page()).toContain(`Parano1d source${commit}`);
    expect([await copy('wasm'), await copy('commit')]).toEqual([hash, commit]);
    expect(page()).toContain(`The checker weighs${(bytes.length / 1_048_576).toFixed(1)} MB`);
  });

  test('a checker that did not load has neither a size nor a hash', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    await open();
    expect(page()).toContain('The checker weighsNot checked');
    expect(page()).toContain('This browser could not read the file.');
    expect(document.getElementById('copy-wasm')).toBeNull();
  });

  test('nothing of the drawing that is not ours, and no time that nobody measured', async () => {
    await open();
    expect(page()).not.toMatch(/0\.9\b|214|19 KB|11 MB|80 MB|8 GB|\d ms\b|\bMIT\b|49299551|09e189b2|make verify|22 forgeries|light-client|origo-rpc|Verifying|widget|STARK/);
    expect(page()).not.toContain('The last block took');
    cleanup();
    await open(tipWith(CHECKPOINT));
    expect(page()).toContain('The last block took1.2 s');
  });

  test('block 0 is named only with a proof from it, a checkpoint with its block, signer and date', async () => {
    await open();
    expect(page()).toContain('This page has checked no block yet');
    expect(page()).not.toContain('block 0');
    cleanup();
    await open(tipWith(CHECKPOINT));
    expect(page()).toContain('The checkpointblock 299 000, signed by nightloom, published 2027-01-01 00:00 UTC. What was before it is not checked');
    expect(page()).not.toContain('from block 0');
    cleanup();
    await open(tipWith({ kind: 'history_step', height: 300_000n }));
    expect(page()).toContain('from block 0 to block 300 000 by one proof');
    expect(page()).not.toMatch(/checkpoint: its link|The checkpoint[a-z]/);
  });
});

describe('the motion and the keyboard', () => {
  test('the word is written letter by letter, or stands there at once for who wants calm', async () => {
    await open();
    expect(code()).toBe("import { JsonRpcTransport } from 'origo-sdk'");
    cleanup();

    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    render(<DevelopersScreen engine={{} as Engine} tip={null} arg="" store={createStore()} />);
    expect(code()).toBe("import { JsonRpcTransport } from ''");
    await act(() => vi.advanceTimersByTimeAsync(420));
    expect(code()).toBe("import { JsonRpcTransport } from 'o'");
    for (let letter = 0; letter < 10; letter++) await act(() => vi.advanceTimersByTimeAsync(26));
    expect(code()).toBe("import { JsonRpcTransport } from 'origo-sdk'");
  });

  test('a jump brings the part into sight and takes the focus there', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    await open();
    for (const [name, title] of [['Packages', 'One package'], ['Build', 'Build it yourself'], ['Forgeries', /forgeries, none gets through/], ['Trust', /What is checked/]] as const) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: title }));
    }
    expect(scrolled.mock.calls).toEqual(Array(4).fill([{ behavior: 'auto' }]));
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Trust' }));
    expect(scrolled).toHaveBeenLastCalledWith({ behavior: 'smooth' });
  });
});

// The forgeries of the page, in its order, as the tests of the core have them. Those tests run with the core.
const FORGED: [file: string, cases: string[]][] = [
  ['crates/chain/tests/slots_synthetic.rs', [
    'forged(|p| p.slots[0].value += 1), Reason::StateRoot',
    'reason(&block, &STRANGER, &proof), Reason::OwnerMismatch',
    'forged(|p| p.slots[1] = record(70_000, 0, 0, Address([0; 32]))), Reason::OwnerMismatch',
    'forged(|p| p.slots[1].slot_index = p.slots[0].slot_index), Reason::SlotIndices',
    'forged(|p| p.siblings[0].0[0] ^= 1), Reason::StateRoot',
    'forged(|p| p.siblings.truncate(p.siblings.len() - 1)), Reason::Malformed',
    'forged(|p| p.block_hash.0[0] ^= 1), Reason::BlockMismatch',
  ]],
  ['crates/chain/tests/headers_synthetic.rs', [
    'changed(3, false, |h| h.state_root[0] ^= 1), Reason::BrokenChain',
    'h.nonce = unmined; }), Reason::ProofOfWork',
    'changed(above, false, |h| h.difficulty_target[0] ^= 1), Reason::DifficultyTarget',
    'changed(above, false, |h| h.timestamp = 0), Reason::HeaderTime',
    'reason(&checkpoint, &raw(&chain[..ANCHOR])), Reason::CheckpointMismatch',
    'checkpoint.published_at += 1; assert_eq!(reason(&checkpoint, &raw(chain)), Reason::CheckpointSignature',
  ]],
  ['crates/chain/src/checkpoint.rs', ['signed_by(&key(2), unsigned()); assert_eq!(check(&checkpoint, &trusted()), Err(Reason::CheckpointSignature']],
  ['crates/documents/tests/payment_receipt.rs', [
    '"amount in the summary", flip(outputs + 4), Reason::SummaryMismatch',
    '"recipient", flip(outputs + 12), Reason::SummaryMismatch',
    '"root", flip(claimed_root), Reason::MerklePath',
    '"extra byte", [&good[..], &[0]].concat(), Reason::Malformed',
  ]],
  ['crates/documents/tests/contract_receipt.rs', [
    '"recipient", forge(&good, &|r| r.page.body.outputs[0].owner = PAYER), Reason::ContractCall',
    '"amount", forge(&good, &|r| r.page.body.outputs[0].amount += 1), Reason::ContractCall',
    '"skipped height", forge(&linked, &|r| r.descendants[1].height += 1), Reason::BrokenChain',
  ]],
];

test('every forgery of the page is in the tests of the core, with the reason the page gives', async () => {
  await open();
  const reasons = FORGED.flatMap(([file, cases]) => {
    const source = readFileSync(file, 'utf8').replace(/\s+/g, ' ');
    return cases.map((one) => {
      expect(source).toContain(one);
      const reason = /Reason::(\w+)$/.exec(one)?.[1]?.replace(/\B[A-Z]/g, '_$&').toLowerCase();
      return REASON_TEXT[reason as Reason];
    });
  });
  const rows = [...screen.getByRole('table', { name: 'Forgeries' }).querySelectorAll('tbody tr')];
  expect(rows.map((row) => row.querySelector('td')?.textContent)).toEqual(reasons);
  expect(screen.getByRole('heading', { name: `${reasons.length} forgeries, none gets through` })).toBeTruthy();
});
