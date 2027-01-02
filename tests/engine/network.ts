// A small network for tests. No build trusts a test checkpoint, so a stand-in plays the chain and the slots, and it follows
// the rules of the real core: a root over the slots, one owner, work of each new block. The real module reads files.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { BlockAt, BlockRef, Core, Lie, LieResult, Reason, SlotProof, Verdict } from '../../src/contracts';
import { loadCore } from '../../src/core';
import { createEngine } from '../../src/modules/engine/engine';

export const SIZE = 212;
export const ENTRY = 480;
export const TIP = 600;
export const OWNER = '07'.repeat(32);
export const ADDRESS = 'o1qurswpc8qurswpc8qurswpc8qurswpc8qurswpc8qurswpc8qursnp6gz8';

const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const leafOf = (s: SlotProof['slots'][number]) => sha([s.slotIndex, s.value, s.creationId, s.owner].join());
/** The root over all slots, from some of them and the leaves of the others. */
export const rootOf = (slots: SlotProof['slots'], siblings: string[] = []) => sha([...slots.map(leafOf), ...siblings].sort().join());
const enough = (hash: string) => hash.startsWith('00');

/** The 32 bytes of an address: its letters in either case, without the prefix and the checksum, 5 bits each. */
export function ownerOf(address: string): string {
  const bits = [...address.toLowerCase().slice(2, -6)].map((c) => 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'.indexOf(c).toString(2).padStart(5, '0')).join('');
  return bits.slice(0, 256).replace(/.{4}/g, (four) => parseInt(four, 2).toString(16));
}

/** Linked headers up to the tip, in the layout of the network. Those above the entry carry work. */
function mine(root: string): Buffer[] {
  const headers: Buffer[] = [];
  for (let height = 0; height <= TIP; height++) {
    const header = Buffer.alloc(SIZE);
    header.write(height ? sha(headers[height - 1]!) : '', 0, 'hex');
    header.write(root, 32, 'hex');
    header.writeBigUInt64LE(1_798_000_000n + BigInt(height) * 30n, 96);
    header.writeBigUInt64LE(BigInt(height), 104);
    while (height > ENTRY && !enough(sha(header))) header.writeUInt32LE(header.readUInt32LE(144) + 1, 144);
    headers.push(header);
  }
  return headers;
}

const no = (status: 'rejected' | 'unverified' | 'well_formed', reason: Reason) =>
  ({ status, reason, block: null, checked: [], notChecked: [], facts: null }) satisfies Verdict<never>;

/** The real module, built by `npm run wasm:debug`. */
export const real = await loadCore(new Uint8Array(readFileSync('target/wasm32-unknown-unknown/debug/origo_core.wasm')));

interface Options {
  values?: bigint[];
  owner?: string;
  spoilHeaders?: boolean;
  tip?: number;
  /** More addresses and the amounts of their coins. */
  others?: Record<string, bigint[]>;
}

export function network({ values = [70n, 30n], owner = OWNER, spoilHeaders, tip = TIP, others = {} }: Options = {}) {
  const owned = [...values.map((value) => ({ value, owner })), ...Object.entries(others).flatMap(([address, amounts]) =>
    amounts.map((value) => ({ value, owner: ownerOf(address) })),
  )];
  const slots = owned.map((coin, i) => ({ slotIndex: i + 7, creationId: BigInt(i + 1), ...coin }));
  const headers = mine(rootOf(slots));
  const state = { tip, onRequest: undefined as ((path: string) => void) | undefined };
  const requests: string[] = [];
  const text = (value: object) =>
    new Response(JSON.stringify(value, (_, v: unknown) => (typeof v === 'bigint' ? String(v) : v)));
  const fetch = async (path: string) => {
    requests.push(path);
    state.onRequest?.(path);
    const url = new URL(path, 'http://relay');
    const at = { height: BigInt(state.tip), logSlots: 24 };
    if (url.pathname === '/checkpoint.json') {
      const entries = [{ height: BigInt(ENTRY), hash: sha(headers[ENTRY]!) }];
      return text({ publisher: 'test', publishedAt: 1n, entries, signature: '00' });
    }
    if (url.pathname === '/v1/tip') return text({ ...at, hash: sha(headers[state.tip]!) });
    if (url.pathname.startsWith('/v1/owners/')) {
      const asked = url.pathname.split('/')[3]!;
      const whose = asked in others ? ownerOf(asked) : owner;
      return text({ slots: slots.filter((slot) => slot.owner === whose) });
    }
    if (url.pathname === '/v1/slot-proofs') {
      const indices = url.searchParams.get('indices')!.split(',').map(Number);
      const [named, rest] = [true, false].map((wanted) => slots.filter((slot) => indices.includes(slot.slotIndex) === wanted));
      return text({ ...at, blockHash: sha(headers[state.tip]!), slots: named, siblings: rest!.map(leafOf) });
    }
    const from = Number(url.searchParams.get('from'));
    const part = Buffer.concat(headers.slice(from, from + Number(url.searchParams.get('count'))));
    if (spoilHeaders) part[40]! ^= 1;
    return new Response(new Uint8Array(part));
  };

  const chains = new Map<number, Buffer[]>();
  let made = 0;
  const blockOf = (header: Buffer) => ({ height: header.readBigUInt64LE(104), hash: sha(header), time: header.readBigUInt64LE(96) });
  const core: Core = {
    ...real,
    verifyHeaderChain({ entries }, bytes) {
      const chain = Array.from({ length: bytes.length / SIZE }, (_, i) => Buffer.from(bytes.slice(i * SIZE, (i + 1) * SIZE)));
      const refused = (reason: Reason) => ({ verdict: no('rejected', reason), chain: null, trust: null });
      if (chain.some((header, i) => i > 0 && header.toString('hex', 0, 32) !== sha(chain[i - 1]!))) return refused('broken_chain');
      if (!chain.some((header) => sha(header) === entries[0]!.hash)) return refused('checkpoint_mismatch');
      if (chain.some((header) => blockOf(header).height > entries[0]!.height && !enough(sha(header)))) return refused('proof_of_work');
      chains.set(++made, chain);
      const block = blockOf(chain.at(-1)!);
      const verdict: Verdict<BlockRef> = { status: 'verified', reason: null, block, checked: [], notChecked: [], facts: block };
      return { verdict, chain: made, trust: { kind: 'checkpoint', publisher: 'test', publishedAt: 1n, height: BigInt(ENTRY) } };
    },
    forgetChain: (chain) => void chains.delete(chain),
    verifySlots(at, address, proof) {
      const header = find(at);
      if (!header) return real.verifySlots({ chain: 0, height: 0n }, address, proof);
      if (!proof.slots.length) return no('well_formed', 'no_coins_named');
      if (proof.slots.some((slot) => slot.owner !== ownerOf(address))) return no('rejected', 'owner_mismatch');
      if (rootOf(proof.slots, proof.siblings) !== header.toString('hex', 32, 64)) return no('rejected', 'state_root');
      const total = proof.slots.reduce((sum, slot) => sum + slot.value, 0n);
      return { ...no('unverified', 'state_root'), status: 'verified', reason: null, facts: { address, total, coins: proof.slots } };
    },
    verifyPaymentReceipt(file, at) {
      const verdict = real.verifyPaymentReceipt(file);
      return at && find(at) && verdict.status === 'well_formed' ? { ...verdict, status: 'verified', reason: null } : verdict;
    },
  };
  const find = ({ chain, height }: BlockAt) => chains.get(chain)?.find((header) => blockOf(header).height === height);
  const engine = createEngine(async () => new ArrayBuffer(8), fetch, async () => core);
  return {
    state,
    requests,
    chains,
    async play(lie: Lie): Promise<LieResult> {
      const result = await engine.playLie(lie);
      if (!result.ok) throw new Error(`${result.code}: ${result.detail}`);
      return result.value;
    },
    engine,
    fetch,
    core,
  };
}

const DEADLINE = 602;
/** A contract that only returns its coins to one address after the deadline. */
export function contract(deadline = 900n): Uint8Array {
  const bytes = Buffer.alloc(699);
  bytes.write('NOIDOBJ3');
  bytes.writeUInt16LE(3, 8);
  bytes.writeBigUInt64LE(deadline, DEADLINE);
  bytes[698] = 8;
  return new Uint8Array(bytes);
}
