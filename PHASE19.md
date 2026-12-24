# Phase 19 conversation walkthrough

This is a local revision. The public results in live-results.json describe Phase 17.

## One-minute demo

Start a fresh Bengaluru vegetarian session with the default budget.

1. Say "Order Mysore Masala Dosa". Point out the preview and the price.
2. Say "Make it less spicy". The original item remains in the cart while Genie proposes a milder dish from the same menu.
3. Click "Why this one?" to see price, spice, rating, ETA and projected cart total.
4. Click "Review replacement" to apply the change and generate a new preview. No order is placed.
5. Say "Keep everything under 500". Genie applies a maximum of INR 499 because prices are whole rupees. The previous confirmation is no longer active.
6. Say "Review order" for another preview. Only confirm if you want to create a simulated order.

## Implementation

- src/followups.ts recognizes comparative edits, budget-only messages and named cart references. A price comparison uses the price per serving. A tied price or ambiguous name prompts a question.
- src/agent.ts combines the existing cart rules with new limits. It filters eligible candidates, uses MiniLM for semantic ranking and applies explicit price or ETA priorities. Comparisons use actual menu values. An offer records the original item, quantity, cart version, previously shown IDs and comparative limits in session state.
- src/commerce.ts and src/mcp.ts expose the original spice level in the authenticated cart. This lets the agent compare an item even when a stricter budget has removed it from search results.
- web/app/page.tsx provides another option, cheaper option, explanation and review actions. A direct swap command edits the cart and previews the result. A comparative request proposes a replacement before editing. An approval cannot accept a suggestion and place an order in a single turn.
- src/agent.test.ts and tests/ui.spec.ts exercise these paths. The browser tests use simulated speech.

## Scope

The comparison logic uses explicit language patterns. Follow-up alternatives stay on the same menu. An initial price or speed search considers up to three matching menus and ranks up to 25 dishes after sorting by the requested priority. The result describes the menus checked. For ambiguous compound requests Genie asks which item to handle first. It does not plan a complete group meal.

## Local verification

The final run passed 54 backend tests, all eight MCP tools and 16 Chrome journeys. The 40 sample intents gave 35 direct successes, five verified fallbacks and zero detected violations.

Run the README setup with the original dataset, then run npm test, npm run inspector, npm run eval, npm run build and npm run test:ui sequentially. On memory-constrained machines use the test file list from package.json with --test-concurrency=1. Windows Inspector used a separate Node 22 CLI through INSPECTOR_NODE. Keep TWIGGY_LIVE_URL unset for local tests.
