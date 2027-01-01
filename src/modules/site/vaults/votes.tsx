// What the voting site claims, and what is really locked.
import { SmallNumber, estimateTime, formatCount, formatDay, formatMany, type SheetProps, type SheetRow } from '../../../ui';
import { aside, forged, inkIf, isBlack, isFalse, isProven, isStale, seenAt, sum, timeLine, trouble, type Checked, type Seen } from '../seen';
import { grey, type Part } from './part';
import './claim.css';

export interface VotesData {
  /** The block the vote ends at, as the site says. */
  ends: bigint;
  projects: readonly {
    name: string;
    /** What the site lists: how many locks, and the votes in them. One NOID is one vote. */
    locks: number;
    claimed: bigint;
    /** Verified: every lock of the list was looked up, whether it was there or not. */
    check: Checked;
    /** What of it is really in the chain. `null`: not looked up yet. */
    found: { locks: number; votes: bigint } | null;
  }[];
}
type Project = VotesData['projects'][number];

const ALL = 'votes';
const isDone = ({ check, found }: Project) => isProven(check) && found !== null;
const votesOf = (list: readonly Project[]) => sum(list, ({ found }) => found?.votes ?? 0n);
const count = (list: readonly Project[], of: (one: Project) => number) => list.reduce((all, one) => all + of(one), 0);

/** A number of the site beside what this device has proven. */
const Claim = ({ votes, proven }: { votes: bigint; proven: boolean }) => (
  <span className="claim">
    <SmallNumber number={formatCount(votes)} ink={inkIf(proven)} />
  </span>
);

export function votes({ ends, projects }: VotesData, seen: Seen, now: bigint): Part {
  const view = (id: string): SheetProps => {
    const one = projects.find((_, i) => id === `project-${i}`), list = one ? [one] : projects, checks = list.map(({ check }) => check);
    if (!list.length) return { said: 'The hackathon site\nlists no votes.', saidInk: 'grey', found: 'There is nothing\nto check.' };
    const lie = list.find(({ check }) => isFalse(check));
    if (lie) return forged(`about the votes for ${lie.name}`, lie.check, seen);
    const done = list.filter(isDone), over = done.length === list.length && seen.block !== null, fresh = over && !isStale(seen);
    const claimed = sum(list, (project) => project.claimed), proven = votesOf(done), same = claimed === proven, black = fresh && same;
    const locks = count(list, (project) => project.locks), there = count(done, ({ found }) => found?.locks ?? 0), missing = locks - there;
    const number = formatCount(claimed), label = formatMany(claimed, 'vote'), mine = fresh ? 'proven' : 'device';
    const gap = missing > 0
      ? `${missing === 1 ? 'One lock' : formatMany(missing, 'lock')} of ${formatCount(claimed - proven)} NOID ${missing === 1 ? 'is' : 'are'} not in the chain. ${missing === 1 ? 'It' : 'They'} may still be on ${missing === 1 ? 'its' : 'their'} way.`
      : 'Every lock is there, but together they are another number.';
    const ending = seen.block ? `, ${formatDay(estimateTime(ends, seen.block))}` : '';
    return {
      said: black ? `${one ? one.name : 'All projects'} got\nthis many votes, one per NOID.` : one ? `The site says ${one.name} got\n${label}.` : `The hackathon site counts\n${label}.`,
      found: trouble(seen, checks) ?? (!over ? 'Your device is looking up\nevery single lock.'
        : same ? 'Your device found every lock.\nThe NOID are really there.'
        : proven < claimed ? `Your device could prove\nonly ${formatCount(proven)}.` : `Your device has proven\n${formatCount(proven)} instead.`),
      foundInk: fresh ? 'proven' : 'device',
      note: over && !same ? gap : '',
      big: over && !same ? { number, label, truth: formatCount(proven) } : { number, label, proven: black, share: Number(proven) / (Number(claimed) || 1) },
      stale: isStale(seen),
      facts: [
        { name: 'The site says', text: number, ink: inkIf(black) },
        { name: 'Your device proved', text: done.length ? formatCount(proven) : '', ink: inkIf(isBlack(seen, done.map(({ check }) => check))) },
        { name: 'Locks looked up', text: `${formatCount(count(done, (project) => project.locks))} of ${formatCount(locks)}`, ink: 'device' },
        { name: 'The vote ends', text: `block ${formatCount(ends)}${ending}`, ink: 'server' },
        seenAt(seen, now, fresh),
      ],
      proof: {
        sent: [{ name: 'Votes', text: `${number}, says the site`, ink: inkIf(black) }, { name: 'Locks', text: formatCount(locks), ink: inkIf(black) }],
        checked: [
          { name: 'Address of a lock', text: 'made here out of owner, project and block', ink: mine },
          { name: 'Found in the chain', text: `${formatCount(there)} of ${formatMany(locks, 'lock')}`, ink: mine },
          { name: 'Missing', text: !over ? '' : missing > 0 ? `${formatCount(missing)} of ${formatCount(claimed - proven)} NOID` : 'none', ink: 'device' },
          { name: 'Asked the site', text: 'only for the list', ink: 'device' },
          ...timeLine(seen),
        ],
      },
    };
  };

  const verdict = (one: Project) => {
    if (!isDone(one) || !one.found) return aside(one.check);
    const missing = one.locks - one.found.locks;
    if (missing > 0) return missing === 1 ? 'one lock is missing' : `${formatMany(missing, 'lock')} are missing`;
    return one.found.votes === one.claimed ? 'every lock is there' : 'the sum is another one';
  };
  const row = (one: Project, i: number): SheetRow => {
    const black = isDone(one) && isBlack(seen, [one.check]), same = one.found?.votes === one.claimed;
    return {
      id: `project-${i}`, name: one.name, number: isDone(one) && one.found ? formatCount(one.found.votes) : '', ink: inkIf(black), stays: isDone(one) && !same,
      cells: [formatMany(one.locks, 'lock'), grey(verdict(one)), { text: <Claim votes={one.claimed} proven={black && same} />, ink: inkIf(black && same) }],
    };
  };
  const done = projects.filter(isDone);
  return {
    first: ALL,
    view,
    groups: (tools) => [
      {
        before: tools, name: 'Votes', head: ['Project', 'Locks', 'Checked', ['The site says', 'the site says'], 'Your device proved'],
        rows: projects.length ? [
          {
            id: ALL, name: 'All projects', number: done.length ? formatCount(votesOf(done)) : '', ink: inkIf(isBlack(seen, done.map(({ check }) => check))), stays: true,
            cells: [
              formatMany(count(projects, ({ locks }) => locks), 'lock'), grey(`${formatCount(done.length)} of ${formatMany(projects.length, 'project')}`),
              { text: <Claim votes={sum(projects, ({ claimed }) => claimed)} proven={false} />, ink: 'server' },
            ],
          },
          ...projects.map(row),
        ] : undefined,
      },
      {
        before: <div className="tools"><h2>Did you vote yourself?</h2></div>, name: 'Your vote',
        rows: [{
          id: 'mine', name: 'Open your recovery file', run: () => document.getElementById('any-file')?.click(),
          cells: [grey('This page finds your lock, counts the blocks with you, and says how to get the NOID back if the hackathon site is gone.', 4)],
        }],
      },
    ],
  };
}
