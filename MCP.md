# Twiggy MCP walkthrough

## Connect an external client

After seeding, start the local server with `npm start`. Follow the README's
PowerShell evaluator example, stopping before logout. Choose Streamable HTTP
in Inspector, use `http://127.0.0.1:3001/mcp` and send the Authorization
header with the value `Bearer <token>` from the evaluator response. Use the
Inspector proxy or CLI. Requests with Origin require an exact match in the
comma-separated MCP_ORIGINS environment setting. Never publish a real token.

For a reproducible local run, `npm run inspector` starts a separate instance on
a random loopback port with an in-memory copy of the fixture. It uses the
official Inspector CLI for discovery and all eight calls. The simulated
confirmation in the script is for this disposable test only.

### Tested setup

The app runs on Node 24.19.0. On Windows the Inspector 2.13.0 process
hit a libuv assertion on exit with this runtime. The verified run used
Node 22.24.0 for the CLI alone. Set INSPECTOR_NODE to the absolute path
of a Node 22 executable in your shell before running the script on Windows.
The server continues to use the normal Node executable.

Inspector verified discovery with input and output schemas, a ₹343 cart,
preview, placement, tracking and cancellation on loopback. The separate
SDK integration test in src/hosted.test.ts checks authentication, isolation,
invalid arguments, cart edits, diet, stale previews and high-value rejection
through the function entry point using a local PostgreSQL protocol server.

## Follow an order

| Tool | Example arguments | What to check |
| --- | --- | --- |
| search_restaurants | `{"veg":true,"max_price":350,"q":"mysore"}` | Bengaluru profile, R001 among matches |
| get_menu | `{"restaurant_id":"R001"}` | D0001 is eligible for the demo profile |
| add_to_cart | `{"dish_id":"D0001","quantity":1}` | ₹343 total |
| view_cart | `{}` | Same total across independent requests |
| preview_order | `{}` | Show items, total, flags and expiry. Wait for approval |
| place_order | `{"confirmation_id":"<preview UUID>","confirmed":true}` | Save the returned id |
| track_order | `{"order_id":"<order UUID>"}` | Current stage and item prices |
| cancel_order | `{"order_id":"<order UUID>"}` | Only on request, within the first minute |

Use a fresh Bengaluru vegetarian profile with peanut allergy and ₹500 budget.
The first two tools accept cuisine, q, veg, max_price, min_rating, min_spice
and max_eta. Amounts are INR and durations are minutes. On add_to_cart the
optional action is add, set or remove. Set requires an absolute quantity.
After edits preview again. For over_budget collect explicit budget approval
before sending approve_budget. For high_value first call place_order without confirm_high_value.
After the challenge, ask again before retrying with confirm_high_value true. The server checks flags but cannot hear a person's answer.

## Explain the boundary

1. Express validates the bearer session on every request. Only the resolved
   user ID enters the service. An argument cannot choose an account.
2. The official SDK registers eight named tools with Zod schemas. tools/list
   advertises their contracts. tools/call validates inputs before execution.
3. REST and MCP call the same service in src/commerce.ts. Transactions,
   ownership checks, allergen rules and one-use confirmations run there.
4. The adapter returns validated structuredContent plus equivalent JSON text.
   A rejected operation is a tool error. An invalid session is HTTP 401.
5. Each POST gets a fresh SDK transport and server. The transport uses JSON
   responses over Streamable HTTP. No session affinity or persistent SSE is
   needed. GET and DELETE return 405. Commerce state persists in PostgreSQL.
6. vercel.json routes /mcp to api/index.ts. Configure the pooled DATABASE_URL
   and initialize the hosted schema as described in COMMERCE.md. Re-run
   discovery and checkout against the HTTPS preview before submission.
   Local handler tests cannot verify the deployed rewrite or access settings.

See [Phase 5](GUARDRAILS.md) for the current approval sequence and limits.
