# ADR-0011: The site can be built on a recording of the node

- Status: accepted
- Date: 2027-01-02
- Decided by: naezo

## Context

The public site is ready before its server is. Without a relay every check ends with "the server cannot be reached", so nobody can
try the site, and its faults on real data stay unseen. All checks happen in the browser, so they do not need a live node: they need
real answers of a node that fit one block.

## Options

1. Wait for the server.
2. Invented data: nothing is proven, and the site would show what it exists to refute.
3. Real answers of a node, recorded once at one block and served as files. The core checks them as it checks live ones.
4. Fall back to the recording when the relay fails: an outage would quietly turn into old balances.

## Decision

Option 3, chosen when the site is built, never at run time.

- `npm run site:recorded` builds it, `npm run site` stays as it is. Nothing switches from one to the other by itself.
- The files lie in `public/recorded/`. Their format is in `contracts/recorded.md`. `npm run site` leaves them out.
- The engine gets another `fetch` that answers the paths of the relay from these files. Its checks and the core do not change: a
  spoiled file is a forgery here too.
- An address that is not in the recording is a failure with the code `not_recorded`. It is never an empty balance, and it is not
  sent anywhere: the list of addresses is read first.
- Every screen of the app says that the data is recorded and does not update, with the block and the date, and the addresses that
  can be tried are offered. The words "live", "now" and "latest block" are not used for it.
- The signed checkpoint is the usual one, signed by the publisher. No test key goes into the public site.

## Consequences

- `FailureCode` gets `not_recorded`. The screens that list the codes get a sentence for it: docscreens first, with a type that
  already allows the code, then the contract itself together with the engine and the site.
- A receipt is confirmed only if its block is among the recorded headers; otherwise it stays well formed.
- When the server is there, the build command goes back to `npm run site`.
- Affected modules: engine, site, docscreens, relay (the recorder).
