# Module ui

- Owner: naezo (see OWNERS)
- Paths: `src/ui/`; tests next to the code, of the styles in `tests/ui/`
- Contracts: types in `src/contracts`
- Related ADRs: ADR-0006, ADR-0009, ADR-0010

## Purpose

The base of all pages.

## Public API

React modules import `src/ui`. The landing page has no React and imports `digits`, `cut`, `motion`, `format` and `readInput`
directly: they must not import React.

| Part | What it is |
| --- | --- |
| `inks.css` | font, five inks, bare links, buttons and fields; the landing page takes only this file |
| `styles.css`, font | inks, type and grid as CSS variables; Archivo with its license in `public/fonts/` |
| `digits`, `cut`, `depth`, `motion` | plain TypeScript: digits, clipping, easing, timing |
| `BigNumber`, `SmallNumber` | React wrappers around the drawn number |
| `inkOf(status)` | the ink of a status; black only for `verified` |
| `Words`, `Action`, `CopyAction`, `Choice`, `Field`, `Track` | sentences and controls |
| `Sheet`, `ProofAction` | the sheet of a screen and what opens its proof |
| `Header`, `Mark` | menu with the search and its answers inside; logo |
| `readInput` | tells address, file, secret and unknown text apart |
| `createStore` | watch list, contracts, receipts, only in this browser; drops secrets; `keep` says when the browser is full or a file over 128 KiB; one call deletes all |
| `HIDDEN` | places without a real source: the menu, search and router skip them |
| `ScreenProps` | what the shell gives to a screen: engine, newest block, route, store |
| `certificate`, `savedPage`, `prepare` | a `FrozenResult` as a PDF and as an HTML page |
| `cardOf`, `ShareCard` | the picture for X of a verified block |
| `useNow` | the moving current time |
| `format…`, `short…`, `estimateTime` | amounts, counts, sizes, times, dates, durations, ends of a root or address |

`VerdictCard` goes away with its last screen.

### Drawn digits

- `digit`, `inked`, `moved`, `ring`, `one`: SVG paths for a cell. `cut`, `stems`, `shares`: cells and strokes of a number.
- `unclosed`: the one that closes into a zero, its `path` and the `edge`, `bend`, `cut` of its edges, from which the landing
  page draws the middle of the stroke, see `digits.test.ts`.
- `sure`, `share`, `words`: what a balance says about itself, from the choice (labels in `DEPTH`), the share of the state
  that is read and its size.
- `drawn.json`: the original drawing. Changes only with the design.

### Numbers

`num.ts` holds the drawing and the motion, `number.tsx` the React side. React never redraws the inside.

- `BigNumber` fills its box: give the box a height, the margin is `--m`. One per screen.
  - `number`: a whole number as text. Anything else (`1.5`, `15 NOID`) throws; the exact amount belongs to the facts.
    `label`: words for a screen reader.
  - Several numbers in one line: `number={shares([{ text, share }], gap)}` with a `label`.
  - `proven`: the only way to black. `share` (0…1): the part that is checked so far; it stops short of black.
  - `truth`: what the device found instead, `''` if it only knows that the number is false; `onFall` when the digit gives way;
    `old`: the answer is old, so no digit is black and the false ones stay fallen. `Sheet` sets it when `stale`.
  - `mine`: no server has said it. `keep`: digits that stay keep their black, only for a new block; `share` is not drawn then.
    `free`: nothing is written under the first digit. `apart`: the plates stand apart. `tall`: the full
    height while scrolling makes the box lower.
  - `ref` has `pull(-1…1)`, `rest(open)`, `again()` and `most` for a finger and a second check.
- `SmallNumber`: `number`, `ink` (`server` if not said), `up` while it stands in the big place, `height` (20).

### Sentences and controls

- `Words` gets the sentences and their inks. A line without room breaks elsewhere.
- `Action` is a link with `href`, else a button. `run` throws `{ said: 'why' }` on failure, and the button says it.
- `Choice` is controlled by `value`. Arrows pick the next word.
- `Field` gives `ref` and every other prop to its input. The screen writes errors beside it.
- `Track` takes `open` and gives the focus back on closing. Pass its children while closed too, or they
  vanish early. Escape belongs to its opener; `Sheet` does it for its proof. With `back={false}` the focus is
  left to whoever closes it. New content in an open track needs a new `what`: the page
  moves to it, and the focus goes back to its opener.

### Header and search

- `Header` is the whole `<header>`, one per page. `at` is the word of the open screen, `offline` changes what the field asks for.
- `said` and `proven` are heights. The letters of `Mark` join when `proven` comes, so pass `null` while the first check is on the
  screen.
- An address goes to `#address-…` by itself. Files, also pasted as text, go to `open(bytes)`, never into the address of the
  page. It opens the screen, or answers why it cannot.
- A secret is erased before the next draw and goes to nobody.
- The `search` ref: `ask(text)` for text from the page address, `read(file)` for a dropped file.

### Sheet

A screen is one `Sheet` in its `main` and hands over data only: see `src/ui/sheet.example.tsx`, all six states.

- `said`, `found`: the two sentences, `\n` at a pause. They are black when `big.proven`, else olive and ultramarine; `saidInk` and
  `foundInk` say otherwise, as for a forged number (`found` is `proven`). `note`, `noteInk`: one more sentence.
- `big`: the props of `BigNumber` that are words (`number`, `proven`, `share`, `truth`, …). Without it there is no number.
- `stale`: the server does not answer or is behind. The number, the rows and the default inks of the sentences lose their black.
  Inks you give (sentences, facts, cells, proof lines) stay: give `server` then.
- `facts`, at most five: `{ name, text, ink }`. The ink has no default. A control as `text` takes none.
  `text: null` is a fact that is not checked, such as `coins: null`: the sheet writes "Not checked" in grey. Never write `0`
  or `''`, which waits for an answer. `widths`: shares of the width when facts belong to parts of the number. `captions`:
  something else there.
- `proof`: `{ sent, checked, after }`, lines like facts. Without it the number does not open. `<ProofAction />` goes into the tools.
- `extra`: a form or a card, open while it is there; two of one kind need a `key` each. `own`: readable without a network.
- `tall` (.28): share of the window. `poster` (0…1): the number stands on the lower edge of the first screen.
- `groups`: `{ before, name, head, rows, after }`. `before` is a `<div className="tools">` with an `h2` and actions. Write `false`
  for a group that is not there, and the others keep their state. A head `[head, word]` puts the word before the cell on a phone.
- A row: `id` (unique), `name`, `ink` (`server` if not said), `cells` (text, or `{ text, ink, span }`), `number` (`''` while
  unknown, absent for no place), `price` (never black), `stays` (drawn in full while chosen). With `href` it is a link, with
  `run` an action, with `still` only words. Any other row calls `choose(id)`, the chosen one too: keep the id in state,
  give it back as `chosen`, and change `big` and the sentences.

### Certificate and saved page

Both give `null` unless every verdict is `verified`, and never print `says` or `said`. Under one NOID the headline names
the sum and no number is drawn. `savedPage(result, file?)` has no script and no check, so its words stay olive; `file` is
a link in it. Call `prepare()` early: without its font saving offline throws.

## Depends on

src/contracts.

## Notes for the worker

- The source is `docs/spec/sources/design/app/`, the rules in `rules/` beside it. Carry it over nearly verbatim.
- No checks. No requests but our own font for the saved page. "Verified" and black are only for the status `verified`.
- Every sentence about the whole chain depends on `trust.kind`.
- Reduced motion shows the last frame.
