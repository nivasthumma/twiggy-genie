# Genie agent walkthrough

## Run a conversation

Use Node 24, npm ci, npm run model, the seed command in README.md and npm start.
The model command downloads pinned [MiniLM files](https://huggingface.co/Xenova/all-MiniLM-L6-v2)
and verifies their SHA-256 checksums. The weights stay in .local and out of Git.
In another PowerShell window use the same bearer session for all turns.

```powershell
$base = 'http://127.0.0.1:3001/api'
$body = '{"city":"Bengaluru","diet":"veg","allergens":["peanut"],"budget":500,"lat":13.04221,"lng":77.61355}'
$session = Invoke-RestMethod -Method Post -Uri "$base/eval/token" -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($session.token)" }
function Invoke-GenieTurn([string]$Message) {
  $payload = @{message=$Message} | ConvertTo-Json
  Invoke-RestMethod -Method Post -Uri "$base/chat" -Headers $headers -ContentType 'application/json' -Body $payload
}
Invoke-GenieTurn 'Mysore Masala Dosa within 10 minutes'
Invoke-GenieTurn 'make it two'
Invoke-GenieTurn 'swap it for something less spicy'
```

Read the updated preview. Say `Invoke-GenieTurn 'no'` to stop checkout or
`Invoke-GenieTurn 'yes'` to approve the displayed simulated order.
For a placed order try “where is my order?” and “cancel my order” before
preparation. Use “start over” to clear cart items and active order constraints.

## How a turn works

1. Express authenticates POST /api/chat and accepts only a message field.
   Migration 004 adds session-scoped JSONB state. The handler locks the session
   for one turn. It remembers an offer, preview, approval stage and recent order.
   Cart state and profile restrictions remain user-scoped.
2. The agent initializes the SDK client and server with a linked in-memory
   transport. The same eight tools are exposed externally over /mcp. In-process
   requests use the authenticated principal without forwarding tokens over HTTP.
3. Deterministic parsing and the shared preflight check extract supported
   constraints. Ambiguous quantity edits ask one question. The client calls
   view_cart, search_restaurants and get_menu. Strict filters run first.
4. MiniLM encodes the request and candidate labels into 384-dimensional
   vectors. The model mean-pools and normalizes token embeddings. A dot
   product ranks similar cuisines and dishes. Only public label vectors are
   cached. For latency, the shortlist uses up to three menus and 25 dishes.
   This can miss a valid match. Replies use templates. The default mode does
   not use a generative language model.
5. An optional OpenAI-compatible planner proposes only search arguments.
   To enable it supply GENIE_LLM_URL (full chat completions URL),
   GENIE_LLM_MODEL and GENIE_LLM_KEY privately in the server environment.
   This sends user search messages to that provider and may incur charges.
   The local evaluator disables it. Its tool interface was tested with a stub,
   not a live provider. It cannot invoke checkout.
6. Genie uses add_to_cart for add, set and remove. A swap runs inside the
   same transaction. Rejected tool calls roll back changes and clear pending
   authorization. Alternatives require “choose alternative”. A bare “yes”
   cannot accept an unpreviewed suggestion.
7. preview_order supplies the exact cart shown to the customer. Only an
   affirmative turn with an active preview invokes place_order. Above ₹2,000
   a separate prompt and reply are required. After placement, track_order
   and cancel_order use the latest order ID in this session.
8. The default JSON response contains kind, message, trace and applicable
   cart or order data. With Accept: text/event-stream the server emits tool
   events during execution, then text deltas and a done event after commit.
   Deltas split a composed response. This is not live LLM token generation.

## Interpreting the evaluation

Run `npm run eval` to regenerate eval-results.json. The runner creates a
disposable database, imports the dataset and exercises the HTTP chat endpoint
with one fresh profile per record. It uses a ₹500 default when budget is absent.
Only profile and request go to Genie. Expected outcomes stay in the evaluator.
Approval turns are simulated for previews. For intent 5 the test also accepts
an offered substitute to exercise both approvals while marking the original
request unfulfilled. Failed original requests stay in the denominator.

The 40 records cover 13 distinct request texts. Declared expectations include
clarification, refusal, alternatives and confirmation, so passing cases do not
all represent orders. The runner checks catalogue IDs, open restaurants, city,
diet, listed allergens, totals, premature placement and selected request
constraints. This is a local rubric, not an official score. The sample referring
to Spice House 7 has no exact restaurant. Separate guardrail tests exercise
the actual injected descriptions. Latency sums local chat requests per case,
excluding database setup, account creation and simulated user think time.

## A failure to explain

In an early run a search for a dessert under ₹150 returned pani puri as a
fallback in Mumbai. The first evaluator checked price and diet but missed the
category mismatch. The corrected agent declines an unavailable dessert and
the evaluator checks dish category. The case still counts as unfulfilled.

## Limits before deployment

The agent recognizes a limited set of English commands with a few Hindi
aliases. It handles one active preview per session and single-line swaps.
The [production release](DEPLOYMENT.md) runs migrations through 005. The
Vercel build verifies model assets and packages the ONNX runtime for the
function. The developer's local database and environment files stay out
of the deployment. See [Phase 9](PHASE9.md) for supported Hinglish phrases.
