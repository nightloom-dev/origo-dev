# origo-sdk

Check Parano1d coins, receipts and contracts on your own device. The checks are one WebAssembly module: it has no
network, files or clock. You bring the bytes, it gives a verdict.

Works in Node.js 20+ and in browsers, with or without a bundler (ESM).

> Work in progress. This build trusts no checkpoint publisher yet, so no header chain is verified, and the checks of
> documents answer `unverified` with the reason `not_implemented`.

```js
import { loadCore } from 'origo-sdk';

const core = await loadCore(); // or loadCore(bytes) to load origo_core.wasm your own way
```

Without a bundler a browser needs the full path, `./node_modules/origo-sdk/dist/modules/sdk/index.js`, or an import map.

## Read a verdict

`status` is `verified`, `well_formed`, `unverified` or `rejected`. Only a `verified` verdict has proven `facts`.
Show `reason`, `checked` and `notChecked` next to it. `unverified` means "not checked", not "forged".

## Check a coin

Coins are checked against a block of a header chain that the core has verified from a signed checkpoint.

```js
const { verdict, chain } = core.verifyHeaderChain(checkpoint, headers); // headers: Uint8Array, 212 bytes each
if (chain !== null) {
  const coins = core.verifySlots({ chain, height: proof.height }, address, proof);
  if (coins.status === 'verified') console.log(coins.facts.total); // bigint, in micro-NOID
  core.forgetChain(chain);
}
```

## Decode a contract

```js
const file = new Uint8Array(await (await fetch('contract.bin')).arrayBuffer());
const contract = core.decodeContract(file);
console.log(contract.status, contract.reason, contract.facts?.parties);
```

## Numbers above 2^53

Every 64-bit number is a `bigint`, both in what you pass and in what you get. A JSON server sends them as strings;
convert them before `JSON.parse` could ever see a plain number:

```js
const proof = JSON.parse(text, (key, value) =>
  ['height', 'value', 'creationId'].includes(key) ? BigInt(value) : value,
);

BigInt('9007199254740993'); // 9007199254740993n
Number('9007199254740993'); // 9007199254740992, one unit lost
```
