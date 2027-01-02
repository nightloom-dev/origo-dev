# Answers recorded from a mainnet node

Parano1d Core 2.1.0, synced from the network, 2 January 2027, 11:14:33 UTC, tip at height 450100. Each `.json` is the raw
answer of the node. `about.json` says when it was recorded and for which heights and owner.

- `chain-info.json`: `paranoid_getChainInfo`.
- `headers.bin.gz`: 2916 headers in a row, heights 447185 to 450100, 212 bytes each, one after another, from
  `paranoid_getHeaderByHeight`.
- `headers.bin`: the same bytes unpacked, for the tests of the relay, which has nothing that reads gzip.
- `slots-by-owner.json`: `paranoid_getSlotsByOwner` for an owner with 7 coins.

Not here: `getSlotProof`, which release 2.1.0 does not have, and `getHistoryStepTerminal`, which answered `null`.
