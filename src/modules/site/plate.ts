// The plate of the first check. It comes from the right, one column for every stage that is really finished. On it the
// same page is printed for the second time: white words, and the number black, because there both inks have met. When the
// check is over, the plate leaves.
import { TIP_STAGES } from '../../contracts';
import { LEAVE, STAGE, mix, pause, play, stop } from '../../ui/motion';
import './check.css';

interface Steps {
  /** How much of the poster is left, from 1 to 0. */
  poster: (share: number) => void;
  /** The plate covers the page: what is under it may change. */
  covered: () => void;
}

export interface Plate {
  /** This many stages are finished. */
  reach: (stage: number) => void;
  /** The block is verified: cover the page, then leave it. */
  finish: () => Promise<void>;
  /** Everything is there at once. */
  away: () => void;
  /** The screen is gone, so nobody has to be told. */
  drop: () => void;
}

/** Lays the plate over the page. A wheel or a key takes it away. */
export function crossPage({ poster, covered }: Steps): Plate {
  const W = document.documentElement.clientWidth;
  const plate = document.createElement('div');
  plate.className = 'plate';
  plate.inert = true;
  plate.ariaHidden = 'true';
  let x = W;
  let gone = false;

  const print = () => {
    const parts = [document.querySelector('header'), document.querySelector('main .recorded'), document.querySelector('main .sheet')];
    plate.replaceChildren(...parts.flatMap((part) => (part ? [part.cloneNode(true)] : [])));
    // It is only a picture: whoever looks for a control by its name finds the real one.
    plate.querySelectorAll('[aria-label]').forEach((part) => part.removeAttribute('aria-label'));
    // A new print must not start the movement of the words again.
    plate.querySelectorAll('.fresh').forEach((part) => part.classList.remove('fresh'));
  };
  const at = (to: number) => {
    x = to;
    plate.style.clipPath = `inset(0 0 0 ${x.toFixed(1)}px)`;
  };
  // Printed anew all the way: the number under it may still be moving.
  const slide = (stage: number) => {
    const from = x;
    const to = W * (1 - stage / TIP_STAGES.length);
    return play(plate, 280, (t) => {
      print();
      at(mix(from, to, STAGE(t)));
    });
  };
  const remove = () => {
    gone = true;
    removeEventListener('wheel', away);
    removeEventListener('keydown', away);
    plate.remove();
  };
  const drop = () => {
    remove();
    stop(plate);
  };
  // The reader does not want to wait.
  const away = () => {
    if (gone) return;
    drop();
    covered();
    poster(0);
  };

  print();
  at(W);
  document.body.append(plate);
  addEventListener('wheel', away, { passive: true });
  addEventListener('keydown', away);

  return {
    away,
    drop,
    reach(stage) {
      if (!gone) void slide(stage);
    },
    async finish() {
      if (gone) return;
      await slide(TIP_STAGES.length);
      if (gone) return;
      covered();
      await pause(90);
      if (gone) return;
      await play(plate, 560, (t) => {
        plate.style.clipPath = `inset(0 ${(W * LEAVE(t)).toFixed(1)}px 0 0)`;
      });
      if (gone) return;
      remove();
      await play(plate, 480, (t) => poster(1 - STAGE(t)));
    },
  };
}
