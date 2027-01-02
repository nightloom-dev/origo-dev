// Shared pieces of every screen. No requests and no checks here.
import type { ReactNode } from 'react';
import type { BlockRef, Caveat, Check, Reason, Status, Trust } from '../contracts';
import { formatAge, formatCount, formatTime } from './format';
import { inkOf } from './ink';
import { CAVEAT_TEXT, CHECK_TEXT, OLD_BLOCK_SECONDS, OLD_BLOCK_TEXT, REASON_TEXT, STATUS_TEXT } from './text';

export { base64 } from './base64';
export { cardOf, type CardWords } from './card';
export { shares } from './cut';
export { Action, Choice, CopyAction, Field, Track } from './controls';
export { share, words } from './depth';
export * from './format';
export { Header, MENU } from './header';
export { HIDDEN } from './hidden';
export { inkOf } from './ink';
export { Mark } from './mark';
export { useNow } from './now';
export { BigNumber, SmallNumber, type NumberHandle } from './number';
export { prepare, savedPage } from './offline';
export { certificate } from './paper';
export { Passage } from './passage';
export { readInput } from './readInput';
export type { ScreenProps } from './screen';
export type { SearchHandle } from './search';
export { ShareCard } from './shareCard';
export { ProofAction, Sheet, type SheetFact, type SheetGroup, type SheetLine, type SheetProps, type SheetRow } from './sheet';
export { createStore } from './store';
export { CAVEAT_TEXT, CHECK_TEXT, OLD_BLOCK_SECONDS, OLD_BLOCK_TEXT, REASON_TEXT, SECRET_TEXT, sourced } from './text';
export { Words } from './words';

// The fields of a verdict, so a screen can spread one into the card.
// A block is never shown without its age, so it cannot be passed without the current time.
type VerdictCardProps = {
  status: Status;
  reason?: Reason | null;
  checked?: Check[];
  notChecked?: Caveat[];
  trust?: Trust | null;
  /** What was found, for example the coins. */
  children?: ReactNode;
} & (
  | { block?: undefined; now?: bigint }
  /** `now` is in seconds since the Unix epoch. */
  | { block: BlockRef | null; now: bigint }
);

/** The result of a check and what it says. */
export function VerdictCard({ status, reason, block, now, checked = [], notChecked = [], trust, children }: VerdictCardProps) {
  return (
    <section className={`verdict verdict-${status}`} aria-live="polite">
      <h2 data-ink={inkOf(status)}>{STATUS_TEXT[status]}</h2>
      {reason && <p>{REASON_TEXT[reason]}</p>}
      {children}
      {block && now !== undefined && <Block block={block} age={now - block.time} />}
      {trust && <TrustNote trust={trust} />}
      <List title="Computed on this device" items={checked.map((code) => CHECK_TEXT[code])} />
      <List title="What this does not prove" items={notChecked.map((code) => CAVEAT_TEXT[code])} />
    </section>
  );
}

function Block({ block, age }: { block: BlockRef; age: bigint }) {
  return (
    <>
      <p>
        Block {formatCount(block.height)}, {formatAge(age)}
      </p>
      <p>
        <code style={{ overflowWrap: 'anywhere' }}>{block.hash}</code>
      </p>
      {age > OLD_BLOCK_SECONDS && (
        <p className="warning">
          <strong>{OLD_BLOCK_TEXT}</strong>
        </p>
      )}
    </>
  );
}

function TrustNote({ trust }: { trust: Trust }) {
  if (trust.kind === 'history_step') {
    return <p>The chain history is proven by HistoryStep up to block {formatCount(trust.height)}.</p>;
  }
  return (
    <p>
      Checkpoint at block {formatCount(trust.height)}, signed by {trust.publisher}, published {formatTime(trust.publishedAt)}.
    </p>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </>
  );
}
