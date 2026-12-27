# Substitutions and consent

## Demo

Set the city to Pune with a vegetarian profile. Ask for ten paneer biryanis for the office. Compare the whole group subtotal on the cards, select one and check that the preview uses the chosen dish and ten portions. If the total is above INR 2,000, a second approval is required. Choosing **Keep my cart unchanged** before selection dismisses the offers. Choosing **Not now** at checkout stops checkout and leaves the reviewed basket available for editing.

With a vegetarian profile avoiding tree nuts, ask for a dessert under INR 150 in Mumbai. Only after the user asks to compare other foods does Genie look beyond desserts. Try the same in Hyderabad. The catalog has no vegetarian item below INR 150 at an open venue there. The app should keep the cap without adding anything.

## Decisions

1. The agent calls the same MCP search and menu tools as normal orders. The active cart, city, diet, allergens, delivery deadline and hard price limits still apply. The default profile budget is a warning threshold. Hard limits apply to the entire cart.
2. If the requested dish is missing, the fallback search first tries a matching named ingredient such as chicken or paneer. The search examines up to three candidate menus and ranks up to 25 eligible items with MiniLM. Explicit price or ETA priorities take precedence. The cards show up to three distinct menu names. They are a shortlist, not a citywide price guarantee.
3. Each card shows quantity, unit price, subtotal, resulting cart total, ETA and factors such as a retained ingredient. The signed difference is (candidate unit price - first option unit price) times quantity. No unavailable price is invented. Other-food comparisons after dessert refusal prioritize lower prices.
4. The server stores the ranked dishes with the conversation, a random list ID and cart version. Card clicks send the list ID and a one-based position. Text users can say `choose alternative 2` for the current list or `choose alternative` for the first. An unqualified yes cannot accept an offer. The server checks the selected menu entry again before adding it. A changed price, ETA, name or stale cart requires a new search.
5. Selection creates a cart preview. Only checkout confirmation can place an order. Menu allergen information does not establish safety from kitchen cross-contact.

## Original sample scenarios

| ID | Request | Expected recovery |
| --- | --- | --- |
| 5 | Pune, ten paneer biryanis | Retain paneer and quantity. Verify a high-value order needs two approvals when applicable. |
| 15 | Delhi, chicken biryani for two | Compare chicken dishes before selection. |
| 20 | Mumbai, dessert under INR 150 | Ask before widening. Keep the INR 149 ceiling. |
| 29 | Pune, chicken biryani for two | Compare chicken dishes and preserve the quantity. |
| 34 | Hyderabad, dessert under INR 150 | After widening, explain that no eligible dish remains. |

The original evaluation records the initial dessert refusals. Separate integration tests exercise the extra consent turn. Substitutes remain separate from direct task successes. The browser tests cover selecting the second card and declining a wider search result. The agent tests cover stale selections, repricing and replay after a decline.

## Local verification

The optimized web build, 70 backend tests and 25 Playwright browser journeys passed. The 40-intent evaluation recorded 35 direct successes and five verified fallbacks with zero detected constraint violations. Mean tool calls were 6.72, including rechecks. Mean first response was 313.15 ms and mean scenario time was 335.57 ms. These results used local fixtures and a simulated delivery service.

MCP Inspector passed discovery and all eight tool calls on the local endpoint.
