# ADR-0003: Rust next to TypeScript

- Status: accepted
- Date: 2027-01-01
- Decided by: naezo

## Context

The checks are ported from the Rust code of Parano1d and run in a browser; the site and the npm package are TypeScript. One
repository and one `scripts/verify` keep both halves of the contract in the same commit.

## Decision

- Cargo workspace, `members = ["crates/*"]`, edition 2024, every crate has `publish = false`.
- `cargo build` is the build; `cargo clippy -- -D warnings` lints; `cargo test` runs unit and integration tests,
  `cargo test -- --list` gives the test count for `verify:test-count`.
- The crate `crates/arch-tests` guards module boundaries: with `cargo tree` it checks that a module crate depends on other
  workspace crates only through `crates/contracts`, and that contracts are leaves.
- `cargo-deny` (`deny.toml`) checks sources, licenses, yanked versions and `*`. It is a tool, not a dependency: CI always
  installs it, locally the step passes without it.
- Rust 1.96.0 (`rust-toolchain.toml`), as in Parano1d at the pinned commit. Crates that go to the browser also build for
  `wasm32-unknown-unknown` (step `rust-wasm`).
- Code ported from Parano1d lives in `vendor/`, outside the workspace: path, commit and changes of every file are recorded there.
- No external crates. Internal ones are used as `contracts.workspace = true` and are not listed in `deps.allow`.
- Before review, deterministically: `cargo-machete` finds unused dependencies (clippy finds dead code inside a crate),
  `jscpd` through `npx` (version pinned in verify.toml) finds duplicates in `crates/`, `gitleaks` finds secrets in the
  commits of the branch. Like `cargo-deny` these are tools: CI always installs them, locally the step counts as not run
  without them. Duplicates are red only for clones in lines the branch added.
- Exceptions: a duplicate gets `// jscpd:ignore-start` … `// jscpd:ignore-end` with the reason; a crate for machete gets
  `[package.metadata.cargo-machete] ignored`; a false secret gets its fingerprint in `.gitleaksignore` (by the lead).

## Consequences

- Any external crate takes a new ADR and a line in `deps.allow`.
- Code layout: `crates/contracts/`, `crates/<module>/` (tests in `src/` or `tests/`), `crates/arch-tests/`.
- Workers only read the root `Cargo.toml`, contracts, architecture tests, `deny.toml` and `clippy.toml`.
