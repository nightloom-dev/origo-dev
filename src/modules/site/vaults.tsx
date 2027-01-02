// Public money: what the funds keep locked, what lies on the exchange, who finds the blocks, and whether the votes are real.
//
// There is no source for any of it yet, so nothing leads here: the data comes only from outside, and the word is in `HIDDEN`.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Outcome } from '../../contracts';
import { Choice, ProofAction, Sheet, useNow, type NumberHandle, type SheetProps } from '../../ui';
import { FAILURE_TEXT } from './failure';
import type { Seen } from './seen';
import { exchange, FIRST_DEPOSITS, type ExchangeData } from './vaults/exchange';
import { funds, type FundsData } from './vaults/funds';
import type { Part } from './vaults/part';
import { pools, type PoolsData } from './vaults/pools';
import { votes, type VotesData } from './vaults/votes';

/** `answer` is `null` while the source is asked. Each one answers, falls silent and lags by itself, so each has its own `seen`. */
interface Source<T> {
  answer: Outcome<T> | null;
  seen: Seen;
}

/** A part without a source has no tab. */
export interface VaultsData {
  funds?: Source<FundsData>;
  exchange?: Source<ExchangeData>;
  pools?: Source<PoolsData>;
  votes?: Source<VotesData>;
}
type Tab = keyof VaultsData;

const TABS: { value: Tab; label: string; asks: string }[] = [
  { value: 'funds', label: 'Funds', asks: 'what the funds keep' },
  { value: 'exchange', label: 'Exchange', asks: 'what lies on the exchange' },
  { value: 'pools', label: 'Pools', asks: 'who finds the blocks' },
  { value: 'votes', label: 'Votes', asks: 'how the votes stand' },
];
const UNKNOWN = { number: '', label: 'Not known yet' };

const waiting = (asks: string): SheetProps => ({ said: `The server is asked\n${asks}.`, saidInk: 'grey', found: 'Your device will check\nall of the answer.', big: UNKNOWN });

/** `arg` is what stands after "#vaults-". */
export function VaultsScreen({ arg, data }: { arg: string; data: VaultsData }) {
  const now = useNow();
  const tabs = TABS.filter(({ value }) => data[value]);
  const tab = tabs.find(({ value }) => value === arg) ?? tabs[0];
  const number = useRef<NumberHandle>(null);
  /** Where the number of the picked tab comes from, until its answer is here. */
  const side = useRef<NumberHandle['side']>(1);
  const asked = tab !== undefined && !data[tab.value]?.answer;
  useEffect(() => {
    // The empty number of a tab that waits has used the side up, and the number itself has to come from there too.
    if (!asked) side.current = 1;
    else if (number.current) number.current.side = side.current;
  }, [tab?.value, asked]);
  const [picked, pick] = useState({ tab: tab?.value, id: '', every: false });
  // Another tab is not another screen: the same sheet goes on, but what was chosen in the old table means nothing in the new one.
  if (picked.tab !== tab?.value) pick({ tab: tab?.value, id: '', every: false });
  const { id, every } = picked.tab === tab?.value ? picked : { id: '', every: false };
  if (!tab) return <Sheet said={'Nobody keeps\nthese lists for us.'} saidInk="grey" found={'There is nothing\nto check.'} />;

  const showAll = () => {
    flushSync(() => pick({ tab: tab.value, id, every: true }));
    document.getElementById(`row-deposit-${FIRST_DEPOSITS}`)?.focus(); // the button is gone, so the focus goes to the first new row
  };
  const go = (value: Tab) => {
    const at = (one: Tab) => tabs.findIndex((other) => other.value === one);
    side.current = at(value) < at(tab.value) ? -1 : 1;
    if (number.current) number.current.side = side.current;
    window.location.hash = value === 'funds' ? '#vaults' : `#vaults-${value}`;
  };
  const part = partOf(tab.value, data, now, every ? undefined : showAll);
  const chosen = id || (typeof part === 'object' ? part.first : '');
  const tools = (
    <div className="tools">
      <h2>
        <Choice name="What to look at" options={tabs} value={tab.value} pick={go} />
      </h2>
      <ProofAction />
    </div>
  );
  const shown: SheetProps = typeof part === 'object' ? { ...part.view(chosen), groups: part.groups(tools) }
    : { ...(part ? { said: part, saidInk: 'grey', found: 'Nothing was checked.\nOpen it again to retry.', big: UNKNOWN } : waiting(tab.asks)), groups: [{ before: tools }] };
  return (
    <>
      <h1 className="sr">Vaults</h1>
      <Sheet tall={.28} {...shown} numberRef={number} chosen={chosen} choose={(next) => pick({ tab: tab.value, id: next, every })} />
    </>
  );
}

/** The part, or why there is none: '' while it is asked. */
function partOf(tab: Tab, data: VaultsData, now: bigint, showAll?: () => void): Part | string {
  const from = <T,>(source: Source<T> | undefined, make: (value: T, seen: Seen) => Part) =>
    (!source?.answer ? '' : source.answer.ok ? make(source.answer.value, source.seen) : FAILURE_TEXT[source.answer.code]);
  switch (tab) {
    case 'funds': return from(data.funds, (value, seen) => funds(value, seen, now));
    case 'exchange': return from(data.exchange, (value, seen) => exchange(value, seen, now, value.deposits.length > FIRST_DEPOSITS ? showAll : undefined));
    case 'pools': return from(data.pools, (value, seen) => pools(value, seen, now));
    case 'votes': return from(data.votes, (value, seen) => votes(value, seen, now));
  }
}
