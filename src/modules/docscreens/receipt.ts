// What one receipt says on the sheet and in the list. Only data: the sheet draws it.
import type { DocumentResult, FailureCode, Outcome, PaymentFacts, TipResult, Trust, Verdict } from '../../contracts';
import {
  formatAmount, formatCount, formatDay, formatMany, formatMoment, formatNoid, formatSpan, formatTime, inkOf, shortAddress, shortRoot,
  type SheetFact, type SheetLine, type SheetProps, type SheetRow,
} from '../../ui';
import { CAVEAT_TEXT, CHECK_TEXT, REASON_TEXT } from '../../ui/text';

/** `null` while the device is checking. */
export type Answer = Outcome<DocumentResult> | null;

/** Whether two files are one. */
export const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

const MICRO = 1_000_000n;
/** Nodes throw the body of a block away after this many blocks. */
const KEPT_BLOCKS = 42n;

/** `not_recorded`: the site is built on recorded answers of a node, and they have no such address or block. */
export const FAILED: Record<FailureCode | 'not_recorded', string> = {
  server_down: 'The server does not answer,\nso your device cannot check it.',
  server_busy: 'The server is busy now,\nso your device cannot check it.',
  server_answer: 'The server sent something else,\nso your device cannot check it.',
  not_recorded: 'It is not in the recorded data,\nso your device cannot check it.',
  bad_address: 'The check did not start\non your device.',
  core_failed: 'The check did not start\non your device.',
};

/** Everything above the list. Only a verified payment is black, and only it is said without "the receipt says". */
export function receiptView(answer: Answer, tip: TipResult | null): SheetProps {
  if (!answer) {
    return {
      said: 'The receipt says\nhow much NOID was paid.',
      found: 'Your device is checking it.\nIt asks only for block headers.',
      big: { number: '', label: 'Not known yet' },
      facts: ['Paid to', 'Paid from', 'Paid on', 'Block', 'Do nodes still have it?'].map((name) => ({ name, text: '', ink: 'later' })),
    };
  }
  if (!answer.ok) return { said: 'This receipt\nis not checked.', saidInk: 'grey', found: FAILED[answer.code] };
  const result = answer.value;
  if (result.kind !== 'payment_receipt') {
    return { said: 'This file is not\na receipt of a payment.', saidInk: 'grey', found: 'Your device found\nno payment in it.' };
  }
  const { verdict, trust } = result, { status, reason, facts } = verdict;
  if (facts) return paymentView(verdict, facts, trust, tip);
  if (reason === 'not_supported_here') {
    return { said: 'This is a receipt of a token,\nnot of NOID.', found: 'Origo does not check\ntoken receipts.' };
  }
  const note = reason ? REASON_TEXT[reason] : '';
  return status === 'rejected'
    ? { said: 'The receipt says\nthat NOID was paid.', found: 'Your device found\nno such payment.', note }
    : { said: 'The receipt says\nthat NOID was paid.', found: 'Your device cannot check it.', note };
}

function paymentView(verdict: Verdict<PaymentFacts>, facts: PaymentFacts, trust: Trust | null, tip: TipResult | null): SheetProps {
  const proven = verdict.status === 'verified', ink = inkOf(verdict.status);
  const { paid, sum, change, to } = split(facts);
  const height = formatCount(facts.claimedHeight), { found, place, note, checked } = blockOf(verdict, trust);
  const kept = nodesKeep(verdict, facts.claimedHeight, tip);

  const nodes: SheetFact = { name: 'Do nodes still have it?', ...(kept === null ? { text: null } : { text: kept, ink: 'grey' }) };
  const line = (name: string, text: string): SheetLine => ({ name, text, ink });

  return {
    said: sentence(sum, proven),
    found, note,
    big: { number: formatCount(sum / MICRO), label: formatNoid(sum), proven },
    facts: [
      { name: 'Paid to', text: to, ink },
      { name: 'Paid from', text: facts.from.map(shortAddress).join(', '), ink },
      { name: 'Paid on', text: formatDay(facts.claimedTime, true), ink },
      { name: 'Block', text: `${height}, ${place}`, ink },
      nodes,
    ],
    proof: {
      source: 'The receipt says',
      sent: [
        line('Transaction', shortRoot(facts.txId)),
        ...facts.from.map((from) => line('Paid from', from)),
        ...paid.map((output) => line('Paid to', `${output.to}, ${formatNoid(output.value)}`)),
        ...(change ? [line('Change', `${formatNoid(change)}, back to the sender`)] : []),
        line('Fee', formatNoid(facts.fee)),
        line('Block', `${height}, ${formatTime(facts.claimedTime)}`),
      ],
      checked,
    },
  };
}

/** What is known of the block of a receipt that holds by itself: in a sentence, in a word and in the lines of the proof. */
export function blockOf({ status, reason, checked, notChecked }: Verdict<unknown>, trust: Trust | null) {
  const proven = status === 'verified', other = reason === 'block_mismatch';
  const lines = checked.map((check): SheetLine => ({ name: CHECK_TEXT[check], text: 'holds', ink: proven ? 'proven' : 'device' }));
  if (!proven && reason) {
    // "Another block" holds only as far as the checkpoint does, so this names who signed it.
    const text = REASON_TEXT[reason] + (other ? ` ${checkedFrom(trust)} The receipt may come from a branch that lost.` : '');
    lines.push({ name: CHECK_TEXT.main_chain, text, ink: 'device' });
  }
  return {
    found: proven ? checkedFrom(trust) : `The receipt holds together,\nbut ${other ? 'the chain has another block.' : 'its block is not checked.'}`,
    place: proven ? 'in the main chain' : other ? 'not in the main chain' : 'not checked',
    note: notChecked.map((caveat) => CAVEAT_TEXT[caveat]).join(' '),
    checked: lines,
  };
}

/** The big number has no place for a fraction, so the sentence says it. */
function sentence(sum: bigint, proven: boolean): string {
  if (!sum) return proven ? 'No NOID was paid\nto another address.' : 'The receipt says no NOID\nwas paid to another address.';
  const more = sum % MICRO ? formatAmount(sum % MICRO) : '';
  if (more) return proven ? `This much NOID was paid,\nand ${more} more.` : `The receipt says this much NOID\nwas paid, and ${more} more.`;
  return proven ? 'This much NOID\nwas paid.' : 'The receipt says\nthis much NOID was paid.';
}

/** The line of a receipt in the list. */
export function receiptRow(answer: Answer, tip: TipResult | null): Pick<SheetRow, 'name' | 'cells' | 'number' | 'ink'> {
  const verdict = answer?.ok && answer.value.kind === 'payment_receipt' ? answer.value.verdict : undefined;
  if (!verdict?.facts) {
    const text = !answer ? 'Your device is checking it' : verdict?.status === 'rejected' ? 'Your device found no such payment' : 'Not checked';
    return { name: 'A receipt', cells: [{ text, ink: 'grey', span: 4 }] };
  }
  const { facts } = verdict, { sum, to } = split(facts);
  const kept = nodesKeep(verdict, facts.claimedHeight, tip) ?? 'Not checked';
  const cells: SheetRow['cells'] = [formatMoment(facts.claimedTime), formatCount(facts.claimedHeight), { text: kept, ink: 'grey' }];
  const row = { name: to, ink: inkOf(verdict.status) };
  // Drawn digits are whole numbers only. An amount with a fraction stands there as text, exact.
  return sum % MICRO ? { ...row, cells: [...cells, formatAmount(sum)] } : { ...row, cells, number: formatCount(sum / MICRO) };
}

/** What comes back to the sender is change and not a part of the payment. */
function split({ from, outputs }: PaymentFacts) {
  const total = (list: PaymentFacts['outputs']) => list.reduce((sum, { value }) => sum + value, 0n);
  const paid = outputs.filter(({ to }) => !from.includes(to)), names = [...new Set(paid.map(({ to }) => to))];
  return {
    paid,
    sum: total(paid),
    change: total(outputs.filter(({ to }) => from.includes(to))),
    to: names.length > 1 ? formatMany(names.length, 'address', 'addresses') : names[0] ? shortAddress(names[0]) : 'No other address',
  };
}

/** Whether nodes still have the block of a payment. `null`: this device does not know. */
function nodesKeep({ status, reason }: Verdict<PaymentFacts>, height: bigint, tip: TipResult | null): string | null {
  if (reason === 'block_mismatch') return 'No, another block';
  if (status !== 'verified') return null;
  const top = tip?.block.status === 'verified' ? tip.block.block?.height : undefined;
  if (top === undefined || top < height) return null;
  const left = KEPT_BLOCKS - (top - height);
  return left > 0n ? `Yes, for ${formatSpan(left)} more` : `No, for ${formatSpan(-left)}`;
}

export function checkedFrom(trust: Trust | null): string {
  if (!trust) return 'Your device checked it.';
  return trust.kind === 'history_step'
    ? 'Your device checked it from block 0.\nNo server was trusted.'
    : `Your device checked it, trusting\n${trust.publisher} for block ${formatCount(trust.height)}.`;
}
