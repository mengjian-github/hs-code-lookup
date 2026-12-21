# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-21 · Maker chose build: `next build` compiles with zero TypeScript/RSC errors so the version can deploy. Every error is a page written against a component API or content shape that doe — why: The build check failed at the code layer: ~24 TypeScript/RSC errors, all in components/native pages calling component exports, props and content shapes that don't exist in the repo (ContactPage/PricingPage import a non-existent `Page` expor (from run_9ce787a6-6a0)

## Open issues
_(none yet)_

## Lessons
- 2026-12-21 · Pages under components/native must be written against the shared components' real exports/props and the real content shape: Body.tsx exports `Body` (not `Page`), Layout's `Section` requires `title`+`action`, pages must p — why: The build check listed ~24 TypeScript/RSC errors, all of pages calling component APIs or content fields that don't exist in the repo; nothing was deployed. (from run_9ce787a6-6a0)
