// For people who write programs: the line that brings our package into one, and what stands behind it.
import { Fragment, useEffect, useState } from 'react';
import type { Trust } from '../../contracts';
import { Action, CopyAction, formatCount, formatSize, formatTime, formatTook, REASON_TEXT, Sheet, type ScreenProps, type SheetFact, type SheetRow } from '../../ui';
import { calm } from '../../ui/motion';
import { commit } from '../../../vendor/upstream.json';
import './developers.css';
import { FORGERIES } from './forgeries';

const PACKAGE = 'origo-sdk';
const LINE = `import { JsonRpcTransport } from '${PACKAGE}'`;
const EXAMPLE = `import { loadCore } from '${PACKAGE}';
const core = await loadCore();
const { status, reason } = core.decodeContract(file);`;
const MAKE = 'npm ci && node src/modules/sdk/build.mjs';
const INSTALL = `npm install ./${PACKAGE}-0.1.0.tgz`;
const COMPARE = 'npm run wasm && sha256sum src/core/origo_core.wasm';
const SOURCE = 'https://github.com/nightloom-dev/origo';

const PARTS = { packages: 'Packages', build: 'Build', forgeries: 'Forgeries', trust: 'Trust' };
type Part = keyof typeof PARTS;

/** The size and the hash of the very file this page checks with. */
async function measure() {
  const response = await fetch(new URL('../../core/origo_core.wasm', import.meta.url));
  if (!response.ok) throw new Error(`the checker did not load: HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return { size: formatSize(bytes.byteLength), hash: [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('') };
}

export function DevelopersScreen({ tip }: ScreenProps) {
  /** `null`: the file did not load, or this browser does not count hashes. */
  const [checker, setChecker] = useState<Awaited<ReturnType<typeof measure>> | null>();
  useEffect(() => {
    let here = true;
    void measure().catch(() => null).then((found) => here && setChecker(found));
    return () => { here = false; };
  }, []);

  const facts: SheetFact[] = [
    { name: 'Works with', text: '@parano1d/sdk 0.1.1', ink: 'grey' },
    { name: 'The checker weighs', ...(checker === null ? { text: null } : { text: checker?.size ?? '', ink: 'device' }) },
    { name: 'Licence', text: 'Apache-2.0', ink: 'grey' },
    { name: 'Keys it asks for', text: 'none', ink: 'grey' },
  ];
  // Only what this device has measured. Last, so nothing moves when it comes.
  if (tip) facts.push({ name: 'The last block took', text: formatTook(tip.cost.milliseconds), ink: 'device' });

  const hash = checker === null ? 'This browser could not read the file.' : checker?.hash;
  return (
    <Sheet
      said={'One word keeps every whole\nnumber of a node exact.'} saidInk="device"
      found={'The same calls. What a number\ncannot hold comes as a bigint.'} foundInk="grey"
      note="This line does not check the node. The checker is in the same package." noteInk="grey"
      facts={facts} extra={<CodeLine />}
      groups={[
        {
          before: (
            <div className="tools">
              <span className="tools-in">
                <CopyAction id="copy-line" label="Copy the line" text={LINE} />
                <CopyAction id="copy-install" label="Copy the install command" text={INSTALL} />
              </span>
              {Object.entries(PARTS).map(([id, label]) => <Action key={id} id={`to-${id}`} label={label} run={() => show(id as Part)} />)}
            </div>
          ),
        },
        {
          before: <Title part="packages" text="One package" />, name: 'One package',
          rows: [
            line('make', 'Make the file', `It is not in the npm registry. Run this in our source: ${MAKE}. The file comes in target/sdk.`, 'Copy the command', MAKE),
            line('command', PACKAGE, `Put the file next to your package.json and run ${INSTALL}.`, 'Copy the command', INSTALL),
            line('transport', 'JsonRpcTransport', 'It takes the place of the class in @parano1d/sdk. It reads 9007199254740993 as 9007199254740993n, and JSON.parse as 9007199254740992.', 'Copy the line', LINE),
            line('example', 'loadCore', 'It starts the checker. A file of a contract alone gives the status well_formed and the reason no_verified_block.', 'Copy the example', EXAMPLE),
          ],
        },
        {
          before: <Title part="build" text="Build it yourself" />, name: 'Build it yourself',
          rows: [
            line('source', 'Origo source', SOURCE, 'Copy', SOURCE),
            line('commit', 'Parano1d source', commit, 'Copy', commit),
            line('wasm', 'SHA-256 of the checker', hash ?? '', 'Copy', checker?.hash),
            line('how', 'How', `Run this in our source: ${COMPARE}. On another machine the number can differ for now: the file names the folder of its Rust libraries.`, 'Copy the command', COMPARE),
          ],
        },
        {
          before: <Title part="forgeries" text={`${FORGERIES.length} forgeries, none gets through`} />, name: 'Forgeries',
          head: ['What was forged', '', 'What the checker says', '', ''],
          rows: FORGERIES.map(([what, reason], i) => (
            { id: `f${i}`, name: what, wide: 2, ink: 'proven', still: true, cells: [{ text: REASON_TEXT[reason], ink: 'grey', span: 3 }] }
          )),
        },
        {
          before: <Title part="trust" text="What is checked, and what you still trust" />,
          after: <div className="trust"><List title="Your device checks" ink="proven" lines={checked(tip?.trust)} /><List title="You still trust" ink="server" lines={trusted(tip?.trust)} /></div>,
        },
      ]}
    />
  );
}

/** The word is written into the line: it is all that changes in a program. */
function CodeLine() {
  const [typed, type] = useState(() => (calm() ? PACKAGE.length : 0));
  useEffect(() => {
    if (typed === PACKAGE.length) return;
    const timer = setTimeout(() => type(typed + 1), typed ? 26 : 420);
    return () => clearTimeout(timer);
  }, [typed]);
  const [before, after] = LINE.split(PACKAGE);
  return <p className="code">{before}<b>{PACKAGE.slice(0, typed)}</b>{after}</p>;
}

const Title = ({ part, text }: { part: Part; text: string }) => <h2 id={`part-${part}`} className="part statement" tabIndex={-1}>{text}</h2>;

function show(part: Part) {
  const title = document.getElementById(`part-${part}`);
  title?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' });
  title?.focus({ preventScroll: true }); // the next Tab goes on from there
}

/** A row that is only read, with something to copy at its end. */
function line(id: string, name: string, text: string, label: string, copied?: string): SheetRow {
  const cells: SheetRow['cells'] = [{ text, ink: 'grey', span: 3 }];
  if (copied) cells.push({ text: <CopyAction id={`copy-${id}`} label={label} aria-label={`${label}: ${name}`} text={copied} /> });
  return { id, name, ink: 'proven', still: true, cells };
}

type Lines = readonly (readonly [name: string, text: string])[];

const List = ({ title, ink, lines }: { title: string; ink: 'proven' | 'server'; lines: Lines }) => (
  <div>
    <h3 data-ink={ink}>{title}</h3>
    <dl>{lines.map(([name, text]) => <Fragment key={name}><dt data-ink={ink}>{name}</dt><dd>{text}</dd></Fragment>)}</dl>
  </div>
);

const checked = (trust?: Trust | null): Lines => [
  ['The chain', trust?.kind === 'history_step'
    ? `from block 0 to block ${formatCount(trust.height)} by one proof`
    : 'every header after a signed checkpoint: its link, its work and its time'],
  ['Coins', 'every coin by its path to the state root of a checked block'],
  ['Receipts', 'the amount, the people and the path to the block'],
  ['Contracts', 'by making the address out of the terms'],
];

const trusted = (trust?: Trust | null): Lines => [
  ...(trust?.kind === 'history_step' ? [] : [['The checkpoint', trust
    ? `block ${formatCount(trust.height)}, signed by ${trust.publisher}, published ${formatTime(trust.publishedAt)}. What was before it is not checked`
    : 'the one who signed it. This page has checked no block yet'] as const]),
  ['An answer', 'a server cannot make up a coin, but it can hide one, or a new block. Then ask another one, or your own node'],
  ['Our server', 'it sees your IP address and the addresses you look up'],
  ['The rules', 'they are copied from Parano1d at the commit above'],
  ['This page', 'that you got the code we wrote. Your own build takes that away'],
  ['Your device', 'and its browser'],
  ['Mathematics', 'the hash functions of Parano1d and the signature of the checkpoint'],
];
