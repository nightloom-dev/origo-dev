import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { CAVEATS, CHECKS, REASONS, type BlockRef, type Status } from '../contracts';
import { VerdictCard, formatNoid } from '.';
import { formatAge, formatTime } from './format';
import { CAVEAT_TEXT, CHECK_TEXT, REASON_TEXT } from './text';

const BLOCK: BlockRef = { height: 300000n, hash: 'ab'.repeat(32), time: 1_798_761_600n };
const OLD = 'more than an hour old';

/** The card as a reader gets it, without the markup. */
const text = (card: React.ReactElement) =>
  renderToStaticMarkup(card)
    .replaceAll('<!-- -->', '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

describe('VerdictCard', () => {
  test.each([
    ['reason', REASONS, REASON_TEXT],
    ['check', CHECKS, CHECK_TEXT],
    ['caveat', CAVEATS, CAVEAT_TEXT],
  ] as const)('has its own words for every %s code', (_, codes, words: Record<string, string>) => {
    const all = codes.map((code) => words[code]);
    expect(all.every(Boolean)).toBe(true);
    expect(new Set(all).size).toBe(codes.length);
  });

  test('says "Verified" for a verified result', () => {
    expect(text(<VerdictCard status="verified" />)).toContain('Verified on this device');
  });

  test.each<Status>(['well_formed', 'unverified', 'rejected'])('never says "verified" for %s', (status) => {
    const card = REASONS.map((reason) =>
      text(<VerdictCard status={status} reason={reason} checked={[...CHECKS]} notChecked={[...CAVEATS]} />),
    ).join();
    expect(card).not.toMatch(/\bverified\b/i);
  });

  test('does not call an unchecked result a forgery', () => {
    const card = REASONS.map((reason) => text(<VerdictCard status="unverified" reason={reason} />)).join();
    expect(card).toContain('Not checked');
    expect(card).not.toMatch(/forg|fake/i);
  });

  test('shows the reason, what was computed and what is not proven next to the coins', () => {
    const card = text(
      <VerdictCard status="rejected" reason="owner_mismatch" checked={['ownership']} notChecked={['coins_may_be_withheld']}>
        <p>{formatNoid(1_500_000n)}</p>
      </VerdictCard>,
    );
    expect(card).toContain('A coin in the answer does not belong to this address.');
    expect(card).toContain('1.5 NOID');
    expect(card).toContain('Computed on this device Owner of every coin');
    expect(card).toContain('What this does not prove The server may have left coins out');
  });

  test('shows the block and its age, and warns only past an hour', () => {
    const fresh = text(<VerdictCard status="verified" block={BLOCK} now={BLOCK.time + 3600n} />);
    expect(fresh).toContain('Block 300 000, 1 hour ago');
    expect(fresh).toContain(BLOCK.hash);
    expect(fresh).not.toContain(OLD);
    expect(text(<VerdictCard status="verified" block={BLOCK} now={BLOCK.time + 3601n} />)).toContain(OLD);
  });

  test('says who signed the checkpoint and when', () => {
    const card = text(
      <VerdictCard
        status="verified"
        trust={{ kind: 'checkpoint', publisher: 'nightloom', publishedAt: BLOCK.time, height: BLOCK.height }}
      />,
    );
    expect(card).toContain('Checkpoint at block 300 000, signed by nightloom, published 2027-01-01 00:00 UTC.');
  });

  test('names the recursive proof when trust rests on it', () => {
    const card = text(<VerdictCard status="verified" trust={{ kind: 'history_step', height: 7n }} />);
    expect(card).toContain('proven by HistoryStep up to block 7.');
  });
});

describe('formats', () => {
  test.each([
    [0n, '0 NOID'],
    [1n, '0.000001 NOID'],
    [1_000_000n, '1 NOID'],
    [2n ** 64n - 1n, '18 446 744 073 709.551615 NOID'],
  ])('prints %s micro-NOID exactly', (micro, shown) => {
    expect(formatNoid(micro)).toBe(shown.replaceAll(' ', '\u00a0'));
  });

  test.each([
    [-30n, 'less than a minute ago'],
    [59n, 'less than a minute ago'],
    [60n, '1 minute ago'],
    [3599n, '59 minutes ago'],
    [7200n, '2 hours ago'],
    [86400n, '1 day ago'],
  ])('reads an age of %s seconds', (seconds, shown) => {
    expect(formatAge(seconds).replace('\u00a0', ' ')).toBe(shown);
  });

  test('prints a time that no date can hold instead of failing', () => {
    expect(formatTime(2n ** 64n - 1n)).toBe('18446744073709551615 seconds after 1970');
  });
});
