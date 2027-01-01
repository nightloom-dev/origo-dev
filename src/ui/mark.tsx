// The logo tells how far the check is. Two inks: the server has spoken, this device is not done.
// Then the last letter moves onto the first one, and they are one black letter. The number of the block stands beside it.
import { useLayoutEffect, useRef, useState } from 'react';
import { formatCount } from './format';
import { G, I, LAST, O, R } from './letters';
import { MERGE, mix, play, stop } from './motion';

const JOIN_MS = 420;
/** Where the letters between the first one and the last one begin. */
const WORD = 640;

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
