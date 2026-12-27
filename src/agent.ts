import {
  candidates,
  comparePlans,
  group,
  parseMeal,
  type Group,
  type Plan,
} from "./meals.ts";
import { budgetOnly, editRequest, resolveLine } from "./followups.ts";
import { mealAt, normalizeRequest } from "./conversation.ts";
import { refine } from "./planner.ts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { RequestHandler } from "express";
import type { Store, Tx } from "./store.ts";
import * as tools from "./mcp.ts";
import { compatible, tighten, type Limits } from "./guardrails.ts";
import { CommerceError, service } from "./commerce.ts";
import { rank } from "./model.ts";

const schemas = {
  search_restaurants: tools.restaurants,
  get_menu: tools.menu,
  add_to_cart: tools.cart,
  view_cart: tools.cart,
  preview_order: tools.preview,
  place_order: tools.order,
  track_order: tools.tracked,
  cancel_order: tools.tracked,
};
type Name = keyof typeof schemas;
type Dish = z.infer<typeof tools.menu>["items"][number];
type Preview = z.infer<typeof tools.preview>;
type State = {
  meals?: {
    version: number;
    plans: Plan[];
    limits: Limits;
    people: Group["people"];
    id: string;
  };
  pending?: Preview;
  second?: boolean;
  order?: string;
  broaden?: { id: string; version: number; quantity: number };
  offer?: {
    shortlist?: { id: string; choices: Dish[] };
    dish: Dish;
    quantity: number;
    version: number;
    replaceId?: string;
    seen?: string[];
    belowPrice?: number;
    belowSpice?: number;
    belowEta?: number;
  };
  limits?: Limits;
};
type Event = {
  type: "execution" | "tool" | "delta" | "done" | "error";
  [k: string]: unknown;
};
class Rejected extends Error {}

// The chat turn owns the outer transaction. A rejected tool rolls back its
// own writes. A high-value challenge must survive until the next turn.
function scoped(tx: Tx): Store {
  return {
    query: tx.query.bind(tx),
    async transaction(job) {
      await tx.exec("SAVEPOINT tool_call");
      try {
        const value = await job(tx);
        await tx.exec("RELEASE SAVEPOINT tool_call");
        return value;
      } catch (e) {
        await tx.exec("ROLLBACK TO SAVEPOINT tool_call");
        throw e;
      }
    },
  };
}
function planner(text: string) {
  const lower = text
    .toLowerCase()
    .replace(/\bbiryanis\b/g, "biryani")
    .replace(/\bdosas\b/g, "dosa");
  const restaurant = lower.match(/\bfrom\s+([^,.!?]+?)(?=,|$)/)?.[1];
  const dish = lower.match(
    /\b(?:(?:chicken|paneer|egg|veg|mutton)(?: dum)? biryani|(?:egg|schezwan) fried rice|prawn curry|(?:mysore )?(?:masala )?dosa|paneer butter masala|butter chicken|paneer tikka|biryani|paneer|chicken|idli|sambar|prawn|salad|dal|paratha|rasmalai|(?:chocolate )?brownie|(?:peanut )?chikki|fruit custard|gulab jamun|noodles|thali|vada|khichdi|egg|fish)\b/,
  )?.[0];
  const cuisine = lower.match(
    /\b(chinese|south indian|north indian|street food|seafood|healthy|desserts?)\b/,
  )?.[0];
  const count = lower.match(
    /(?:^|order |add |for |get |want |bring )(\d+|one|two|three|four|five|ten)\b/,
  )?.[1];
  const words: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    ten: 10,
  };
  return {
    q: restaurant ?? dish,
    cuisine:
      cuisine?.startsWith("dessert") || /\b(?:sweet|sweets)\b/.test(lower)
        ? "Desserts"
        : cuisine,
    quantity: count ? (words[count] ?? Number(count)) : 1,
    spicy: /\bspicy\b/.test(lower) && !/\b(?:not|less|no) spicy\b/.test(lower),
    mild: /\b(?:not spicy|less spicy|mild)\b/.test(lower),
  };
}
async function turn(
  db: Store,
  user: string,
  state: State,
  text: string,
  emit: (e: Event) => void,
  meal?: Group,
  selection?: string,
  reorder?: string,
) {
  const client = new Client({ name: "genie", version: "1.0.0" });
  const server = tools.buildServer(db, user);
  const [local, remote] = InMemoryTransport.createLinkedPair();
  await server.connect(remote);
  await client.connect(local);
  const trace: Name[] = [];
  async function call<N extends Name>(
    name: N,
    args: Record<string, unknown> = {},
  ): Promise<z.infer<(typeof schemas)[N]>> {
    trace.push(name);
    emit({ type: "tool", name, step: trace.length });
    const step = trace.length,
      start = performance.now();
    const input = Object.entries(args)
      .filter(
        ([key, v]) =>
          (["quantity", "max_price", "max_eta", "min_spice"].includes(key) &&
            typeof v === "number") ||
          (["restaurant_id", "dish_id"].includes(key) &&
            typeof v === "string" &&
            /^[DR][0-9]{3,6}$/.test(v)),
      )
      .map(([k, v]) => k + " = " + v)
      .join(", ");
    let status = "Failed",
      output = "No validated result";
    try {
      const result = CallToolResultSchema.parse(
        await client.callTool({ name, arguments: args }),
      );
      if (result.isError) {
        const first = result.content[0];
        status =
          first?.type === "text" &&
          first.text.startsWith("First approval saved")
            ? "Approval pending"
            : "Blocked";
        throw new Rejected(
          first?.type === "text" ? first.text : "Action rejected",
        );
      }
      const parsed = schemas[name].parse(result.structuredContent) as z.infer<
        (typeof schemas)[N]
      >;
      status = "OK";
      output =
        "restaurants" in parsed
          ? parsed.restaurants.length + " restaurants"
          : "status" in parsed
            ? parsed.status
            : "total" in parsed
              ? "Cart INR " + parsed.total
              : "items" in parsed
                ? parsed.items.length + " menu items"
                : "Completed";
      return parsed;
    } finally {
      emit({
        type: "execution",
        step,
        name,
        status,
        input: input || "No public parameters",
        output,
        ms: Math.round(performance.now() - start),
      });
    }
  }
  let explanation: string[] | undefined;
  const hinglish =
    /\b(mujhe|karo|chahiye|mera|dikhao|haan|nahi|isko|teekha|bina|rupaye|khau|kar do)\b/i.test(
      text,
    );
  const reply = (
    kind: string,
    message: string,
    extra: Record<string, unknown> = {},
  ) => ({ kind, message, trace, explanation, ...extra });
  const ask = (message: string) => reply("clarify", message);
  const line = (d: Dish) =>
    d.name + " at " + d.price + " INR, about " + d.eta + " minutes";
  async function preview() {
    const p = await call("preview_order");
    state.pending = p;
    state.second = false;
    const items = p.items.map((i) => i.quantity + " × " + i.name).join(", ");
    const flags =
      (p.over_budget ? " This exceeds your default budget." : "") +
      (p.high_value ? " A second approval will be required." : "");
    return reply(
      "preview",
      items +
        " for ₹" +
        p.total +
        ". Estimated " +
        p.eta +
        " min" +
        (p.estimated_location ? " using your city location" : "") +
        "." +
        flags +
        (hinglish ? " Order confirm karein?" : " Confirm this order?"),
      { cart: p },
    );
  }
  try {
    let s = normalizeRequest(text);
    const numbered = /^choose alternative (\d+)$/.exec(s);
    const broaden = state.broaden;
    delete state.broaden;
    const compare = s === "compare other foods";
    if (numbered || compare) {
      if (meal || reorder) return ask("Please choose one action.");
      const list = state.offer?.shortlist;
      const id = compare ? broaden?.id : list?.id;
      if (!id || (selection && id !== selection))
        return ask("Those suggestions changed. Please search again.");
      if (numbered) {
        const item = list?.choices[Number(numbered[1]) - 1];
        if (!item || !state.offer)
          return ask("Which listed option would you like?");
        state.offer = { ...state.offer, dish: item };
        s = "choose alternative";
      } else s = "cheapest food";
      selection = undefined;
    } else if (/^choose alternative\s+\d/.test(s))
      return ask("Please select a single option for review.");
    if (reorder) {
      delete state.meals;
      delete state.pending;
      delete state.second;
      delete state.offer;
      if (s !== "reorder for review" || selection || meal)
        return ask("Select an order from your history.");
      const basket = await call("view_cart");
      if (basket.items.length)
        return ask(
          "Your cart already has items. Review them or start a new chat before reordering.",
        );
      const { rows } = await db.query<{
        dish_id: string;
        quantity: number;
        restaurant_id: string;
      }>(
        `SELECT i.dish_id,i.quantity,d.restaurant_id FROM orders o JOIN order_items i ON o.id=i.order_id JOIN dishes d ON d.id=i.dish_id
        WHERE o.id=$1 AND o.user_id=$2 AND o.status<>'CANCELLED' ORDER BY i.dish_id`,
        [reorder, user],
      );
      if (!rows.length) return ask("This order is unavailable for reorder.");
      const limits = tighten(basket.limits, state.limits ?? {});
      const { items } = await call("get_menu", {
        restaurant_id: rows[0].restaurant_id,
        limits,
      });
      let total = 0;
      for (const row of rows) {
        const d = items.find((item) => item.id === row.dish_id);
        if (!d)
          return ask(
            "The full order no longer matches the current menu or your preferences. Your cart is empty.",
          );
        total += d.price * row.quantity;
      }
      if (total > (limits.max_total ?? Infinity))
        return ask(
          "The current price exceeds your cart limit. No items were added.",
        );
      for (const { dish_id, quantity } of rows)
        await call("add_to_cart", { dish_id, quantity, limits });
      return await preview();
    }
    const saved = state.meals;
    delete state.meals;
    const choose = /^review meal ([1-4])$/.exec(s);
    const request = meal ?? parseMeal(s);
    if (
      meal ||
      selection ||
      choose ||
      request ||
      /^(?:plan|suggest) (?:a |my )?(?:group )?(?:meal|lunch|dinner) for\b/.test(
        s,
      )
    ) {
      delete state.pending;
      delete state.second;
      delete state.offer;
      if ((meal && s !== "plan a group meal") || (selection && !choose))
        return ask("Please reopen the meal planner.");
      const basket = await call("view_cart");
      if (choose) {
        const chosen = saved?.plans[Number(choose[1]) - 1];
        if (
          !chosen ||
          !saved ||
          (selection && saved.id !== selection) ||
          basket.version !== saved.version ||
          basket.items.length
        )
          return ask(
            "This comparison has expired. Please plan again with your current preferences.",
          );
        const menu = await call("get_menu", {
          restaurant_id: chosen.restaurantId,
          limits: saved.limits,
        });
        const quantities = new Map<string, number>();
        for (const [i, portion] of chosen.items.entries()) {
          const d = menu.items.find((item) => item.id === portion.id);
          if (
            !d ||
            d.price !== portion.price ||
            !compatible({ ...saved.people[i], limits: saved.limits }, d)
          )
            return ask("The menu changed. Please compare fresh plans.");
          quantities.set(d.id, (quantities.get(d.id) ?? 0) + 1);
        }
        for (const [dish_id, quantity] of quantities)
          await call("add_to_cart", {
            dish_id,
            quantity,
            limits: saved.limits,
          });
        state.limits = saved.limits;
        return await preview();
      }
      if (!request)
        return ask(
          "Use Plan meal to set each diet and allergy, or try 'Plan a meal for 4 under 1000'.",
        );
      if (basket.items.length)
        return ask(
          "Meal planning needs an empty cart. Review your current items or start a new chat first.",
        );
      const limits = tighten(tighten(basket.limits, state.limits ?? {}), {
        max_total: request.budget,
        allergens: request.people.flatMap((p) => p.allergens),
      });
      const cap = limits.max_total!;
      const { restaurants } = await call("search_restaurants", {
        limits,
        max_price: cap,
      });
      const choices: Plan[] = [];
      for (const r of restaurants) {
        if (
          r.cuisine === "Desserts" ||
          r.min_price * request.people.length > cap
        )
          continue;
        const { items } = await call("get_menu", {
          restaurant_id: r.id,
          limits,
        });
        choices.push(
          ...candidates({ name: r.name, id: r.id, items }, request.people, cap),
        );
      }
      const plans = comparePlans(choices);
      if (!plans.length)
        return reply(
          "refuse",
          "No single open restaurant could serve everyone within " +
            cap +
            " INR. Your cart is empty. Try a different budget or group size.",
        );
      const id = crypto.randomUUID();
      state.meals = {
        plans,
        limits,
        version: basket.version,
        people: request.people,
        id,
      };
      const cards = plans.map((p) => ({
        label: p.label,
        restaurant: p.restaurant,
        total: p.total,
        eta: p.eta,
        rating: p.points / (100 * p.items.length),
        items: p.items.map((d, i) => ({
          name: d.name,
          price: d.price,
          diet: meal ? request.people[i].diet : "profile",
        })),
      }));
      return reply(
        "meals",
        "One serving per person, up to " +
          cap +
          " INR total. " +
          plans
            .map(
              (p, i) =>
                "Meal " +
                (i + 1) +
                ": " +
                p.restaurant +
                " for " +
                p.total +
                " INR.",
            )
            .join(" ") +
          " Choose a plan to review.",
        { comparison: { id, cap, cards } },
      );
    }
    const yes = /^(yes|confirm|yes please|place it|haan|हाँ)$/.test(s);
    if (yes) {
      const p = state.pending;
      if (!p && state.offer)
        return ask(
          "Nothing has been added. Would you like to say “choose alternative” to review the substitute first?",
        );
      if (!p)
        return ask(
          "There is no active order preview. What would you like to review?",
        );
      const second = !!state.second;
      delete state.pending;
      delete state.second;
      try {
        const placed = await call("place_order", {
          confirmation_id: p.confirmation_id,
          confirmed: true,
          approve_budget: p.over_budget,
          confirm_high_value: second,
        });
        state.order = placed.id;
        delete state.limits;
        return reply(
          "placed",
          (hinglish ? "Order place ho gaya, ₹" : "Order placed for ₹") +
            placed.total +
            ".",
          {
            order: placed,
          },
        );
      } catch (error) {
        if (
          error instanceof Rejected &&
          error.message.startsWith("First approval saved") &&
          p.high_value &&
          !second
        ) {
          state.pending = p;
          state.second = true;
          return reply(
            "reconfirm",
            "₹" +
              p.total +
              " exceeds ₹2,000. Do you confirm this amount a second time?",
            { cart: p },
          );
        }
        throw error;
      }
    }
    const pending = state.pending;
    delete state.pending;
    delete state.second;
    if (
      /^(no|no thanks|stop|never mind|nahi|cancel checkout)$/.test(s) ||
      (pending && s === "cancel")
    ) {
      delete state.offer;
      return reply(
        "declined",
        hinglish
          ? "Checkout rok diya. Cart mein koi badlav nahi hua."
          : "I stopped checkout. Your cart is unchanged.",
      );
    }
    if (
      /^(cancel (?:my |the )?(?:last )?order|cancel it|cancel karo)$/.test(s)
    ) {
      if (pending || !state.order)
        return ask("Which placed order do you want to cancel?");
      const order = await call("cancel_order", { order_id: state.order });
      return reply("cancelled", "Your order was cancelled.", { order });
    }
    if (
      /^(track|track (?:my |the )?order|where is my (?:order|food)|order status|mera order kahan hai)$/.test(
        s,
      )
    ) {
      if (!state.order)
        return ask(
          "I have no recent order in this session. Which order do you mean?",
        );
      const order = await call("track_order", { order_id: state.order });
      return reply(
        "tracking",
        (hinglish ? "Aapka order abhi " : "Order status is ") +
          order.status.replaceAll("_", " ") +
          ".",
        { order },
      );
    }
    const cart = await call("view_cart");
    if (compare && broaden?.version !== cart.version)
      return ask("Your cart or preferences changed. Please search again.");
    if (/^(view |show |show my |my )?cart$/.test(s))
      return reply(
        "cart",
        (hinglish ? "Aapke cart ka total ₹" : "Your cart totals ₹") +
          cart.total +
          ".",
        { cart },
      );
    if (/^(preview|checkout|preview order|review order)$/.test(s))
      return cart.items.length
        ? await preview()
        : ask("Your cart is empty. What would you like?");
    const offer = state.offer;
    delete state.offer;
    if (
      /^(?:why|why this(?: one| dish)?|why that(?: one)?|explain(?: this)? suggestion)$/.test(
        s,
      )
    ) {
      if (!offer || offer.version !== cart.version)
        return ask("Which current suggestion would you like me to explain?");
      state.offer = offer;
      const d = offer.dish;
      const old = cart.items.find((i) => i.dish_id === offer.replaceId);
      const total =
        cart.total -
        (old ? old.quantity * old.unit_price : 0) +
        d.price * offer.quantity;
      return reply(
        "alternative",
        d.name +
          " passed the menu filters for your profile and cart. " +
          d.price +
          " INR each, spice " +
          d.spice_level +
          "/5, rating " +
          d.rating +
          "/5, estimated " +
          d.eta +
          " minutes. Projected total: " +
          total +
          " INR." +
          (cart.limits.max_total !== undefined
            ? " Cart limit: " + cart.limits.max_total + " INR."
            : "") +
          " Nothing has been ordered.",
        { suggestion: d, quantity: offer.quantity, replacement: !!old },
      );
    }
    const preference = /^remember (?:that )?i (?:like|love|prefer) (.+)$/.exec(
      s,
    );
    if (
      preference ||
      s === "forget my preference" ||
      s === "what do you remember"
    ) {
      const {
        rows: [account],
      } = await db.query<{ favorite_cuisine: string | null }>(
        "SELECT favorite_cuisine FROM accounts WHERE user_id=$1",
        [user],
      );
      if (!account)
        return ask("Sign in to remember a favorite cuisine across sessions.");
      if (s === "what do you remember")
        return ask(
          account.favorite_cuisine
            ? "You prefer " +
                account.favorite_cuisine +
                ". Say 'forget my preference' to clear it."
            : "No favorite cuisine saved yet.",
        );
      let favorite: string | null = null;
      if (preference) {
        const {
          rows: [match],
        } = await db.query<{ cuisine: string }>(
          "SELECT cuisine FROM restaurants WHERE lower(cuisine)=$1 LIMIT 1",
          [preference[1].trim()],
        );
        if (!match)
          return ask(
            "Try a cuisine from Discover, like 'remember I like South Indian'.",
          );
        favorite = match.cuisine;
      }
      await db.query(
        "UPDATE accounts SET favorite_cuisine=$1 WHERE user_id=$2",
        [favorite, user],
      );
      return ask(
        favorite
          ? "Saved " +
              favorite +
              " for future suggestions. Tap For now to try it."
          : "Favorite cuisine cleared.",
      );
    }
    if (s === "my usual" || s === "order my usual" || s === "suggest for now") {
      const meal = mealAt(new Date());
      const usual = s !== "suggest for now";
      const restaurant = cart.items[0]?.restaurant_id;
      const previous = (
        await db.query<{ dish_id: string; restaurant_id: string }>(
          `
        SELECT i.dish_id,d.restaurant_id FROM orders o JOIN order_items i ON o.id=i.order_id
        JOIN dishes d ON d.id=i.dish_id JOIN restaurants r ON d.restaurant_id=r.id JOIN profiles p ON p.id=o.user_id
        WHERE o.user_id=$1 AND o.status<>'CANCELLED' AND p.city=r.city AND r.is_open
        GROUP BY i.dish_id,d.restaurant_id ORDER BY count(*) DESC,max(o.created_at) DESC,i.dish_id LIMIT 10`,
          [user],
        )
      ).rows;
      const {
        rows: [taste],
      } = await db.query<{ budget: number; favorite_cuisine: string | null }>(
        "SELECT p.budget,a.favorite_cuisine FROM profiles p LEFT JOIN accounts a ON a.user_id=p.id WHERE p.id=$1",
        [user],
      );
      if (usual && !previous.length)
        return ask(
          "No past orders in this city yet. What would you like to try?",
        );
      const { restaurants } = await call("search_restaurants", {});
      const ids = new Set(
        restaurants
          .filter((r) => !restaurant || r.id === restaurant)
          .map((r) => r.id),
      );
      const favorite = (id: string) =>
        restaurants.find((r) => r.id === id)?.cuisine ===
        taste.favorite_cuisine;
      const familiar = (id: string) =>
        previous.some((p) => p.restaurant_id === id);
      const priority = (id: string) =>
        Number(favorite(id)) * 4 + Number(familiar(id)) * 2;
      const menus = usual
        ? [
            ...new Set(
              previous.map((d) => d.restaurant_id).filter((id) => ids.has(id)),
            ),
          ]
        : [...ids].sort((a, b) => priority(b) - priority(a));
      let pick: Dish | undefined;
      const candidates = new Map<string, Dish>();
      for (const id of usual ? menus : menus.slice(0, 6)) {
        const { items } = await call("get_menu", { restaurant_id: id });
        for (const d of items)
          if (cart.total + d.price <= (cart.limits?.max_total ?? Infinity))
            candidates.set(d.id, d);
        if (usual)
          pick = previous.map((d) => candidates.get(d.dish_id)).find(Boolean);
        if (usual && pick?.id === previous[0]?.dish_id) break;
      }
      const within = (d: Dish) => cart.total + d.price <= taste.budget;
      const score = (d: Dish) =>
        Number(within(d)) * 20 +
        priority(d.restaurant_id) +
        Number(meal.match.test(d.name)) * 3 +
        d.rating -
        d.eta / 100;
      if (!usual)
        pick = [...candidates.values()].sort((a, b) => score(b) - score(a))[0];
      if (!pick)
        return ask(
          "No eligible match with your current preferences. What else would you like?",
        );
      explanation = [
        usual
          ? "Based on your order history."
          : "Compared " +
            candidates.size +
            " candidates for " +
            meal.name +
            " using budget, cuisine, order history, meal fit, rating and ETA.",
        [
          favorite(pick.restaurant_id) ? "Favorite cuisine" : "",
          familiar(pick.restaurant_id) ? "Ordered here before" : "",
          within(pick) ? "Within your usual budget" : "Above your usual budget",
        ]
          .filter(Boolean)
          .join(" / "),
        line(pick),
      ];
      state.offer = { dish: pick, quantity: 1, version: cart.version };
      return reply(
        "alternative",
        (usual
          ? "From your past orders"
          : "For " +
            meal.name +
            " (India time)" +
            (favorite(pick.restaurant_id)
              ? " - your saved " + taste.favorite_cuisine + " preference"
              : "") +
            (familiar(pick.restaurant_id)
              ? " - a restaurant you ordered from"
              : "") +
            (within(pick)
              ? " - within your budget"
              : " - above your usual budget")) +
          ", try " +
          line(pick) +
          ". Say “choose alternative” to add one for review.",
        { suggestion: pick, quantity: 1 },
      );
    }
    const decision = await service(db, user).preflight(s);
    let limits = tighten(
      tighten(cart.limits, state.limits ?? {}),
      decision.limits,
    );
    state.limits = limits;
    if (decision.question) return ask(decision.question);
    if (
      /^(?:no |without |avoid |i am allergic to )/.test(s) &&
      !/(?:order|add|get|want) /.test(s)
    ) {
      const updated = await call("view_cart");
      return reply(
        "cart",
        updated.items.some((i) => !i.eligible)
          ? "Please remove incompatible items before checkout."
          : "I saved that restriction for this cart.",
        { cart: updated },
      );
    }
    if (budgetOnly(s) && limits.max_total !== undefined) {
      const updated = await call("view_cart");
      const gap = limits.max_total - updated.total;
      const detail =
        gap < 0
          ? "You are " +
            -gap +
            " INR over. Remove an item or ask for a cheaper replacement."
          : gap + " INR remaining.";
      return reply(
        "cart",
        "Cart limit: " + limits.max_total + " INR. " + detail,
        { cart: updated },
      );
    }
    const question = (action: string) =>
      ask(
        cart.items.length
          ? "Which dish should I " +
              action +
              "? " +
              cart.items
                .map((i) => i.name + " (" + i.unit_price + " INR each)")
                .join(", ")
          : "Your cart is empty. What would you like?",
      );
    const edit = editRequest(s);
    const change =
      !edit &&
      s.match(
        /^(?:make|change|set) (.+?)(?: to)? (\d+|one|two|three|four|five|ten)(?: please)?$/,
      );
    if (change) {
      const item = resolveLine(
        cart.items,
        change[1] === "quantity" ? "it" : change[1],
      );
      if (!item) return question("change");
      const n =
        Number(change[2]) ||
        (
          { one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 } as Record<
            string,
            number
          >
        )[change[2]];
      if (!n || n > 99) return ask("How many would you like, from 1 to 99?");
      await call("add_to_cart", {
        dish_id: item.dish_id,
        quantity: n,
        action: "set",
        limits,
      });
      return await preview();
    }
    if (/^remove\b/.test(s)) {
      const target = resolveLine(
        cart.items,
        s.replace(/^remove\b/, "").replace(/ please$/, ""),
      );
      if (!target) return question("remove");
      const updated = await call("add_to_cart", {
        action: "remove",
        dish_id: target.dish_id,
      });
      return reply(
        "cart",
        "Removed " + target.name + ". Total: " + updated.total + " INR.",
        { cart: updated },
      );
    }
    if (/^start over$/.test(s)) {
      for (const item of cart.items)
        await call("add_to_cart", { dish_id: item.dish_id, action: "remove" });
      await service(db, user).reset();
      delete state.limits;
      return reply(
        "cart",
        "Your cart and order limits are cleared. Your profile is unchanged.",
        { cart: await call("view_cart") },
      );
    }
    if (
      !edit &&
      /^(?:actually,? )?(?:make |change |set quantity |swap |replace )/.test(s)
    )
      return ask("Which single change should I make?");
    if (
      edit &&
      !edit.propose &&
      /\b(?:and|plus|confirm|checkout)\b/.test(edit.goal)
    )
      return ask("Which single change should I make first?");
    const another =
      /^(?:show (?:me )?another(?: option)?|another(?: option)?|something cheaper|something less spicy|a cheaper option)$/.test(
        s,
      );
    const revisit =
      !!offer &&
      (another || (edit?.propose && /^(it|that|something)$/.test(edit.source)));
    if (revisit && offer.version !== cart.version)
      return ask(
        "Your cart or preferences changed. What should I look for now?",
      );
    const target =
      edit && !revisit
        ? resolveLine(
            cart.items,
            edit.source === "something" ? "it" : edit.source,
          )
        : undefined;
    if (edit && !revisit && !target) return question("replace");
    if (!offer && another && !target)
      return ask("Which dish would you like an alternative to?");
    if (!edit && !another && /\b(?:and|plus)\b/.test(s)) {
      const parts = s.split(/\b(?:and|plus)\b/);
      if (parts.filter((part) => planner(part).q).length > 1)
        return ask(
          "Which dish should we start with? I will keep your restrictions for the next item.",
        );
    }
    const plan = planner(s);
    if (/^(?:cancel|track|where|yes |confirm |don't |do not )/.test(s))
      return ask("Which action would you like to take?");
    if (
      !offer &&
      /^(?:choose|add|take) (?:the )?(?:alternative|suggestion|that)$/.test(s)
    )
      return ask("Which dish would you like?");
    const accept =
      offer &&
      /^(?:choose|add|take) (?:the )?(?:alternative|suggestion|that)$/.test(s);
    if (accept && offer.version !== cart.version)
      return ask(
        "Your cart or preferences changed. What would you like me to search for again?",
      );
    if (revisit || target) {
      const source = revisit ? offer!.dish : undefined;
      const replaceId = target?.dish_id ?? offer?.replaceId;
      const old = cart.items.find((i) => i.dish_id === replaceId);
      const count = target?.quantity ?? offer!.quantity;
      const subtotal = cart.total - (old ? old.quantity * old.unit_price : 0);
      const menu = await call("get_menu", {
        restaurant_id: target?.restaurant_id ?? source!.restaurant_id,
        limits,
      });
      // A new budget can filter the old dish out of the menu. Compare
      // against its cart details, but only select from the filtered menu.
      const current = source ?? {
        id: target!.dish_id,
        spice_level: target!.spice_level,
        price: target!.unit_price,
        eta: target!.eta,
      };
      const goal = edit?.goal ?? s;
      const cheaper = /\bcheaper\b/.test(goal);
      const milder = /\b(?:less spicy|milder|mild)\b/.test(goal);
      const faster = /\bfaster\b/.test(goal);
      const wanted = planner(goal);
      const price = current.price;
      const seen = new Set(revisit ? offer!.seen : []);
      seen.add(current.id);
      if (replaceId) seen.add(replaceId);
      const belowPrice = cheaper
        ? price
        : revisit
          ? offer?.belowPrice
          : undefined;
      const belowSpice = milder
        ? current.spice_level
        : revisit
          ? offer?.belowSpice
          : undefined;
      const belowEta = faster
        ? current.eta
        : revisit
          ? offer?.belowEta
          : undefined;
      const options = menu.items.filter(
        (d) =>
          !seen.has(d.id) &&
          subtotal + count * d.price <= (limits.max_total ?? Infinity) &&
          d.price < (belowPrice ?? Infinity) &&
          d.spice_level < (belowSpice ?? Infinity) &&
          d.eta < (belowEta ?? Infinity) &&
          (!wanted.q || d.name.toLowerCase().includes(wanted.q)) &&
          (!wanted.spicy || d.spice_level >= 4),
      );
      const ranked = options.length
        ? await rank(goal, options, (d) => d.name)
        : [];
      if (cheaper) ranked.sort((a, b) => a.choice.price - b.choice.price);
      if (faster) ranked.sort((a, b) => a.choice.eta - b.choice.eta);
      const pick = ranked[0]?.choice;
      if (pick)
        explanation = [
          "Compared " + ranked.length + " matching alternatives.",
          line(pick),
        ];
      if (!pick) {
        if (revisit) state.offer = offer;
        return reply(
          "refuse",
          "No compatible replacement on this menu meets those conditions. Your cart is unchanged.",
        );
      }
      if (revisit || edit?.propose) {
        const snapshot = await call("view_cart");
        state.offer = {
          dish: pick,
          quantity: count,
          version: snapshot.version,
          replaceId,
          seen: [...seen],
          belowPrice,
          belowSpice,
          belowEta,
        };
        const diff = (price - pick.price) * count;
        return reply(
          "alternative",
          (old ? "Replace " + old.name + " with " : "Try ") +
            count +
            " x " +
            line(pick) +
            ". Spice " +
            pick.spice_level +
            "/5" +
            " (was " +
            current.spice_level +
            "/5)" +
            (diff > 0 ? ". Save " + diff + " INR" : "") +
            ". New cart total: " +
            (subtotal + count * pick.price) +
            " INR. Choose alternative to review. Your items are unchanged.",
          { suggestion: pick, quantity: count, replacement: !!old },
        );
      }
      if (!wanted.q && !milder && !cheaper && !faster)
        return ask("Which replacement dish would you like?");
      await call("add_to_cart", { dish_id: target!.dish_id, action: "remove" });
      await call("add_to_cart", { dish_id: pick.id, quantity: count, limits });
      return await preview();
    }
    if (!accept) {
      try {
        if (!compare) limits = await refine(plan, text, limits);
        state.limits = limits;
      } catch {
        return ask(
          "I couldn’t verify that request. Can you rephrase the dish and restrictions?",
        );
      }
    }
    const quantity = accept
      ? offer.quantity
      : compare && broaden
        ? broaden.quantity
        : plan.quantity;
    const replacing = accept
      ? cart.items.find((i) => i.dish_id === offer.replaceId)
      : undefined;
    if (quantity < 1 || quantity > 99)
      return ask("How many would you like, from 1 to 99?");
    const room =
      (limits.max_total ?? Infinity) -
      cart.total +
      (replacing ? replacing.quantity * replacing.unit_price : 0);
    if (room < quantity)
      return reply("refuse", "No room remains under the requested limit.");
    const filters = {
      limits,
      ...(Number.isFinite(room)
        ? { max_price: Math.floor(room / quantity) }
        : {}),
      ...(plan.spicy ? { min_spice: 4 } : {}),
    };
    const cheapest = /\b(?:cheapest|least expensive|lowest price)\b/.test(s);
    const fastest = /\b(?:fastest|quickest|soonest)\b/.test(s);
    if (cheapest && fastest)
      return ask("Should I prioritize price or delivery time?");
    const venues = new Map<string, string>();
    const find = async (exact: boolean) => {
      const args = {
        ...filters,
        ...(exact
          ? { q: plan.q, cuisine: plan.cuisine }
          : { q: s.match(/\b(chicken|paneer|mutton)\b/)?.[1] }),
      };
      let { restaurants } = await call("search_restaurants", args);
      if (!exact && !restaurants.length && args.q) {
        args.q = undefined;
        restaurants = (await call("search_restaurants", args)).restaurants;
      }
      const restaurant = cart.items[0]?.restaurant_id;
      const meal = /\b(lunch|dinner|breakfast|meal)\b/.test(s);
      const candidates = restaurants.filter(
        (r) =>
          (!restaurant || r.id === restaurant) &&
          (!meal || r.cuisine !== "Desserts"),
      );
      if (!candidates.length) return [];
      const ranked = await rank(text, candidates, (r) => r.cuisine + " food");
      if (cheapest)
        ranked.sort((a, b) => a.choice.min_price - b.choice.min_price);
      if (fastest) ranked.sort((a, b) => a.choice.eta - b.choice.eta);
      const dishes: Dish[] = [];
      for (const { choice } of ranked.slice(0, 3)) {
        const result = await call("get_menu", {
          ...args,
          restaurant_id: choice.id,
        });
        venues.set(choice.id, choice.name);
        dishes.push(...result.items);
      }
      return dishes;
    };
    let chosen: Dish | undefined;
    if (accept) {
      chosen = offer.dish;
      if (offer.shortlist) {
        const menu = await call("get_menu", {
          restaurant_id: chosen.restaurant_id,
          limits,
        });
        const current = menu.items.find((d) => d.id === offer.dish.id);
        if (
          !current ||
          current.price !== chosen.price ||
          current.name !== chosen.name ||
          current.eta !== chosen.eta
        )
          return ask(
            "The menu or ETA changed. Please search again before adding a substitute.",
          );
      }
    } else {
      const needsSelection =
        !!plan.cuisine && !!limits.allergens?.length && !plan.q;
      const requested = await find(true);
      const dessert = /(chikki|custard|jamun|brownie|rasmalai)/i;
      const valid = requested.filter(
        (d) =>
          (!plan.mild || d.spice_level <= 2) &&
          (plan.cuisine !== "Desserts" || dessert.test(d.name)) &&
          (!/\b(lunch|dinner|breakfast|meal)\b/.test(s) ||
            !dessert.test(d.name)),
      );
      const alternative = !valid.length || needsSelection;
      if (
        !valid.length &&
        (plan.cuisine === "Desserts" || dessert.test(plan.q ?? ""))
      ) {
        const snapshot = await call("view_cart");
        state.broaden = {
          id: crypto.randomUUID(),
          quantity,
          version: snapshot.version,
        };
        return reply(
          "refuse",
          "No matching dessert is available for this cart and its filters. I kept your cart and restrictions unchanged. Would you like to search another food category?",
          { broaden: state.broaden.id, cap: limits.max_total },
        );
      }
      const list =
        valid.length || compare
          ? valid
          : (await find(false)).filter(
              (d) =>
                !(
                  /\b(lunch|dinner|breakfast|meal)\b/.test(s) &&
                  dessert.test(d.name)
                ),
            );
      const eligible = list.filter((d) => !plan.mild || d.spice_level <= 2);
      if (cheapest) eligible.sort((a, b) => a.price - b.price);
      if (fastest) eligible.sort((a, b) => a.eta - b.eta);
      const ranked = await rank(
        text,
        eligible.slice(0, 25),
        (d) => d.name + " " + (d.spice_level >= 4 ? "spicy" : "mild"),
      );
      if (cheapest) ranked.sort((a, b) => a.choice.price - b.choice.price);
      if (fastest) ranked.sort((a, b) => a.choice.eta - b.choice.eta);
      chosen = ranked[0]?.choice;
      if (chosen)
        explanation = [
          (fastest
            ? "Shortest ETA"
            : cheapest
              ? "Lowest unit price"
              : "Closest language match") +
            " among " +
            ranked.length +
            " ranked options.",
          line(chosen),
          quantity +
            " portions = INR " +
            chosen.price * quantity +
            " before other cart items.",
        ];
      if (!chosen)
        return reply(
          "refuse",
          compare
            ? "I found no other eligible food" +
                (limits.max_total !== undefined
                  ? " within your INR " + limits.max_total + " cart cap"
                  : "") +
                ". Your diet, allergens and cart are unchanged."
            : "I found no eligible option. I kept your restrictions and cart unchanged.",
        );
      if (
        cheapest ||
        fastest ||
        alternative ||
        (!plan.q &&
          !plan.cuisine &&
          !plan.spicy &&
          !/\b(lunch|dinner|breakfast|food|meal|snack|sweet|hungry)\b/.test(s))
      ) {
        // Preflight may have persisted stricter limits and advanced the version.
        const snapshot = await call("view_cart");
        const showChoices = !valid.length || compare;
        const choices: Dish[] = [];
        const names = new Set<string>();
        if (showChoices)
          for (const { choice: d } of ranked) {
            const key = d.name.toLowerCase().trim();
            if (names.has(key)) continue;
            names.add(key);
            choices.push(d);
            if (choices.length === 3) break;
          }
        const shortlist = choices.length
          ? { id: crypto.randomUUID(), choices }
          : undefined;
        state.offer = {
          dish: chosen,
          quantity,
          version: snapshot.version,
          shortlist,
        };
        const first = chosen.price * quantity;
        const ingredient = s.match(/\b(chicken|paneer|mutton)\b/)?.[1];
        const alternatives = shortlist && {
          id: shortlist.id,
          quantity,
          cap: limits.max_total,
          options: choices.map((d, i) => {
            const subtotal = d.price * quantity;
            return {
              name: d.name,
              restaurant: venues.get(d.restaurant_id),
              price: d.price,
              subtotal,
              total: snapshot.total + subtotal,
              difference: subtotal - first,
              eta: d.eta,
              reason: [
                i === 0
                  ? fastest
                    ? "Fastest in shortlist"
                    : cheapest
                      ? "Lowest price in shortlist"
                      : "Closest language match"
                  : "Rank " + (i + 1),
                ingredient && d.name.toLowerCase().includes(ingredient)
                  ? "Keeps " + ingredient
                  : "",
                d.rating + " stars",
                "Spice " + d.spice_level + "/5",
              ]
                .filter(Boolean)
                .join(" / "),
            };
          }),
        };
        return reply(
          "alternative",
          (!valid.length
            ? "No matching " +
              (plan.q && !s.includes("from ") ? plan.q : "dish") +
              " is available from open restaurants in your city under these restrictions. Your cart is unchanged. "
            : "") +
            (cheapest
              ? "Lowest price among the menus checked. "
              : fastest
                ? "Fastest ETA among the menus checked. "
                : "") +
            "I can offer " +
            quantity +
            " × " +
            line(chosen) +
            " (₹" +
            quantity * chosen.price +
            " subtotal). " +
            (cart.total + quantity * chosen.price > 2000
              ? "The new total will require two approvals. "
              : "") +
            "Say “choose alternative” to add it for review.",
          { suggestion: chosen, quantity, alternatives },
        );
      }
    }
    if (!chosen) return ask("Which dish would you like?");
    if (replacing)
      await call("add_to_cart", {
        dish_id: replacing.dish_id,
        action: "remove",
      });
    await call("add_to_cart", { dish_id: chosen.id, quantity, limits });
    return await preview();
  } finally {
    await client.close();
    await server.close();
  }
}

export function chat(db: Store): RequestHandler {
  return async (req, res) => {
    const { message, meal, selection, reorder } = z
      .strictObject({
        message: z.string().trim().min(1).max(600),
        meal: group.optional(),
        selection: z.uuid().optional(),
        reorder: z.uuid().optional(),
      })
      .parse(req.body);
    const stream =
      req.accepts(["json", "text/event-stream"]) === "text/event-stream";
    if (stream)
      res
        .set({
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
        })
        .flushHeaders();
    const attempted: string[] = [];
    const execution: Event[] = [];
    const emit = (event: Event) => {
      if (event.type === "execution") execution.push(event);
      if (event.type === "tool") attempted.push(String(event.name));
      if (stream && !res.destroyed)
        res.write("data: " + JSON.stringify(event) + "\n\n");
    };
    try {
      const result = await db.transaction(async (tx) => {
        const {
          rows: [session],
        } = await tx.query<{ conversation: State }>(
          "SELECT conversation FROM sessions WHERE digest=$1 AND user_id=$2 AND expires_at>now() FOR UPDATE",
          [res.locals.digest, res.locals.userId],
        );
        if (!session) throw new CommerceError("Session expired", 401);
        const state = session.conversation;
        await tx.exec("SAVEPOINT chat_action");
        let value;
        try {
          value = await turn(
            scoped(tx),
            res.locals.userId,
            state,
            message,
            emit,
            meal,
            selection,
            reorder,
          );
        } catch (err) {
          if (!(err instanceof Rejected)) throw err;
          await tx.exec("ROLLBACK TO SAVEPOINT chat_action");
          delete state.pending;
          delete state.second;
          delete state.offer;
          value = { kind: "rejected", message: err.message, trace: attempted };
        }
        await tx.query("UPDATE sessions SET conversation=$1 WHERE digest=$2", [
          JSON.stringify(state),
          res.locals.digest,
        ]);
        return { ...value, execution };
      });
      if (!stream) return void res.json(result);
      for (const text of result.message.match(/\S+\s*/g) ?? [])
        emit({ type: "delta", text });
      emit({ type: "done", result });
      res.end();
    } catch (err) {
      if (!(err instanceof Rejected) && !stream) throw err;
      const message =
        err instanceof Rejected ? err.message : "Unable to complete this turn.";
      if (stream) {
        emit({ type: "error", message });
        res.end();
      } else res.status(409).json({ kind: "rejected", message });
    }
  };
}
