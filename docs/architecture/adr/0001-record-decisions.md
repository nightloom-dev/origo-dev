# ADR-0001: Record decisions as ADRs

- Status: accepted
- Date: 2027-01-01
- Decided by: Longhaul template

## Context

Agents forget decisions once their context is compacted and then make contradicting ones. State has to live in files.

## Decision

Every architectural decision is a file `adr/NNNN-slug.md` based on `0000-template.md`.
A worker does not decide: it files a `decision` task and the lead writes the ADR (skill `write-adr`).
A rule becomes an invariant only if a machine can check it (`check:`).

## Consequences

- `hydrate` shows the lead the titles of all ADRs and a worker the ADRs its task mentions.
- A new dependency or a changed contract needs an ADR.
