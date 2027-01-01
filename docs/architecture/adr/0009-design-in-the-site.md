# ADR-0009: How the finished design lives in the site

- Status: accepted
- Date: 2027-01-01
- Decided by: naezo

## Context

The spec now contains a finished design: 13 screens and a landing page in plain JavaScript, with its own font, drawn digits
and motion. The site has to look and move the same. React stays. Two people build screens on one foundation.

## Options

1. Rewrite everything as React components. Drawing and motion would have to be invented again.
2. Ship the design as it is, without React. The spec promises React, and the screens would lose typed data.
3. Keep the drawing and the motion as plain TypeScript, and let React hold the screens and the data.

## Decision

Option 3.

- Two pages built by Vite: `index.html` is the landing page at `/`, `app/index.html` is the app at `/app/`. Screens are
  chosen by the hash: `#check`, `#address-o1…`, `#portfolio`, `#find-<text>`. Any static server can serve the site.
- `src/ui` holds the foundation once: font, inks, digits, number, motion, the sheet of a screen, header, search, the lists kept
  in the browser and the recognition of addresses and secrets. Drawing and motion are plain TypeScript, carried over nearly
  word for word. Thin React components wrap them and never touch what is inside a number or an animation.
- A screen gives `Sheet` its data: two sentences, a number, facts, proof, rows. It holds no layout of its own.
- The landing page is static HTML plus `startLanding(document)`, without React: it is readable with no scripts. Digits come
  from `src/ui`; the one difference of its variant stays in `src/modules/landing`.
- Styles are plain CSS with variables. No CSS framework, animation or component library.
- One function turns a status into an ink. Black is returned only for `verified`.
- The font Archivo (OFL 1.1) is served from our own address, with the text of its license beside it. This narrows ADR-0006:
  nothing is loaded from other servers, and our own font is allowed.
- `Engine` gets `checkTip()` for the screen Check: the newest block, the trust, the measured cost and finished stages.
- "From block 0" and "no server was trusted" appear only when the trust is `history_step`. With a checkpoint the sentence
  names the checkpoint and its publisher.
- A place without a real source (prices, token items, `@name`, wallet, Name, Vaults) is carried over but not reachable: one
  list of hidden places in `src/ui` is read by the menu, the search and the router.

## Consequences

- Dependencies: none.
- Affected modules: ui, site, landing, docscreens, engine. Contract: `Engine.checkTip`, `TipResult`.
- Header checks cost about 4 ms each, so the engine keeps the chain of the last tip and uses it for every address. A screen
  repeats a check no more often than every 30 s, and no more often than ten times its duration.
- The Lie lab and the frozen proof need more of `Engine`. That is a separate decision before those screens.
