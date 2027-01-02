# Answers recorded from a mainnet node

A Parano1d node built from commit `6a483f5d`, synced from the network, 2 January 2027, 16:50:18 UTC, tip at height 450786.
Each `.json` is the raw answer of the node, and all of them belong to that tip. `about.json` says when they were recorded
and for which heights, owner and slots.

- `chain-info.json`: `paranoid_getChainInfo`.
- `headers.bin.gz`: 2916 headers in a row, heights 447871 to 450786, 212 bytes each, one after another, from
  `paranoid_getHeaderByHeight`.
- `headers.bin`: the same bytes unpacked, for the tests of the relay, which has nothing that reads gzip.
- `slots-by-owner.json`: `paranoid_getSlotsByOwner` for an owner with 7 coins.
- `slot-proof.json`: `paranoid_getSlotProof` for all 7 of them.
- `slot-empty.json`, `slot-proof-empty.json`: `paranoid_getSlot` and the proof for slot 595947, which is empty.
- `slot-proof-mixed.json`: one proof for the first coin and that empty slot.
- `history-step-terminal.json.gz`: `paranoid_getHistoryStepTerminal`, the proof of the history up to block 450768, which is
  18 below the tip. Packed, because it is 1.7 MB of hex.
