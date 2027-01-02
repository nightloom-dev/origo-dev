import type { Core, Engine, Outcome } from '../../contracts';
import { loadCore } from '../../core';
import { checkCoins } from './address';
import { checkDocument } from './document';
import { checkFrozen, freeze } from './frozen';
import { playLie } from './lie';
import { type Fetch, RelayFailure } from './relay';
import { TipChains, checkTip } from './tip';

// The contract does not list `not_recorded` yet. Screens have a sentence for it.
const failed = (code: RelayFailure['code'], detail: string) => ({ ok: false, code, detail }) as Outcome<never>;

/**
 * The engine without the worker around it. `loadWasm` returns the bytes of the module, `fetch` reaches the site and
 * the relay.
 */
export function createEngine(loadWasm: () => Promise<ArrayBuffer>, fetch: Fetch, load = loadCore): Engine {
  let module: Promise<{ core: Core; wasmBytes: number }> | undefined;
  const start = () =>
    (module ??= (async () => {
      const wasm = await loadWasm();
      return { core: await load(wasm), wasmBytes: wasm.byteLength };
    })());

  const core = async () => (await start()).core;
  const chains = new TipChains(fetch, core);

  /** Runs `task`; a module that failed is dropped, so the next call starts a fresh one. */
  async function run<T>(task: () => Promise<T>): Promise<Outcome<T>> {
    try {
      return { ok: true, value: await task() };
    } catch (error) {
      if (error instanceof RelayFailure) return failed(error.code, error.message);
      module = undefined;
      chains.drop();
      return failed('core_failed', String(error));
    }
  }

  /** Runs `task` only when every address is one of the network: a mistyped address is not sent anywhere. */
  async function withAddresses<T>(addresses: string[], task: () => Promise<T>): Promise<Outcome<T>> {
    const checked = await run(async () => {
      // The core knows how an address is written: with no verified block it only reads the address.
      const nowhere = { height: 0n, blockHash: '00'.repeat(32), logSlots: 0, slots: [], siblings: [] };
      const { verifySlots } = await core();
      return addresses.every((address) => verifySlots({ chain: 0, height: 0n }, address, nowhere).status !== 'rejected');
    });
    if (!checked.ok) return checked;
    return checked.value ? run(task) : failed('bad_address', 'this is not an address of the network');
  }

  return {
    ready: () => run(async () => ({ wasmBytes: (await start()).wasmBytes })),
    checkTip: (onStage) => run(() => checkTip(fetch, chains, onStage)),
    checkAddress: (address) => withAddresses([address], () => checkCoins(fetch, chains, address)),
    checkDocument: (file) => run(() => checkDocument(fetch, core, chains, file)),
    playLie: (lie) =>
      withAddresses(lie.kind === 'inflated_balance' ? [lie.address] : [], () => playLie(fetch, core, chains, lie)),
    freeze: (places) => withAddresses(places.map(({ address }) => address), () => freeze(fetch, chains, places)),
    checkFrozen: (file) => run(async () => checkFrozen(await core(), file)),
  };
}
