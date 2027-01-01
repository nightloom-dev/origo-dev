# Invariants

A rule without an automated check does not belong here. Line format:
`- **INV-N** <rule>. check: <check>`, where the check is
`verify:<name>` (built into scripts/verify), `depcruise:<rule>` (a rule name in .dependency-cruiser.cjs),
`test:<path>` (an architecture test) or `deny:<file>` (cargo-deny). `verify` fails on a rule without a check.

- **INV-1** A worker branch does not change module paths of another machine (OWNERS). check: verify:owners
- **INV-2** A worker branch does not change SPEC, ACCEPTANCE, verify, ADRs, deps.allow, contracts, CI. check: verify:protected-paths
- **INV-3** Every dependency in the manifests is in deps.allow with an existing ADR. check: verify:deps-allowlist
- **INV-4** AGENTS.md is at most 150 lines, docs stay within the character limits of `[limits]`. check: verify:size-limits
- **INV-5** The number of tests does not drop against the base branch. check: verify:test-count
- **INV-6** A module imports another module only through src/contracts. check: depcruise:no-cross-module
- **INV-7** Contracts depend on nothing else in `src`. check: depcruise:contracts-are-leaves
- **INV-8** There are no circular dependencies. check: depcruise:no-circular
- **INV-9** Production code does not import tests. check: depcruise:no-test-imports-in-src
- **INV-10** A module crate depends on another module only through crates/contracts, and contracts are leaves. Only `wasm` joins module crates. check: test:crates/arch-tests/src/lib.rs
- **INV-11** External crates come only from crates.io, with an allowed license, no yanked versions and no `*`. check: deny:deny.toml
- **INV-12** Commits are in English and follow Conventional Commits. check: verify:commits
- **INV-13** Every vendored file matches its record in `vendor/upstream.json`. check: test:tests/vendor.test.ts
- **INV-14** Only the crates that check headers create a `VerifiedBlock`. check: test:crates/arch-tests/src/lib.rs
- **INV-15** `src/core` and `src/ui` depend only on the contracts. check: depcruise:shared-are-leaves
- **INV-16** Only `src/app` joins the modules of the site, and nobody imports it. check: depcruise:app-is-the-top
- **INV-17** Codes of reasons, checks and caveats are the same in Rust and TypeScript. check: test:tests/contracts.test.ts
- **INV-18** The WebAssembly module imports nothing: no network, files or clock. check: test:tests/core.test.ts
