import { z } from "zod";
import { limits, tighten } from "./guardrails.ts";

// A provider may suggest a search. It cannot choose a user, edit a cart,
// invent a price or authorize checkout.
const search = z.strictObject({
  q: z.string().trim().min(1).max(80).optional(),
  cuisine: z.string().trim().min(1).max(50).optional(),
  quantity: z.number().int().min(1).max(99).optional(),
  limits: limits.optional(),
});
export async function propose(
  message: string,
  options: {
    url: string;
    model: string;
    key: string;
  },
) {
  const response = await fetch(options.url, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + options.key,
    },
    body: JSON.stringify({
      model: options.model,
      messages: [
        {
          role: "system",
          content:
            "Extract only the food search and explicit restrictions in this message. Use a singular dish name for q. Only include explicitly specified fields. Amounts are whole rupees and ETA is minutes. Under N means max_total N-1. Do not authorize any action.",
        },
        { role: "user", content: message },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "search_restaurants",
            description: "Propose food search criteria",
            parameters: z.toJSONSchema(search),
          },
        },
      ],
      tool_choice: {
        type: "function",
        function: { name: "search_restaurants" },
      },
    }),
  });
  if (!response.ok) throw Error("Planner unavailable");
  const call = (await response.json()).choices?.[0]?.message?.tool_calls?.[0]
    ?.function;
  if (call?.name !== "search_restaurants")
    throw Error("Unexpected model action");
  return search.parse(JSON.parse(call.arguments));
}
export async function refine(
  plan: { q?: string; cuisine?: string; quantity: number },
  message: string,
  active: z.infer<typeof limits>,
) {
  const {
    GENIE_LLM_URL: url,
    GENIE_LLM_MODEL: model,
    GENIE_LLM_KEY: key,
  } = process.env;
  if (!url || !model || !key) return active;
  const extra = await propose(message, { url, model, key });
  plan.q ??= extra.q;
  plan.cuisine ??= extra.cuisine;
  if (plan.quantity === 1 && extra.quantity) plan.quantity = extra.quantity;
  return tighten(active, extra.limits ?? {});
}
