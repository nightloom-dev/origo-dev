// @vitest-environment jsdom
import { StrictMode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Words } from '.';

const LINE = 30;
let lines = 2;

beforeEach(() => {
  lines = 2;
  // jsdom has no layout: the browser says how many lines the sentence took.
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => lines * LINE);
  vi.stubGlobal('getComputedStyle', () => ({ lineHeight: `${LINE}px` }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ASKED = { said: 'The server says\nthis is the latest block.', saidInk: 'server', found: 'Your device\nis checking it.', foundInk: 'device' } as const;
const CHECKED = { said: 'This is\nthe latest block.', saidInk: 'proven', found: 'Your device\nchecked it.', foundInk: 'proven' } as const;

const show = (props: React.ComponentProps<typeof Words>) => {
  const page = (next: typeof props) => (
    <StrictMode>
      <Words {...next} />
    </StrictMode>
  );
  const { container, rerender } = render(page(props));
  const find = (name: string) => container.querySelector<HTMLElement>(`.words > .${name}`)!;
  return { said: find('said'), found: find('found'), note: find('note'), change: (next: typeof props) => rerender(page(next)) };
};

test('says whose words they are and breaks them where the writer did', () => {
  const { said, found, note } = show(ASKED);
  expect(said.innerHTML).toBe('The server says <br>this is the latest block.');
  expect([said.dataset.ink, found.dataset.ink]).toEqual(['server', 'device']);
  expect(note.innerHTML).toBe('');
});

test('only a sentence that changed takes its ink again, and the first one never does', () => {
  const { said, found, change } = show(ASKED);
  expect(said.classList.contains('fresh')).toBe(false);
  change({ ...ASKED, said: CHECKED.said, saidInk: 'proven' });
  expect(said.textContent).toBe('This is the latest block.');
  expect(said.dataset.ink).toBe('proven');
  expect(said.classList.contains('fresh')).toBe(true);
  expect(found.classList.contains('fresh')).toBe(false);
});

test('ink alone changes without movement', () => {
  const { said, change } = show(ASKED);
  change({ ...ASKED, saidInk: 'proven' });
  expect(said.dataset.ink).toBe('proven');
  expect(said.classList.contains('fresh')).toBe(false);
});

test('a sentence without room for its lines breaks itself, also after the window has changed', () => {
  vi.useFakeTimers();
  const { said, change } = show(ASKED);
  const resize = () =>
    act(() => {
      dispatchEvent(new Event('resize'));
      vi.advanceTimersByTime(20);
    });
  expect(said.classList.contains('long')).toBe(false);
  lines = 3;
  resize();
  expect(said.classList.contains('long')).toBe(true);
  lines = 2;
  resize();
  expect(said.classList.contains('long')).toBe(false);
  lines = 3;
  change(CHECKED);
  expect(said.classList.contains('long')).toBe(true);
});
