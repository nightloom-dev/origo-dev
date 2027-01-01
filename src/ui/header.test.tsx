// @vitest-environment jsdom
import { createRef } from 'react';
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { HIDDEN, Header, Mark, type SearchHandle } from '.';

const ADDRESS = `o1${'q'.repeat(58)}`;
const KEY = 'c0'.repeat(32);
const PHRASE = ['abandon', 'ability', 'able', 'about', 'above', 'absent', 'absorb', 'abstract', 'absurd', 'abuse', 'access', 'accident'];
const CLEARED = 'That looks like a secret key. It is cleared.';

beforeEach(() => {
  // jsdom has no media queries and does not scroll.
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = vi.fn();
  window.history.replaceState(null, '', '/app/');
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function show(open = vi.fn<(file: Uint8Array) => Promise<string | undefined>>().mockResolvedValue(undefined)) {
  const search = createRef<SearchHandle>();
  const view = render(
    <>
      <Header at="receipts" said={null} proven={null} open={open} search={search} />
      <button type="button">Show the proof</button>
    </>,
  );
  return { open, search, ...view };
}
const field = () => screen.getByRole<HTMLInputElement>('textbox');
const finder = () => document.querySelector('#finder');
const isOpen = () => finder()?.classList.contains('open');
const proof = () => screen.getByRole('button', { name: 'Show the proof' });

describe('a secret', () => {
  const outside = () => {
    const calls = { fetch: vi.fn(), send: vi.spyOn(XMLHttpRequest.prototype, 'send'), write: vi.spyOn(Storage.prototype, 'setItem') };
    vi.stubGlobal('fetch', calls.fetch);
    return calls;
  };
  const isNowhere = (open: ReturnType<typeof vi.fn>, calls: ReturnType<typeof outside>, secret: string) => {
    for (const call of [open, ...Object.values(calls)]) expect(call).not.toHaveBeenCalled();
    expect(window.location.href).not.toContain(secret);
    expect(window.location.hash).toBe('');
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(secret);
    expect(document.documentElement.outerHTML).not.toContain(secret);
  };

  test.each([
    ['a key', KEY],
    ['a phrase', PHRASE.join(' ')],
    ['a phrase, a word on each line', PHRASE.join('\n')],
  ])('%s is erased when it is pasted, before anything goes out', async (_, secret) => {
    const calls = outside();
    const { open } = show();
    const user = userEvent.setup();
    await user.click(field());
    await user.paste(secret);
    expect(field().value).toBe('');
    screen.getByText(CLEARED);
    await user.keyboard('{Enter}');
    expect(field().value).toBe('');
    isNowhere(open, calls, secret);
  });

  test('a phrase, a word on each line, is erased when it is dropped on the field', () => {
    const calls = outside();
    const { open } = show();
    const drop = (text: string) => {
      const event = createEvent.drop(field(), { dataTransfer: { getData: () => text } });
      fireEvent(field(), event);
      return event;
    };
    expect(drop('hello').defaultPrevented).toBe(false); // the browser writes it into the field
    expect(screen.queryByText(CLEARED)).toBeNull();
    expect(drop(PHRASE.join('\n')).defaultPrevented).toBe(true);
    expect(field().value).toBe('');
    screen.getByText(CLEARED);
    isNowhere(open, calls, PHRASE.join(''));
  });

  test('a key is erased with its last digit when it is typed', async () => {
    const calls = outside();
    const { open } = show();
    const user = userEvent.setup();
    await user.type(field(), KEY.slice(0, -1));
    expect(field().value).toBe(KEY.slice(0, -1));
    await user.keyboard(KEY.slice(-1));
    expect(field().value).toBe('');
    screen.getByText(CLEARED);
    isNowhere(open, calls, KEY);
  });

  test('a key that came with the address of the page or in a file is not handed on', async () => {
    const calls = outside();
    const { open, search } = show();
    act(() => search.current?.ask(KEY));
    expect(field().value).toBe('');
    screen.getByText(CLEARED);
    act(() => search.current?.ask('hello'));
    expect(screen.queryByText(CLEARED)).toBeNull();
    await act(() => search.current?.read(new File([KEY], 'key.txt')));
    screen.getByText(CLEARED);
    isNowhere(open, calls, KEY);
  });
});

describe('what the field recognizes', () => {
  test('an address opens its screen, with Enter and with the button', async () => {
    show();
    const user = userEvent.setup();
    await user.type(field(), `${ADDRESS}{Enter}`);
    expect(window.location.hash).toBe(`#address-${ADDRESS}`);
    expect(field().value).toBe('');
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(document.body);

    // The same place again: the address of the page does not change, so the router is told.
    const again = vi.fn();
    window.addEventListener('hashchange', again);
    await user.type(field(), ADDRESS.toUpperCase());
    again.mockClear();
    await user.click(screen.getByRole('button', { name: 'Check it' }));
    window.removeEventListener('hashchange', again);
    expect(again).toHaveBeenCalledOnce();
  });

  test.each([
    [ADDRESS.slice(0, -4), 'This address has 56 letters, it should have 60. A piece of it is missing.'],
    [`${ADDRESS}q`, 'This address has 61 letters, it should have 60.'],
    [`${ADDRESS.slice(0, -1)}b`, 'This is not an address or a receipt.'],
    ['hello', 'This is not an address or a receipt.'],
    ['ab'.repeat(128), 'This is not an address or a receipt.'],
  ])('%s goes nowhere', async (text, why) => {
    const { open } = show();
    const user = userEvent.setup();
    await user.click(field());
    await user.paste(text);
    screen.getByText(why);
    await user.keyboard('{Enter}');
    expect(window.location.hash).toBe('');
    expect(open).not.toHaveBeenCalled();
    expect(field().value).toBe(text);
  });

  test('a receipt copied as text is opened like a file and stays out of the address of the page', async () => {
    const { open } = show();
    const user = userEvent.setup();
    const text = 'ab'.repeat(699);
    await user.click(field());
    await user.paste(text);
    screen.getByText('A receipt or a contract.');
    expect(open).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(open).toHaveBeenCalledExactlyOnceWith(new TextEncoder().encode(text));
    expect(window.location.hash).toBe('');
    expect(field().value).toBe('');
  });

  describe('while a receipt opens, and its screen comes before the answer', () => {
    const paste = async () => {
      let answer: (why?: string) => void = () => {};
      show(vi.fn(() => new Promise<string | undefined>((done) => (answer = done))));
      const user = userEvent.setup();
      await user.click(field());
      await user.paste('ab'.repeat(699));
      await user.keyboard('{Enter}');
      act(() => void window.dispatchEvent(new Event('hashchange')));
      expect(isOpen()).toBe(false);
      return { user, end: (why?: string) => act(async () => answer(why)) };
    };

    test('the field is emptied and lets the focus go', async () => {
      const { end } = await paste();
      await end();
      expect(field().value).toBe('');
      expect(document.activeElement).toBe(document.body);
    });

    test('what the reader writes in the meantime stays', async () => {
      const { user, end } = await paste();
      await user.clear(field());
      await user.keyboard('hello');
      await end();
      expect(field().value).toBe('hello');
      expect(document.activeElement).toBe(field());
      expect(isOpen()).toBe(true);
    });

    test('a late refusal does not open the answers again', async () => {
      const { end } = await paste();
      await end('Too late.');
      expect(isOpen()).toBe(false);
      expect(screen.queryByText('Too late.')).toBeNull();
    });
  });

  test('the page moves to each new answer that has no room', () => {
    vi.useFakeTimers();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ bottom: 2000 } as DOMRect);
    const { search } = show();
    for (const [i, text] of ['', 'hello', ADDRESS].entries()) {
      act(() => search.current?.ask(text));
      act(() => vi.advanceTimersByTime(250));
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(i + 1);
    }
  });
});

describe('a file', () => {
  const choose = async (file: File) => {
    const user = userEvent.setup();
    await user.click(field());
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    await user.click(screen.getByRole('button', { name: 'Open a file' }));
    expect(click).toHaveBeenCalledOnce();
    const picker = document.querySelector<HTMLInputElement>('#any-file');
    if (!picker) throw new Error('no file input');
    await user.upload(picker, file);
  };

  test('is handed on as it is, and the search makes way', async () => {
    const { open } = show();
    await choose(new File([new Uint8Array([1, 2, 3])], 'receipt'));
    await vi.waitFor(() => expect(isOpen()).toBe(false));
    expect(open).toHaveBeenCalledExactlyOnceWith(new Uint8Array([1, 2, 3]));
  });

  test('that the page cannot use is explained', async () => {
    show(vi.fn().mockResolvedValue('This is not a receipt or a contract. Nothing was sent anywhere.'));
    await choose(new File(['cat'], 'cat.jpg'));
    await screen.findByText('This is not a receipt or a contract. Nothing was sent anywhere.');
  });

  test('that is too big is not read', async () => {
    const { open, search } = show();
    const big = new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'film');
    const load = vi.spyOn(big, 'arrayBuffer');
    await act(() => search.current?.read(big));
    screen.getByText('This file is too big for a receipt or a contract. Nothing was sent anywhere.');
    expect(load).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  test('an answer that comes after the reader has gone on is not shown', async () => {
    let answer: (why: string) => void = () => {};
    const { search } = show(vi.fn(() => new Promise<string>((done) => (answer = done))));
    const reading = search.current?.read(new File(['cat'], 'cat.jpg'));
    await userEvent.type(field(), 'hello');
    await act(async () => {
      answer('Too late.');
      await reading;
    });
    expect(screen.queryByText('Too late.')).toBeNull();
    expect(field().value).toBe('hello');
  });
});

describe('keys', () => {
  test('/ opens the search, Escape closes it and gives the focus back', async () => {
    show();
    const user = userEvent.setup();
    proof().focus();
    await user.keyboard('/');
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe('');
    expect(isOpen()).toBe(true);
    await user.keyboard('a/b');
    expect(field().value).toBe('a/b');
    await user.keyboard('{Escape}');
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(proof());
  });

  test('Escape goes back to the last place the reader came from', async () => {
    show();
    const user = userEvent.setup();
    proof().focus();
    await user.keyboard('/');
    const link = screen.getByRole('link', { name: 'Receipts' });
    act(() => link.focus());
    await user.keyboard('/{ArrowDown}{ArrowUp}{Escape}');
    expect(document.activeElement).toBe(link);
  });

  test('without a place to go back to, the field only lets the focus go', async () => {
    show();
    const user = userEvent.setup();
    await user.keyboard('/{Escape}');
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  test('arrows go into the list and back, and Escape works from there', async () => {
    show();
    const user = userEvent.setup();
    proof().focus();
    await user.keyboard('/{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open a file' }));
    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(field());
    await user.keyboard('{ArrowDown}{Escape}');
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(proof());
  });

  test('a press elsewhere on the page closes the search and keeps the focus there', async () => {
    show();
    const user = userEvent.setup();
    await user.click(field());
    expect(isOpen()).toBe(true);
    await user.click(proof());
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(proof());
  });
});

describe('places without a source', () => {
  test('are neither in the menu nor in the search', async () => {
    show();
    const links = [...document.querySelectorAll<HTMLAnchorElement>('nav a')];
    expect(links.map((a) => a.textContent)).toEqual(['Portfolio', 'Receipts', 'Lie lab', 'Developers']);
    for (const a of links) expect(HIDDEN).not.toContain(a.hash.slice(1));
    expect(links.filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent)).toEqual(['Receipts']);
    await userEvent.click(field());
    expect(document.querySelector('header')?.textContent).not.toMatch(/@|vault|wallet/i);
  });
});

describe('Mark', () => {
  const at = () => document.querySelector('.blue')?.getAttribute('transform');
  const letters = () => document.querySelector('clipPath rect')?.getAttribute('width');

  test('two letters become one when this device has checked a block', async () => {
    vi.useFakeTimers();
    const { rerender } = render(<Mark said={486325n} proven={null} />);
    const mark = screen.getByRole('link', { name: 'Origo. Your device is checking the chain' });
    expect(at()).toBe('translate(2066.8 0)');
    expect(mark.textContent).toBe('');

    rerender(<Mark said={486325n} proven={486325n} />);
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(mark.className).toBe('mark');
    expect(at()).not.toBe('translate(2066.8 0)');
    expect(at()).not.toBe('translate(0.0 0)');
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(mark.className).toBe('mark joined');
    expect([at(), letters()]).toEqual(['translate(0.0 0)', '0.0']);
    expect(mark.getAttribute('aria-label')).toBe('Origo. Block 486\u00a0325 is checked on this device');

    rerender(<Mark said={486325n} proven={null} />);
    expect(mark.className).toBe('mark');
    expect(at()).toBe('translate(2066.8 0)');
  });

  test('only the part of the height that is checked is black', () => {
    const { rerender } = render(<Mark said={486331n} proven={486325n} />);
    const tip = () => document.querySelector('.joined .tip');
    const olive = () => tip()?.querySelector('[data-ink=server]')?.textContent;
    expect(at()).toBe('translate(0.0 0)');
    expect([tip()?.textContent, olive()]).toEqual(['486\u00a0331', '31']);
    // A server that is behind, or silent, takes nothing away.
    for (const said of [486000n, null]) {
      rerender(<Mark said={said} proven={486325n} />);
      expect([tip()?.textContent, olive()]).toEqual(['486\u00a0325', '']);
    }
  });
});

test('without a network the field says what still works', () => {
  render(<Header at="check" said={null} proven={null} offline open={async () => undefined} />);
  screen.getByRole('textbox', { name: 'There is no network. A receipt still works.' });
});
