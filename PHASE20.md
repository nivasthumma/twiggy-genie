# Phase 20 meal planning

## One-minute walkthrough

Start with an empty cart in Bengaluru. Choose **Plan meal**, set three diners and INR 1,200, select Jain for diner 2 and exclude peanuts for diner 1. Press **Compare meals**. Switch between the cards to show the assignments, cost per person, remaining budget and longest delivery estimate. The cart stays empty. Choose **Review meal** to get a new checkout preview. Confirm only when ready to simulate an order.

For a quick chat demo, send "Plan a meal for 4 under 1000". That caps a whole-rupee cart at INR 999. "Within 1000" allows INR 1,000. Use the form to specify individual requirements. Chat uses the host profile by default.

## Decisions worth explaining

1. The host enters preferences for one to eight diners, including the host. The host's saved diet applies to every item. Each diner's diet can further narrow their choices. Non-veg permits all food types. It does not require meat. All declared allergens are combined for the entire plan and passed to the existing commerce filters. Filtering depends on simulated menu labels. The data cannot verify ingredient completeness or cross-contact.
2. The agent calls view_cart, search_restaurants and get_menu through MCP. It checks every eligible open restaurant in the profile city except dessert-only venues. It skips venues whose cheapest dish multiplied by group size already exceeds the limit. Every plan contains one serving per diner from one restaurant.
3. Lowest cost selects the least expensive eligible serving for each diner. Fastest tries delivery thresholds in ascending order and stops at the first affordable assignment. Highest rated tracks the best total rating at each reachable spend after adding each diner. It discards assignments when a cheaper one has the same or a higher rating. This is a multiple-choice knapsack algorithm.
4. Variety minimizes total cost while giving everyone different dish families, treating parenthesized sizes as variants. A bit mask tracks diners who already have a dish. The eight-person limit bounds this search to 256 assignment states per family. Ordinary plans can repeat dishes. Duplicate combinations share a card. When space permits, another restaurant can be shown.
5. The server stores options in the authenticated session with a comparison ID and cart version. Changing cards is local. Selecting one rechecks the menu, price and restrictions, aggregates duplicate portions, adds quantities and generates a fresh preview inside one transaction. No plan bypasses checkout or the second approval above INR 2,000.
6. A comparison is for the next chat action. Replan after a cart or profile change. The combined allergen exclusions and hard budget follow the cart. Individual assignments describe the proposed servings only. After manual or shared edits, recheck who can eat each item. The breakdown is per serving, with no payment collection or separate bills.

## Code map

- src/meals.ts defines input validation, chat parsing and the optimization algorithms.
- src/agent.ts handles MCP retrieval, session state, comparison selection and checkout.
- web/app/meals.tsx contains the form and interactive cards. web/app/page.tsx connects them to chat.
- src/agent.test.ts covers optimization, diet restrictions, budget failures, isolation and the order lifecycle. tests/ui.spec.ts exercises phone and desktop paths.

## Local checks

The local release passed 60 backend tests, 18 Chrome journeys and eight Inspector calls. The sample evaluation recorded 35 direct successes, five verified inventory fallbacks and no detected violations. These 40 samples are separate from the new group-planning tests.

Keep TWIGGY_LIVE_URL unset. After README setup run npm test, npm run build, npm run test:ui, npm run eval and npm run inspector one at a time. On low-memory machines use the backend test file list from package.json with --test-concurrency=1. The public results in live-results.json are from Phase 17.
