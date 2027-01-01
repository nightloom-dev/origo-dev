# Relay: HTTP

Read-only. All paths answer `Access-Control-Allow-Origin: *`, take no cookies and no credentials.
JSON follows the rules of `core.md`: 64-bit numbers are decimal strings, also where the node returns JSON numbers. The relay must
not pass them through a 64-bit float.

| Path | Answer | `Cache-Control` |
| --- | --- | --- |
| `GET /v1/tip` | `{height, hash, logSlots, difficultyTarget}` | `no-store` |
| `GET /v1/headers?from=<height>&count=<1..4096>` | `application/octet-stream`, `count × 212` bytes, ascending | `immutable` if the last one is 18 or more below the tip, else `no-store` |
| `GET /v1/headers/{hash}` | 212 bytes | the same rule |
| `GET /v1/owners/{address}/slots` | `{slots: [{slotIndex, value, creationId, owner}]}`, sorted by index, without empty slots | `no-store` |
| `GET /v1/slot-proofs?indices=1,2,3` | `SlotProof` | `no-store` |
| `GET /v1/history-step` | terminal, `application/octet-stream` | `no-store` |
| `POST /rpc` | the JSON-RPC answer of the node for an allowed method | `no-store` |

- `indices`: 1 to 128, strictly increasing, at most 8 segments of 65 536 slots. The proof is always against the current tip, so
  the client compares `blockHash` of several batches and starts again when it changes.
- A range of headers is answered in full or with 404.
- `POST /rpc` takes one request object, never a batch. Allowed: `getChainInfo`, `getHeaderByHeight`, `getHeaderByHash`,
  `getSlotsByOwner`, `getSlotProof`, `getHistoryStepTerminal`, `getSlot`, each with the prefix `paranoid_`. Anything else is 403 and
  never reaches the node. A body is at most 16 KiB.

## Errors

`{"error": {"code": "…", "message": "…"}}`

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `bad_request` | a parameter cannot be read |
| 403 | `method_not_allowed` | the method is not on the list |
| 404 | `not_found` | no such block or range |
| 413 | `too_large` | the body or the range is above the limit |
| 429 | `rate_limited` | too many requests from one address; `Retry-After` |
| 502 | `node_down` | the node does not answer |
| 503 | `busy` | the queue for proofs is full; `Retry-After` |

The client treats every one of them as a failure of the server, not as a forgery.

## Privacy

The relay sees the IP address and the Parano1d address of a request. It writes neither to a log nor to disk. The site says so.
The relay sends no `Origin` header to the node: the node refuses such requests.
