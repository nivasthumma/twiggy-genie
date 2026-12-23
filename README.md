# Twiggy Genie

Local TypeScript and PostgreSQL data layer with an Express authentication and profile API.
See [Commerce API and PowerShell demo](COMMERCE.md) for search, carts, checkout and tracking.
The [MCP connection guide](MCP.md) covers all eight tools and Inspector tests.
See [Phase 5 guardrails](GUARDRAILS.md) for hard limits, approval flow and tests.
Chat, app deployment and agent evaluations are pending. Hosted PostgreSQL has been tested separately.

Use POST /api/eval/token as shown below. Connect via Streamable HTTP at
`http://127.0.0.1:3001/mcp` with `Authorization: Bearer <token>`.
For hosted use, replace the local origin with the deployment URL.

## Run locally

Use Node.js 24 and [the original v1 ZIP](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip).
From the repository root, replace the example path with your download.

```sh
npm ci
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

After seeding, run `npm start` to apply migration 002 and listen on 127.0.0.1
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
