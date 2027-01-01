# origo-sdk

Check Parano1d coins, receipts and contracts on your own device. The checks are one WebAssembly module: it has no
network, files or clock. You bring the bytes, it gives a verdict.

Works in Node.js 20+ and in browsers, with or without a bundler (ESM).

> Work in progress. This build trusts no checkpoint publisher yet, so no header chain is verified. A voting recovery
> file is searched for the contracts inside it. Exactly one distinct contract, a time-locked vault with a deadline, gives
> `well_formed` with the reason `no_verified_block`. None, several different ones or another contract give `unverified`
> with `unsupported_version`, and a file above 4 MiB gives `unverified` with `too_large`.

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
turn the strings into `bigint` with a reviver:

```js
const proof = JSON.parse(text, (key, value) =>
  ['height', 'value', 'creationId'].includes(key) ? BigInt(value) : value,
);

BigInt('9007199254740993'); // 9007199254740993n
Number('9007199254740993'); // 9007199254740992, one unit lost
```

## Talk to a node

`JsonRpcTransport` takes the place of the class of the same name in `@parano1d/sdk` 0.1.1 and fits its `RpcTransport`
interface.

```js
import { JsonRpcTransport, StateChangedError } from 'origo-sdk';

const rpc = new JsonRpcTransport('https://node.example/rpc'); // or http://127.0.0.1:<port> for your own node
const info = await rpc.call('paranoid_getChainInfo', [], { signal: AbortSignal.timeout(5000) });
```

An integer above `Number.MAX_SAFE_INTEGER` (or below its negative) arrives as a `bigint`, where `@parano1d/sdk` rounds it.
Smaller ones stay `number`, as do numbers written with a fraction or an exponent; strings are not touched. So a field can be
either type: wrap it in `BigInt()` before arithmetic. `params` go through `JSON.stringify`, which refuses a `bigint`.

Method names start with `paranoid_`. A call fails after 30 s or on an answer above 8 MiB; both limits are options. An error
of the node is an `RpcError`, code -32041 is a `StateChangedError` (read the state again), and an answer that is not a
matching JSON-RPC answer is a `ProtocolError`.
