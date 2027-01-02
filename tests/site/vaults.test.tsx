// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Checked, Held, Seen } from '../../src/modules/site/seen';
import { VaultsScreen, type VaultsData } from '../../src/modules/site/vaults';
import { stubResizeObserver, watchSides } from '../../src/ui/testing';

const NOID = 1_000_000n;
const VERIFIED: Checked = { status: 'verified', reason: null };
const UNVERIFIED: Checked = { status: 'unverified', reason: 'not_supported_here' };
const FORGED: Checked = { status: 'rejected', reason: 'state_root' };
const SEEN: Seen = {
  block: { height: 1_000n, hash: 'ab'.repeat(32), time: BigInt(Math.floor(Date.now() / 1000)) - 120n },
  trust: { kind: 'history_step', height: 1_000n }, lost: null, behind: 0n, took: 50,
};

const held = (letter: string, noid: bigint, check: Checked): Held => ({ address: `o1${letter.repeat(58)}`, holds: noid * NOID, slots: 2, check });

interface Given { check?: Checked; last?: Checked; seen?: Partial<Seen> }

/** `check` is how every check ended, `last` how the last one of each part did. */
function dataWith({ check = VERIFIED, last = check, seen: more = {} }: Given = {}): Required<VaultsData> {
  const seen = { ...SEEN, ...more };
  return {
    funds: { seen, answer: { ok: true, value: {
      namedBy: 'a list', supply: 10_000n * NOID,
      locks: [
        { ...held('q', 30n, check), title: 'North lock', fund: 'North', opens: 1_500n, terms: '#contract' },
        { ...held('p', 12n, last), title: 'South lock', fund: 'South', opens: 1_500n },
      ],
      wallets: [{ ...held('z', 250n, check), title: 'North wallet', fund: 'North' }],
    } } },
    exchange: { seen, answer: { ok: true, value: {
      name: 'Bourse', namedBy: 'a list', supply: 10_000n * NOID, hot: held('r', 75n, check),
      deposits: Array.from({ length: 25 }, (_, i) => ({ ...held('y', 1n, i === 24 ? last : check), since: BigInt(10 + i) })),
    } } },
    pools: { seen, answer: { ok: true, value: {
      namedBy: 'a list', check: last, bytes: 2_048,
      pools: [
        { name: 'Deep', blocks: 60, owner: held('x', 5n, check) },
        { name: 'Wide', blocks: 30, owner: held('8', 6n, check) },
        { name: 'Everybody else', blocks: 10, owner: null, miners: 4 },
      ],
    } } },
    votes: { seen, answer: { ok: true, value: {
      ends: 2_000n,
      projects: [
        { name: 'Alpha', locks: 3, claimed: 90n, check, found: check === VERIFIED ? { locks: 3, votes: 90n } : null },
        { name: 'Beta', locks: 2, claimed: 20n, check: last, found: last === VERIFIED ? { locks: 2, votes: 20n } : null },
      ],
    } } },
  };
}

type Tab = keyof VaultsData;
const TABS: Tab[] = ['funds', 'exchange', 'pools', 'votes'];
/** The row of everything together in each part. */
const WHOLE: Record<Tab, string> = { funds: 'Both locks', exchange: 'The whole exchange', pools: 'Everybody', votes: 'All projects' };

/** Stands for the shell, which passes on what follows the name of the screen in the page address. */
function Shell({ data }: { data: VaultsData }) {
  const read = () => window.location.hash.replace(/^#vaults-?/, '');
  const [arg, set] = useState(read);
  useEffect(() => {
    const changed = () => set(read());
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  return <VaultsScreen arg={arg} data={data} />;
}

function open(tab: Tab, data: VaultsData = dataWith()) {
  window.history.replaceState(null, '', tab === 'funds' ? '/app/#vaults' : `/app/#vaults-${tab}`);
  render(<Shell data={data} />);
  return userEvent.setup();
}
const statements = () => [...document.querySelectorAll('.statement')].map((el) => el.textContent?.replace(/\s+/g, ' '));
const inks = () => [...document.querySelectorAll('.statement')].map((el) => el.getAttribute('data-ink'));
const row = (name: string) => screen.getByRole('rowheader', { name }).closest('tr')!;
const ink = (name: string) => row(name).getAttribute('data-ink');
const choose = (name: string) => within(screen.getByRole('rowheader', { name })).getByRole('button');
const proof = () => document.querySelector('.sheet')?.textContent?.replace(/\s+/g, ' ') ?? document.body.textContent!.replace(/\s+/g, ' ');

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  stubResizeObserver();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('everything is proven', () => {
  test.each<[Tab, string[]]>([
    ['funds', ['Two funds keep this much NOID locked.', 'Your device found both locks. Nobody can take them yet.']],
    ['exchange', ['Bourse keeps this much NOID for its customers.', 'Your device checked all 26. That is 1.0% of all NOID.']],
    ['pools', ['Two pools found 90% of the last 100 blocks.', 'Your device counted the headers itself.']],
    ['votes', ['All projects got this many votes, one per NOID.', 'Your device found every lock. The NOID are really there.']],
  ])('%s', (tab, sentences) => {
    open(tab);
    expect(statements()).toEqual(sentences);
    expect(ink(WHOLE[tab])).toBe('proven');
  });

  test.each<[Tab, string, string]>([
    ['funds', 'South lock', 'South lock keeps this much NOID locked.'],
    ['funds', 'North wallet', 'North wallet holds this much NOID.'],
    ['exchange', 'Hot wallet', 'The hot wallet of Bourse holds this much NOID.'],
    ['exchange', '3', 'Deposit address 3 holds this much NOID.'],
    ['pools', 'Wide', 'Wide found this many of the last 100 blocks.'],
    ['votes', 'Beta', 'Beta got this many votes, one per NOID.'],
  ])('%s: the row "%s" is told from the keyboard', async (tab, name, sentence) => {
    const user = open(tab);
    choose(name).focus();
    await user.keyboard('{Enter}');
    expect(statements()[0]).toBe(sentence);
    expect(choose(name).getAttribute('aria-pressed')).toBe('true');
  });
});

test('another tab brings its number from its own side', async () => {
  const user = open('funds');
  const sides = watchSides();
  await user.click(screen.getByRole('button', { name: 'Exchange' }));
  await screen.findByRole('rowheader', { name: WHOLE.exchange });
  expect(sides).toEqual([1]);
  await user.click(screen.getByRole('button', { name: 'Funds' }));
  await screen.findByRole('rowheader', { name: WHOLE.funds });
  expect(sides).toEqual([1, -1]);
});

test('a number that is waited for comes from the side of its tab too', async () => {
  const data = dataWith();
  const late: VaultsData = { ...data, funds: { seen: SEEN, answer: null }, pools: { seen: SEEN, answer: null } };
  window.history.replaceState(null, '', '/app/#vaults-exchange');
  const { rerender } = render(<Shell data={late} />);
  const user = userEvent.setup();
  const sides = watchSides();
  await user.click(screen.getByRole('button', { name: 'Funds' }));
  await screen.findByText(/what the funds keep/);
  rerender(<Shell data={{ ...late, funds: data.funds }} />);
  screen.getByRole('rowheader', { name: WHOLE.funds });
  expect(sides).toEqual([-1, -1]);                         // the old number goes, and the new one comes
  await user.click(screen.getByRole('button', { name: 'Pools' }));
  await screen.findByText(/who finds the blocks/);
  rerender(<Shell data={data} />);
  screen.getByRole('rowheader', { name: WHOLE.pools });
  expect(sides).toEqual([-1, -1, 1, 1]);
});

describe('not everything is proven', () => {
  const states: [string, Given, string | null][] = [
    ['computing', { check: null }, null],
    ['one check is still running', { last: null }, null],
    ['one is not verified', { last: UNVERIFIED }, 'Your device could not prove it. This device or browser cannot run this check.'],
    ['the server is down', { seen: { lost: 'server_down' } }, 'It does not answer now, so your device cannot check it.'],
    ['the server is behind', { seen: { behind: 1n } }, 'Your device knows a later block. The server is 1 block behind.'],
  ];
  test.each(TABS.flatMap((tab) => states.map(([name, given, why]) => [tab, name, given, why] as const)))('%s, %s: nothing says it is proven', (tab, _, given, why) => {
    open(tab, dataWith(given));
    expect(inks()).not.toContain('proven');
    if (why) expect(statements()[1]).toBe(why);
    // The sum of the votes holds only what was found, so it may be black while another project is open.
    if (tab !== 'votes' || given.seen) expect(ink(WHOLE[tab])).toBe('server');
  });

  test.each<[Tab, string]>([
    ['funds', 'The server sent a false proof of what South lock holds.'],
    ['exchange', 'The server sent a false proof of what deposit address 25 holds.'],
    ['pools', 'The server sent a false proof about who finds the blocks.'],
    ['votes', 'The server sent a false proof about the votes for Beta.'],
  ])('%s, forgery: it is named, and there is no amount', (tab, sentence) => {
    open(tab, dataWith({ last: FORGED }));
    expect(statements()).toEqual([sentence, 'The coin data does not match the state of the block.']);
    screen.getByText('The amount is not known');
    if (tab !== 'votes') expect(row(WHOLE[tab]).querySelector('.amount')?.textContent ?? '').toBe('');
  });

  test('without a block nothing is black', () => {
    open('funds', dataWith({ seen: { block: null, trust: null } }));
    expect(ink('Both locks')).toBe('server');
    expect(inks()).not.toContain('proven');
  });
});

describe('what the block rests on', () => {
  test.each<[string, Seen['trust'], string, string]>([
    ['the history', SEEN.trust, 'checked from block 0', 'checkpoint'],
    ['a checkpoint', { kind: 'checkpoint', height: 900n, publisher: 'Somebody', publishedAt: 1_700_000_000n } as Seen['trust'], 'checked from block 900: a checkpoint signed by Somebody', 'from block 0'],
  ])('%s', async (_, trust, there, absent) => {
    const user = open('funds', dataWith({ seen: { trust } }));
    await user.click(screen.getByRole('button', { name: 'Show the proof' }));
    expect(proof()).toContain(there);
    expect(proof()).not.toContain(absent);
  });
});

describe('votes that are not in the chain', () => {
  test('both numbers stand, and only the proven one is black', () => {
    const data = dataWith();
    const { answer } = data.votes;
    if (!answer?.ok) throw new Error('no data');
    const [alpha, beta] = answer.value.projects;
    const value = { ...answer.value, projects: [alpha!, { ...beta!, found: { locks: 1, votes: 15n } }] };
    open('votes', { ...data, votes: { seen: SEEN, answer: { ok: true, value } } });
    expect(statements()).toEqual(['The hackathon site counts 110 votes.', 'Your device could prove only 105.']);
    expect(inks()).toEqual(['server', 'proven']);
    within(row('Beta')).getByText('one lock is missing');
    expect(document.body.textContent?.replace(/\s+/g, ' ')).toContain('One lock of 5 NOID is not in the chain.');
    expect(row('Beta').querySelector('.claim [data-ink]')?.getAttribute('data-ink')).toBe('server');
    expect(row('Alpha').querySelector('.claim [data-ink]')?.getAttribute('data-ink')).toBe('proven');
  });
});

describe('the tabs', () => {
  test('change the page address and forget the chosen row', async () => {
    const user = open('funds');
    await user.click(choose('North wallet'));
    await user.click(screen.getByRole('button', { name: 'Pools' }));
    await screen.findByRole('table', { name: 'Pools' });
    expect(window.location.hash).toBe('#vaults-pools');
    await user.click(screen.getByRole('button', { name: 'Funds' }));
    await screen.findByRole('table', { name: 'Funds' });
    expect(window.location.hash).toBe('#vaults');
    expect(choose('Both locks').getAttribute('aria-pressed')).toBe('true');
  });

  test('a part without a source has none', () => {
    const { funds, pools } = dataWith();
    open('votes', { funds, pools });
    expect(within(screen.getByRole('group', { name: 'What to look at' })).getAllByRole('button').map((el) => el.textContent)).toEqual(['Funds', 'Pools']);
    screen.getByRole('table', { name: 'Funds' });
  });

  test('without any source there is nothing to look at', () => {
    open('funds', {});
    expect(statements()).toEqual(['Nobody keeps these lists for us.', 'There is nothing to check.']);
    expect(screen.queryByRole('table')).toBeNull();
  });

  test.each<[Tab, string]>([['funds', 'what the funds keep'], ['exchange', 'what lies on the exchange'], ['pools', 'who finds the blocks'], ['votes', 'how the votes stand']])('%s: asked, then no answer', (tab, asks) => {
    open(tab, { [tab]: { seen: SEEN, answer: null } });
    expect(statements()[0]).toBe(`The server is asked ${asks}.`);
    cleanup();
    open(tab, { [tab]: { seen: SEEN, answer: { ok: false, code: 'server_down', detail: '' } } });
    expect(statements()).toEqual(['The server cannot be reached.', 'Nothing was checked. Open it again to retry.']);
  });
});

test('the rest of the deposits comes on request, and the focus goes to the first new one', async () => {
  const user = open('exchange');
  const deposits = () => within(screen.getByRole('table', { name: 'Deposit addresses' })).getAllByRole('rowheader').filter((el) => /^\d+$/.test(el.textContent ?? ''));
  expect(deposits()).toHaveLength(20);
  await user.click(screen.getByRole('button', { name: 'Show all 25' }));
  expect(deposits()).toHaveLength(25);
  expect(document.activeElement).toBe(choose('21'));
  expect(screen.queryByRole('button', { name: 'Show all 25' })).toBeNull();
});
