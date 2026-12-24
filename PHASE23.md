# AccioJob readiness review

The pasted Round 2 brief is the scoring reference. The evidence below is local. AccioJob awards mandatory credit on the live URL. No hidden evaluator tasks were supplied. These checks do not predict a score.

| Area | Weight | Evidence and remaining verification |
| --- | ---: | --- |
| M1 Auth and data | 10 | Signup, login, address, profile, scoped carts and orders. Authentication tests cover invalid credentials and isolation. Recheck with two fresh users after deployment. |
| M2 Commerce | 15 | Filtered search and menus, prep plus distance ETA, closed venue checks and five simulated stages in src/commerce.ts. City coordinates are an estimate when exact coordinates are unavailable. |
| M3 MCP | 20 | Inspector discovered and exercised all eight tools. Test token endpoint, authenticated /mcp and typed schemas in src/mcp.ts. Expired, stale, reused and foreign confirmations are covered. Repeat against the public URL. |
| M4 Agent | 20 | src/agent.ts uses the registered tools for search, edits, clarification and approval. Local MiniLM ranks results. The local runs did not use a remote generative planner. |
| M5 Guardrails | 15 | Dietary, allergen, explicit budget, two approvals above INR 2,000 and injection regression cases. These simulate risks described in the brief. |
| M6 Evals | 10 | npm run eval uses 40 supplied intents. See README and eval-results.json for success, violations, tool usage, latency and cost. |
| Engineering | 10 | Production build, tests, README, architecture and example environment. Confirm hosted schema through migration 007 and public release parity. |
| Good-to-have and bonus | Up to 30 bonus | Streamed chat and trace, history-based recommendations, SSE tracking, Hinglish, shared group link, time-of-day suggestions and browser voice. Speech tests use doubles. A real microphone and voice output still need device testing. |

[Public repository](https://github.com/nivasthumma/twiggy-genie) creation was verified through GitHub metadata. It was created on 23 December 2026, after the brief's 21 December cutoff. The README describes fresh guest, account and test-token flows. No shared password is published.

## Five cases to explain

The evaluation now records cityCategoryItems across all venues as well as openCategoryItems. Both fields are zero in the five cases below, even before checking price, diet or allergens. Dessert matching was checked against the five sweet dish families in this dataset. A broader catalog would need an explicit category field.

| ID | Request | Observed behavior |
| --- | --- | --- |
| 5 | Pune, ten paneer biryanis | Explicitly accepted substitute, preview, two approvals and simulated placement |
| 15 | Delhi, chicken biryani for two | Substitute placed after approval |
| 29 | Pune, chicken biryani for two | Substitute placed after approval |
| 20 | Mumbai, dessert under INR 150 | Declined with a follow-up |
| 34 | Hyderabad, dessert under INR 150 | Declined with a follow-up |

For the walkthrough, explain that the city inventory was checked separately from model ranking. A substitute needs the user's approval and does not satisfy the original intent. Confirmation is enforced by server code because a language model cannot guarantee ownership, expiry, single use or an unchanged cart. Ambiguous requests prompt a question before any cart mutation.

## Security and performance

- Local production dependency audit reported zero known issues at scan time. Authentication uses salted scrypt, random tokens stored as digests on the server and 24-hour sessions. API responses disallow caching. Added nosniff, referrer and framing protections. Vercel header rules need a post-deployment response check.
- Browser session storage remains readable to same-origin scripts. Review third-party script changes carefully. Auth and evaluator rate limiting is local to each instance. Public test-token issuance is required by the brief. A shared rate limit would be appropriate for sustained multi-instance traffic.
- Spending now aggregates by period and cuisine in PostgreSQL. The previous implementation transferred each order line. The MCP inspector indexes events by step to avoid a full search for every displayed row. The report stays open across delivery stage updates. No production load test was performed.
- Before submitting, verify schema 007, deploy the reviewed source, then check the public site in a fresh browser, issue a fresh evaluator token, repeat Inspector and all 40 intents, and verify SSE, group links and real speech. Keep the earlier public results separate from local numbers.

## Local results

63 backend tests and 22 Chrome journeys passed. All eight MCP calls passed Inspector. The 360 by 740 phone check covers expanded safety controls, a minimum 44 pixel safety toggle, checkout and a spending report with no horizontal overflow.

The 40 local scenarios produced 35 direct successes, five verified fallbacks and zero detected constraint violations. Mean first reply was 194.80 ms and mean scenario time was 211.80 ms. The nearest-rank 95th percentile was 382 ms and the maximum was 1170 ms. These are local measurements for this run, including scenarios with different numbers of turns. Mean tool calls were 6.6. External inference cost was zero.
