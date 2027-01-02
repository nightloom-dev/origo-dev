# Recorded answers of a node

Files in `public/recorded/`, for a site without a relay. All of them belong to one block, the tip at the time of the recording.
JSON follows the rules of `core.md`: 64-bit numbers are decimal strings.

| File | Content |
| --- | --- |
| `about.json` | `{recordedAt, tip, firstHeight, addresses: [{address, coins}]}` |
| `headers.bin` | raw headers, 212 bytes each, ascending, from `firstHeight` to the tip without a gap |
| `addresses/<address>.json` | `{slots, proofs}` |

- `recordedAt`: seconds since 1970. `tip`: the answer of `/v1/tip`. `coins`: how many slots the address owns.
- `slots`: the list of `/v1/owners/{address}/slots`. `proofs`: answers of `/v1/slot-proofs`, each `blockHash` is the hash of the tip.
- `proofs` follow the batches of the engine: the indices ascending, at most 128 slots and 8 segments of 65 536 slots in each.
  An address without coins has an empty list in both.
- 3 to 8 addresses, at least one with several coins. They are taken from the chain and nobody is named.
- All the files together are at most 2 MB.
