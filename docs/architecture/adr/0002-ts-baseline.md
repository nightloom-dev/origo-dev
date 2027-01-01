# ADR-0002: Baseline toolchain of the TS profile

- Status: accepted
- Date: 2027-01-01
- Decided by: Longhaul template (ts profile)

## Context

`scripts/verify` is the only gate for Done: build, lint, tests, e2e and architecture must be checked by a machine, the
same way locally and in CI.

## Decision

- `typescript` (`tsc --noEmit`, strict) is the build; `eslint` + `@eslint/js` + `typescript-eslint` lint.
- `dependency-cruiser` guards module boundaries: `src/modules/<m>/` imports other modules only through `src/contracts/`;
  no cycles; production code does not import tests.
- `vitest` runs unit and integration tests; `vitest list` gives the test count for `verify:test-count`.
- `@playwright/test` runs e2e for the scenarios of `ACCEPTANCE.md`, files `e2e/ac-<n>.spec.ts`.
- `@types/node` provides runtime types.
- Before review, deterministically (every reject costs another worker and reviewer round): `jscpd` finds duplicates in
  `src/`, `knip` finds unused files, exports and dependencies (`knip.json`: entry points are the modules' `index.ts` and the
  contracts), `gitleaks` finds secrets in the commits of the branch (a Go binary, not an npm package: CI always installs it;
  locally the step counts as not run without it). Only findings in lines the branch added are red.
- Exceptions: a duplicate gets `/* jscpd:ignore-start */ … /* jscpd:ignore-end */` with the reason next to it; knip gets
  `ignore`/`ignoreDependencies` in `knip.json`; a false secret gets its fingerprint in `.gitleaksignore`. The lead edits
  these files, workers only read them.

## Consequences

- All packages above are in `deps.allow` with a link to this ADR; any new dependency takes a new ADR.
- Code layout: `src/contracts/`, `src/modules/<module>/`, `tests/`, `e2e/`.
