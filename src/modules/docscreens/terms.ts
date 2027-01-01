// What a contract says on the sheet. Only data: the sheet draws it. Every phrase is made from the rules that were read.
import type { AddressResult, BlockRef, ContractFacts, TipResult, Verdict, VotingFacts } from '../../contracts';
import {
  CAVEAT_TEXT, CHECK_TEXT, estimateTime, formatAge, formatCount, formatDay, formatMany, formatMoment, formatNoid, formatSpan, formatTime,
  OLD_BLOCK_SECONDS, OLD_BLOCK_TEXT, REASON_TEXT, shortAddress, type SheetLine, type SheetProps, type SheetRow,
} from '../../ui';
import { type Answer, checkedFrom, FAILED } from './receipt';

type Rule = ContractFacts['rules'][number];
type Told = { text: string; ink: Ink };
type Ink = 'proven' | 'server' | 'device';
/** `read` is there once the file is read: `rows` are the terms in plain words, `rules` the same terms as they are. */
export type ContractView = SheetProps & { read?: { address: string; ink: Ink; rows: SheetRow[]; rules: SheetRow[]; back?: Step[] } };
/** A step on the way back of the money. `copy`: what the button says and what it copies. */
type Step = { id: string; name: string; text: string; copy?: readonly [label: string, text: string] };

interface Around {
  tip: TipResult | null;
  /** The newest block this device had proven before it asked about the coins. A server below it is behind. */
  known: BlockRef | null;
  now: bigint;
}

/** Where a rule lies in the 699 bytes: its first and its last byte. */
const BYTES: Record<string, readonly [number, number]> = {
  state0: [522, 529], state1: [530, 537],
  claim_authority: [538, 569], recovery_authority: [570, 601], deadline: [602, 609],
  claim_recipient: [610, 641], recovery_recipient: [642, 673],
  max_fee: [674, 681], min_retained: [682, 689], max_payout: [690, 697],
};
const MODES = new Set(['claim_continue', 'claim_close', 'recovery_continue', 'recovery_close', 'any_payout_recipient']);
/** The program lies after the magic and the version. */
const PROGRAM = 10, STEP = 32;

function bytesOf({ op, args }: Rule): string {
  if (MODES.has(op)) return 'byte 698';
  const first = PROGRAM + STEP * Number(args[0]);
  const [from, to] = BYTES[op] ?? [first, first + STEP - 1];
  return `bytes ${from} to ${to}`;
}

export function contractView(answer: Answer, around: Around): ContractView {
  if (!answer) {
    return {
      said: 'The file says\nwhen this lock opens.', found: 'Your device is making\nits address out of the terms.',
      big: { number: '', label: 'Not known yet' },
      facts: ['Inside', 'Opens', 'Belongs to', 'Can anyone else take it?', 'Address'].map((name) => ({ name, text: '', ink: 'later' })),
    };
  }
  if (!answer.ok) return { said: 'This contract\nis not checked.', saidInk: 'grey', found: FAILED[answer.code] };
  const result = answer.value;
  if (result.kind !== 'contract' && result.kind !== 'voting_recovery') {
    return { said: 'This file is not\na contract.', saidInk: 'grey', found: 'Your device found\nno terms in it.' };
  }
  const { status, reason, facts } = result.verdict;
  if (facts) return termsView(result.verdict, result.coins, facts, around);
  return {
    said: 'The file says\nit holds a contract.', note: reason ? REASON_TEXT[reason] : '',
    found: status === 'rejected' ? 'Your device found\nno such terms in it.' : 'Your device cannot\nread its terms.',
  };
}

function termsView(verdict: Verdict<unknown>, coins: AddressResult | null, read: ContractFacts | VotingFacts, { tip, known, now }: Around): ContractView {
  const [facts, vote] = 'contract' in read ? [read.contract, read] : [read, null];
  // The device makes the address out of the terms. All they lack then is a block, and coins proven at that address bring one.
  const answer = coins?.coins, seen = provenBlock(answer);
  const late = seen && known && seen.height < known.height ? known.height - seen.height : 0n;
  const proven = seen !== null && !late, ink = proven ? 'proven' : 'server';
  const behind = late && `Your device knows a later block.\nThe server is ${formatMany(late, 'block')} behind.`;
  const plain = wordsOf(facts), inside = insideOf(answer, now, ink);

  const row = (id: string, name: string, text: string, source: string): SheetRow =>
    ({ id, still: true, name, nameInk: 'grey', ink, cells: [{ text, span: 3 }, { text: source, ink: 'grey' }] });
  const insideRow = row('inside', 'What is inside?', inside.text, inside.source);

  const shared = {
    note: [
      seen && checkedFrom(coins?.trust ?? null).replace('\n', ' '),
      answer?.reason && answer.reason !== 'no_coins_named' && REASON_TEXT[answer.reason],
      ...(answer?.notChecked ?? []).map((caveat) => CAVEAT_TEXT[caveat]),
      seen && now - seen.time > OLD_BLOCK_SECONDS && OLD_BLOCK_TEXT,
    ].filter(Boolean).join(' '),
    proof: proofOf(verdict, coins, facts.address, ink),
  };
  const told = (rows: SheetRow[], back?: Step[]) => ({
    address: facts.address, ink, rows, back,
    rules: facts.rules.map((rule, i) => row(`rule-${i}`, rule.op, rule.args.join(', ') || 'allowed', bytesOf(rule))),
  } as const);
  if (!plain) {
    return {
      ...shared, said: 'Origo does not know\nthis contract.', saidInk: 'grey', found: behind || 'Your device read the rules.\nThey stand below as they are.',
      facts: [inside.fact], read: told([insideRow]),
    };
  }

  const { opens, subject, early, fee } = plain, block = formatCount(opens);
  // Only a proven block gives a date. Without one the server says how far the chain is, and the sentence says so.
  const last = newest(seen, known, provenBlock(tip?.block));
  const height = last?.height ?? coins?.serverTip ?? tip?.serverTip;
  const left = height === undefined ? null : opens > height ? opens - height : 0n;
  const when = last && left ? `about ${momentOf(estimateTime(opens, last), now)}` : '';
  const day = height === undefined || left === null ? 'No block is checked yet, so there is no date.'
    : !last ? `The last block is ${formatCount(height)}, says the server.`
    : left ? `At a block every 30 seconds that is ${when}, in ${formatSpan(left)}.`
    : `Block ${formatCount(height)} is already there.`;
  const place = (op: string) => bytesOf({ op, args: [] });
  return {
    ...shared,
    said: left === null ? 'The file says\nwhen this lock opens.'
      : left ? `${subject} opens${last ? '\nin this many blocks.' : ' in this many\nblocks, says the server.'}`
      : `${subject} is open${!last ? ',\nsays the server.' : proven ? '.\nThe NOID can go home.' : `\nsince block ${block}.`}`,
    found: behind || `Your device read the terms.\n${proven ? 'Nobody can change them.' : inside.missing}`,
    big: left === null ? { number: '', label: 'Not known yet' } : { number: formatCount(left), label: formatMany(left, 'block'), proven, keep: proven },
    facts: [
      inside.fact,
      { name: 'Opens', text: when || `at block ${block}`, ink },
      { name: vote ? 'Comes back to' : plain.alone ? 'Belongs to' : 'Who gets it then?', text: shortAddress(plain.to), ink },
      { name: 'Can anyone else take it?', text: early.who && left !== 0n ? `Yes, ${early.who}` : 'No', ink },
    ],
    read: told([
      insideRow,
      row('opens', 'When does it open?', `At block ${block}. ${day}`, place('deadline')),
      row('gets', 'Who gets it then?', `The ${plain.owner}, ${shortAddress(plain.to)}, and nobody else.`, place('recovery_recipient')),
      row('else', 'Can anyone else take it?', early.text, 'all 699 bytes'),
      row('fee', 'Is there a fee?', fee ? `At most ${formatNoid(fee)} for each call. It is paid out of what is inside.` : 'No. The terms allow none.', place('max_fee')),
      row('change', 'Can the terms change?', plain.counts
        ? 'The rules cannot. Every payment moves the counters, so what is left goes on to a new address.'
        : 'No. The address is made of them, so other terms would be another address.', 'the address'),
      ...(vote ? [row('vote', 'Is it a vote?', 'The chain cannot tell. Your device read only the lock in this file. A name in the file proves nothing, so it is not shown.', '')] : []),
    ], vote ? wayBack(vote, day) : undefined),
  };
}

/**
 * How the official desktop wallet gives the money back. Its words are those of the menu of version 2.1.1. Nobody has tried a
 * real file of a vote in it, so the third step also says what to do when the wallet does not take the file.
 */
function wayBack({ contract, unlockHeight, returnAddress }: VotingFacts, day: string): Step[] {
  const block = formatCount(unlockHeight), to = shortAddress(returnAddress);
  return [
    { id: 'keep', name: 'Keep the file', text: 'It holds the terms. Without them nobody finds the contract again, not even with the key. There may be a secret in it, so Origo keeps no copy.' },
    { id: 'wait', name: `Wait for block ${block}`, text: day, copy: ['Copy the block', String(unlockHeight)] },
    {
      id: 'open', name: 'Open the desktop wallet', copy: ['Copy the contract', contract.address],
      text: `The official one, on the computer that has the key of ${to}. Choose Contracts, then Open file, give it this file and add it to My contracts. If it finds no contract rules there, ask whoever gave you the file for one made with Share contract.`,
    },
    {
      id: 'return', name: 'Press Withdraw / Return', copy: ['Copy the return address', returnAddress],
      text: `It is in My contracts, under Actions. Then come Review withdrawal and Confirm. What is inside goes to ${to}, less the fee. No website takes part in it.`,
    },
  ];
}

const yearOf = (seconds: bigint) => new Date(Number(seconds) * 1000).getFullYear();
/** A day without its year reads as one of this year, so any other year is said. */
const momentOf = (time: bigint, now: bigint) =>
  (yearOf(time) === yearOf(now) ? formatMoment(time) : formatMoment(time).replace(formatDay(time), formatDay(time, true)));

/** The block a proof has tied the verdict to. */
export const provenBlock = (verdict?: Verdict<unknown> | null) => (verdict?.status === 'verified' ? verdict.block : null);
export const newest = (...blocks: (BlockRef | null)[]) => blocks.reduce((a, b) => (a && b ? (a.height > b.height ? a : b) : a ?? b), null);

/** What lies at the address. Coins nobody checked and coins the server did not name are neither zero nor "empty". */
function insideOf(coins: AddressResult['coins'] | undefined, now: bigint, ink: 'proven' | 'server') {
  const say = (text: string, missing: string, fact: Told | { text: null }, source = 'the server') => ({ text, missing, source, fact: { name: 'Inside', ...fact } });
  const unknown = 'The coins are not checked';
  if (!coins) return say(`${unknown}: the server gave no answer your device can use.`, `${unknown}.`, { text: null }, '');
  const { status, reason, block, facts } = coins;
  if (status === 'verified' && facts && block) {
    const sum = formatNoid(facts.total);
    return say(`${sum}, proven at block ${formatCount(block.height)}, ${formatAge(now - block.time)}.`, '', { text: sum, ink }, formatMany(facts.coins.length, 'slot'));
  }
  if (reason === 'no_coins_named') {
    const none = 'The server named no coins';
    return say(`${none} at this address. That does not prove that there are none.`, `${none}.`, { text: 'no coins, says the server', ink });
  }
  return status === 'rejected'
    ? say('The answer of the server did not pass the check of your device.', 'The coins did not pass its check.', { text: 'did not pass the check', ink: 'device' })
    : say('Your device could not check the answer of the server.', `${unknown}.`, { text: null });
}

// ---------------------------------------------------------------- the templates

interface PlainWords {
  /** The first block at which one key can take everything. */
  opens: bigint;
  subject: string;
  /** Only one person is named in the terms. */
  alone: boolean;
  /** Who gets everything from that block on. */
  owner: string;
  to: string;
  /** Who can take something before it. `who` is empty when it is nobody else. */
  early: { who: string; text: string };
  fee: bigint;
  /** A call changes the counters, and with them the address. */
  counts: boolean;
}

/** The rules in words. `null`: a contract without a known template is not explained. */
function wordsOf({ template, rules }: ContractFacts): PlainWords | null {
  const word = (op: string) => rules.find((rule) => rule.op === op)?.args[0] ?? '';
  const count = (op: string) => BigInt(word(op));
  const allows = (op: string) => rules.some((rule) => rule.op === op);
  /** The number a step of the program carries. */
  const inStep = (step: number) => BigInt(rules.find((rule) => !(rule.op in BYTES) && rule.args[0] === String(step))?.args[5] ?? 0);

  const opens = count('deadline'), fee = count('max_fee'), to = word('recovery_recipient');
  const key = word('claim_authority'), alone = key === word('recovery_authority');
  const until = `before block ${formatCount(opens)}`;
  const most = formatNoid(count('max_payout')), least = count('min_retained');
  const every = (blocks: bigint) => `${formatMany(blocks, 'block')} (about ${formatSpan(blocks)})`;
  const whom = allows('any_payout_recipient') ? 'to anyone' : `only to ${shortAddress(word('claim_recipient'))}`;
  const keeps = least ? ` At least ${formatNoid(least)} stays inside each time.` : '';
  // The counter of a schedule is the block of its next payment.
  const due = count('state1'), none = due >= opens;
  const next = none ? `but nothing more is due ${until}` : `next from block ${formatCount(due)}`;

  const say = (subject: string, owner: string, other: string, can: string, more: Partial<PlainWords> & { nothing?: boolean } = {}): PlainWords => ({
    opens, subject, alone, owner, to, fee, counts: false,
    early: alone
      ? { who: '', text: `No. But ${until} the same key can ${can}` }
      : { who: more.nothing ? '' : other, text: `Only ${until}: ${other}, ${shortAddress(key)}, can ${can}` },
    ...more,
  });

  switch (template) {
    case 'timelocked_vault':
      return { ...say('This lock', 'owner', '', ''), early: { who: '', text: 'No. The terms know one way out. There is no second key.' } };
    case 'refundable_payment':
      return say('The way back', 'payer', 'the payee', 'take all of it.');
    case 'allowance_wallet':
      return say('What is left', 'recovery key', 'the spending key', `pay up to ${most} at a time, as often as it wants, ${whom}.${keeps}`);
    case 'period_budget':
      return say('What is left', 'recovery key', 'the spending key',
        `pay up to ${most} at a time, ${whom}, and no more than ${formatNoid(inStep(3))} in one window of ${every(inStep(4))}, fees included. The first window starts at block ${formatCount(inStep(0))}. The first payment after a window has ended starts a new one, with the whole sum again.${keeps}`,
        { counts: true });
    case 'recurring_payment':
      return say('What is left', 'payer', 'the payee', `take ${most} once in ${every(inStep(3))}, ${next}.${keeps}`, { counts: true, nothing: none });
    case 'tranche_vesting':
      return say('What is left', 'owner', '', `take ${most} for each ${every(inStep(3))} that pass, ${next}.${keeps}`, { counts: true });
    default:
      return null;
  }
}

// ---------------------------------------------------------------- the proof

function proofOf(terms: Verdict<unknown>, coins: AddressResult | null, address: string, ink: 'proven' | 'server'): SheetProps['proof'] {
  const { block = null, facts = null } = coins?.coins ?? {}, trust = coins?.trust;
  const sent: SheetLine[] = [
    { name: 'The terms', text: '699 bytes, out of the file', ink },
    ...(facts?.coins ?? []).map((coin): SheetLine => ({ name: `Slot ${formatCount(coin.slotIndex)}`, text: `${formatNoid(coin.value)}, with its path`, ink })),
    ...(block ? [{ name: 'Block', text: `${formatCount(block.height)}, ${formatTime(block.time)}`, ink }] : []),
    ...(trust?.kind === 'checkpoint'
      ? [{ name: 'Checkpoint', text: `block ${formatCount(trust.height)}, signed by ${trust.publisher}, published ${formatTime(trust.publishedAt)}`, ink: 'server' as const }]
      : []),
  ];
  const checks = ({ status, checked }: Verdict<unknown>) => checked.map((check): SheetLine => ({
    name: CHECK_TEXT[check], ink: ink === 'proven' ? ink : 'device',
    // The checks of a failed answer are listed too, and nobody says there which of them it passed.
    text: check === 'contract_address' ? `made here out of the terms: ${shortAddress(address)}` : status === 'verified' || status === 'well_formed' ? 'holds' : 'looked at',
  }));
  // Proven coins bring the block that the terms lack by themselves.
  const open = [...(coins?.coins.status === 'verified' ? [] : terms.notChecked), ...(coins?.coins.notChecked ?? [])];
  return {
    source: facts ? 'The file and the server say' : 'The file says', sent,
    checked: [...checks(terms), ...(coins ? checks(coins.coins) : []), ...open.map((caveat): SheetLine => ({ name: 'Not proven', text: CAVEAT_TEXT[caveat], ink: 'grey' }))],
  };
}
