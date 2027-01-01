// What the package and the core of the site must answer alike. Copied into the empty project and imported by the test.

/** Calls the checks with the same inputs and returns the answers as text: JSON has no bigint. */
export function run(core) {
  const zero = '00'.repeat(32);
  const huge = 2n ** 53n + 1n;
  const contract = Uint8Array.from({ length: 699 }, (_, i) => i % 251);
  const checkpoint = { publisher: zero, publishedAt: huge, entries: [{ height: huge, hash: zero }], signature: zero + zero };
  const proof = (height) => ({
    height,
    blockHash: zero,
    logSlots: 24,
    slots: [{ slotIndex: 3, value: huge, creationId: huge, owner: zero }],
    siblings: [],
  });
  const coins = (height) => core.verifySlots({ chain: 0, height }, 'not an address', proof(height));
  let tooBig = '';
  try {
    coins(2n ** 64n);
  } catch (error) {
    tooBig = error.message;
  }
  const answers = {
    chain: core.verifyHeaderChain(checkpoint, new Uint8Array(212)),
    coins: coins(2n ** 64n - 1n),
    tooBig,
    kind: core.detectDocument(contract),
    contract: core.decodeContract(contract),
  };
  return JSON.stringify(answers, (_, value) => (typeof value === 'bigint' ? `${value}n` : value));
}
