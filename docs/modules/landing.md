# Module landing

- Owner: naezo (see OWNERS)
- Paths: `src/modules/landing/`, `tests/landing/`
- Contracts: types in `src/contracts`
- Related ADRs: ADR-0006

## Purpose

The page for visitors at `/`: the scenes, the plain sheet below them and the field that opens the app.

## Public API

`Landing`.

## Depends on

src/contracts, src/ui.

## Notes for the worker

- The source is `docs/spec/sources/design/landing/`. Carry the film and its timing over as they are.
- The app lives at `/app/`. An address from the field goes there as `#find-<text>`.
- With reduced motion, and without scripts, every scene is still readable.
