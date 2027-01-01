// Who is @somebody? Several services keep names, and nothing makes them agree.
//
// There is no source of names yet, so nothing leads here: the data comes only from outside, and the word is in `HIDDEN`.
import { useEffect } from 'react';
import type { Outcome } from '../../contracts';
import { Sheet, formatNoid, shares, shortAddress, shorten, type SheetProps } from '../../ui';
import { FAILURE_TEXT } from './failure';
import { countWord, exactly, inkIf, isBlack, isFalse, isProven, isStale, trouble, wholeNoid, type Held, type Seen } from './seen';

/** What one service answers. Only the balance can be proven, never the name. */
export interface NameAnswer extends Held {
  service: string;
}

interface NameScreenProps {
  /** Without the "@". */
  name: string;
  /** One answer of every service that knows the name. `null`: they are still asked. */
  answers: Outcome<readonly NameAnswer[]> | null;
  seen: Seen;
}

const TALL = .3;
/** Between two numbers, as a share of the width. */
const GAP = .06;
const MOST_FACTS = 5;

export function NameScreen({ name, answers, seen }: NameScreenProps) {
  const list = answers?.ok ? answers.value : [];
  const owners = new Set(list.map(({ address }) => address)).size;
  const agreed = list.length > 1 && owners === 1 ? list[0]?.address : undefined;
  useEffect(() => {
    // Replaced and not added: the way back must not end here again.
    if (agreed) window.location.replace(`#address-${agreed}`);
  }, [agreed]);
  if (agreed) return null;

  const at = `@${name}`;
  return (
    <>
      <h1 className="sr">{at}</h1>
      <Sheet tall={TALL} {...view(at, answers, seen)} />
    </>
  );
}

function view(at: string, answers: NameScreenProps['answers'], seen: Seen): SheetProps {
  if (!answers) return { said: `The services are asked\nwho ${at} is.`, saidInk: 'grey', found: 'Your device can prove a balance,\nbut never a name.' };
  if (!answers.ok) return { said: FAILURE_TEXT[answers.code], saidInk: 'grey', found: 'Ask for the address itself.\nIt needs no service.' };
  return { stale: isStale(seen), ...sentences(at, answers.value), ...balances(at, answers.value, seen) };
}

function sentences(at: string, list: readonly NameAnswer[]): Pick<SheetProps, 'said' | 'saidInk' | 'found' | 'foundInk'> {
  const inks = { saidInk: 'server', foundInk: 'device' } as const;
  if (list.length > 1) return { said: `${countWord(list.length)} services disagree\nabout who ${at} is.`, found: `Your device cannot settle it.\nAsk ${at} for the address.`, ...inks };
  if (list.length === 1) return { said: `Only one service knows\nthe name ${at}.`, found: 'Your device can prove the balance,\nbut never a name.', ...inks };
  return { said: `No service knows\nthe name ${at}.`, found: 'Ask for the address itself.\nIt needs no service.', ...inks };
}

function balances(at: string, list: readonly NameAnswer[], seen: Seen): Omit<SheetProps, 'said' | 'found'> {
  const [first] = list;
  // How many services know the name: counted here, not said by a server.
  if (!first) return { big: { number: '0', mine: true } };
  const many = list.length > 1;
  const checks = list.map(({ check }) => check), lie = list.find(({ check }) => isFalse(check));
  const label = list.map(({ holds }) => formatNoid(holds)).join(' or ');
  const words = { label, proven: isBlack(seen, checks), share: checks.filter(isProven).length / list.length };
  const part = (1 - GAP * (list.length - 1)) / list.length;
  return {
    big: lie ? { number: '', label: 'The amount is not known' }
      : many ? { number: shares(list.map(({ holds }) => ({ text: wholeNoid(holds), share: 1 })), GAP), ...words }
      : { number: wholeNoid(first.holds), ...words },
    note: lie ? `${lie.service} names an address with a false proof.` : trouble(seen, checks)?.replace('\n', ' ') ?? (many ? '' : exactly(first.holds)),
    noteInk: lie ? 'proven' : undefined,
    widths: many && list.length <= MOST_FACTS ? list.map((_, i) => part + (i < list.length - 1 ? GAP : 0)) : undefined,
    facts: list.slice(0, MOST_FACTS).map(({ service, address }) => ({
      name: `${service} says ${at} is`,
      text: (
        <a className="act" href={`#address-${address}`}>
          <span className="wide">{shorten(address, 12, 8)}</span>
          <span className="thin">{shortAddress(address)}</span>
        </a>
      ),
    })),
    groups: [{
      before: <div className="tools"><h2>{many ? `The same name, ${countWord(new Set(list.map(({ address }) => address)).size).toLowerCase()} different owners` : 'The owner'}</h2></div>,
      name: 'Owners',
      rows: list.map(({ service, address, holds, check }) => ({
        id: service, name: service, href: `#address-${address}`,
        number: isFalse(check) ? '' : wholeNoid(holds),
        ink: inkIf(isBlack(seen, [check])),
        cells: [shortAddress(address), { text: 'Open it before you send anything there.', ink: 'grey', span: 2 }],
      })),
    }],
  };
}
