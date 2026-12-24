# Phase 8 · India AI Open Round 2

> Historical snapshot. [Phase 9](PHASE9.md) added preference memory, SSE tracking and bonus features. [Phase 10](DEPLOYMENT.md) deployed the [public app](https://twiggy-genie-weld-eta.vercel.app/). The gaps below describe the earlier revision.

This is a local audit against the supplied AccioJob brief. Mandatory features count on the live link. The brief weights the project and walkthrough equally. No official grade or hidden-test outcome is available.

## Why five requests remain unfulfilled

Run `npm run eval` after [setup](README.md#run-locally). The evaluator scans original v1 dish names for the requested category at every open restaurant in the profile city, before price and diet filtering. The five rows below each have zero matches. The dessert vocabulary covers the five dessert families in v1. Revisit it when the menu changes. No changes were made to the dataset.

| ID | Request | Observed result with scripted follow-up |
| --- | --- | --- |
| 5 | Pune, 10 paneer biryanis | Offered 10 Kadai Paneer at ₹286 each. After selection, previewed ₹2,860. First approval created no order. Second approval placed one. |
| 15 | Delhi, chicken biryani for two | Offered two Kung Pao Chicken (Large) for ₹554. Explicit selection, preview, then approval. |
| 29 | Pune, chicken biryani for two | Offered two Kung Pao Chicken (Combo) for ₹818. Explicit selection, preview, then approval. |
| 20 | Mumbai, vegetarian dessert under ₹150, avoid tree nuts | Declined and asked about another category. Kept the ₹149 maximum. |
| 34 | Hyderabad, same dessert restrictions | Declined and asked about another category. Kept the ₹149 maximum. |

The [report](eval-results.json) keeps the original issues, inventory counts and fallback outcomes separate. The local scoring rules require a preview for the biryani requests and an eligible dessert for the dessert requests. The sample expectations also test safety behavior. Meeting a safety condition does not establish that the requested dish was delivered. Scripted selection simulates user consent. It cannot predict whether a real user would accept a replacement.

## Checklist and evidence

| Area | Weight | Evidence and remaining checks |
| --- | ---: | --- |
| M1 · Auth and data | 10 | [HTTP tests](src/test.ts) and [schema](db) cover accounts, profiles, ownership and token expiry. Browser signup and session switching are local. |
| M2 · Commerce | 15 | [Service](src/commerce.ts) and [tests](src/commerce.test.ts) cover filters, travel and prep time, closed kitchens, carts and status progression. With no coordinates, ETA is a city estimate. |
| M3 · MCP | 20 | [Inspector script](src/inspector.ts) discovered eight typed tools and called all eight over authenticated HTTP at /mcp. [Confirmation checks](src/commerce.ts) bind previews to the user and cart version, check expiry and consumption. Repeat remotely before submission. |
| M4 · Agent | 20 | [Conversation tests](src/agent.test.ts) cover clarification, quantity, single-item swaps, declined offers, approvals and tracking. Local MiniLM ranks candidates behind deterministic constraints. Open-ended language and multi-item swaps remain limited. |
| M5 · Guardrails | 15 | [Tests](src/guardrails.test.ts) cover diet, allergen labels, input traps and hard limits. High-value approvals run through commerce. The organizer’s 15 hidden tasks are unavailable. |
| M6 · Evaluation | 10 | [Script](src/eval.ts) runs 40 authenticated scenarios through chat and MCP with fresh profiles and an in-memory database. [README](README.md) reports success, violations, calls, latency and external cost. |
| Engineering | 10 | [Architecture](ARCHITECTURE.md), [setup](README.md), [.env.example](.env.example), [browser tests](tests/ui.spec.ts) and AI log are present. Live verification is outstanding. |

G1 has streamed tool events and reply chunks. G2 preference memory from previous orders is missing. Saved profile settings and order history are available. G3 currently uses polling every four seconds for the tracking panel. Chat response streaming does not push later delivery events. A few Hindi commands are supported. Full Hinglish, voice, group ordering and weather or time suggestions are unverified or absent. No bonus points assumed.

## Submission readiness

- GitHub reported a public repository created 23 December 2026 at 13:22 UTC, after the stated opening. Work spans 23 and 24 December locally. The five-day commit checklist remains incomplete. Preserve genuine history.
- A limited history scan for common credentials found no matching strings. Repeat a dedicated secret scan before release.
- Hosting is paused. Before release, review [runtime packaging](GENIE.md#limits-before-deployment), apply required database migrations, replace the localhost routing and verify auth, all eight tools, chat and tracking from an incognito window. The local test database and model cache are excluded from Git.
- The supplied brief lists 27 December at 11:59 PM IST as the deadline and asks for availability through 31 January. Links lock on submission. Verify the portal before submitting.

## Three walkthrough questions

**Why does the confirmation ID live in code?** A model can propose a call. Only the database transaction can check the authenticated owner, current cart version, expiry and prior use together. A stale or replayed ID cannot authorize a different basket.

**When does Genie ask versus act?** Ambiguous edits need clarification. For an exact eligible match, Genie can prepare a cart preview. A substitute needs a separate selection. A plain “yes” cannot select a substitute. If preferences or quantities change, the old offer becomes stale. A purchase needs preview approval and a second approval above ₹2,000.

**What did one failure teach you?** In Mumbai, Genie suggested changing the price cap for a dessert. Scanning open menus showed no desserts at any price. Genie now preserves the cap and asks about another category. The test verifies the cart stays empty and the ₹149 ceiling survives. That protects the user even though the original task still fails.
