// The logo tells how far the check is. Two inks: the server has spoken, this device is not done.
// Then the last letter moves onto the first one, and they are one black letter. The number of the block stands beside it.
import { useLayoutEffect, useRef, useState } from 'react';
import { formatCount } from './format';
import { MERGE, mix, play, stop } from './motion';

const JOIN_MS = 420;
/** Where the last letter stands, and where the letters between it and the first one begin. */
const LAST = 2066.8;
const WORD = 640;

const O =
  'M0 300V413A300 300 0 0 0 300 713A300 300 0 0 0 600 413V300A300 300 0 0 0 300 0A300 300 0 0 0 0 300ZM384 270V443A84 84 0 0 1 300 527A84 84 0 0 1 216 443V270A84 84 0 0 1 300 186A84 84 0 0 1 384 270Z';
const R = 'M0 0V713H216V270A84 84 0 0 1 300 186H408V20.13A286.46 286.46 0 0 0 387.09 12.92A300 300 0 0 0 300 0H0Z';
const I =
  'M71.66 -293.91A118.8 118.8 0 0 0 28.22 -92.78A118.8 118.8 0 0 0 224.12 -155.72A118.8 118.8 0 0 0 71.66 -293.91ZM0 0V713H216V0H0Z';
const G =
  'M384 700.99V970A84 84 0 0 1 300 1054A84 84 0 0 1 216 970V883.5H0V940A300 300 0 0 0 300 1240A300 300 0 0 0 600 940V300A300 300 0 0 0 300 0A300 300 0 0 0 0 300V413A300 300 0 0 0 384 700.99ZM216 443V270A84 84 0 0 1 300 186A84 84 0 0 1 384 270V443A84 84 0 0 1 300 527A84 84 0 0 1 216 443Z';

interface MarkProps {
  /** The newest block a server has named. */
  said: bigint | null;
  /** The newest block this device has checked. The letters join when it comes, and part when it is `null` again. */
  proven: bigint | null;
}

export function Mark({ said, proven }: MarkProps) {
  const last = useRef<SVGPathElement>(null);
  const word = useRef<SVGRectElement>(null);
  const whole = proven !== null;
  const drawn = useRef(whole);
  const [joined, setJoined] = useState(whole);

  // React writes the first frame only: both values are constant in the markup, so it never touches them again.
  useLayoutEffect(() => {
    const el = last.current;
    if (!el) return;
    const draw = (t: number) => {
      const x = mix(LAST, 0, MERGE(t));
      el.setAttribute('transform', `translate(${x.toFixed(1)} 0)`);
      word.current?.setAttribute('width', Math.max(0, x - WORD).toFixed(1));
    };
    const ms = drawn.current === whole ? 0 : JOIN_MS;
    drawn.current = whole;
    if (whole) void play(el, ms, draw).then((done) => done && setJoined(true));
    else {
      draw(0);
      setJoined(false);
    }
    return () => stop(el);
  }, [whole]);

  return (
    <a
      className={joined ? 'mark joined' : 'mark'}
      href="#check"
      aria-label={whole ? `Origo. Block ${formatCount(proven)} is checked on this device` : 'Origo. Your device is checking the chain'}
    >
      <svg viewBox="0 -299.6 2666.8 1539.6" aria-hidden="true">
        <clipPath id="word">
          <rect ref={word} x={WORD} y="-400" width={LAST - WORD} height="1800" />
        </clipPath>
        <g clipPath="url(#word)">
          <path transform="translate(658 0)" d={R} />
          <path transform="translate(1124 0)" d={I} />
          <path transform="translate(1408.8 0)" fillRule="evenodd" d={G} />
        </g>
        <path className="olive" fillRule="evenodd" d={O} />
        <path ref={last} className="blue" transform={`translate(${LAST} 0)`} fillRule="evenodd" d={O} />
      </svg>
      {whole && <Height said={said !== null && said > proven ? said : proven} proven={proven} />}
    </a>
  );
}

/** The part of the height that is not checked yet is olive. */
function Height({ said, proven }: { said: bigint; proven: bigint }) {
  const text = formatCount(said);
  const sure = formatCount(proven);
  let same = 0;
  while (same < text.length && text[same] === sure[same]) same++;
  return (
    <span className="tip">
      {text.slice(0, same)}
      <span data-ink="server">{text.slice(same)}</span>
    </span>
  );
}
