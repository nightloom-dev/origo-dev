# Core: checks and verdicts

Types: `crates/contracts/src/` (Rust) and `src/contracts/index.ts` (TypeScript). This file says what they mean.

## Verdict

| Status | Meaning | `facts` | `reason` |
| --- | --- | --- | --- |
| `verified` | computed on the device and tied to a verified block | proven | none |
| `well_formed` | correct by itself, not tied to the chain | claims | why it is not tied |
| `unverified` | not checked | none | why |
| `rejected` | contradicts itself or the chain | none | where |

`checked` lists what was computed, `notChecked` what the verdict does not prove; a screen shows both. `unverified` is never
called a forgery. Codes only get added; `crates/contracts/codes.json` is the shared list.

## Checks

| Function | Input | Best result |
| --- | --- | --- |
| `verify_header_chain` | checkpoint, trusted keys, raw headers | `verified` + every block of the range |
| `verify_history_step` | terminal, raw header | `verified` + one block |
| `verify_slots` | verified block, owner, `SlotProof` | `verified` |
| `verify_payment_receipt` | file, verified block or nothing | `verified` with a block, else `well_formed` |
| `decode_contract`, `decode_voting_recovery` | file | `well_formed` with `no_verified_block` |
| `verify_contract_receipt` | file, verified block or nothing | as the payment receipt |

Rules:

- The header range is contiguous, ascending, 212 bytes per header, and contains a checkpoint entry. Blocks above the entry need
  the 35 headers before it as context. A range that ends at the entry or below needs only hash links.
- `verify_slots` takes the root from the verified block only. Every slot must belong to the owner; an empty slot is
  `owner_mismatch`. The sum is checked for overflow. An empty proof at the right block is `well_formed` with `no_coins_named`.
- A receipt is checked against the block at the height it claims. If that block is another one, the result is `well_formed` with
  `block_mismatch`: the receipt may be from a branch that lost.
- Caveats: coins always carry `coins_may_be_withheld` and `newer_blocks_may_be_withheld`; receipts carry `may_be_spent`; a block
  less than 18 deep adds `block_not_final`; trust in a checkpoint adds `trusts_checkpoint`.
- Any bytes give a verdict. A panic is a bug.

## WebAssembly interface

`origo_alloc(len) → ptr`, `origo_free(ptr, len)`, `origo_call(ptr, len) → ptr`.
Request: `[u32 LE n][n bytes of JSON][binary part]`. Answer: `[u32 LE n][n bytes of JSON]`, released as `n + 4` bytes.
Operations and their fields: `Request` in `crates/wasm/src/api.rs`. A broken request gives `{"error": "…"}`: a bug of the caller.

64-bit numbers are decimal strings without a sign or leading zeros. Hashes are 64 lowercase hex digits without `0x`.
Addresses are `o1…`.
