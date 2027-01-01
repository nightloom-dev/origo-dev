# ADR-0006: React and Vite for the site

- Status: accepted
- Date: 2027-01-01
- Decided by: naezo

## Context

The spec names React pages and a Web Worker. Two people build screens in parallel and need shared components.

## Decision

- `react`, `react-dom` for the screens; `@types/react`, `@types/react-dom` for types.
- `vite` with `@vitejs/plugin-react` builds the page, the worker and the address of the `.wasm` file.
- `jsdom`, `@testing-library/react` and `@testing-library/user-event` for tests of screens. They are allowed now and are added
  to `package.json` by the first task that uses them.
- No router, state library, CSS framework or component library: five screens and one worker do not need them. The screen is
  chosen by the hash of the address, so the site works from any static server.
- Nothing is loaded from other servers: no fonts, analytics or CDN. Our own font and the two pages: ADR-0009.

## Consequences

- Dependencies: the nine packages above.
- Affected modules: engine, ui, site, docscreens.
