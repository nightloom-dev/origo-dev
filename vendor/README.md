# Code ported from Parano1d

Network rules are not rewritten: these files come from
[ignotusnemo/parano1d](https://github.com/ignotusnemo/parano1d) at commit `6a483f5d9510a7cceec9dbc9df73793f5eda38d2`
(version 2.1.1, Apache-2.0, see `LICENSE` and `NOTICE`).

`upstream.json` lists every file with its SHA-256 upstream. A file that differs also has `changed` (what and why) and
`sha256_here`. `tests/vendor.test.ts` fails when a file does not match its record.

To add a file: copy it from the pinned commit, keep its path, add a record. Keep the change as small as possible and never
change a rule. Unit tests inside the files are kept as they are and are not run here.
