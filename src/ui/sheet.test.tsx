// @vitest-environment jsdom
import { StrictMode } from 'react';
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ProofAction, Sheet, type SheetProps } from '.';
import { ExamplePage, STATES, type State } from './sheet.example';
import { stubResizeObserver, watching } from './testing';

const root = document.documentElement;

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no media queries, no layout, nothing that watches it and no pointer to hold.
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  stubResizeObserver();
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1440);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(252);
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.setPointerCapture = vi.fn();
  root.style.setProperty('--m', '32px');
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  root.removeAttribute('style');
});

const wait = (ms = 3000) => act(() => vi.advanceTimersByTimeAsync(ms));
const find = (selector: string) => {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`no ${selector}`);
  return el;
};
const drawn = (selector: string) => document.querySelector(`.face ${selector}`)?.getAttribute('d') ?? '';
/** Black is where the plate of the server and the plate of the device are the same. */
const black = () => drawn('g .olive') !== '' && drawn('g .olive') === drawn('.blue');
const said = () => find('.said');
const found = () => find('.found');
const inkOf = (el: Element) => el.getAttribute('data-ink');
const rowOf = (name: string) => screen.getByRole('button', { name }).closest('tr') ?? expect.fail(`no row ${name}`);
const face = () => find('.face');

const sheet = (more: Partial<SheetProps> = {}) => (
  <Sheet said="One said." found="One found." big={{ number: '126 750' }} {...more} />
);
const proof: SheetProps['proof'] = {
  sent: [{ name: 'Slots', text: '3 with their paths', ink: 'server' }],
  checked: [{ name: 'Paths', text: 'all end at the root', ink: 'proven' }],
};
const tools = { before: <div className="tools"><h2>Places</h2><ProofAction /></div> };

describe('the six states, from data alone', () => {
  test.each<[State, { black: boolean; said: string; saidInk: string; found: string; foundInk: string; row: string }]>([
    ['counting', { black: false, said: 'The server says', saidInk: 'server', found: 'is checking', foundInk: 'device', row: 'server' }],
    ['verified', { black: true, said: 'This address holds', saidInk: 'proven', found: 'checked all 2 slots', foundInk: 'proven', row: 'proven' }],
    ['not verified', { black: false, said: 'The server says', saidInk: 'server', found: 'cannot prove it', foundInk: 'device', row: 'server' }],
    ['forged', { black: false, said: 'holds 97 750 NOID', saidInk: 'server', found: 'only 87 750', foundInk: 'proven', row: 'server' }],
    ['server unavailable', { black: false, said: 'The server said', saidInk: 'server', found: 'does not answer', foundInk: 'device', row: 'server' }],
    ['server behind', { black: false, said: 'The server says', saidInk: 'server', found: '12 blocks behind', foundInk: 'device', row: 'server' }],
  ])('%s', async (state, is) => {
    render(<ExamplePage state={state} />);
    await wait();
    expect(said().textContent).toContain(is.said);
    expect(inkOf(said())).toBe(is.saidInk);
    expect(found().textContent).toContain(is.found);
    expect(inkOf(found())).toBe(is.foundInk);
    expect(drawn('g .olive')).not.toBe('');
    expect(black()).toBe(is.black);
    expect(inkOf(rowOf('Slot 43 522'))).toBe(is.row);
  });

  test('a part that is checked is drawn while counting, and nothing where nothing is checked', async () => {
    const { rerender } = render(<ExamplePage state="counting" />);
    await wait();
    expect(drawn('.blue')).not.toBe('');
    rerender(<ExamplePage state="not verified" />);
    await wait();
    expect(drawn('.blue')).toBe('');
  });

  test('of a false number the device draws what it found, and the note says why', async () => {
    render(<ExamplePage state="forged" />);
    await wait();
    expect(drawn('.blue')).not.toBe('');
    screen.getByText('The path of the second slot ends at another state root.');
  });

  test('every state can follow every other one', async () => {
    const { rerender } = render(<ExamplePage state="verified" />);
    for (const state of [...STATES, ...[...STATES].reverse()]) {
      rerender(<ExamplePage state={state} />);
      await wait();
      expect(black(), state).toBe(state === 'verified');
    }
  });
});

describe('an old answer', () => {
  const old = { number: '126 750', proven: true, keep: true } as const;
  const rows = [{ id: 'a', name: 'Savings', number: '812 000', ink: 'proven' }] as const;

  test('is not black any more, even if the screen still calls it proven', async () => {
    const { rerender } = render(sheet({ big: old, groups: [{ rows: [...rows] }] }));
    await wait();
    expect(black()).toBe(true);
    expect([said(), found(), rowOf('Savings')].map(inkOf)).toEqual(['proven', 'proven', 'proven']);
    rerender(sheet({ big: old, groups: [{ rows: [...rows] }], stale: true }));
    await wait();
    expect(drawn('.blue')).toBe('');
    expect([said(), found(), rowOf('Savings')].map(inkOf)).toEqual(['server', 'device', 'server']);
    expect(inkOf(find('.amount [data-ink]'))).toBe('server');
  });

  test('of a false number has no black digit, and the false one stays fallen', async () => {
    const big = { number: '97 750', truth: '87 750' };
    const { rerender } = render(sheet({ big }));
    await wait();
    const olive = drawn('g .olive'), blue = drawn('.blue');
    const isOld = () => {
      // The first digit is the false one. Of the device only the true one in its place is left, the olive ones did not move.
      expect(drawn('g .olive')).toBe(olive);
      expect(drawn('.blue')).not.toBe('');
      expect(drawn('.blue').length).toBeLessThan(blue.length / 2);
      expect(blue).toContain(drawn('.blue'));
    };
    rerender(sheet({ big, stale: true }));
    await wait();
    isOld();
    rerender(sheet({ big }));
    await wait();
    expect(drawn('.blue')).toBe(blue);
    cleanup();
    render(sheet({ big, stale: true }));
    await wait();
    isOld();
  });

  test('is black again when it is checked again', async () => {
    const { rerender } = render(sheet({ big: old, stale: true }));
    await wait();
    expect(black()).toBe(false);
    rerender(sheet({ big: old }));
    await wait();
    expect(black()).toBe(true);
  });
});

describe('the rows', () => {
  test('choosing one changes the number and the sentences', async () => {
    render(<ExamplePage state="verified" />);
    await wait();
    const before = drawn('g .olive');
    expect(rowOf('Everything').className).toContain('chosen');
    fireEvent.click(screen.getByRole('button', { name: 'Slot 43 522' }));
    await wait();
    expect(face().textContent).toBe('44 750');
    expect(drawn('g .olive')).not.toBe(before);
    expect(black()).toBe(true);
    expect(said().textContent).toBe('This slot holds this much NOID.');
    expect(found().textContent).toBe('Your device checked its path to the state root.');
    expect(rowOf('Everything').className).not.toContain('chosen');
    expect(screen.getByRole('button', { name: 'Slot 43 522', pressed: true })).toBeDefined();
  });

  test('the chosen one answers as well', () => {
    const choose = vi.fn();
    render(sheet({ chosen: 'a', choose, groups: [{ rows: [{ id: 'a', name: 'Savings' }] }] }));
    fireEvent.click(screen.getByRole('button', { name: 'Savings' }));
    expect(choose).toHaveBeenCalledExactlyOnceWith('a');
  });

  test('an arrow goes to the next one and chooses it, but does not press what does something else', () => {
    const choose = vi.fn(), run = vi.fn();
    render(sheet({ choose, groups: [{ rows: [{ id: 'a', name: 'First' }, { id: 'b', name: 'Second' }, { id: 'c', name: 'Save it', run }] }] }));
    const key = (name: string, k: string) => fireEvent.keyDown(screen.getByRole('button', { name }), { key: k });
    key('First', 'ArrowDown');
    expect(document.activeElement?.id).toBe('row-b');
    expect(choose).toHaveBeenLastCalledWith('b');
    key('Second', 'ArrowDown');
    expect(document.activeElement?.id).toBe('row-c');
    key('Save it', 'ArrowDown');
    expect(document.activeElement?.id).toBe('row-c');
    expect(run).not.toHaveBeenCalled();
    key('Second', 'ArrowUp');
    expect(choose).toHaveBeenLastCalledWith('a');
    expect(choose).toHaveBeenCalledTimes(2);
  });

  test('a row is a link, an action or only words', () => {
    const run = vi.fn();
    render(sheet({ groups: [{ rows: [{ id: 'l', name: 'Open', href: '#x' }, { id: 'r', name: 'Save it', run }, { id: 's', name: 'Who is it?', still: true }] }] }));
    expect(screen.getByRole('link', { name: 'Open' }).getAttribute('href')).toBe('#x');
    fireEvent.click(screen.getByRole('button', { name: 'Save it' }));
    expect(run).toHaveBeenCalledOnce();
    expect(screen.getByText('Who is it?').closest('button, a')).toBeNull();
  });

  test('a number that is not known keeps its place, a price is never black', () => {
    render(sheet({ groups: [{ rows: [
      { id: 'a', name: 'Unknown', number: '' }, { id: 'b', name: 'None' }, { id: 'c', name: 'Price', number: '42', ink: 'proven', price: true },
    ] }] }));
    expect(rowOf('Unknown').querySelector('.amount')?.textContent).toBe('');
    expect(rowOf('None').querySelector('.amount')).toBeNull();
    expect(inkOf(rowOf('Price').querySelector('.amount [data-ink]') ?? face())).toBe('server');
  });

  test('on a phone a cell says its head, past a cell that takes two columns', () => {
    render(sheet({ groups: [{ head: ['', 'A', 'B', ['Since', 'since']], rows: [
      { id: 'a', name: 'One', cells: [{ text: 'wide', span: 2 }, '12'] }, { id: 'b', name: 'Two', bare: true, cells: [{ text: 'wide', span: 2 }, '13'] },
    ] }] }));
    expect(screen.getByText('12').dataset.head).toBe('since');
    expect(screen.getByText('13').dataset.head).toBeUndefined();
    expect(screen.getByRole('columnheader', { name: 'Since' })).toBeDefined();
  });

  test('a group that goes away does not take what is typed in the next one', () => {
    const typed = { after: <input aria-label="name" /> };
    const { rerender } = render(sheet({ groups: [{ before: <p>first</p> }, typed] }));
    const input = screen.getByLabelText<HTMLInputElement>('name');
    input.value = 'mira';
    rerender(sheet({ groups: [false, typed] }));
    expect(screen.queryByText('first')).toBeNull();
    expect(screen.getByLabelText('name')).toBe(input);
  });
});

describe('the proof', () => {
  const opened = () => face().getAttribute('aria-expanded') === 'true';
  // jsdom's pointer events know neither where they are nor which button is down.
  const point = (type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel', x: number) => {
    const e = createEvent[type](face());
    Object.defineProperties(e, { clientX: { value: x }, button: { value: 0 }, buttons: { value: type === 'pointerUp' ? 0 : 1 }, pointerId: { value: 1 } });
    fireEvent(face(), e);
  };
  const plate = () => find('.face g').outerHTML;

  test('opens and closes with the number, with the action and with Escape', async () => {
    render(sheet({ proof, groups: [tools] }));
    await wait();
    expect(opened()).toBe(false);
    fireEvent.click(face());
    await wait();
    expect(opened()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Hide the proof' }));
    await wait();
    expect(opened()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Show the proof' }));
    await wait();
    expect(opened()).toBe(true);
    screen.getByText('3 with their paths');
    fireEvent.keyDown(document, { key: 'Escape' });
    await wait();
    expect(opened()).toBe(false);
  });

  test('names the server as the source, unless the screen names another one', () => {
    const { rerender } = render(sheet({ proof }));
    fireEvent.click(face());
    screen.getByRole('heading', { name: 'The server sent' });
    rerender(sheet({ proof: { ...proof, source: 'The file says' } }));
    screen.getByRole('heading', { name: 'The file says' });
    expect(screen.queryByText('The server sent')).toBeNull();
  });

  test('closes when there is none any more, and cannot be opened without one', async () => {
    const { rerender } = render(sheet({ proof, groups: [tools] }));
    fireEvent.click(face());
    await wait();
    rerender(sheet({ groups: [tools] }));
    await wait();
    expect(opened()).toBe(false);
    expect(face()).toHaveProperty('disabled', true);
    expect(find('#show').style.visibility).toBe('hidden');
    rerender(sheet({ proof, groups: [tools] }));
    await wait();
    expect(opened()).toBe(false);
  });

  test('a finger pulls the number apart and it goes back, without opening', async () => {
    render(sheet({ proof }));
    await wait();
    const closed = plate();
    point('pointerDown', 100);
    point('pointerMove', 102);
    expect(plate()).toBe(closed);
    point('pointerMove', 130);
    expect(plate()).not.toBe(closed);
    point('pointerUp', 130);
    fireEvent.click(face());
    await wait();
    expect(opened()).toBe(false);
    expect(plate()).toBe(closed);
    fireEvent.click(face());
    expect(opened()).toBe(true);
  });

  test('a pull that the browser took away does not eat the next tap', async () => {
    render(sheet({ proof }));
    await wait();
    point('pointerDown', 100);
    point('pointerMove', 130);
    point('pointerCancel', 130);
    fireEvent.click(face());
    expect(opened()).toBe(true);
  });
});

describe('the place of things', () => {
  test('the note is under the number where the window is narrow, and beside the sentences where it is wide', () => {
    vi.stubGlobal('innerWidth', 1000);
    render(sheet({ note: 'A note.' }));
    expect(screen.getByText('A note.').closest('.words')).toBeNull();
    vi.stubGlobal('innerWidth', 1440);
    fireEvent(window, new Event('resize'));
    expect(screen.getByText('A note.').closest('.words')).not.toBeNull();
  });

  test('the number takes its share of the window, and gives its height to the table while scrolling', () => {
    vi.stubGlobal('innerHeight', 900);
    root.style.setProperty('--least', '64px');
    let top = 1000;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top }) as DOMRect);
    render(sheet({ tall: .28 }));
    expect(face().style.height).toBe('252px');
    top = 152;
    fireEvent.scroll(window);
    expect(face().style.height).toBe('152px');
    top = -500;
    fireEvent.scroll(window);
    expect(face().style.height).toBe('64px');
    expect(find('.sheet').style.getPropertyValue('--h')).toBe('252px');
  });

  test('a sheet without a number has no place for one', () => {
    render(sheet({ big: undefined }));
    expect(document.querySelector('.face')).toBeNull();
  });

  test('columns of facts follow the parts of the number', () => {
    render(sheet({ widths: [1 / 3, 2 / 3], facts: [{ name: 'A', text: '1', ink: 'server' }, { name: 'B', text: '2', ink: 'server' }] }));
    expect(find('.facts').style.gridTemplateColumns).toBe('33.333% 66.667%');
  });

  test('a fact that nobody has checked says so, and is not black even beside a proven number', async () => {
    render(sheet({ big: { number: '126 750', proven: true }, facts: [
      { name: 'Inside', text: null }, { name: 'Empty', text: '0', ink: 'proven' }, { name: 'Coming', text: '', ink: 'later' },
    ] }));
    await wait();
    expect(black()).toBe(true);
    const facts = [...document.querySelectorAll('.facts p')].map((p) => [p.textContent, inkOf(p)]);
    expect(facts).toEqual([['Not checked', 'grey'], ['0', 'proven'], ['', 'later']]);
  });

  test('what closes stays until it has closed', () => {
    const { rerender } = render(sheet({ extra: <p>a card</p> }));
    rerender(sheet());
    expect(screen.getByText('a card')).toBeDefined();
  });

  test('the page moves to each new form or card, and not when the same one is drawn again', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 2000 } as DOMRect);
    const moves = vi.mocked(Element.prototype.scrollIntoView).mock.calls;
    const { rerender } = render(sheet());
    for (const [extra, count] of [
      [<form />, 1], [<form />, 1], [<p>a card</p>, 2], [<p key="a">a card</p>, 3], [<p key="b">a card</p>, 4], [<p key="b">a card</p>, 4], [undefined, 4],
    ] as const) {
      rerender(sheet({ extra }));
      await wait();
      expect(moves).toHaveLength(count);
    }
  });

  test('the row of everything in the example does not read as a date on a phone', () => {
    render(<ExamplePage state="verified" />);
    const heads = (name: string) => [...rowOf(name).querySelectorAll('td')].map((td) => td.dataset.head).filter(Boolean);
    expect(heads('Everything')).toEqual([]);
    expect(heads('Slot 43 522')).toEqual(['since']);
  });
});

test.each([false, true])('leaves nothing behind (in the middle of a movement: %s)', async (moving) => {
  const open = new Map<string, number>();
  for (const target of [window, document]) {
    const { addEventListener: add, removeEventListener: remove } = target;
    const count = (type: string, by: number) => open.set(type, (open.get(type) ?? 0) + by);
    vi.spyOn(target, 'addEventListener').mockImplementation((...a: Parameters<typeof add>) => { count(a[0], 1); add.apply(target, a); });
    vi.spyOn(target, 'removeEventListener').mockImplementation((...a: Parameters<typeof remove>) => { count(a[0], -1); remove.apply(target, a); });
  }
  const { unmount } = render(<StrictMode><ExamplePage state="verified" /></StrictMode>);
  await wait();
  expect(root.style.getPropertyValue('--w')).toBe('1440px');
  fireEvent.click(face());
  if (!moving) await wait();
  const listened = ['resize', 'scroll', 'keydown'].map((t) => open.get(t) ?? 0);
  expect(listened.every((n) => n > 0)).toBe(true);
  unmount();
  expect(['resize', 'scroll', 'keydown'].map((t) => open.get(t))).toEqual([0, 0, 0]);
  expect(vi.getTimerCount()).toBe(0);
  expect(watching.size).toBe(0);
  expect(root.style.getPropertyValue('--w')).toBe('');
  expect(document.body.textContent).toBe('');
});
