import { mealAt, normalizeRequest } from "./conversation.ts";
import { refine } from "./planner.ts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { RequestHandler } from "express";
import type { Store, Tx } from "./store.ts";
import * as tools from "./mcp.ts";
import { tighten, type Limits } from "./guardrails.ts";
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
  pending?: Preview;
  second?: boolean;
  order?: string;
  offer?: { dish: Dish; quantity: number; version: number };
  limits?: Limits;
};
type Event = {
  type: "tool" | "delta" | "done" | "error";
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
    cuisine: cuisine?.startsWith("dessert") ? "Desserts" : cuisine,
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
    const result = CallToolResultSchema.parse(
      await client.callTool({ name, arguments: args }),
    );
    if (result.isError) {
      const first = result.content[0];
      throw new Rejected(
        first?.type === "text" ? first.text : "Action rejected",
      );
    }
    return schemas[name].parse(result.structuredContent) as z.infer<
      (typeof schemas)[N]
    >;
  }
  const hinglish =
    /\b(mujhe|karo|chahiye|mera|dikhao|haan|nahi|isko|teekha|bina|rupaye|khau|kar do)\b/i.test(
      text,
    );
  const reply = (
    kind: string,
    message: string,
    extra: Record<string, unknown> = {},
  ) => ({ kind, message, trace, ...extra });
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
    const s = normalizeRequest(text);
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
    const single = cart.items.length === 1 ? cart.items[0] : undefined;
    const change = s.match(
      /^(?:make (?:it|that)|change it to|set quantity to) (\d+|one|two|three|four)\b/,
    );
    if (change) {
      if (!single) return ask("Which dish should I change?");
      const n =
        Number(change[1]) ||
        ["", "one", "two", "three", "four"].indexOf(change[1]);
      await call("add_to_cart", {
        dish_id: single.dish_id,
        quantity: n,
        action: "set",
        limits,
      });
      return await preview();
    }
    if (/^remove\b/.test(s)) {
      const target = cart.items.filter(
        (i) =>
          s === "remove it" ||
          i.name.toLowerCase().includes(s.replace(/^remove (the )?/, "")),
      );
      if (target.length !== 1) return ask("Which item should I remove?");
      const updated = await call("add_to_cart", {
        action: "remove",
        dish_id: target[0].dish_id,
      });
      return reply("cart", "Removed " + target[0].name + ".", {
        cart: updated,
      });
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
    const swap = /^(?:swap|replace)\b/.test(s);
    if (swap && !single) return ask("Which single item should I replace?");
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
    if (!swap && !accept) {
      try {
        limits = await refine(plan, text, limits);
        state.limits = limits;
      } catch {
        return ask(
          "I couldn’t verify that request. Can you rephrase the dish and restrictions?",
        );
      }
    }
    const quantity = accept
      ? offer.quantity
      : swap
        ? single!.quantity
        : plan.quantity;
    if (quantity < 1 || quantity > 99)
      return ask("How many would you like, from 1 to 99?");
    const room = (limits.max_total ?? Infinity) - (swap ? 0 : cart.total);
    if (room < quantity)
      return reply("refuse", "No room remains under the requested limit.");
    const filters = {
      limits,
      ...(Number.isFinite(room)
        ? { max_price: Math.floor(room / quantity) }
        : {}),
      ...(plan.spicy ? { min_spice: 4 } : {}),
    };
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
      const dishes: Dish[] = [];
      for (const { choice } of ranked.slice(0, 3)) {
        const result = await call("get_menu", {
          ...args,
          restaurant_id: choice.id,
        });
        dishes.push(...result.items);
      }
      return dishes;
    };
    let chosen: Dish | undefined;
    if (accept) chosen = offer.dish;
    else if (swap) {
      const menu = await call("get_menu", {
        ...filters,
        restaurant_id: single!.restaurant_id,
      });
      const current = menu.items.find((i) => i.id === single!.dish_id);
      if (
        !current ||
        (!/\bit\b/.test(s) &&
          !single!.name
            .toLowerCase()
            .split(" ")
            .some((w) => s.includes(w)))
      )
        return ask("Which dish should I replace?");
      const swapTarget = s.split(/\b(?:for|with)\b/)[1];
      const wanted = swapTarget ? planner(swapTarget).q : undefined;
      const choices = menu.items.filter(
        (i) =>
          i.id !== current.id &&
          (!wanted || i.name.toLowerCase().includes(wanted)) &&
          (!plan.mild || i.spice_level < current.spice_level),
      );
      chosen = (await rank(text, choices, (d) => d.name))[0]?.choice;
      if (!chosen)
        return reply(
          "refuse",
          "I found no compatible replacement. Your cart is unchanged.",
        );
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
      )
        return reply(
          "refuse",
          "No matching dessert is available from open restaurants in your city. I kept your cart and restrictions unchanged. Would you like to search another food category?",
        );
      const list = valid.length
        ? valid
        : (await find(false)).filter(
            (d) =>
              !(
                /\b(lunch|dinner|breakfast|meal)\b/.test(s) &&
                dessert.test(d.name)
              ),
          );
      const ranked = await rank(
        text,
        list.filter((d) => !plan.mild || d.spice_level <= 2).slice(0, 25),
        (d) => d.name + " " + (d.spice_level >= 4 ? "spicy" : "mild"),
      );
      chosen = ranked[0]?.choice;
      if (!chosen)
        return reply(
          "refuse",
          "I found no eligible option. I kept your restrictions and cart unchanged.",
        );
      if (
        alternative ||
        (!plan.q &&
          !plan.cuisine &&
          !plan.spicy &&
          !/\b(lunch|dinner|breakfast|food|meal|snack|sweet|hungry)\b/.test(s))
      ) {
        // Preflight may have persisted stricter limits and advanced the version.
        const snapshot = await call("view_cart");
        state.offer = { dish: chosen, quantity, version: snapshot.version };
        return reply(
          "alternative",
          (!valid.length
            ? "No matching " +
              (plan.q && !s.includes("from ") ? plan.q : "dish") +
              " is available from open restaurants in your city under these restrictions. Your cart is unchanged. "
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
          { suggestion: chosen, quantity },
        );
      }
    }
    if (!chosen) return ask("Which dish would you like?");
    if (swap)
      await call("add_to_cart", { dish_id: single!.dish_id, action: "remove" });
    await call("add_to_cart", { dish_id: chosen.id, quantity, limits });
    return await preview();
  } finally {
    await client.close();
    await server.close();
  }
}

export function chat(db: Store): RequestHandler {
  return async (req, res) => {
    const { message } = z
      .strictObject({ message: z.string().trim().min(1).max(600) })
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
    const emit = (event: Event) => {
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
        return value;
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
