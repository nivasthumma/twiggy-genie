# Phase 22 walkthrough

## Two-minute demo

1. Start in Genie and choose **Masala dosa**. Open **Why this match?**. Explain that the agent filters the catalog first. For this request it ranks eligible dishes using language similarity. When a user explicitly asks for cheapest or fastest, the corresponding sort takes priority. The count refers to the ranked shortlist, which can be smaller than the catalog.
2. Expand **MCP** on the reply. Read one search, one menu lookup and the cart preview. Each entry has a measured duration, public input summary, outcome and validated result summary. Explain that a successful preview only creates a temporary quote.
3. In **Your cart**, expand **Safety checks**. Show the five backend checks. The saved budget triggers a warning. A hard cap can block checkout. Above INR 2,000 an extra approval is required. The server checks the current cart against its stored snapshot at checkout.
4. Confirm the simulated order. Select **Preparing** on the timeline while the order is still placed. This shows the meaning of a future stage. Wait for the server event and watch Accepted become current. Stages take around 30 seconds each. There is no GPS feed.
5. Open **For you** and expand **Genie spending insights**. Switch periods. Show the average compared with the current profile budget. When a cheaper eligible personalized pick is available, Genie suggests one. Return to My orders and cancel before preparation to demonstrate the recalculated total.

## Code map and interview answers

- **Why trust the explanation?** In `src/agent.ts` the branch choosing a dish attaches observable facts from the ranking, history or comparison. It does not ask a model to invent a rationale. `web/app/page.tsx` renders those facts for supported matches.
- **What does the inspector measure?** The agent times the in-process MCP call and validation. The client receives a numbered event and the final reply carries a copy for inspection. Only selected numeric parameters and catalog IDs appear as inputs. The inspector omits raw queries, session secrets, order IDs and approval credentials. A call can succeed inside a transaction that later rolls back. A final rejected action takes precedence.
- **What can the checks guarantee?** `src/guardrails.ts` checks declared allergens and ingredient hints against saved and request restrictions. `src/commerce.ts` computes cart checks and revalidates checkout. `src/mcp.ts` validates the tool response. Menu data cannot establish kitchen cross-contact safety. Unset optional limits pass.
- **What controls delivery?** `web/app/panels.tsx` uses the order status from the server. Its timer only displays an estimate and stops on terminal states. Selecting a stage never edits the order.
- **How are insights calculated?** The authenticated spending route in `src/commerce.ts` compares adjacent rolling periods for one account. It counts each non-cancelled order once, including active orders. Cuisine amounts use stored unit price times quantity. The dashboard in `web/app/dashboard.tsx` rounds the average to whole rupees and uses a deterministic rule to select a cheaper personalized pick. This is simulated food spending. No banking data or remote model is involved.

## Local verification

Use the setup in README with the local dataset. Run the production build before Playwright. Use an isolated test database. The new cases in `src/features.test.ts` exercise changes in eligibility, account separation, historical pricing, period boundaries and cancellation. The last test in `tests/ui.spec.ts` exercises the complete dashboard journey. No additional schema migration is needed beyond Phase 21. Existing previews made with the previous cart format should be refreshed before approval.
