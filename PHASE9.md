# Phase 9 · Demo and interview guide

Run the [local setup](README.md#run-locally), start Express with `npm start` and run `npm run dev` in another terminal. Open [the app](http://127.0.0.1:3000). Local startup applies migration 005. All purchases and delivery events are simulated.

## Six things to demonstrate

1. **Hinglish**. Enter “mujhe do masala dosa order karo”. Check the price and quantity. Enter “isko ek kar do” to change it to one. “Haan ji” approves a pending preview. “Rehne do” declines. “Mera order kahan hai” requests tracking. [The normalizer](src/conversation.ts) handles specific Roman Hindi phrases, quantities, common ingredients, price and time expressions. Some replies use Hinglish. It is a limited vocabulary. Verify the visible cart and save dietary restrictions in the profile.
2. **Order events**. Approve the simulated order. Keep the chat open for the change to Accepted at about 30 seconds. In the browser Network panel inspect GET /api/orders/events. An authenticated fetch lets the browser pass the bearer token in a header. Express checks session validity and order ownership, samples the simulator every 2.5 seconds, sends changed snapshots as server-sent events and writes heartbeat comments between them. The client reconnects after a roughly 24-second stream and stops when there are no active orders. A reconnect receives the current snapshot. Intermediate transitions can be missed during an outage.
3. **My usual**. Choose this after ordering. [The agent](src/agent.ts) ranks up to ten distinct dishes by number of non-cancelled orders, breaking ties by recency. It scopes history to the current profile and city. MCP search and menu calls recheck availability, diet, allergies, current constraints and restaurant compatibility. The suggestion uses today's price and offers one serving. Selecting it creates a fresh preview. Login preserves history across sessions. A guest needs the same tab session.
4. **For now**. The server converts UTC to India time. Breakfast starts at 06:00, lunch at 11:00, evening snacks at 16:00, dinner at 19:00 and late-night food at 23:00. Each period prefers a set of dish names. The agent falls back to an eligible menu item if the preferred foods are unavailable. A default budget overrun is flagged at preview. Explicit cart limits remain binding.
5. **Voice**. In a supported browser, select the microphone, grant permission and dictate a dish. Check the editable draft, then press Send. Toggle the speaker for spoken replies. Recognition and synthesis use browser speech APIs with Indian English selected. Some browsers process audio through a remote service. The app does not upload recordings to Express. It sends the reviewed transcript as ordinary chat. Test automation substitutes both speech APIs. Real device recognition, playback and accents need a manual check.
6. **Group**. Add a dish first. Select Group, create a link and open it in a separate private browser window on the same machine. The guest can adjust preferences by closing the invitation panel and reopening Group. Choose View group menu and add a dish. Keep the host tab open. Within a few seconds the quantity changes and old approval controls disappear. Select Review order again. Stop sharing revokes the link. A localhost link only works on the host machine.

## Why group checkout stays with the host

POST /api/group generates a random 32-byte invitation. Only the digest and expiry are stored on the cart. The key travels in the URL fragment, which the page removes and submits in the body of authenticated POST /api/group/menu. Keep the link private. Anyone who obtains it can contribute from an authenticated guest or member session until it closes.

The service locks the host cart, validates the invitation and checks both the host and contributor restrictions for the added dish. It uses the existing commerce edit path so the cart version changes atomically. The member sees eligible dish names, prices, IDs and the city. They receive no host session, address or checkout authority. The host controls the final basket. This does not guarantee every item suits every diner.

Links expire after 30 minutes. Replacement, stop sharing, a host profile edit, emptying the basket or checkout invalidate earlier links. The host tab checks its own cart every 2.5 seconds while it holds the link. Reloading loses that local refresh state. Use Stop sharing or create a replacement link after reload. Server checks still reject stale approvals.

## Verification and deployment boundary

Run `npm test`, `npm run eval`, `npm run inspector` and `npm run build` followed by `npm run test:ui`. See [Inspector runtime notes](MCP.md) for Windows. Stop the local demo servers before running Playwright. The 40 supplied intents are separate from [feature integration tests](src/features.test.ts) and [browser journeys](tests/ui.spec.ts).

Vercel is paused. Apply migration 005 in addition to earlier migrations before hosted use. Verify HTTPS microphone permissions, streaming through the hosted proxy, database connection load, session expiry and real cross-device links before claiming live support.
