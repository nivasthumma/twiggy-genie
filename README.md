# Twiggy Genie

[Open the live app](https://twiggy-genie-weld-eta.vercel.app/) · [Deployment and walkthrough](DEPLOYMENT.md) · [Live results](live-results.json)

## Phase 10 public verification

The public MCP endpoint is `https://twiggy-genie-weld-eta.vercel.app/mcp`.
Use `https://twiggy-genie-weld-eta.vercel.app/api` for the PowerShell base below.
Keep the returned bearer token active until testing is complete. Inspector verified
discovery and all eight calls including checkout, tracking and cancellation.
All eight public Chrome journeys passed, including SSE and a separate group
browser context. Speech APIs were simulated. All 40 local backend tests passed.

| Live evaluation | Result |
| --- | ---: |
| Original tasks satisfied | 35/40 (87.5%) |
| Verified fallbacks, counted separately | 5/5 |
| Detected constraint violations | 0 |
| Mean tool calls | 6.60 |
| Mean first chat response | 837.92 ms |
| Mean total chat time per case | 990.55 ms |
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

Use **Masala dosa** in a fresh browser tab for a guest demo. For a login test, choose
**Sign in** then **Create an account**, enter a unique test email and a new password
of 12–128 characters, sign out, then sign back in. No shared account is seeded.
For API and MCP tests use the fresh token flow below. See [.env.example](.env.example)
for configuration. Local mode needs no hosted database or paid model key.

[Phase 8 audit and walkthrough](AUDIT.md) covers M1–M6, optional features and release gaps.

## Phase 9 · Local feature demo

See [the Phase 9 walkthrough](PHASE9.md) for history-based recommendations, time-of-day suggestions, Hinglish, browser voice controls, group links and live order events. Local startup applies migration 005.  [The Phase 8 audit](AUDIT.md) is a historical snapshot.

## Phase 9 local results

The production build, 40 backend tests, eight Chrome journeys and all eight MCP Inspector calls passed locally. Speech input and output used test doubles.

Run `npm run eval` after setup. [Per-intent results](eval-results.json)
cover all 40 records with local quantized MiniLM ranking and scripted approvals.

| Measurement | Recorded run |
| --- | ---: |
| Task success | 35/40 (87.5%) |
| Detected constraint violations | 0 |
| Mean tool calls per case | 6.60 |
| Mean first reply | 340.18 ms |
| Mean scenario latency | 372.23 ms |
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

After seeding, run `npm start` to apply migrations 002–005 and listen on 127.0.0.1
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

## AI usage log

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
generated with OpenAI image generation. Vercel deployment remains paused.

Phase 8 — Codex audited the supplied brief and menu coverage, added version
checks and clearer substitute consent, extended the evaluator and tests,
and documented the local results and remaining submission gaps.

Phase 9 — Codex implemented the six local features, migration 005 and automated
coverage. Speech tests use browser API doubles. Real microphone and speaker
behavior depends on the device, browser permissions and speech provider.

Phase 10 — Codex configured Vercel and Neon, verified live MCP and intent flows,
extended the test tools to accept an HTTPS origin and prepared the submission materials.
