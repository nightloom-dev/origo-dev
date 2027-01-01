// The binding to the WebAssembly module. Turns calls into framed requests and decimal strings into bigint.
import type { Core } from '../contracts';

interface Exports {
  memory: WebAssembly.Memory;
  origo_alloc(len: number): number;
  origo_free(ptr: number, len: number): void;
  origo_call(ptr: number, len: number): number;
}

/** JSON fields that hold a 64-bit number as text. */
const BIGINT_FIELDS = new Set([
  'height',
  'time',
  'publishedAt',
  'total',
  'value',
  'creationId',
  'fee',
  'claimedHeight',
  'claimedTime',
  'unlockHeight',
]);

const EMPTY = new Uint8Array();

/** Starts the module. It imports nothing, so it cannot reach the network, files or the clock. */
export async function loadCore(wasm: BufferSource): Promise<Core> {
  const { instance } = await WebAssembly.instantiate(wasm, {});
  const exports = instance.exports as unknown as Exports;

  const call = <T>(request: object, binary: Uint8Array = EMPTY): T => {
    const json = new TextEncoder().encode(
      JSON.stringify(request, (_, value: unknown) => (typeof value === 'bigint' ? value.toString() : value)),
    );
    const size = 4 + json.length + binary.length;
    const input = exports.origo_alloc(size);
    new DataView(exports.memory.buffer).setUint32(input, json.length, true);
    const memory = new Uint8Array(exports.memory.buffer);
    memory.set(json, input + 4);
    memory.set(binary, input + 4 + json.length);
    const output = exports.origo_call(input, size);
    exports.origo_free(input, size);
    // The memory may have grown and moved during the call.
    const length = new DataView(exports.memory.buffer).getUint32(output, true);
    const text = new TextDecoder().decode(new Uint8Array(exports.memory.buffer, output + 4, length));
    exports.origo_free(output, length + 4);
    const answer = JSON.parse(text, (key, value: unknown) =>
      typeof value === 'string' && BIGINT_FIELDS.has(key) ? BigInt(value) : value,
    ) as T & { error?: string };
    if (answer?.error !== undefined) throw new Error(`the core refused the request: ${answer.error}`);
    return answer;
  };
  const verdict = <T>(request: object, binary?: Uint8Array): T => call<{ verdict: T }>(request, binary).verdict;

  return {
    verifyHeaderChain: (checkpoint, headers) => call({ op: 'verify_header_chain', checkpoint }, headers),
    verifyHistoryStep(terminal, header) {
      const binary = new Uint8Array(terminal.length + header.length);
      binary.set(terminal);
      binary.set(header, terminal.length);
      return call({ op: 'verify_history_step' }, binary);
    },
    forgetChain: (chain) => call({ op: 'forget_chain', chain }),
    verifySlots: (at, address, proof) => verdict({ op: 'verify_slots', at, address, proof }),
    detectDocument: (file) => call<{ kind: ReturnType<Core['detectDocument']> }>({ op: 'detect_document' }, file).kind,
    verifyPaymentReceipt: (file, at) => verdict({ op: 'verify_payment_receipt', at }, file),
    decodeContract: (file) => verdict({ op: 'decode_contract' }, file),
    decodeVotingRecovery: (file) => verdict({ op: 'decode_voting_recovery' }, file),
    verifyContractReceipt: (file, at) => verdict({ op: 'verify_contract_receipt', at }, file),
  };
}
