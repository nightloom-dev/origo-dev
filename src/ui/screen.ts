import type { Engine, TipResult } from '../contracts';
import type { Store } from './store';

/** What the shell gives to every screen. */
export interface ScreenProps {
  engine: Engine;
  /** The newest block this device has verified, with the trust it rests on. `null` until there is one. */
  tip: TipResult | null;
  /** What follows the word of the screen in the address of the page: in `#address-o1…` it is the address. */
  arg: string;
  store: Store;
}
