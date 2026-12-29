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
- 2026-12-28 · Live production (hscode-lookup.com) still has literal __SET_AFTER_STRIPE_SETUP__ as all four PAYMENT_PRICE_IDS, and the owner's live Stripe account has 0 products/prices/coupons tagged shipsite_project_id=prj_cf96174f-4e — why: Verified 2026-12-28 with live Stripe API scan (174 products, 0 matching project metadata) and GET https://hscode-lookup.com/api/pay/status (products show placeholders); production sales must stay unconfirmed until an authorised setup creates/tags the four appr (from run_c91b1749-282)
- 2026-12-28 · hscode-lookup.com live release ver_e8f72c1c-3af answers GET /api/pay/status with an empty 200 because the deployed worker returns payStatus(env) (a plain object) instead of json(payStatus(env)); the fix is already in the — why: Verified 2026-12-28: domain and workers.dev both return 200 with 0 bytes; deployed version 4817513e content shows `return payStatus(env)` while the source has `return json(payStatus(env))`. (from run_805490c7-c07)

## Lessons
- 2026-12-21 · Pages under components/native must be written against the shared components' real exports/props and the real content shape: Body.tsx exports `Body` (not `Page`), Layout's `Section` requires `title`+`action`, pages must p — why: The build check listed ~24 TypeScript/RSC errors, all of pages calling component APIs or content fields that don't exist in the repo; nothing was deployed. (from run_9ce787a6-6a0)
