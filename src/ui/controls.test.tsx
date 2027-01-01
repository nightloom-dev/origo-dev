// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { StrictMode, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Action, Choice, CopyAction, Field, Track } from '.';

beforeEach(() => {
  // jsdom has no media queries and does not scroll.
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.className = '';
});

const focused = () => document.activeElement;
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
const press = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await settle();
};

describe('Action', () => {
  test('says for a moment why it could not be done', async () => {
    vi.useFakeTimers();
    const run = vi.fn().mockRejectedValue({ said: 'That needs the network' });
    render(<Action label="Check it again" run={run} />);
    await press('Check it again');
    screen.getByRole('button', { name: 'That needs the network' });
    await act(() => vi.advanceTimersByTimeAsync(1399));
    screen.getByRole('button', { name: 'That needs the network' });
    await act(() => vi.advanceTimersByTimeAsync(1));
    screen.getByRole('button', { name: 'Check it again' });
  });

  test('a failure without words of its own is reported too', async () => {
    vi.useFakeTimers();
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    const why = new Error('boom');
    render(
      <Action
        label="Save as a page"
        run={() => {
          throw why;
        }}
      />,
    );
    await press('Save as a page');
    screen.getByRole('button', { name: 'That did not work' });
    expect(report).toHaveBeenCalledExactlyOnceWith(why);
  });

  test('leaves no timer behind when its screen goes', async () => {
    vi.useFakeTimers();
    const { unmount } = render(<Action label="Save" run={() => Promise.reject({ said: 'No room' })} />);
    await press('Save');
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('sends its form, and a link stays a link', async () => {
    const send = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={send}>
        <Action label="Keep the name" type="submit" />
        <Action label="Just do it" />
        <Action label="Open" href="#check" />
        <Action label="Read the code" href="https://example.org/" />
      </form>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Just do it' }));
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Keep the name' }));
    expect(send).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: 'Open' }).getAttribute('target')).toBeNull();
    const away = screen.getByRole('link', { name: 'Read the code' });
    expect([away.getAttribute('target'), away.getAttribute('rel')]).toEqual(['_blank', 'noopener']);
  });
});

describe('CopyAction', () => {
  const clipboard = (writeText?: (text: string) => Promise<void>) =>
    vi.stubGlobal('navigator', { clipboard: writeText && { writeText } });

  test('copies what the text is at the moment of the press and says so', async () => {
    vi.useFakeTimers();
    const write = vi.fn().mockResolvedValue(undefined);
    clipboard(write);
    let address = 'o1first';
    render(<CopyAction label="Copy it" text={() => address} />);
    address = 'o1second';
    await press('Copy it');
    expect(write).toHaveBeenCalledExactlyOnceWith('o1second');
    screen.getByRole('button', { name: 'Copied' });
    await act(() => vi.advanceTimersByTimeAsync(1400));
    screen.getByRole('button', { name: 'Copy it' });
  });

  test.each([
    ['the browser refuses', () => Promise.reject(new Error('denied'))],
    ['there is no clipboard', undefined],
  ])('says that copying is off when %s', async (_, write) => {
    vi.useFakeTimers();
    clipboard(write);
    render(<CopyAction label="Copy it" text="o1" />);
    await press('Copy it');
    screen.getByRole('button', { name: 'Copying is off' });
  });
});

describe('Choice', () => {
  const picked = vi.fn();
  function Depth() {
    const [value, setValue] = useState('fast');
    const pick = (next: string) => {
      picked(next);
      setValue(next);
    };
    return <Choice name="How much to check" options={[{ value: 'fast', label: 'Fast' }, { value: 'full', label: 'Full' }, 'none']} value={value} pick={pick} />;
  }
  const on = () => screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent);

  beforeEach(() => picked.mockClear());

  test('goes from word to word with the arrows, around the ends too', async () => {
    const user = userEvent.setup();
    render(<Depth />);
    screen.getByRole('group', { name: 'How much to check' });
    expect(on()).toEqual(['Fast']);
    await user.tab();
    for (const [key, word] of [['ArrowRight', 'Full'], ['ArrowDown', 'none'], ['ArrowRight', 'Fast'], ['ArrowLeft', 'none'], ['ArrowUp', 'Full']] as const) {
      await user.keyboard(`{${key}}`);
      expect(on()).toEqual([word]);
      expect(focused()?.textContent).toBe(word);
    }
    expect(picked.mock.calls.flat()).toEqual(['full', 'none', 'fast', 'none', 'full']);
  });

  test('leaves the shortcuts of the browser alone', async () => {
    const user = userEvent.setup();
    render(<Depth />);
    await user.tab();
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}{Control>}{ArrowRight}{/Control}');
    expect(picked).not.toHaveBeenCalled();
  });

  test('answers to Enter and to a click', async () => {
    const user = userEvent.setup();
    render(<Depth />);
    await user.tab();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(on()).toEqual(['Full']);
    await user.click(screen.getByRole('button', { name: 'none' }));
    expect(on()).toEqual(['none']);
  });
});

describe('Field', () => {
  test('is named by its hint and gives the rest to the input', async () => {
    const ref = { current: null as HTMLInputElement | null };
    render(<Field id="address" hint="Paste an address, @name or receipt" thin="Address, @name, receipt" maxLength={4} ref={ref} />);
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Paste an address, @name or receipt' });
    await userEvent.type(input, 'o1abcdef');
    expect(input.value).toBe('o1ab');
    expect([input.id, input.autocomplete, input.getAttribute('spellcheck')]).toEqual(['address', 'off', 'false']);
    expect(ref.current).toBe(input);
    expect(document.querySelector('.hint .thin')?.textContent).toBe('Address, @name, receipt');
  });

  test('hands a secret to nobody, and looks at it before the browser cuts it or joins its lines', () => {
    const onSecret = vi.fn(), onChange = vi.fn(), onPaste = vi.fn(), onDrop = vi.fn();
    render(<Field hint="A note" maxLength={20} {...{ onSecret, onChange, onPaste, onDrop }} />);
    const input = screen.getByRole('textbox');
    const give = (text: string) => {
      const from = { getData: () => text };
      return [fireEvent.paste(input, { clipboardData: from }), fireEvent.drop(input, { dataTransfer: from })];
    };
    const key = 'c0'.repeat(32);
    expect(give(key)).toEqual([false, false]);
    expect(give(`${'abandon\n'.repeat(11)}about`)).toEqual([false, false]);
    fireEvent.change(input, { target: { value: key } });
    expect(onSecret).toHaveBeenCalledTimes(5);
    for (const other of [onChange, onPaste, onDrop]) expect(other).not.toHaveBeenCalled();

    expect(give('my savings')).toEqual([true, true]);
    fireEvent.change(input, { target: { value: 'my savings' } });
    expect(onSecret).toHaveBeenCalledTimes(5);
    for (const other of [onChange, onPaste, onDrop]) expect(other).toHaveBeenCalledOnce();
  });
});

describe('Track', () => {
  /** A name that is changed in a track: the same action opens and closes it, and so does the form. */
  function Rename() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Action label="Rename" run={() => setOpen(!open)} />
        <Track open={open} name="extra">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setOpen(false);
            }}
          >
            <Field hint="A name for this address" autoFocus />
          </form>
        </Track>
        <Action label="Elsewhere" />
      </>
    );
  }
  const show = () => {
    const { container } = render(
      <StrictMode>
        <Rename />
      </StrictMode>,
    );
    const track = container.querySelector('.track')!;
    return { track, state: () => [track.classList.contains('open'), track.hasAttribute('inert')] };
  };
  const input = () => screen.getByLabelText<HTMLInputElement>('A name for this address');
  const opener = () => screen.getByRole('button', { name: 'Rename' });

  test('opens from the keyboard, and the focus comes back when it closes', async () => {
    const user = userEvent.setup();
    const { track, state } = show();
    expect(state()).toEqual([false, true]);
    expect(track.className).toBe('track extra');
    expect(track.textContent).toBe('');

    await user.tab();
    await user.keyboard('{Enter}');
    expect(state()).toEqual([true, false]);
    expect(focused()).toBe(input());

    await user.keyboard('Savings{Enter}');
    expect(state()).toEqual([false, true]);
    expect(focused()).toBe(opener());
    expect(input().value).toBe('Savings'); // still there while the track closes

    await user.keyboard('{Enter}');
    expect(focused()).toBe(input());
    expect(input().value).toBe('');
  });

  test('closes with the action that opened it', async () => {
    const user = userEvent.setup();
    const { state } = show();
    await user.tab();
    await user.keyboard('{Enter}');
    await user.tab({ shift: true });
    expect(focused()).toBe(opener());
    await user.keyboard('{Enter}');
    expect(state()).toEqual([false, true]);
    expect(focused()).toBe(opener());
  });

  test('does not take the focus from where the reader went', async () => {
    const page = (open: boolean) => (
      <>
        <Action label="Elsewhere" />
        <Track open={open}>words</Track>
      </>
    );
    const { rerender } = render(page(false));
    rerender(page(true));
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    rerender(page(false));
    expect(focused()).toBe(screen.getByRole('button', { name: 'Elsewhere' }));
  });

  test('what replaces its content in an open track counts as another opening', () => {
    vi.useFakeTimers();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ bottom: 2000 } as DOMRect);
    const moves = () => {
      act(() => vi.advanceTimersByTime(250));
      return vi.mocked(Element.prototype.scrollIntoView).mock.calls.length;
    };
    const page = (what?: string) => (
      <>
        <Action label="Rename" />
        <Action label="Make a card" />
        <Track open={what !== undefined} what={what}>
          <Action key={what} label={`Done with ${what}`} />
        </Track>
      </>
    );
    const go = (name: string) => screen.getByRole('button', { name }).focus();
    const { rerender } = render(page());
    go('Rename');
    rerender(page('the name'));
    expect(moves()).toBe(1);
    rerender(page('the name'));
    expect(moves()).toBe(1);

    go('Make a card');
    rerender(page('the card'));
    expect(moves()).toBe(2);
    // The next card is asked for from inside, and what had the focus goes away with the first one.
    go('Done with the card');
    rerender(page('the next card'));
    expect(moves()).toBe(3);
    rerender(page());
    expect(focused()).toBe(screen.getByRole('button', { name: 'Make a card' }));
  });

  test.each([
    ['moves the page smoothly when it has no room', 2000, false, [{ block: 'nearest', behavior: 'smooth' }]],
    ['moves it at once when less motion is asked for', 2000, true, [{ block: 'nearest', behavior: 'auto' }]],
    ['stays when it is in sight', 10, false, undefined],
  ])('%s', (_, bottom, reduced, asked) => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ bottom } as DOMRect);
    render(<Track open>words</Track>);
    act(() => vi.advanceTimersByTime(250));
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.calls[0]).toEqual(asked);
  });
});

describe('styles', () => {
  // jsdom lays nothing out, so this asks which rules of the real stylesheet reach the controls.
  const rules = () => {
    const style = document.createElement('style');
    style.textContent = readFileSync('src/ui/styles.css', 'utf8');
    document.head.append(style);
    const all = [...style.sheet!.cssRules].filter((r) => r instanceof CSSStyleRule);
    style.remove();
    return all;
  };
  const show = () =>
    render(
      <>
        <Action label="Do it" />
        <Action label="Go there" href="#check" />
        <CopyAction label="Copy it" text="" />
        <Choice name="Depth" options={['Fast', 'Full']} value="Fast" pick={() => {}} />
        <Field hint="Write here" />
      </>,
    );

  test('a finger has 44 px on every control', () => {
    show();
    const all = rules();
    // The area goes from 22 px above the middle of the words to 22 px below it.
    const taps = all.filter((r) => r.selectorText.includes('::after') && r.style.getPropertyValue('inset').startsWith('calc(50% - 22px)'));
    const reached = (el: Element) => taps.some((r) => r.selectorText.split(',').some((s) => el.matches(s.replace('::after', ''))));
    for (const el of [...screen.getAllByRole('button'), screen.getByRole('link')]) expect(reached(el), el.textContent ?? '').toBe(true);
    const input = screen.getByRole('textbox');
    expect(all.find((r) => r.style.height === '44px' && input.matches(r.selectorText))).toBeDefined();
  });

  test('a field shows its frame to the keyboard, not to a pointer', async () => {
    const user = userEvent.setup();
    const frame = rules().find((r) => r.selectorText === '.keys .field:has(input:focus-visible)');
    expect(frame?.style.outline).toContain('2px solid');
    const keys = () => document.documentElement.classList.contains('keys');

    const { rerender } = render(<Action label="Rename" />);
    await user.tab();
    rerender(<Field hint="Write here" autoFocus />); // it was not there when the key was pressed
    expect(focused()).toBe(screen.getByRole('textbox'));
    expect(keys()).toBe(true);
    await user.click(screen.getByRole('textbox'));
    expect(keys()).toBe(false);
  });
});
