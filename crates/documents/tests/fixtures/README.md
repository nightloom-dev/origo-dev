`contract_receipt_head.hex`: the first 1714 bytes of a contract receipt of a Parano1d test network (block 16),
everything before the length of the recursive proof. From
<https://github.com/ignotusnemo/parano1d> at commit `6a483f5d9510a7cceec9dbc9df73793f5eda38d2`, Apache-2.0:
`research/live_agents/results/2026-09-30/receipts/50dbf1bd2c496821d5f0f74eebcf8a51d65bde6fd9bdc9b63f35afb3ad9fe234.receipt`.

`payment_receipt.hex`, `contract_receipt.hex`, `contract.hex` and `vault.hex` are made up with the network's own code by the Rust
tests next to this folder, which also keep them up to date. The tests of the WebAssembly module read them.
