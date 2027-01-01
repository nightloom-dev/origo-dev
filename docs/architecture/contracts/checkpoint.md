# Checkpoint file

The site serves it as `/checkpoint.json` with `Cache-Control: no-cache`.

```json
{
  "publisher": "nightloom",
  "publishedAt": "1798761600",
  "entries": [{ "height": "300000", "hash": "<64 hex digits>" }],
  "signature": "<128 hex digits>"
}
```

- `entries`: 1 to 4096, strictly increasing heights, about one per 2 880 blocks, the newest at least 18 blocks deep when signed.
- `publisher`: 1 to 64 printable ASCII characters. It is shown to people.

## Signed bytes

Ed25519 over the concatenation, integers little-endian:

1. `origo-checkpoint-v1` and one zero byte
2. length of `publisher` as `u8`, then its bytes
3. `publishedAt` as `u64`
4. number of entries as `u32`
5. for every entry: height as `u64`, 32 bytes of the hash

The signature must pass strict verification (`verify_strict`) with one of the public keys compiled into the module.
An unknown key or a wrong signature gives `rejected` with `checkpoint_signature`.
