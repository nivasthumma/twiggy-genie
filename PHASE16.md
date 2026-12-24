# Phase 16 submission audit

This is the historical pre-release audit. See [Phase 17 production verification](DEPLOYMENT.md) for current status.

The supplied AccioJob brief requires live functionality. These are local results unless a public check is explicitly identified. Hidden tasks and interview scoring are unavailable.

## Required work

| Requirement | Evidence |
| --- | --- |
| M1 account and profile | Auth, ownership, session expiry and isolated history tests. Use Sign in and Create an account with a unique email and password of at least 12 characters. Guest access requires no credentials. |
| M2 commerce | Filter, ETA, cart and simulated order lifecycle tests in src/commerce.test.ts. |
| M3 MCP | Inspector discovered all eight typed tools and called each with a fresh evaluator token. Windows Node 24.19 crashed on Inspector shutdown, so the CLI ran with INSPECTOR_NODE pointing to Node 22.24. The application ran on Node 24. |
| M4 agent | Multi-turn edits, clarification, explicit review, confirmation and cancellation covered by agent and browser suites. |
| M5 safety | Diet, allergens, injected menu data, limits and second approval above INR 2,000 covered locally. |
| M6 evaluation | 35/40 task successes, five unavailable-category fallbacks and zero detected violations. See README and eval-results.json for calls, latency and cost. |
| Extras | Streaming traces, history suggestions, server-sent events, group links, Hinglish, time-based suggestions and simulated speech-adapter tests. Physical microphones and screen readers were not tested. |

## Final local verification

- 43 backend tests and 15 Chrome journeys passed, including checkout, cancellation, account isolation, memory, keyboard focus return, reduced motion and mobile restaurant artwork. The first run exposed focus loss on dialog dismissal and a mobile test that used a desktop-only control. Both were corrected before rerunning all 15.
- Both the Next.js production build and local static export succeeded. A clean Chrome session on the exported app loaded 18 restaurants for the initial profile and requested the compressed image. This preview uses a temporary database.
- Reproduce with npm test, npm run inspector, npm run eval, npm run build and npm run test:ui after README setup. Use TWIGGY_STATIC=1 for the separate static export build. The local preview is independent of hosted PostgreSQL.

## Interface checks

Home shows the active city, diet and budget, caps the spicy prompt at the lower of INR 300 and the user budget, and offers a fresh suggestion after a previous order. The optional three-step tour supports Escape and reduced motion. The primary food image uses WebP at 228,656 bytes instead of a 2,442,790-byte PNG, a 90.6% reduction in that image payload. The original source PNG remains in the repository. Local SVG illustrations load lazily and do not claim to be photos. No claim is made about real-world mobile latency or full WCAG conformance.

## Release checks

- GitHub reported nivasthumma/twiggy-genie as public. Earliest local commit was 23 December 2026. The public GitHub API reports creation on December 23, 2026 at 13:22:35 UTC, after the December 21 unlock. Local commits span December 23 and 24 only. This falls short of the five-day checklist. Keep the actual history intact.
- A limited signature scan across 12 local commits and 143 distinct blobs found no matching common credential patterns or tracked private environment paths. It skipped binary image content and cannot establish that all secrets are absent.
- A fresh Chrome session loaded the existing public homepage with HTTP 200 and a message box. That version predates Phase 16.
- Before publishing, apply migration 006 to the intended PostgreSQL schema as documented in DEPLOYMENT.md. Publish the reviewed source and deploy the matching revision. Repeat browser, Inspector and evaluation checks against the release URL. Keep the service available through January 31 as required by the supplied brief.
- The pasted deadline reads December 27 at 11:59 PM IST. Verify portal availability before submission. Links lock on submission. The candidate must independently verify the solo-work declaration and be ready to explain the code.

## Three-line draft

Twiggy Genie finds food, checks dietary constraints and previews simulated orders for confirmation.
Next.js, Express, PostgreSQL and eight typed MCP tools power the chat, cart and live order updates.
Next I would improve unavailable-item suggestions and measure them with more multilingual test cases.
