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
| `styles.css`, font | inks, type and grid as CSS variables; Archivo with its license in `public/fonts/` |
| `digits`, `cut`, `depth`, `motion` | plain TypeScript: drawn digits, clipping, easing and timing |
| `BigNumber`, `SmallNumber` | React wrappers around the drawn number |
| `inkOf(status)` | the ink of a status; black only for `verified` |
| `Words`, `Action`, `CopyAction`, `Choice`, `Field`, `Track` | sentences and controls |
| `Sheet` | the sheet of a screen: said, found, number, facts, proof, groups of rows |
| `Header`, `Search`, `Mark` | menu, search with its answers, logo |
| `readInput` | tells an address, a file, a secret and unknown text apart |
| `store` | watch list, contracts and receipts, only in this browser; one call deletes all |
| `HIDDEN` | places without a real source: the menu, the search and the router skip them |
| `ScreenProps` | what the shell gives to a screen: engine, newest block, route, store |
| `useNow`, `formatNoid` | the current time for the age of a block, moving while the page is open; exact amounts |

`VerdictCard` is the old plain markup. It goes away with the last screen that uses it.

## Depends on

src/contracts.

## Notes for the worker

- The source is `docs/spec/sources/design/app/`, the rules are in `rules/` next to it. Carry drawing, number and motion over
  nearly word for word. React does not touch what is inside a number or an animation.
- No requests and no checks. The word "verified" and the black ink appear only for the status `verified`.
- Every sentence about the whole chain depends on `trust.kind`.
- With reduced motion the last frame is shown at once.
