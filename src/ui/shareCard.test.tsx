// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ShareCard, cardOf, type CardWords } from '.';
import { cut } from './cut';
import type { Status, TipResult, Trust } from '../contracts';

const CHECKPOINT: Trust = { kind: 'checkpoint', publisher: 'somebody', publishedAt: 1_798_000_000n, height: 486_000n };
const HISTORY: Trust = { kind: 'history_step', height: 486_283n };
const tip = (trust: Trust | null, status: Status = 'verified'): TipResult => {
  const block = { height: 486_325n, hash: 'ab'.repeat(32), time: 1_798_761_600n };
  return {
    block: { status, block, reason: null, checked: [], notChecked: [], facts: null },
    trust, serverTip: 486_325n, cost: { headers: 361, bytes: 421_888, milliseconds: 1900 },
  };
};
const all = (card: CardWords | null) => Object.values(card ?? {}).join('\n').replaceAll('\u00a0', ' ');
const words = (trust: Trust) => {
  const card = cardOf(tip(trust));
  if (!card) throw new Error('no card');
  return card;
};

/** What was drawn, in order. jsdom has no canvas of its own. */
let drawn: string[];
/** Where the digits begin, from the last one to the first. */
let digits: number[];
beforeEach(() => {
  drawn = [];
  digits = [];
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('Path2D', class {});
  const nothing = () => {};
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    save: nothing, restore: nothing, setTransform: nothing,
    translate: (x: number, y: number) => void (y === 188 && digits.push(x)), scale: nothing, fill: nothing,
    fillRect: (x: number) => drawn.push(`plate ${x.toFixed()}`),
    fillText: (text: string) => drawn.push(text),
  } as unknown as RenderingContext);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the words', () => {
  test.each(['well_formed', 'unverified', 'rejected'] as const)('there are none for a block that is %s', (status) => {
    expect(cardOf(tip(HISTORY, status))).toBeNull();
  });

  test('there are none when it is not known what the check rests on', () => {
    expect(cardOf(tip(null))).toBeNull();
  });

  test('at a checkpoint they name its block and who signed it, and claim nothing about block 0 or trust', () => {
    const card = words(CHECKPOINT);
    expect(card.title.replaceAll('\u00a0', ' ')).toBe('Parano1d is verified\nfrom block 486 000 to block');
    expect(card.foot.replaceAll('\u00a0', ' ')).toBe('Checkpoint 486 000,\nsigned by somebody');
    expect(card.post).toContain('signed by somebody');
    expect(all(card)).not.toMatch(/from block 0|trusted servers/);
  });

  test('of recorded data they name the recording and its day, in the picture and in the post', () => {
    const card = cardOf(tip(CHECKPOINT), true)!;
    expect(card.left.replaceAll('\u00a0', ' ')).toBe('The recording holds\n412 KB of proof\nfrom 1 January 2027');
    expect(card.post.replaceAll('\u00a0', ' ')).toContain('checked a recording of Parano1d from block 486 000 to block 486 325, 1 January 2027, in');
    expect(all(card)).not.toMatch(/the server/i);
    expect(all(words(CHECKPOINT))).not.toMatch(/recording/);
  });

  test('of the whole history they say from block 0, in the picture and in the post', () => {
    const card = words(HISTORY);
    expect(card.title).toBe('Parano1d is verified\nfrom block 0 to block');
    expect(card.foot).toBe('0 trusted servers');
    expect(all(card)).toContain('from block 0 to block 486 325 in 1.9 s. 0 trusted servers.');
  });

  test.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 20_0 like Mac OS X)', 0, 'iPhone'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, 'iPad'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 'Mac'],
    ['Mozilla/5.0 (Linux; Android 16)', 5, 'phone'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 'PC'],
    ['Mozilla/5.0 (X11; Linux x86_64)', 0, 'computer'],
  ])('%s with %i fingers is called %s', (agent, fingers, name) => {
    vi.stubGlobal('navigator', { userAgent: agent, maxTouchPoints: fingers });
    expect(words(HISTORY).right.replaceAll('\u00a0', ' ')).toBe(`My ${name}\nchecked it in 1.9 s`);
  });
});

const openAndSave = async () => {
  render(<ShareCard card={words(HISTORY)} close={() => {}} />);
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save the picture' })));
};

describe('the card', () => {
  test('brings the plates together before it says anything', () => {
    render(<ShareCard card={words(CHECKPOINT)} close={() => {}} />);
    act(() => void vi.advanceTimersByTime(100));
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.every((what) => what.startsWith('plate'))).toBe(true);
    act(() => void vi.advanceTimersByTime(1000));
    expect(drawn).toContain('Parano1d is verified');
    expect(drawn).toContain('signed by somebody');
    expect(screen.getByRole('img').getAttribute('aria-label')?.replaceAll('\u00a0', ' ')).toContain('from block 486 000 to block 486 325');
  });

  test.each(['7', '42', '501', '5 010', '48 632', '486 325', '1 486 325'])('holds the whole of %s', (number) => {
    vi.stubGlobal('matchMedia', () => ({ matches: true })); // reduced motion: the last frame at once
    render(<ShareCard card={{ ...words(HISTORY), number }} close={() => {}} />);
    act(() => void vi.advanceTimersByTime(100));
    const count = number.replaceAll(' ', '').length;
    const at = digits.slice(0, count), width = Math.min(230, 1136 * (cut(number)[0]?.w ?? 0));
    expect(at).toHaveLength(count);
    expect(Math.min(...at)).toBeGreaterThanOrEqual(31.9);
    expect(Math.max(...at) + width).toBeLessThanOrEqual(1168.1);
  });

  test('is saved on the device, finished and without a single request', async () => {
    const asked = vi.fn();
    vi.stubGlobal('fetch', asked);
    vi.stubGlobal('XMLHttpRequest', asked);
    Object.defineProperty(navigator, 'sendBeacon', { value: asked, configurable: true });
    const picture = new Blob(['picture'], { type: 'image/png' });
    let atSave: string[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => {
      atSave = [...drawn];
      done(type === 'image/png' ? picture : null);
    });
    const made = vi.fn(() => 'blob:here'), freed = vi.fn();
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = made;
      static override revokeObjectURL = freed;
    });
    const files: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      files.push(`${this.download} ${this.href}`);
    });

    await openAndSave();
    expect(atSave).toContain('0 trusted servers'); // pressed before the plates have met, and the picture is whole
    expect(made).toHaveBeenCalledWith(picture);
    expect(files).toEqual(['origo.png blob:here']);
    act(() => void vi.advanceTimersByTime(10_000));
    expect(freed).toHaveBeenCalledWith('blob:here');
    expect(asked).not.toHaveBeenCalled();
  });

  test('says so when the browser makes no picture', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(null));
    await openAndSave();
    expect(screen.getByRole('button', { name: 'The picture was not made' })).toBeTruthy();
  });

  test('opens the post on X only as a link of its own', () => {
    const card = words(CHECKPOINT);
    render(<ShareCard card={card} close={() => {}} />);
    const link = screen.getByRole<HTMLAnchorElement>('link', { name: 'Write a post on X' });
    expect(new URL(link.href).searchParams.get('text')).toBe(card.post);
    expect(link.rel).toBe('noopener');
  });
});
