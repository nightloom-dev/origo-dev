# Module ui

- Owner: naezo (see OWNERS)
- Paths: `src/ui/`; the tests are next to the code, the one of the styles is in `tests/ui/`
- Contracts: types in `src/contracts`
- Related ADRs: ADR-0006, ADR-0009

## Purpose

The foundation of every screen and of the landing page. It is written once, here.

## Public API

React modules import `src/ui`. The landing page has no React and imports the plain files directly, so `digits`, `cut`,
`motion`, `format` and `readInput` must not import React.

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
| `Header`, `Mark` | menu with the search and its answers inside; logo |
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

### Numbers

`num.ts` holds the drawing and the motion (`Big`, `Small`), `number.tsx` the React side. React hands over values and never
redraws the inside; the same node stays until the number leaves the page.

- `BigNumber` fills its box: give the box a height, the margin is `--m`. One per screen.
  - `number`: whole number as text, made by a format from a bigint. Anything else (`1.5`, `15 NOID`) throws, because without its
    point 1.5 would be drawn as 15. The exact amount with its fraction belongs to the facts. `label`: words for a screen reader.
  - Several numbers in one line: `number={shares([{ text, share }], gap)}` with a `label`.
  - `proven`: the only way to black. `share` (0…1): the part that is checked so far; it stops short of black.
  - `truth`: what the device found instead, `''` if it only knows that the number is false; `onFall` when the digit gives way.
  - `mine`: no server has said it. `keep`: digits that stay keep their black (a new block). `free`: nothing is written under the
    first digit. `apart`: the plates stand apart. `tall`: the full height while scrolling makes the box lower.
  - `ref` has `pull(-1…1)`, `rest(open)`, `again()` and `most` for a finger and a second check.
- `SmallNumber`: `number`, `ink` (`server` if not said), `up` while it stands in the big place, `height` (20).

### Sentences and controls

- `Words` gets the sentences and whose words they are. It measures them itself, so a line that has no room breaks elsewhere.
- `Action` is a link with `href`, else a button. `run` throws `{ said: 'why' }` when it cannot be done, and the button says it.
- `Choice` is controlled by `value`. An arrow goes to the next word and picks it.
- `Field` gives `ref` and every other prop to its input. An error is a sentence beside it, written by the screen.
- `Track` takes `open` and gives the focus back when it closes. Keep passing its children while it is closed, or they vanish
  before it has closed. Escape belongs to the screen. With `back={false}` the focus is left to whoever closes it.

### Header and search

- `Header` is the whole `<header>`: `Mark`, the search and the menu without the places in `HIDDEN`. One per page. `at` is the word
  of the open screen, `offline` changes what the field asks for.
- `said` and `proven` are heights. The letters of `Mark` join when `proven` comes, so pass `null` while the first check is still
  on the screen.
- An address goes to `#address-…` by itself. Files and receipts pasted as text go to `open(bytes)`, never into the address of the
  page. It opens the screen and answers nothing, or answers with the sentence that says why the page cannot use the file.
- A secret is erased before React draws the field again, and is handed to nobody.
- The `search` ref has `ask(text)` for a text from the address of the page, and `read(file)` for a file dropped on the page.
- `/`, Escape and the arrows are handled here.

## Depends on

src/contracts.

## Notes for the worker

- The source is `docs/spec/sources/design/app/`, the rules are in `rules/` next to it. Carry drawing, number and motion over
  nearly word for word. React does not touch what is inside a number or an animation.
- No requests and no checks. The word "verified" and the black ink appear only for the status `verified`.
- Every sentence about the whole chain depends on `trust.kind`.
- With reduced motion the last frame is shown at once.
