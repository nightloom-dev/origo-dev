// The words of the Lie lab. What was found and why comes from the verdict of the core: nothing here knows the end beforehand.
import type { Lie, LieChange, LieResult, Reason, Trust } from '../../contracts';
import {
  OLD_BLOCK_SECONDS, OLD_BLOCK_TEXT, REASON_TEXT, formatAmount, formatCount, formatMany, formatNoid, formatTook, sourced,
  type SheetLine, type SheetProps,
} from '../../ui';

const MICRO = 1_000_000n;
/** From this many digits on the first one is narrower than the free column under it, so it can fall all the way. */
const NARROW_DIGITS = 7;

/** What is spoiled, in the order of the screen. `needs`: what the reader has to give for it. */
export const LIES = {
  'inflated-balance': { label: 'Inflated balance', needs: 'address', note: 'An ordinary client shows the whole number as confirmed.' },
  'forged-receipt': { label: 'Forged receipt', needs: 'receipt', note: 'An ordinary client says the payment is confirmed.' },
  'changed-terms': { label: 'Changed terms', needs: 'contract', note: 'An ordinary client shows the wrong date and never asks why.' },
  'weaker-chain': { label: 'Weaker chain', needs: null, note: 'An ordinary client takes the block as the server shows it.' },
} as const;
export type LieId = keyof typeof LIES;
export type Need = NonNullable<(typeof LIES)[LieId]['needs']>;
export const LIE_IDS = Object.keys(LIES) as LieId[];

export type View = Pick<SheetProps, 'said' | 'saidInk' | 'found' | 'foundInk' | 'note' | 'noteInk' | 'big' | 'stale' | 'proof'>;

// The same reasons as elsewhere, in the words of what was spoiled here.
const WHY: Partial<Record<Reason, string>> = {
  state_root: 'These amounts do not lead to the state root of the block.',
  proof_of_work: 'There is no work behind this block.',
  owner_mismatch: 'Other terms give another address, and the coins do not belong to it.',
  summary_mismatch: 'The amount does not match the payment inside the receipt.',
};
const whyOf = (reason: Reason | null) => (reason ? WHY[reason] ?? REASON_TEXT[reason] : '');

const nothing = (label: string): View['big'] => ({ number: '', label });

// ---------------------------------------------------------------- before there is a lie

const GIVE: Record<Need, string> = {
  address: 'Give an address below,\nand your device will check the lie.',
  receipt: 'Give a receipt below,\nand your device will check the lie.',
  contract: 'Give a contract below,\nand your device will check the lie.',
};

export const asking = (need: Need): View => ({
  said: 'A lie needs something real\nto change.', saidInk: 'grey', found: GIVE[need], big: nothing('Nothing to change yet'),
});

export const COMPUTING: View = {
  said: 'The server is asked\nfor the real data.', saidInk: 'grey',
  found: 'Your device checks it first,\nthen the lie.',
  big: nothing('Not known yet'),
};

/** Nobody has lied here: nothing was checked at all. */
export const failed = (why: string, next = 'Nothing was checked.\nPlay it again to retry.'): View => ({
  said: why, saidInk: 'grey', found: next, big: nothing('Nothing was checked'),
});

const REAL: Record<Lie['kind'], [what: string, wrongFile: string]> = {
  inflated_balance: ['The real answer about this address', ''],
  forged_receipt: ['The real receipt', 'This is not a receipt\nof a payment.'],
  changed_terms: ['The real contract', 'This is not a contract.'],
  weaker_chain: ['The real chain', ''],
};

/** Why there is nothing to compare a lie with. A lie is played only against data that is verified. */
function notPlayed(kind: Lie['kind'], { honest: { status, reason, checked }, trust }: LieResult, recorded: boolean): View {
  const [what, wrongFile] = REAL[kind];
  const big = nothing('Nothing to compare with');
  if (wrongFile && status === 'unverified' && reason === 'not_supported_here' && checked.length === 0) {
    return { said: wrongFile, saidInk: 'grey', found: 'There is nothing to compare\na lie with.', big };
  }
  if (reason === 'no_coins_named') {
    return { said: sourced('The server named no coins\nat this address.', recorded), found: 'There is nothing to compare\na lie with.', big };
  }
  const refused = status === 'rejected';
  return {
    said: `${what}\n${refused ? 'did not pass the check.' : 'could not be confirmed.'}`,
    found: 'There is nothing to compare\na lie with.',
    note: whyOf(reason), noteInk: 'device', big,
    proof: trust ? { sent: [], checked: [trustLine(trust)] } : undefined,
  };
}

// ---------------------------------------------------------------- the lie

interface Around {
  /** The reader has named the number. */
  own: boolean;
  note: string;
  /** The moment has come to say what the device found. */
  told: boolean;
  /** The newest block that was known before the server was asked. */
  known: bigint;
  /** `null` in recorded data: there is no age to speak of. */
  now: bigint | null;
  /** The address the lie is about. */
  address: string;
}

export function viewOf(kind: Lie['kind'], result: LieResult, around: Around): View {
  const { honest, played } = result;
  if (!played) return notPlayed(kind, result, around.now === null);
  const { change, verdict } = played;
  const { own, told, known, now } = around;
  const { block } = honest;
  // A receipt and the entry of a checkpoint have old blocks of their own. Only coins are looked up at the newest one.
  const fresh = change.what === 'balance' || change.what === 'terms';
  const late = fresh && block && block.height < known ? known - block.height : 0n;
  const old = fresh && now !== null && block !== null && now - block.time > OLD_BLOCK_SECONDS;
  const stale = late > 0n;
  const proof = proofOf(result, played, around, stale);
  const aside = [late && `The server is ${formatMany(late, 'block')} behind.`, old && OLD_BLOCK_TEXT];
  const words = wordsOf(change, own);

  if (change.what === 'balance' && change.said === change.real) {
    const proven = told && verdict.status === 'verified';
    return {
      said: words.said,
      found: !told ? CHECKING : !proven ? 'Your device could not\nconfirm it.' : stale ? 'That was the truth\nat an older block.' : 'That is the truth.\nYour device says so too.',
      note: told ? [!proven && whyOf(verdict.reason), ...aside].filter(Boolean).join(' ') : '',
      big: { number: words.number, label: formatNoid(change.said), proven, share: 0 }, stale, proof,
    };
  }
  const caught = verdict.status === 'rejected';
  if (!caught) {
    return {
      said: words.said, found: verdict.status === 'verified' ? 'Your device let it through.\nThat is a fault of Origo.' : 'Your device could not\ntell that it is false.',
      note: whyOf(verdict.reason), noteInk: 'device', big: { number: words.number }, stale, proof,
    };
  }
  return {
    said: words.said, saidInk: 'server',
    found: !told ? CHECKING : verdict.reason === words.expected ? words.found : 'Your device found it false.',
    foundInk: !told ? 'device' : stale ? 'server' : 'proven',
    // It keeps its place before it is shown, so nothing moves when the digit falls.
    note: [whyOf(verdict.reason), around.note, ...aside].filter(Boolean).join(' '),
    noteInk: told ? undefined : 'later',
    big: { number: words.number, truth: words.truth, free: innerWidth >= 960 && words.number.replace(/\D/g, '').length >= NARROW_DIGITS },
    stale, proof,
  };
}

const CHECKING = 'Your device\nis checking it.';
const whole = (micro: bigint) => formatCount(micro / MICRO);

/** `expected` is the reason that the sentence `found` stands for. Another one gets a sentence that claims less. */
function wordsOf(change: LieChange, own: boolean): { said: string; found: string; expected: Reason; number: string; truth: string } {
  switch (change.what) {
    case 'balance': {
      const number = whole(change.said), real = whole(change.real);
      return {
        said: `${own ? 'You say' : 'The server says'} this address\nholds ${formatNoid(change.said)}.`,
        found: `Your device could verify\nonly ${formatAmount(change.real)}.`, expected: 'state_root',
        // The digits are whole NOID. Two amounts that differ after the point look alike there, and none of them may stay black.
        number, truth: number === real ? '' : real,
      };
    }
    case 'payment':
      return {
        said: `The server says ${formatNoid(change.said)}\nwere paid.`, found: 'Your device found\nno such payment.', expected: 'summary_mismatch',
        number: whole(change.said), truth: '',
      };
    case 'terms':
      return {
        said: `The server says this contract\nruns to block ${formatCount(change.said.deadline)}.`,
        found: `The address of the contract\nsays block ${formatCount(change.real.deadline)}.`, expected: 'owner_mismatch',
        number: formatCount(change.said.deadline), truth: formatCount(change.real.deadline),
      };
    case 'state_root':
      return {
        said: `The server shows block ${formatCount(change.height)}\nwith another state.`, found: 'Your device found\nno work behind this block.', expected: 'proof_of_work',
        number: formatCount(change.height), truth: '',
      };
  }
}

// ---------------------------------------------------------------- the proof

/** A checkpoint is the word of whoever signed it. */
const trustLine = (trust: Trust): SheetLine =>
  trust.kind === 'history_step'
    ? { name: 'Chain', text: 'From block 0. No server was trusted.', ink: 'device' }
    : { name: 'Checkpoint', text: `block ${formatCount(trust.height)}, signed by ${trust.publisher}`, ink: 'server' };

function proofOf({ honest, trust }: LieResult, { change, verdict, milliseconds }: NonNullable<LieResult['played']>, { told, address, own }: Around, stale: boolean): View['proof'] {
  if (!told) return undefined;
  const [sent, real] = sidesOf(change);
  const line = (ink: SheetLine['ink']) => ([name, text]: [string, string]): SheetLine => ({ name, text, ink });
  const why = whyOf(verdict.reason);
  return {
    sent: [...(change.what === 'balance' ? [{ name: 'Address', text: address, ink: 'server' as const }] : []), ...sent.map(line('server'))],
    checked: [
      ...real.map(line(stale ? 'server' : 'proven')),
      ...(why ? [{ name: 'Why it fell', text: why, ink: 'device' as const }] : []),
      { name: 'Time', text: formatTook(milliseconds), ink: 'device' },
      ...(honest.block ? [{ name: 'Compared at', text: `block ${formatCount(honest.block.height)}`, ink: 'device' as const }] : []),
      ...(trust ? [trustLine(trust)] : []),
    ],
    after: own ? 'Your number was put into the real answer on this device.' : 'The server did not really say this. The real data was changed on this device and checked once more.',
  };
}

type Pairs = [string, string][];
function sidesOf(change: LieChange): [sent: Pairs, real: Pairs] {
  switch (change.what) {
    case 'balance':
      return [[['The answer', formatNoid(change.said)]], [['The answer', formatNoid(change.real)]]];
    case 'payment':
      return [[['The answer', `${formatNoid(change.said)}, paid`]], [['The receipt', formatNoid(change.real)]]];
    case 'terms': {
      const terms = ({ deadline, address }: typeof change.real): Pairs => [['Deadline', `block ${formatCount(deadline)}`], ['Its address', address]];
      return [terms(change.said), terms(change.real)];
    }
    case 'state_root':
      return [[['State root', change.said]], [['State root', change.real]]];
  }
}
