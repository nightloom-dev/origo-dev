# Module landing

- Owner: naezo (see OWNERS)
- Paths: `src/modules/landing/`, `tests/landing/`
- Contracts: types in `src/contracts`
- Related ADRs: ADR-0006, ADR-0009

## Purpose

The page for visitors at `/`: the scenes, the plain sheet below them and the field that opens the app.

## Public API

`startLanding(document)`, called by `src/app/landing.ts`. The markup is the static `index.html`.

Until the film is here, `startLanding` shows the first scene only and lets the sheet follow right under it.

`landing.css` is the page, `plain.css` is loaded only without scripts. `index.html` links both.

## Depends on

src/contracts, src/ui.

## Notes for the worker

- The source is `docs/spec/sources/design/landing/`. Carry the film and its timing over as they are.
- No React here. Digits, number, motion and inks come from `src/ui`; only the axis returned by its bend is kept here.
- `landing/vault.js` is a mock. A number is either computed from real data or labelled as an example.
- The app lives at `/app/`. An address from the field goes there as `#find-<text>`.
- With reduced motion, and without scripts, every scene is still readable.
