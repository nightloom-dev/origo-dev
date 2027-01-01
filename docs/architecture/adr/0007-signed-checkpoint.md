# ADR-0007: A signed checkpoint is the default source of trust

- Status: accepted
- Date: 2027-01-01
- Decided by: naezo

## Context

The recursive proof of the history needs about 1 GB of unpacked matrices, which a phone is unlikely to hold. Checking every header
from genesis means about 300 000 headers, 60 MB. The spec allows an honestly labelled checkpoint instead.

## Options

1. A block compiled into the module: no signature, but every refresh changes the hash of the `.wasm` file.
2. A signed file next to the site, with the public key compiled into the module.

## Decision

Option 2. The file lists many blocks, about one per 2 880, so that an old receipt needs at most one day of headers. The newest
entry is refreshed about once a day. Format and signed bytes: `contracts/checkpoint.md`.

- A header range must contain an entry. Headers below it are proven by hash links; headers above it pass every network rule,
  which needs 36 headers of context that end with the entry.
- The signature is Ed25519, checked with `ed25519-dalek` without default features.
- The signing key belongs to a person and never enters the repository or an agent session. Tests use their own key, which is not
  in the list of the module.
- The site always shows the publisher, the block and the date, and the caveat that history before it rests on their word.

## Consequences

- Dependencies: `ed25519-dalek`.
- Affected modules: chain checks it, engine fetches it, ui shows it.
- If the recursive proof works on a device, its result has another `Trust` and no such caveat.
