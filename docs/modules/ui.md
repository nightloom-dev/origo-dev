# Module ui

- Owner: naezo (see OWNERS)
- Paths: `src/ui/`
- Contracts: types in `src/contracts`
- Related ADRs: ADR-0006, ADR-0009

## Purpose

The foundation of every screen and of the landing page. It is written once, here.

## Public API

Being built in this order; the names are fixed, so screens can be planned against them.

| Part | What it is |
| --- | --- |
| `inks.css` | the font, the five inks, and the bare links, buttons and fields; the landing page takes only this file |
| `styles.css`, font | inks, type and grid as CSS variables; Archivo with its license in `public/fonts/` |
| `digits`, `cut`, `depth`, `motion` | plain TypeScript: drawn digits, clipping, easing and timing |
| `BigNumber`, `SmallNumber` | React wrappers around the drawn number |
| `inkOf(status)` | the ink of a status; black only for `verified` |
| `Words`, `Action`, `CopyAction`, `Choice`, `Field`, `Track` | sentences and controls |
| `Sheet` | the sheet of a screen: said, found, number, facts, proof, groups of rows |
| `Header`, `Search`, `Mark` | menu, search with its answers, logo |
| `readInput` | tells an address, a file, a secret and unknown text apart |
| `createStore` | the `store` of the shell: watch list, contracts and receipts, only in this browser; secrets are dropped; `keep` says when a browser is full or a file is over 128 KiB; one call deletes all |
| `HIDDEN` | places without a real source: the menu, the search and the router skip them |
| `ScreenProps` | what the shell gives to a screen: engine, newest block, route, store |
| `useNow` | the current time for the age of a block, moving while the page is open |
| `format…`, `short…`, `estimateTime` | exact amounts and counts, sizes, times, durations, both ends of an address or a root |

`VerdictCard` is the old plain markup. It goes away with the last screen that uses it.

### Drawn digits

`digits.ts`, `cut.ts` and `depth.ts` need neither a page nor React.

- `digit`, `inked`, `moved`, `ring`, `one`: SVG paths for an exact cell. `cut`, `stems`, `shares`: cells and strokes of a number.
- `unclosed` is the one that closes into a zero. It answers with `path` and with `edge`, `bend`, `cut`, which made its edges.
  The landing page makes the middle line of the stroke with them, without a copy of the file; `digits.test.ts` shows how.
- `sure`, `share`, `words`: what a balance says about itself. They get the choice, the share of the state that is read and its
  size from the screen. `DEPTH` holds the labels of the choice.
- `drawn.json` holds the answers of the original drawing. Change it only when the design changes.

## Depends on

src/contracts.

## Notes for the worker

- The source is `docs/spec/sources/design/app/`, the rules are in `rules/` next to it. Carry drawing, number and motion over
  nearly word for word. React does not touch what is inside a number or an animation.
- No requests and no checks. The word "verified" and the black ink appear only for the status `verified`.
- Every sentence about the whole chain depends on `trust.kind`.
- With reduced motion the last frame is shown at once.
