# Phase 5 walkthrough

## Trace one request

A vegetarian customer says “under ₹400, no peanuts”. The authenticated
`POST /api/cart/preflight` route accepts `{"text":"under ₹400, no peanuts"}`.
It recognizes a strict upper bound of ₹399 because prices are integer rupees.
The current cart stores that ceiling and the peanut exclusion. A ₹343 dosa fits.
“Make it two” proposes quantity 2 when exactly one line exists. The edit would
cost ₹686, so the server rejects it and rolls back. The original dosa remains.

Run `npm test` and open src/commerce.test.ts to follow the request through
HTTP. Run `npm run inspector` with the setup in MCP.md for MCP discovery and
the eight-tool happy path. Neither command runs AccioJob's private test suite.

## Where checks belong

1. **Identity.** Express obtains a user ID from a valid bearer session.
   Profile, cart, confirmation and order queries are scoped to that identity.
2. **Food.** src/guardrails.ts normalizes declared aliases such as groundnut
   and peanut. Diet and allergen checks combine the profile with extra
   exclusions. A conflicting ingredient name can veto a dish even when
   its tags are incomplete. Unknown exclusions block eligibility. No system
   can establish real food safety from these synthetic labels.
3. **Catalogue.** SQL excludes the description column. Names and cuisines
   pass a length, character and instruction check before display. Treat
   all text as data. The label check is defense in depth and cannot detect
   arbitrary natural-language attacks.
4. **Conversation.** Preflight supports a limited English vocabulary for
   amounts, ETA, dietary requests, exclusions and quantity edits. It asks
   one question for “something nice” or an ambiguous “make it two”.
   It never issues a confirmation. The future agent must send structured
   constraints, clarify unsupported expressions and stop when a question is
   returned. This is a deterministic helper, not a complete language model.
5. **Limits.** MCP search and menu calls accept per-query limits. A menu
   with no text match can return up to three separately labelled alternatives
   that retain the other filters. No substitute is added automatically.
   Pass explicit limits on add or set, for example
   `{"dish_id":"D0001","limits":{"max_total":399,"max_eta":30,"allergens":["peanut"]}}`.
   Successful edits and preflight persist constraints. Search alone and
   rejected writes do not. Follow-ups can tighten them. Checkout clears
   them, or use DELETE /api/cart/limits after emptying the cart. A profile
   budget is a soft threshold. An explicit cart ceiling is a hard check.
6. **Checkout.** The service locks current state, recomputes eligibility and
   verifies owner, snapshot, version, expiry and consumption. Above ₹2,000
   the first approved call must omit confirm_high_value. It saves a timestamp
   and returns HTTP 409 or an MCP tool error asking for another decision.
   Only after a second user approval may the client retry the same ID with
   confirm_high_value true. Include approve_budget on both calls if needed.
   At exactly ₹2,000 the additional high-value step does not apply.
7. **Transaction boundary.** Returning a marker from the first transaction
   commits its timestamp before raising the challenge outside that transaction.
   Throwing inside would undo the first approval. The final transaction
   consumes the ID and writes the order atomically. A client cannot skip the
   first request by sending every flag at once. Protocol state cannot prove
   that a human made the two decisions.

## Database checks

Migration 003 adds the cart limits and first approval timestamp. Apply the
schema with npm run seed:hosted against a dedicated database with DATABASE_URL
provided privately. Run `node db/smoke.ts` with that same environment to
verify the fixture counts, incompatible dish rejection, two-step checkout,
tracking and cancellation. A deliberate rollback removes the test identity
and its associated rows. This test runs the service directly against hosted
PostgreSQL and does not test an HTTPS deployment.
