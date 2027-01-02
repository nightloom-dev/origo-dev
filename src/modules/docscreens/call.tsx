// The receipt of a call: in which block a contract was called, and what the call changed in it.
import type { ReactNode } from 'react';
import type { ContractReceiptFacts, DocumentResult, Trust, Verdict } from '../../contracts';
import {
  CAVEAT_TEXT, CopyAction, formatCount, formatDay, formatNoid, formatTime, inkOf, ProofAction, REASON_TEXT, Sheet, shortAddress, shortRoot,
  type SheetLine, type SheetProps, type SheetRow,
} from '../../ui';
import { blockOf } from './receipt';

const noid = (value: string) => formatNoid(BigInt(value)), count = (value: string) => formatCount(BigInt(value)), block = (value: string) => `block ${count(value)}`;
/** What the two counters of a contract count. Of an unknown contract they are shown as they are. */
const COUNTERS: Record<string, Record<string, readonly [name: string, say: (value: string) => string]>> = {
  period_budget: { state0: ['Left to pay in this window', noid], state1: ['The window ends at', block] },
  recurring_payment: { state0: ['Payments made', count], state1: ['The next one is due at', block] },
  tranche_vesting: { state0: ['Paid out so far', noid], state1: ['The next part is due at', block] },
};

/** `children`: the actions of the screen. */
export function CheckedCall({ result: { verdict, trust }, children }: { result: Extract<DocumentResult, { kind: 'contract_receipt' }>; children?: ReactNode }) {
  const view = verdict.facts ? callView(verdict, verdict.facts, trust) : unread(verdict);
  const rows = verdict.facts && changes(verdict.facts, inkOf(verdict.status));
  return (
    <Sheet
      {...view} own
      groups={[{
        before: <div className="tools"><h2>{rows ? 'The contract before and after' : 'The receipt'}</h2>{children}<ProofAction /></div>,
        ...(rows && { rows, name: 'The contract before and after', head: ['', ['Before the call', 'before'], '', ['After it', 'after'], ''] }),
      }]}
    />
  );
}

/** A refused receipt has no facts, and one this device cannot read is not called false. */
function unread({ status, reason, notChecked }: Verdict<ContractReceiptFacts>): SheetProps {
  return {
    said: 'The receipt says\nthat a contract was called.',
    found: status === 'rejected' ? 'Your device found\nno such call.' : 'Your device cannot check it.',
    note: [reason && REASON_TEXT[reason], ...notChecked.map((caveat) => CAVEAT_TEXT[caveat])].filter(Boolean).join(' '),
  };
}

function callView(verdict: Verdict<ContractReceiptFacts>, { txId, claimedHeight, before, after }: ContractReceiptFacts, trust: Trust | null): SheetProps {
  const proven = verdict.status === 'verified', ink = inkOf(verdict.status), height = formatCount(claimedHeight);
  const { found, place, note, checked } = blockOf(verdict, trust);
  // The receipt does not give the time. The proven block does.
  const time = proven ? verdict.block?.time : undefined;
  const line = (name: string, text: string): SheetLine => ({ name, text, ink });
  return {
    said: proven ? 'A contract was called\nin this block.' : 'The receipt says a contract\nwas called in this block.',
    found, note,
    big: { number: height, label: `block ${height}`, proven },
    facts: [
      { name: 'What changed?', text: !after ? 'It is closed' : after.address === before.address ? 'None of its rules' : 'Its counters', ink },
      { name: 'Its block', text: place, ink },
      { name: 'Called on', ...(time === undefined ? { text: null } : { text: formatDay(time, true), ink }) },
      { name: 'Transaction', text: <CopyAction id="copy-transaction" data-ink={ink} label={shortRoot(txId)} text={txId} /> },
      { name: 'Proof inside the file', ...(verdict.checked.includes('recursive_proof') ? { text: 'holds', ink } : { text: null }) },
    ],
    proof: {
      source: 'The receipt says',
      sent: [
        line('Transaction', shortRoot(txId)), line('Contract', before.address),
        line('After the call', !after ? 'closed' : after.address === before.address ? 'the same address' : after.address),
        line('Block', time === undefined ? height : `${height}, ${formatTime(time)}`),
      ],
      checked: [...checked, ...verdict.notChecked.map((caveat): SheetLine => ({ name: 'Not proven', text: CAVEAT_TEXT[caveat], ink: 'grey' }))],
    },
  };
}

function changes({ before, after, claimedHeight }: ContractReceiptFacts, ink: 'proven' | 'server'): SheetRow[] {
  const row = (id: string, name: string, ...cells: ReactNode[]): SheetRow =>
    ({ id, name, nameInk: 'grey', ink, still: true, bare: cells.length === 1, cells: cells.map((text) => ({ text, span: 4 / cells.length })) });
  const address = (id: string, whole: string) => <CopyAction id={id} className="act address" label={shortAddress(whole)} text={whole} />;
  const from = address('copy-before', before.address);
  if (!after) {
    // Such a call has one way to go: the recipient its rules name for that block.
    const word = (op: string) => before.rules.find((rule) => rule.op === op)?.args[0] ?? '';
    const to = word(claimedHeight < BigInt(word('deadline')) ? 'claim_recipient' : 'recovery_recipient');
    return [row('address', 'Address', from, 'closed by this call'), row('rest', 'Who got what was left?', `${shortAddress(to)}, all of it but the fee.`)];
  }
  const moved = before.rules.flatMap(({ op, args }, i) => {
    const old = args.join(', '), now = after.rules[i]?.args.join(', ') ?? '';
    const [name, say] = COUNTERS[before.template ?? '']?.[op] ?? [op, String];
    return old === now ? [] : [row(`rule-${i}`, name, say(old), say(now))];
  });
  return [
    row('address', 'Address', from, after.address === before.address ? 'the same' : address('copy-after', after.address)),
    ...moved,
    row('rest', moved.length ? 'All other rules' : 'The rules', 'The same before and after.'),
  ];
}
