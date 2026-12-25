# Production handoff · 24 December 2026 IST

[Public application](https://twiggy-genie-weld-eta.vercel.app/) · [Recorded HTTPS results](live-results.json)

## Phase 24 release

Vercel deployment dpl_3xi7rtGjPkR7kiSjy3hmyurmcKtt serves [release commit 6d5f15c](https://github.com/nivasthumma/twiggy-genie/commit/6d5f15c). The follow-up commit records verification results. Migration 007 was committed in the twiggy_live schema on Neon. The migration created favorites and the recent active orders index. The catalog retained 120 restaurants, 3,000 dishes and 40 intents.

MCP Inspector discovered and called all eight tools on the public endpoint. All 40 distinct intent IDs ran over HTTPS. The 35 successes exclude three approved substitutes and two declined requests. The five missing categories were independently checked across open and closed venues. No constraint violations were detected.

All 22 Chrome journeys passed on the public URL, including group ordering, mobile checkout, favorites, spending and SSE tracking. Speech APIs used test doubles. Chrome incognito opened the public site without prior cookies, added a masala dosa as a guest and displayed the confirmation preview, recommendation explanation and five safety checks. The response included frame protection.

## Release design

1. The existing Neon database has a dedicated schema named `twiggy_live`. The production role needs access to it. Run `CREATE SCHEMA IF NOT EXISTS twiggy_live` once in the intended database and set `TWIGGY_SCHEMA=twiggy_live` and a pooled TLS `DATABASE_URL` in both the migration shell and the Production environment. Never expose either as a public Next.js variable.
2. After the local dataset setup, run `npm run seed:hosted` with those variables. It verifies all fixture rows, then applies missing migrations. The deployed function uses migrate=false. Production verified migration 007, 120 restaurants, 3,000 dishes and 40 intent fixtures.
3. Vercel uses the repository root, Other preset and [vercel.json](vercel.json). The build verifies MiniLM and tokenizer checksums and exports the Next.js interface into web/out. Only that directory is served as static content. API and MCP traffic goes to the same Node function in Singapore. The function bundles the private inference assets and WebAssembly runtime. The local Next proxy is disabled during export.
4. This release was deployed from the CLI. GitHub pushes do not automatically redeploy it. Verify the linked project with `vercel project inspect` before any authorized release. Check the build logs and rerun the live tests after changing runtime or routing.

## Reproduce the live checks

From the repository root with Node, Chrome, dependencies and original ZIP installed, use PowerShell. These tests create disposable profiles and simulated orders on the public app. Run against an authorized test target only. See [Windows Inspector notes](MCP.md) for the CLI-only Node 22 override.

```powershell
$env:TWIGGY_LIVE_URL = 'https://twiggy-genie-weld-eta.vercel.app'
npm run inspector
npm run eval
npm run test:ui
Remove-Item Env:TWIGGY_LIVE_URL
```

Without this variable, the tests start isolated local servers. The live evaluator creates a fresh profile per case and counts orders through authenticated GET /api/orders before and after approval. It uses four concurrent scenarios. The original ZIP supplies the independent inventory and price checks. The model label “local” means inference within the service process. It does not refer to a laptop server.

## Walkthrough

**Why keep confirmation in PostgreSQL?** The agent cannot authorize its own purchase. The checkout transaction locks and verifies the preview owner, current basket, expiry and single use. A group addition changes the version. Above ₹2,000, one approval records a challenge and another completes checkout.

**How does Genie decide whether to act?** An ambiguous edit gets a question. Eligible dishes are ranked using MiniLM. An exact choice can enter a cart preview. A replacement requires explicit selection before preview. A separate approval places the simulated order.

**Explain a failure.** Mumbai had no dessert on an open menu. Raising ₹150 would not have helped. Genie now preserves the cap and asks about another category. The evaluation records this as an unmet request and separately checks the fallback.

**How was production verified?** Inspector discovered all eight typed tools and called each over HTTPS, ending with tracking and cancellation. The 40-case run and browser suite use the same public origin. See the README for metrics and [Phase 9](PHASE9.md) for feature details.

## Operational limits

The Phase 24 Vercel function build again reported TS2688 for Node type definitions in the function transpilation step but completed and served requests. Repository type checks pass. Investigate type resolution in the isolated function transpiler before the next upgrade. The preview and production schemas share a Neon database and role. Shared infrastructure, provider quotas, in-process rate limits and test account retention need monitoring. Speech adapters are simulated in automated tests. Orders use fixture data and never dispatch real deliveries.
