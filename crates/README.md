# crates

Cargo workspace (`Cargo.toml` in the root, `members = ["crates/*"]`):

- `contracts/` — traits and types between modules. Modules depend on each other only through it.
- `arch-tests/` — architecture test of the boundaries (`cargo tree`).
- `<module>/` — a module crate. `Cargo.toml`: `edition.workspace = true`, `publish.workspace = true`,
  `[dependencies] contracts.workspace = true`. Tests: `#[cfg(test)]` in `src/` or `tests/*.rs`.
