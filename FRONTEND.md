# Genie frontend walkthrough

## Discover and compare · local redesign

Use the local commands below to see the redesigned app. The production URL still serves the earlier release.

1. Choose **Discover** or **Explore menus**. Search for masala dosa. Filter to 30 minutes and sort by lowest price. Prices and minimum delivery times on the restaurant list can come from different dishes. Open the menu to see each dish's own estimate.
2. Select **Compare** on two dishes from one restaurant, then **Compare dishes**. Check price, rating, spice, allergen labels and what each choice would cost with the current cart. Add one dish.
3. The budget meter shows the difference from your profile default. The budget filter changes what you see. A hard spending limit entered in chat is separately enforced on the server.
4. Choose **Review in chat**. The agent generates a fresh preview. Direct menu additions use authenticated commerce routes and do not produce an MCP trace. Checkout, tracking and cancellation use the existing backend.
5. Use the sun or moon control to change theme. The animated Genie illustration respects reduced-motion preferences.

## Run the demo

Follow [local setup](README.md#run-locally) once. Use two terminals in the repository root.

1. Run `npm start` for Express on 127.0.0.1 port 3001.
2. Run `npm run dev` and open [Twiggy Genie](http://127.0.0.1:3000). For an optimized local version, use `npm run build` followed by `npm run web` instead.

Use a clean tab with the Bengaluru vegetarian defaults. Choose **Masala dosa**, expand **MCP**, change the quantity, then select **Review order**. Check the new price before approving. Watch the first status change after about 30 seconds. Open **My orders**, select the order and cancel before 60 seconds. All deliveries are simulated.

## Questions to rehearse

**What happens when I click a suggestion?**

The button sends the same plain-language message as the text box. The first guest interaction creates a temporary profile via POST /api/eval/token. The Next.js App Router renders the page and a client component manages the interaction. Next rewrites same-origin API requests to Express locally. Database credentials and model configuration stay on the server.

**How do I know which tools ran?**

POST /api/chat carries the message and bearer token. The agent invokes MCP tools. The browser reads server-sent events from the POST response using fetch, keeps incomplete chunks until the next event boundary, and updates the trace and answer. Expand the MCP summary to see actual tool names in order. A call means the agent attempted a tool. Check the final result for success. Direct cart edits and background tracking use commerce endpoints and do not appear as agent tool calls.

**What stops the agent from ordering the wrong cart?**

The UI displays the server total, ETA and eligibility. Editing a quantity invalidates the visible approval. The agent must preview the new cart to obtain a fresh confirmation. The backend enforces version, ownership and dietary constraints. A default budget overrun needs explicit approval. A total above ₹2,000 needs two distinct approvals. Try “Order 30 masala dosa” in a fresh chat. The second approval has its own button. The browser never calculates permission to place an order.

**Where does tracking come from?**

GET /api/orders uses the authenticated user ID and returns the 20 most recent orders. Active orders go through the existing status service. The browser subscribes to GET /api/orders/events while listed orders are active. The server checks for changes every 2.5 seconds, sends updates through SSE and ends each stream after about 24 seconds. The client reconnects while tracking remains active. The server derives progress from elapsed time in 30-second stages. Cancellation closes when preparation starts, even if a slow client still shows a button.

**What survives refresh?**

The tab retains a session token in sessionStorage. On reload the UI fetches the profile, cart and orders again. Chat bubbles are in React memory and disappear on reload. The agent keeps conversation state server-side. New chat explicitly clears the cart and temporary limits. Signing in switches profiles without merging guest orders. The theme uses localStorage. For a public deployment, review browser token storage, guest access and the hosting routes before release.

**How did you test it?**

Stop the local servers first. With the model and original dataset cached, run `npm test`, `npm run build`, then `npm run test:ui`. The Playwright suite launches Chrome, a production Next server on 3100 and Express on 3001 with an in-memory PGlite database. It uses the real local API and agent. The default browser channel is chrome. Set UI_BROWSER to msedge to use installed Edge. Screenshots are written to test-results.

**What are the limitations?**

This is a simulation. Menu labels cannot certify allergy safety. Delivery time uses a city estimate without coordinates. The artwork illustrates prompts and doesn't guarantee inventory. The [live evaluation](live-results.json) measured 35/40 tasks. Browser checks cover representative journeys separately. The [Vercel deployment](DEPLOYMENT.md) routes API and MCP requests to the hosted backend.
