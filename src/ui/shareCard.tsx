// The card for X with what can be done with it. The picture is drawn on this device and goes nowhere by itself.
import { useLayoutEffect, useRef } from 'react';
import { H, W, paint, type CardWords } from './card';
import { Action } from './controls';
import { curve, play, stop } from './motion';
import { save } from './save';

const CLOSE = curve(.4, 0, .1, 1);
const CLOSE_MS = 900;

function draw(el: HTMLCanvasElement, card: CardWords, ms: number) {
  const ink = el.getContext('2d');
  if (!ink) return;
  ink.setTransform(2, 0, 0, 2, 0, 0);
  void play(el, ms, (t) => paint(ink, card, 1 - CLOSE(t)));
}

/** Goes into `extra` of a `Sheet`. Give it a `key` of its words: another picture is another card. */
export function ShareCard({ card, close }: { card: CardWords; close: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    draw(el, card, CLOSE_MS);
    return () => stop(el);
  }, [card]);

  const keep = async () => {
    const el = canvas.current;
    if (!el) return;
    draw(el, card, 0);                                     // the plates may still be on their way
    const picture = await new Promise<Blob | null>((done) => el.toBlob(done, 'image/png'));
    if (!picture) throw { said: 'The picture was not made' };
    save('origo.png', picture);
  };
  const { left, title, number, right, foot, post } = card;
  return (
    <div className="made">
      <canvas ref={canvas} className="card" width={2 * W} height={2 * H} role="img" aria-label={[left, `${title} ${number}`, right, foot].join('. ').replaceAll('\n', ' ')} />
      <div>
        <h2>Only measured things are on it: the block, the size of the proof, the time and the device.</h2>
        <p><Action id="save-card" label="Save the picture" run={keep} /></p>
        <p><Action label="Write a post on X" href={`https://x.com/intent/post?text=${encodeURIComponent(post)}`} /></p>
        <p><Action id="close-card" label="Put it away" run={close} /></p>
      </div>
    </div>
  );
}
