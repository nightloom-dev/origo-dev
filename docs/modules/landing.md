# Module landing

- Owner: naezo (see OWNERS)
- Paths: `src/modules/landing/`, `tests/landing/`
- Contracts: types in `src/contracts`
- Related ADRs: ADR-0006, ADR-0009

## Purpose

The page for visitors at `/`: the scenes, the plain sheet below them and the field that opens the app.

## Public API

`startLanding(document)`, called by `src/app/landing.ts`. It starts the page and returns a function that stops it: no
listener, frame or timer is left. The markup is the static `index.html`.

The scroll only calls a scene, the scene keeps its own time. `take.ts` is that time: which screen is shown, where it goes and
how fast. `scroll.ts` listens to the wheel, fingers, keys, focus and links, asks the take for a scene, and puts the scroll
position in line when the hand is quiet. `words.ts` says when every sentence comes and goes. `index.ts` joins them: one
canvas, one set of frames, one place that prints what follows from the take.

`lie.ts` is the first scene: its digits, hands, typing and opening. It answers only while that scene is on the screen.
`lens.ts` gives the digit under the hand more room, `time.ts` holds the frames, `film.ts` prints. The true number of the
example is read from `.truth` in the markup.

`live.ts` is the small live parts: the two fields for an address, the lost network, the amount of a lock, the line to copy.

`landing.css` is the page, `plain.css` is loaded only without scripts. `index.html` links both.

## Depends on

src/ui, by single files: `digits`, `cut`, `motion`, `format`, `readInput`, `inks.css`. Never `src/ui/index.tsx`: it brings React.

## Notes for the worker

- The source is `docs/spec/sources/design/landing/`. Carry the film and its timing over as they are.
- No React here. Digits, number, motion and inks come from `src/ui`; only the axis returned by its bend is kept here.
- `landing/vault.js` is a mock. A number is either computed from real data or labelled as an example.
- The app lives at `/app/`. Only a well formed address leaves the field, as `#find-<address>`. A secret is erased at once.
- Links to receipts, contracts, the lie lab and the packages lead to `/app/` until those screens exist. Then give each its hash.
- The example receipt is never called proven: no check runs on this page. The date of the vote is left out until it has a source.
- With reduced motion, and without scripts, every scene is still readable.
