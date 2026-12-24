# Phase 21 walkthrough

## Demo

1. Open Discover and search for masala dosa. Open a restaurant and save a dish using the heart.
2. Open For you and choose Favorites. The saved dish is tied to your current account or guest identity. A guest session has no cross-device login.
3. Add a serving and use Review cart in chat. Confirm to create a simulated order.
4. Open For you and choose Trending. This list uses seven days of simulated order activity. It can be empty in a new database.
5. With an empty cart, use Reorder. The previous quantities are rebuilt at current prices and a fresh approval is required. Decline to demonstrate that the order count stays unchanged.
6. Use My orders to select an older active or delivered order and review it again. A cancelled order cannot be reordered.

## Implementation

- db/007.sql stores one favorite per profile and dish. A composite key makes a repeated save idempotent. The migration also indexes recent orders.
- src/commerce.ts provides authenticated favorite and dashboard routes. The server applies the host profile, open status, city, diet, allergens, ETA and cart limits. Picks combine order history, favorite cuisine, saved dishes, price, rating and travel time. Trending counts non-cancelled orders containing a dish in the last seven days. Ties use rating. The API returns aggregate counts and the current user's own recommendations.
- src/agent.ts reads the original order by authenticated owner and ID, checks the cart is empty, reloads the current menu, verifies all items and previews the rebuilt cart. All cart changes share a transaction. No partial substitute is accepted. Current limits and checkout approvals still apply. The original per-diner assignment is not restored, so check guest preferences again for group orders.
- web/app/dashboard.tsx renders picks, saved dishes and trends. web/app/discover.tsx shares the photo and save controls. Two local WebP sheets contain 32 generated images for dish families. Images are illustrative and cannot establish ingredients or safety.
- web/app/future.css uses a fixed bottom navigation on phones, keyboard focus styles and reduced-motion support.

## Release note

This is local development. Before a future hosted release, apply migrations through 007 to the intended PostgreSQL schema and verify the favorites table. The deployed function skips migrations. The public release and live-results.json still represent Phase 17.

## Verification

The production build, 62 backend tests, 20 Chrome journeys and eight MCP Inspector tool calls passed locally. The original sample evaluation reported 35 direct successes and five verified inventory fallbacks across 40 cases, with no detected constraint violations. The new dashboard flows are covered separately by tests/ui.spec.ts and src/features.test.ts. Speech tests use simulated browser events.
