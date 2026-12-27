# Twiggy Genie

[Open the live app](https://twiggy-genie-weld-eta.vercel.app/) · [Deployment and walkthrough](DEPLOYMENT.md) · [Live results](live-results.json)

## Live features

See [collaborative ordering](PHASE29.md) for the shared budget, per-person amounts, conflict warnings, live group panel and migration 008. See [restaurant map and radius controls](PHASE28.md) for the Phase 28 Discover view. Open **Build a request** to compose an English or Hinglish draft with a price cap and optional deadline. [Ranked substitutes and consent](PHASE27.md) explains the unavailable-food cases and how to reproduce them locally.

## Phase 29 public verification

The public MCP endpoint is `https://twiggy-genie-weld-eta.vercel.app/mcp`.
Use `https://twiggy-genie-weld-eta.vercel.app/api` for the PowerShell base below.
Keep the returned bearer token active until testing is complete. Inspector verified
discovery and all eight calls including checkout, tracking and cancellation.
Five targeted Chrome journeys passed on the public release, including shared checkout in separate browser sessions, the bilingual builder, two substitution flows and mobile restaurant maps. The full local suite passed 71 backend tests and 26 browser journeys. See [release notes](DEPLOYMENT.md) for build diagnostics.

| Live evaluation | Result |
| --- | ---: |
| Original tasks satisfied | 35/40 (87.5%) |
| Verified fallbacks, counted separately | 5/5 |
| Detected constraint violations | 0 |
| Mean tool calls | 6.72 |
| Mean first chat response | 692.90 ms |
| Mean total chat time per case | 896.15 ms |
| External model API spend | $0 |

Four scenarios ran concurrently over HTTPS. Times include network transit for chat,
excluding profile setup, order verification requests and user think time. MiniLM
runs inside the function. Compute, hosting and database usage are excluded.


Next.js food ordering assistant with a TypeScript agent, eight MCP tools, Express and PostgreSQL.
See the [frontend demo and AI walkthrough](FRONTEND.md). After setup run `npm start` and `npm run dev` in separate terminals.
See [Commerce API and PowerShell demo](COMMERCE.md) for search, carts, checkout and tracking.
The [MCP connection guide](MCP.md) covers all eight tools and Inspector tests.
See [Phase 5 guardrails](GUARDRAILS.md) for hard limits, approval flow and tests.
[Genie chat and evaluation guide](GENIE.md) covers POST /api/chat, streaming,
model setup and the eight-tool walkthrough. The live deployment uses hosted PostgreSQL.

## Reviewer access and feature status

For a live MCP test, use the PowerShell example under [Try the API](#try-the-api) with `$base = 'https://twiggy-genie-weld-eta.vercel.app/api'`. Each `POST /api/eval/token` issues a fresh identity. Use its token as a Bearer credential for Streamable HTTP at `https://twiggy-genie-weld-eta.vercel.app/mcp`. Run the logout line only after completing the tool calls.

The eight tool names are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. Pass the confirmation ID returned by preview to checkout after explicit approval.

Use **Masala dosa** in a fresh browser tab for a guest demo. For a login test, choose
**Sign in** then **Create an account**, enter a unique test email and a new password
of 12–128 characters, sign out, then sign back in. No shared account is seeded.
For API and MCP tests use the fresh token flow below. See [.env.example](.env.example)
for configuration. Local mode needs no hosted database or paid model key.

[Phase 8 audit and walkthrough](AUDIT.md) covers M1–M6, optional features and release gaps.

## Phase 9 · Local feature demo

See [the Phase 9 walkthrough](PHASE9.md) for history-based recommendations, time-of-day suggestions, Hinglish, browser voice controls, group links and live order events. Local startup applies migrations through 008.  [The Phase 8 audit](AUDIT.md) is a historical snapshot.

## Phase 29 local results

[AccioJob criteria and security review](PHASE23.md) covers the five catalog gaps and pre-deployment checks. Codex helped refine responsive controls, the spending query, trace rendering, security headers and regression tests.

[Demo and implementation guide](PHASE22.md) covers explainable ranking, server safety checks, MCP inspection, interactive tracking and spending insights.

The production build, 71 backend tests, 26 browser journeys and all eight MCP Inspector calls passed locally. See the [meal planner walkthrough](PHASE20.md) and [conversation demo](PHASE19.md) for the workflows and limitations. Speech input and output used test doubles.

Run `npm run eval` after setup. [Per-intent results](eval-results.json)
cover all 40 records with local quantized MiniLM ranking and scripted approvals.

| Measurement | Recorded run |
| --- | ---: |
| Task success | 35/40 (87.5%) |
| Detected constraint violations | 0 |
| Mean tool calls per case | 6.72 |
| Mean first reply | 921.63 ms |
| Mean scenario latency | 988.65 ms |
| External inference cost | $0 |

Five cases had zero open menu items in their requested category. All five
had a verified fallback, counted separately from task success. The expanded
run includes substitute checkout turns and cart version checks. Timings
vary with local load.

The first responses included 17 previews, 15 proposed alternatives, six
clarifications and two refusals. IDs 5, 15 and 29 lacked the requested
biryani. IDs 20 and 34 had no eligible dessert under ₹150. An approved
substitute in case 5 triggered two approvals for ₹2,860. It did not count
as fulfilling the original order. Cost excludes local hardware.
The optional generative planner was tested with a stub only.

Use POST /api/eval/token as shown below. Connect via Streamable HTTP at
`http://127.0.0.1:3001/mcp` with `Authorization: Bearer <token>`.
For hosted use, replace the local origin with the deployment URL.

## Run locally

Use Node.js 24 and [the original v1 ZIP](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip).
From the repository root, replace the example path with your download.

```sh
npm ci
npm run model
npm run seed -- "/path/to/1797832421911-twiggy_genie_v1.zip"
npm run verify
npm test
```

The first successful import caches the ZIP under .local. Later runs can use
`npm run seed` without a path. Run one local database command at a time.
No credentials are needed. The database, ZIP and environment files stay out of Git.

Expect 120 restaurants in six cities, nine closed, 120 menus of 25 dishes,
and 40 intent fixtures. Importing fixtures does not measure agent success.
The tests use isolated in-memory databases and the cached ZIP.

## Try the API

After seeding, run `npm start` to apply migrations 002 through 008 and listen on 127.0.0.1
(port 3001 by default). Stop the server before running seed or verify.
In a second PowerShell window, create a disposable evaluator and read its profile.

```powershell
$base = 'http://127.0.0.1:3001/api'
$body = '{"diet":"veg","allergens":["peanut"],"city":"Pune","budget":500}'
$session = Invoke-RestMethod -Method Post -Uri "$base/eval/token" -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($session.token)" }
Invoke-RestMethod -Uri "$base/profile" -Headers $headers
Invoke-RestMethod -Method Post -Uri "$base/auth/logout" -Headers $headers
```

| Route | JSON input or effect |
| --- | --- |
| POST /api/auth/signup | email, password (12–128 characters), profile (the object above) |
| POST /api/auth/login | email and password |
| POST /api/eval/token | Profile only. Creates a fresh identity each time |
| GET /api/profile | Current bearer user's profile |
| PUT /api/profile | Full replacement. Omitted address and coordinates are cleared |
| POST /api/auth/logout | Revokes this bearer session |

The first three routes return `{"token":"..."}`. Sessions last 24 hours.
Use a dataset city, a diet of veg, jain, nonveg or eggetarian, a string array
of allergens and a nonnegative integer rupee budget. Address is optional.
Supply lat and lng together. Use synthetic data locally.

See [architecture and walkthrough](ARCHITECTURE.md).

## Personalized dashboard

Open **For you** to see ranked picks, seven-day order trends and favorites. Use the heart in Discover or on a dashboard card to save a dish. Reorder reconstructs the previous quantities using current menu prices and opens a confirmation preview. Start with an empty cart. See the [dashboard demo](PHASE21.md) for details. Migration 007 is active on the hosted database.

## AI usage log

Codex assisted with Phase 29 streaming, contribution accounting, access checks and integration testing. Codex helped implement the Phase 28 Leaflet view, API distance fields and browser checks. Codex assisted with the Phase 26 bilingual draft builder, deadline parsing, Phase 27 substitute selection and local regression tests.

Phase 24 used Codex to push the release, apply migration 007, deploy to Vercel and run production tests. Phase 22 used Codex for ranking explanations, safety indicators, MCP inspection, tracking and spending reports. See the [walkthrough](PHASE22.md). The Phase 23 review above records the local pre-release checks.

Phase 21 used Codex for the dashboard, recommendation scores, favorites, reordering, responsive navigation and local verification. Image generation produced two original food contact sheets. Dish images are illustrative and do not describe actual ingredients.


Phase 20 used Codex for group meal optimization, the per-diner form, comparison cards, session checks and local regression testing.

Phase 19 used Codex to implement cart references, comparative suggestions and review controls, write regression tests and run local checks.

Phases 14 to 16 used Codex to implement Discover, dish comparison, account cuisine memory, recommendation ranking, simulated tracking, illustrated venues, an optional guided tour, accessibility improvements and Playwright coverage. Codex ran the local checks and drafted the release audit. Review these changes before submitting.



Phase 1 — OpenAI Codex inspected the archive, wrote the schema, importer,
verification, tests and documentation, ran local checks and adjusted the spice
constraint after the first import failed.

Phase 2 — Codex implemented local authentication, session management, profile
routes, database migration and HTTP tests, then ran tests and verified migrations.

Phase 3 — Codex implemented commerce routes, order simulation, PostgreSQL adapter, Vercel entry point, integration tests and walkthrough. All 13 tests passed locally, including the PostgreSQL protocol test.

Phase 4 — Codex extracted the shared commerce service, implemented the eight
MCP tools and transport, added protocol checks and ran the Inspector CLI.


Phase 5 ? Codex added dietary checks, persistent order constraints, a
two-request high-value confirmation flow, migration 003, adversarial tests
and documentation. All 30 local tests passed. Inspector exercised all eight
tools locally. A separate Neon smoke test passed and verified rollback.

Phase 6 — Codex implemented session-based Genie chat, MCP client orchestration,
local semantic ranking, optional search planning, streaming events, tests and
the 40-case evaluator. It corrected a dessert fallback and scoring issue.

Phase 7 — Codex built the responsive Next.js interface, order history API,
browser tests and walkthrough. The three suggestion illustrations were
generated with OpenAI image generation. Deployment was paused during Phase 7.

Phase 8 — Codex audited the supplied brief and menu coverage, added version
checks and clearer substitute consent, extended the evaluator and tests,
and documented the local results and remaining submission gaps.

Phase 9 — Codex implemented the six local features, migration 005 and automated
coverage. Speech tests use browser API doubles. Real microphone and speaker
behavior depends on the device, browser permissions and speech provider.

Phase 10 — Codex configured Vercel and Neon, verified live MCP and intent flows,
extended the test tools to accept an HTTPS origin and prepared the submission materials.

Phase 12 — Codex added three group checkout regression tests, corrected earlier
deployment notes and reran live browser, MCP and intent checks. All 43 local
tests passed. The 40 live outcomes matched Phase 10 after excluding timings.

Local redesign — Codex added a responsive Discover view, two-dish comparison,
budget visualization and order timeline using the existing commerce APIs.
See [the frontend guide](FRONTEND.md) for a local demo. Phase 17 published this redesign.

Phase 17 used Codex to push the release, migrate Neon, deploy to Vercel, run HTTPS verification and prepare the submission materials.

## Personalized recommendations

Sign in and say "Remember I like South Indian". Only an exact cuisine from the catalog can be saved. Use "What do you remember?" to inspect this setting and "Forget my preference" to remove it. The latter leaves existing order history intact. No transcript or checkout confirmation is copied to another login.

"For now" uses a deterministic ranking inside Genie. Eligible restaurants matching the saved cuisine and recent or frequent non-cancelled orders are considered first. Up to six menus are retrieved via MCP. A hard cart limit excludes dishes. Staying within the profile budget earns 20 points, preferred cuisine 4, familiar restaurant 2 and meal-time match 3. Add the dish rating and subtract ETA in minutes divided by 100. Review the suggestion before adding it. A profile budget is a soft preference.

Discover labels restaurants using the lowest eligible price, cart total, rating and ETA. The route graphic illustrates the simulated order stage reported by the server. It has no courier location data.

Run npm test, npm run eval, npm run build and npm run test:ui locally with the original dataset in .local/source.zip. To isolate browser tests on another port, set TWIGGY_TEST_PORT and the matching TWIGGY_API_ORIGIN before building and testing.
