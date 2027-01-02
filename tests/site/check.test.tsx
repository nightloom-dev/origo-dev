// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TIP_STAGES, type Engine, type FailureCode, type Outcome, type TipResult, type TipStage, type Trust } from '../../src/contracts';
import { Site } from '../../src/modules/site';
import { crossPage } from '../../src/modules/site/plate';
import { stubResizeObserver, watchSides } from '../../src/ui/testing';

const NOW = 1_798_761_600;
const CHECKPOINT: Trust = { kind: 'checkpoint', publisher: 'somebody', publishedAt: BigInt(NOW - 86_400), height: 5000n };
const HISTORY: Trust = { kind: 'history_step', height: 5010n };
const ONLY_FROM_ZERO = /from block 0|no server was trusted|trusted servers/i;

type Change = { status?: TipResult['block']['status']; trust?: Trust; age?: number; serverTip?: bigint };
const tip = (height: bigint, { status = 'verified', trust = CHECKPOINT, age = 120, serverTip = height }: Change = {}): Outcome<TipResult> => {
  const block = { height, hash: 'ab'.repeat(32), time: BigInt(NOW - age) };
  return {
    ok: true,
    value: {
      block: {
        status, block, reason: status === 'rejected' ? 'proof_of_work' : status === 'verified' ? null : 'not_supported_here',
        checked: ['checkpoint_signature', 'header_links'], notChecked: ['newer_blocks_may_be_withheld'], facts: status === 'verified' ? block : null,
      },
      trust, serverTip, cost: { headers: 46, bytes: 2048, milliseconds: 1900 },
    },
  };
};
const fail = (code: FailureCode): Outcome<TipResult> => ({ ok: false, code, detail: 'detail' });

/** An engine whose checks go on only when the test says so. */
function open({ calm = true } = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: calm }));
  let report: (stage: TipStage) => void = () => {};
  let answer: (outcome: Outcome<TipResult>) => void = () => {};
  const never = () => new Promise<never>(() => {});
  const engine: Engine = {
    ready: async () => ({ ok: true, value: { wasmBytes: 2048 } }),
    checkTip: (onStage) => {
      report = (stage) => onStage?.(stage);
      return new Promise((done) => (answer = done));
    },
    checkAddress: never, checkDocument: never, playLie: never, freeze: never, checkFrozen: never,
  };
  render(<Site engine={engine} receipts={() => null} documents={() => null} />);
  return {
    stage: (name: TipStage) => act(async () => report(name)),
    end: (outcome: Outcome<TipResult>) => act(async () => {
      answer(outcome);
      await vi.advanceTimersByTimeAsync(0);
    }),
  };
}

const network = (on: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on);
  return act(async () => void window.dispatchEvent(new Event(on ? 'online' : 'offline')));
};
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const go = (hash: string) => act(async () => {
  window.history.replaceState(null, '', hash);
  window.dispatchEvent(new Event('hashchange'));
});
const sheet = () => document.querySelector<HTMLElement>('main .sheet') as HTMLElement;
const words = (name: string) => sheet().querySelector<HTMLElement>(name);
const number = () => sheet().querySelector('.hold .sr')?.textContent;
const plate = () => document.querySelector<HTMLElement>('.plate');
const working = () => [...sheet().querySelectorAll('.facts [data-ink=device]')].map((name) => name.textContent);
const text = () => sheet().textContent?.replaceAll('\u00a0', ' ') ?? '';

beforeEach(() => {
  vi.useFakeTimers({ now: NOW * 1000 });
  vi.stubGlobal('scrollTo', vi.fn());
  stubResizeObserver();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('the first check', () => {
  test('names the stage that really runs, and no number before the server has answered', async () => {
    const { stage } = open();
    expect(working()).toEqual(['Block']);
    await pass(20_000);
    expect(working()).toEqual(['Block']); // time alone moves nothing
    const seen: (string | null)[][] = [];
    for (const name of TIP_STAGES.slice(0, 3)) {
      await stage(name);
      seen.push(working());
    }
    expect(seen).toEqual([['Checkpoint'], ['Headers'], ['Received and checked']]);
    expect(number()).toBe('No block yet');
    expect(words('.said')?.dataset.ink).toBe('server');
    expect(words('.found')?.dataset.ink).toBe('device');
  });

  test('at a checkpoint names it, who signed it, the age and the time it took, and claims no more', async () => {
    const { end } = open();
    await end(tip(5010n));
    expect(number()).toBe('5\u00a0010');
    expect(words('.said')?.dataset.ink).toBe('proven');
    expect(text()).toContain('Your device checked it in 1.9 s');
    expect(text()).toContain('from a signed checkpoint');
    expect(text()).toContain('signed by somebody');
    expect(text()).toContain('block 5 000');
    expect(text()).toContain('2 minutes ago');
    expect(text()).toContain('46 checked');
    expect(text()).toContain(window.location.host);
    fireEvent.click(screen.getByRole('button', { name: 'Show the proof' }));
    expect(text()).toContain('The server sees your IP address');
    expect(text()).toContain('For them you rely on somebody');
    expect(text()).not.toMatch(ONLY_FROM_ZERO);
  });

  test('of the whole history says that it starts from block 0 and trusts no server', async () => {
    const { end } = open();
    await end(tip(5010n, { trust: HISTORY }));
    expect(text()).toContain('starting from block 0.');
    expect(text()).toContain('No server was trusted for it.');
    expect(text()).not.toContain('signed');
  });

  test('of an old block warns about its age beside the verdict', async () => {
    const { end } = open();
    await end(tip(5010n, { age: 5 * 3600 }));
    expect(words('.note')?.textContent).toContain('5\u00a0hours ago');
    expect(words('.said')?.dataset.ink).toBe('proven');
  });
});

describe('an answer that is not proven', () => {
  test.each(['unverified', 'well_formed'] as const)('%s stays the word of the server and says what is missing', async (status) => {
    const { end } = open();
    await end(tip(5010n, { status }));
    expect(words('.said')?.dataset.ink).toBe('server');
    expect(sheet().querySelectorAll('.words [data-ink=proven], .facts [data-ink=proven]')).toHaveLength(0);
    expect(text()).toContain('Your device could not confirm it');
    expect(text()).toContain('cannot run this check');
    expect(text()).toContain('2 minutes ago');
    expect(text()).not.toContain('forged');
  });

  test('a forgery and a server that fails are named differently', async () => {
    const first = open();
    await first.end(tip(5010n, { status: 'rejected' }));
    expect(text()).toContain('Your device found no such block.');
    expect(text()).toContain('forged');
    expect(text()).toContain('enough proof of work');
    cleanup();

    const second = open();
    await second.end(fail('server_down'));
    expect(text()).toContain('The server cannot be reached.');
    expect(text()).toContain('The verifier runs on this device (2 KB).');
    expect(text()).not.toMatch(/forged|no such block/);
    expect(number()).toBe('No block');
  });
});

describe('after a checked block', () => {
  const later = async (outcome: Outcome<TipResult>) => {
    const { end } = open();
    await end(tip(5010n));
    await pass(30_000);
    await end(outcome);
  };

  test('a server that does not answer leaves the number, but not as the latest', async () => {
    await later(fail('server_down'));
    expect(number()).toBe('5\u00a0010');
    expect(text()).toContain('This was the latest block');
    expect(text()).toContain('The server cannot be reached.');
    expect(text()).toContain('minutes ago');
    expect(words('.said')?.dataset.ink).toBe('server');
  });

  test('a server that is behind is told how far', async () => {
    await later(tip(4998n));
    expect(number()).toBe('5\u00a0010');
    expect(text()).toContain('The server is 12 blocks behind.');
  });

  test('a forged later block is not taken for the last one', async () => {
    await later(tip(5011n, { status: 'rejected' }));
    expect(text()).toContain('The last one it checked is 5 010.');
  });

  test('a new block is first the word of the server and then of the device', async () => {
    await later(tip(5011n));
    expect(number()).toBe('5\u00a0011');
    expect(words('.said')?.dataset.ink).toBe('server');
    await pass(580);
    expect(words('.said')?.dataset.ink).toBe('proven');
  });

  test('a later block that was only spoken of does not count', async () => {
    await later(tip(5010n, { serverTip: 5020n }));
    expect(number()).toBe('5\u00a0010');
    expect(text()).toContain('The server speaks of a later block');
  });

  test('without a network it stays proven', async () => {
    const { end } = open();
    await end(tip(5010n));
    await network(false);
    expect(text()).toContain('when the network went away.');
    expect(words('.said')?.dataset.ink).toBe('proven');
  });
});

describe('the card for X', () => {
  const make = () => screen.queryByRole('button', { name: 'Make a card for X' });
  const card = () => screen.queryByRole('img', { name: /Parano1d is verified/ })?.getAttribute('aria-label')?.replaceAll('\u00a0', ' ');
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  test('is offered only when the block is verified', async () => {
    const { end } = open();
    expect(make()).toBeNull();
    await end(tip(5010n));
    expect(make()).not.toBeNull();
    expect(card()).toBeUndefined();
  });

  test.each([
    ['not confirmed', tip(5010n, { status: 'unverified' })],
    ['well formed', tip(5010n, { status: 'well_formed' })],
    ['forged', tip(5010n, { status: 'rejected' })],
    ['not answered', fail('server_down')],
  ])('is not offered when the block is %s, nor when that follows a verified one', async (_, outcome) => {
    const first = open();
    await first.end(outcome);
    expect(make()).toBeNull();
    cleanup();
    const second = open();
    await second.end(tip(5010n));
    await pass(30_000);
    await second.end(outcome);
    expect(make()).toBeNull();
  });

  test('names the checkpoint, stays as it was made when a new block comes, and is put away', async () => {
    const { end } = open();
    await end(tip(5010n));
    fireEvent.click(make() as HTMLElement);
    expect(card()).toContain('from block 5 000 to block 5 010');
    expect(card()).toContain('Checkpoint 5 000, signed by somebody');
    expect(card()).not.toMatch(ONLY_FROM_ZERO);
    await pass(30_000);
    await end(tip(5011n));
    await pass(580);
    expect(card()).toContain('to block 5 010');
    fireEvent.click(make() as HTMLElement);
    expect(card()).toContain('to block 5 011');
    fireEvent.click(screen.getByRole('button', { name: 'Put it away' }));
    expect(document.querySelector('.extra')?.classList.contains('open')).toBe(false);
  });
});

describe('the plate', () => {
  const edge = () => parseFloat(/([\d.]+)px\)$/.exec(plate()?.style.clipPath ?? '')?.[1] ?? 'NaN');
  beforeEach(() => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(400);
  });

  test('moves one column for every finished stage and never by itself', async () => {
    const { stage } = open({ calm: false });
    await pass(5000);
    expect(edge()).toBe(400);
    const seen: number[] = [];
    for (const name of TIP_STAGES.slice(0, 3)) {
      await stage(name);
      await pass(400);
      seen.push(edge());
    }
    expect(seen).toEqual([300, 200, 100]);
  });

  test('covers the page before the number turns black, and then leaves', async () => {
    const { end } = open({ calm: false });
    await end(tip(5010n));
    expect(words('.said')?.dataset.ink).toBe('server');
    await pass(320);
    expect(words('.said')?.dataset.ink).toBe('proven');
    expect(plate()).not.toBeNull();
    await pass(1500);
    expect(plate()).toBeNull();
  });

  test.each([
    ['a wheel', () => fireEvent.wheel(window)],
    ['a key', () => fireEvent.keyDown(document.body, { key: 'a' })],
  ])('is gone at once after %s', async (_, move) => {
    const { stage, end } = open({ calm: false });
    await stage('tip');
    expect(plate()).not.toBeNull();
    move();
    expect(plate()).toBeNull();
    await end(tip(5010n));
    expect(plate()).toBeNull();
    expect(words('.said')?.dataset.ink).toBe('proven');
  });

  test('is gone when the check fails or the reader goes to another screen', async () => {
    const first = open({ calm: false });
    await first.end(fail('server_down'));
    expect(plate()).toBeNull();
    expect(text()).toContain('The server cannot be reached.');
    cleanup();

    open({ calm: false });
    expect(plate()).not.toBeNull();
    await go('#lab');
    expect(plate()).toBeNull();
  });

  test('does not come again when the reader is back before the first stage is over', async () => {
    const { stage, end } = open({ calm: false });
    await go('#portfolio');
    await go('#check');
    expect(plate()).toBeNull();
    await stage('tip');
    await end(tip(5010n));
    expect(plate()).toBeNull();
    expect(words('.said')?.dataset.ink).toBe('proven');
  });

  test('shows what is under it as it is now, also between two stages', async () => {
    document.body.innerHTML = '<main><div class="sheet">old</div></main>';
    const under = document.querySelector('.sheet')!;
    const { reach, drop } = crossPage({ poster: () => {}, covered: () => {} });
    reach(1);
    await pass(100);
    under.textContent = 'new';
    await pass(100);
    expect(plate()!.textContent).toBe('new');
    drop();
    document.body.innerHTML = '';
  });

  test('does not come without a network, and the page does not say that a check runs', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { end } = open({ calm: false });
    expect(plate()).toBeNull();
    expect(text()).toContain('There is no network');
    expect(text()).not.toContain('is checking');
    await network(true);
    expect(text()).toContain('is checking');
    await end(tip(5010n));
    expect(words('.said')?.dataset.ink).toBe('proven');
  });

  test('is gone when the network goes away during the first check', async () => {
    const { stage } = open({ calm: false });
    await stage('tip');
    expect(plate()).not.toBeNull();
    await network(false);
    expect(plate()).toBeNull();
    expect(text()).toContain('There is no network');
    expect(text()).not.toContain('is checking');
  });

  test('does not come for a reader who wants less motion, nor for a second visit', async () => {
    open();
    expect(plate()).toBeNull();
    cleanup();
    const { end } = open({ calm: false });
    await end(tip(5010n));
    await pass(2000);
    await act(async () => void window.dispatchEvent(new Event('hashchange')));
    expect(plate()).toBeNull();
    expect(words('.said')?.dataset.ink).toBe('proven');
  });
});

describe('the way to another screen', () => {
  /** What the number does on each way, after the first check is over. */
  async function ways(calm: boolean, ...hashes: string[]) {
    const { end } = open({ calm });
    await end(tip(5010n));
    await pass(2000);
    const sides = watchSides();
    const seen = [];
    for (const hash of hashes) {
      sides.length = 0;
      await go(hash);
      seen.push([...sides]);
      await pass(2000);
    }
    return seen;
  }

  test('the number leaves to one side and comes back from the other', async () => {
    const [there, back] = await ways(false, '#portfolio', '#check');
    expect(new Set(there)).toEqual(new Set([1]));
    expect(back!.at(-1)).toBe(-1);
    expect(number()).toBe('5\u00a0010');
    expect(document.querySelectorAll('.face svg, .leaving svg')).toHaveLength(1);
  });

  test.each<[string, boolean, ...string[]]>([
    ['the same screen with another address', false, '#find-mine'],
    ['a reader who wants less motion', true, '#portfolio', '#check'],
  ])('there is none for %s', async (_, calm, ...hashes) => {
    const seen = await ways(calm, ...hashes);
    expect(seen.flat()).not.toHaveLength(0);
    expect(new Set(seen.flat())).toEqual(new Set([0]));
    expect(document.querySelector('.leaving, .fresh')).toBeNull();
  });
});
