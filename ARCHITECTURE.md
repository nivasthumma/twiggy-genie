# Phase 1 walkthrough

```mermaid
flowchart LR
  ZIP[Source ZIP] --> TS[TypeScript importer]
  TS --> PG[(Local PostgreSQL via PGlite)]
  PG --> R[Restaurants] --> D[Dishes]
  PG --> E[Evaluation fixtures]
  PG --> P[Profiles] --> C[Carts] --> CI[Cart items]
  P --> V[Confirmations] --> O[Orders] --> I[Order items]
  D --> CI
  D --> I
```

## Trace a dish through the code

1. Open db/seed.ts. It reads the supplied archive and opens persistent local storage.
   PGlite avoids a separate database installation. For concurrent production
   traffic use a server PostgreSQL connection and run the SQL migration there.
2. In db/data.ts, readData chooses JSON because it preserves arrays and booleans.
   CSV duplicates the catalogue. Sorting by original ID makes verification deterministic.
3. In db/001.sql, D0001 points to R001 by foreign key. A menu lookup can use
   the restaurant and price index. The partial index covers open restaurants.
   Prices are whole rupees as supplied. A dish's egg classification and Jain flag
   are separate facts. Profile diet describes the customer.
4. In seed, schema setup and inserts share a transaction. A migration record
   prevents applying version 1 twice. Use a new migration for future changes.
   Parameterized JSON keeps descriptions separate from SQL. The agent must
   also treat them as untrusted text when that layer is implemented.
5. Existing IDs are skipped, then every stored row is compared with the source.
   Identical reruns succeed. Changed or extra records cause rollback. This is
   designed for a fixed fixture, not a live menu synchronization service.
6. In db/test.ts, a nonexistent restaurant triggers foreign key error 23503.
   Checking that the table itself disappeared proves the transaction rolled back.
   Two valid imports test repeatability. A negative price must fail check 23514.

## Questions to rehearse

**What went wrong during import?** The supplied README says 1–5, but 430
dishes have spice level zero, including D0013. The initial constraint rejected
the batch. Allowing 0–5 retained the source values. The meaning of zero
is unspecified, so avoid promising that it means completely spice-free.

**Why separate cart items from order items?** A cart is editable. An order
keeps the price at checkout so a future menu change cannot alter the bill.

**Can the database alone authorize checkout?** No. The composite foreign key
ties an order to its confirmation owner and uniqueness prevents reuse.
The commerce service must authenticate the caller, scope reads and writes,
increment cart versions on edits, check expiry and snapshot, validate diet,
allergens, availability and totals again, and consume the confirmation
atomically with order creation after explicit approval.

**Why keep intents separate?** Expected answers belong to the evaluation
runner. The planned agent must never read them to select a response.

## Phase 2 walkthrough

1. Start in src/server.ts. One process owns the local database. createApp
   checks the migration ledger and adds accounts and sessions once.
2. Trace signup in src/app.ts. Zod validates incoming JSON at runtime.
   TypeScript checks code during development but cannot validate an HTTP payload.
   A transaction creates a profile, account, empty cart and session. Duplicate
   email rolls everything back. Evaluators skip the email account only.
3. In src/auth.ts, scrypt derives a password hash with a random per-account
   salt. Login repeats the derivation and compares the bytes. A session uses
   a random 32-byte bearer secret. Only its SHA-256 digest goes in the database.
   This lets logout revoke one session immediately. The trade-off is a database
   lookup per authenticated request. Keep raw bearer tokens private.
4. Authentication identifies the caller. Authorization limits what that caller
   can access. The middleware resolves an unexpired session and supplies the
   user ID to SQL. Both profile routes scope their queries to that ID.
5. A profile replacement increments the cart version in the same transaction.
   A changed allergy can invalidate a previously safe meal. Checkout
   must compare versions and revalidate every dish.
6. Open src/test.ts. Explain why two identical evaluator requests get different
   profiles, why attaching another ID fails and why the second budget stays 500.

The hosted API uses HTTPS and pooled Neon PostgreSQL. Email is an unverified
login identifier. Account recovery, session cleanup, evaluator data retention
and distributed rate limiting remain operational follow-ups. The current limiter
shares 60 authentication and evaluation requests per minute per IP in one process.
MCP uses the same bearer middleware as the commerce API.

## Phase 3

See [commerce, confirmation flow and Vercel architecture](COMMERCE.md).

## Phase 4

External clients send authenticated Streamable HTTP requests to /mcp.
The handler creates an SDK server bound to one principal per request.
Express REST routes and MCP tools share the same commerce service and
PostgreSQL records. See [tool schemas and the Inspector walkthrough](MCP.md).


## Phase 5

See [guardrail decisions and transaction boundaries](GUARDRAILS.md).
Cart limits are JSONB on the authenticated cart. First approval time belongs
to the preview so a new cart version cannot reuse an earlier approval.

## Phase 6

```mermaid
flowchart LR
  Chat[Authenticated chat] --> State[Session and approval state]
  State --> Client[MCP client]
  Client -->|In memory| Tools[Eight shared tools]
  Remote[External MCP client] -->|Streamable HTTP| Tools
  Tools --> Service[Commerce service]
  Service --> DB[(PostgreSQL)]
  State --> Rank[MiniLM candidate ranking]
  State --> Events[Tool trace and reply events]
```

See [Genie](GENIE.md) for the per-turn transaction, approval lifecycle,
evaluation methodology and runtime limitations.

## Production topology

```mermaid
flowchart LR
  Browser --> CDN[Vercel static Next.js export]
  Browser -->|API and SSE| Express[Singapore Node function]
  Inspector -->|POST /mcp| Express
  Express -->|transaction-local search path| Neon[(Neon twiggy_live)]
  Express -->|on-instance inference| MiniLM[Verified ONNX and tokenizer]
```

A single function serves all API paths and MCP. The project uses a static
Next.js export to avoid an extra server proxy. Connections are pooled per
warm instance. Every production transaction selects the dedicated schema
with SET LOCAL, which resets at commit or rollback. The preview and production
schemas share a database and role. This is logical separation, not a separate
security boundary. See [deployment notes](DEPLOYMENT.md).

## Local changes through Phase 16

The Discover view uses the authenticated restaurant and menu routes, with debounced queries and an explicit handoff to chat for checkout. Four local SVG storefronts depict fictional venues. The home view uses the profile and orders already fetched during refresh. It displays the last non-cancelled order, while the usual-order action requests a fresh suggestion through the agent. The optional tour holds its step in React state.

Migration 006 adds a nullable favorite_cuisine to accounts. Only an explicit chat command saves a catalog cuisine. The agent scores up to six eligible menus for time-based suggestions to bound tool calls. This can miss better dishes farther down the list. New logins do not restore pending checkout approvals.

## Local dashboard and reorder

Migration 007 creates favorites with a composite user and dish key. An authenticated GET /api/dashboard computes suggestions on demand for the current city. The query groups non-cancelled order items by dish for seven-day trends and also counts orders owned by the current profile. The response never returns other diners' identities. Empty activity produces an empty trending list. The personal score adds weight for an affordable dish, past orders, a saved cuisine and saved dishes, then uses rating and delivery time. See src/commerce.ts for the weights.

The client sends an order ID and a fixed review action to /api/chat. Inside the session transaction, src/agent.ts matches the owner and order, checks for an empty basket, calls get_menu and validates all quantities at today's prices. Only then does it use add_to_cart and preview_order. No prior approval is reused. If a tool rejects the cart edit, the chat savepoint rolls the changes back.

The meal optimizer and comparative suggestions from Phases 19 and 20 are documented in PHASE19.md and PHASE20.md. These updates have no automatic production rollout.

## Release 24 verification and reporting

The Vercel function opens a pooled PostgreSQL transaction with the twiggy_live search path. Migration 007 was applied separately before publication. The spending query aggregates non-cancelled orders for this profile before joining line items for cuisine totals, so a multi-dish order contributes once. Historical totals use the checkout price. Personalized savings suggestions are deterministic.

The MCP wrapper measures each call and returns selected inputs, status and output summaries. The UI links events by step. Ranking explanations use recorded selection facts. The cart and checkout validator share diet, allergen, availability, deadline and price checks. The browser countdown estimates stage timing while server events control the status.

## Collaborative ordering

Migration 008 links each guest share to a host cart line. The host cart lock serializes guest additions with checkout. A POST event stream validates the invitation and publishes revision changes. Each participant fetches a personal view without receiving other users' allergy profiles or identifiers. A fresh checkout preview is necessary after any cart edit. See [group ordering](PHASE29.md) for invitation expiry, attribution rules and budget enforcement.
