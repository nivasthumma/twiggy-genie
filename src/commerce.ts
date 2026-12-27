import {
  compatible,
  foodChecks,
  validLabel,
  limits,
  tighten,
  preflight,
  type Limits,
} from "./guardrails.ts";
import { fresh, digest } from "./auth.ts";
import { setTimeout as delay } from "node:timers/promises";
import { Router } from "express";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import type { Store, Query } from "./store.ts";

export class CommerceError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}
type Customer = {
  limits: Limits;
  id: string;
  city: string;
  diet: string;
  allergens: string[];
  budget: number;
  lat: number;
  lng: number;
  estimated: boolean;
  version: number;
};
type Dish = {
  id: string;
  name: string;
  restaurant_id: string;
  restaurant: string;
  city: string;
  cuisine: string;
  is_open: boolean;
  lat: number;
  lng: number;
  rating: number;
  restaurant_rating: number;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
  price: number;
  prep_minutes: number;
  spice_level: number;
  quantity: number;
};
const dishId = z.string().regex(/^D\d{4}$/);
const restaurantId = z.string().regex(/^R\d{3}$/);
const quantity = z.number().int().min(1).max(99);
const filters = z.strictObject({
  cuisine: z.string().trim().min(1).optional(),
  q: z.string().trim().max(100).optional(),
  veg: z.enum(["true", "false"]).optional(),
  max_price: z.coerce.number().nonnegative().optional(),
  min_rating: z.coerce.number().min(0).max(5).default(0),
  max_eta: z.coerce.number().positive().optional(),
  min_spice: z.coerce.number().int().min(0).max(5).default(0),
});

export function eta(
  p: { lat: number; lng: number },
  d: { lat: number; lng: number; prep_minutes: number },
) {
  return d.prep_minutes + Math.ceil((distanceKm(p, d) * 60) / 25);
}
function distanceKm(
  p: { lat: number; lng: number },
  d: { lat: number; lng: number },
) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((d.lat - p.lat) * rad) / 2) ** 2 +
    Math.cos(p.lat * rad) *
      Math.cos(d.lat * rad) *
      Math.sin(((d.lng - p.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, a)));
}
const selectDish = `SELECT d.*, d.rating::float8 AS rating,r.name AS restaurant,r.city,r.cuisine,r.is_open,
 r.lat,r.lng,r.rating::float8 AS restaurant_rating`;
const joinDish = " FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id ";
async function customer(tx: Query, id: string) {
  // Serialize cart changes and checkout for this customer only.
  const {
    rows: [p],
  } = await tx.query<Customer>(
    `SELECT p.id,p.city,p.diet,p.budget,p.allergens,
 coalesce(p.lat,(SELECT avg(lat) FROM restaurants WHERE city=p.city)) lat,
 coalesce(p.lng,(SELECT avg(lng) FROM restaurants WHERE city=p.city)) lng,
 p.lat IS NULL AS estimated,c.version::int,c.limits
 FROM profiles p JOIN carts c ON p.id=c.user_id WHERE p.id=$1 FOR UPDATE OF p,c`,
    [id],
  );
  if (!p) throw new CommerceError("Profile unavailable", 404);
  return p;
}
async function cart(tx: Query, p: Customer) {
  const { rows } = await tx.query<Dish>(
    selectDish +
      ", i.quantity" +
      joinDish +
      " JOIN cart_items i ON i.dish_id=d.id WHERE i.user_id=$1 ORDER BY d.id FOR SHARE OF d,r",
    [p.id],
  );
  const items = rows.map((d) => {
    const food = foodChecks(p, d);
    const available =
      validLabel(d.name) &&
      validLabel(d.restaurant) &&
      validLabel(d.cuisine) &&
      d.is_open &&
      d.city === p.city;
    return {
      dish_id: d.id,
      name: validLabel(d.name) ? d.name : "Unavailable item",
      restaurant_id: d.restaurant_id,
      quantity: d.quantity,
      unit_price: d.price,
      spice_level: d.spice_level,
      eligible: available && food.dietSafe && food.allergenSafe,
      ...food,
      available,
      eta: eta(p, d),
    };
  });
  const total = items.reduce((n, i) => n + i.unit_price * i.quantity, 0);
  return {
    items,
    checks: {
      diet: items.every((i) => i.dietSafe),
      allergens: items.every((i) => i.allergenSafe),
      available:
        items.every((i) => i.available) &&
        new Set(items.map((i) => i.restaurant_id)).size === 1,
      spending: total <= (p.limits.max_total ?? Infinity),
      time: items.every((i) => i.eta <= (p.limits.max_eta ?? Infinity)),
    },
    limits: p.limits,
    total,
    version: p.version,
    eta: Math.max(0, ...items.map((i) => i.eta)),
    estimated_location: p.estimated,
    over_budget: total > p.budget,
    high_value: total > 2000,
  };
}
function validate(c: Awaited<ReturnType<typeof cart>>) {
  if (!c.checks.spending)
    throw new CommerceError("Explicit cart limit exceeded");
  if (!c.checks.time) throw new CommerceError("Delivery deadline exceeded");
  if (!c.items.length) throw new CommerceError("Empty cart");
  if (c.items.some((i) => !i.eligible))
    throw new CommerceError("Closed, unavailable or incompatible item");
  if (new Set(c.items.map((i) => i.restaurant_id)).size > 1)
    throw new CommerceError("Choose one restaurant");
}
export const checkout = z.strictObject({
  confirmation_id: z.uuid(),
  confirmed: z.literal(true),
  approve_budget: z.boolean().optional(),
  confirm_high_value: z.boolean().optional(),
});

export function service(db: Store, userId: string) {
  function run<T>(id: string, fn: (tx: Query, p: Customer) => Promise<T>) {
    return db.transaction(async (tx) => fn(tx, await customer(tx, id)));
  }
  async function restrict(tx: Query, p: Customer, extra: Limits) {
    const next = tighten(p.limits, extra);
    if (!isDeepStrictEqual(p.limits, next)) {
      await tx.query(
        "UPDATE carts SET limits=$1,version=version+1 WHERE user_id=$2",
        [JSON.stringify(next), p.id],
      );
      p.limits = next;
      p.version++;
    }
  }
  return {
    preflight(text: string) {
      return run(userId, async (tx, p) => {
        const before = await cart(tx, p);
        const decision = preflight(text, before.items.length);
        if (decision.limits) await restrict(tx, p, decision.limits);
        return { ...decision, limits: p.limits };
      });
    },
    reset() {
      return run(userId, async (tx, p) => {
        if ((await cart(tx, p)).items.length)
          throw new CommerceError("Empty cart before clearing constraints");
        await tx.query(
          "UPDATE carts SET invite_hash=NULL,limits='{}',version=version+1 WHERE user_id=$1",
          [p.id],
        );
        return {};
      });
    },
    lookup(query: unknown, restaurant?: string, extra: Limits = {}) {
      const f = filters.parse(query);
      const menu = restaurant !== undefined;
      const rid = menu ? restaurantId.parse(restaurant) : null;
      return run(userId, async (tx, p) => {
        p.limits = tighten(p.limits, extra);
        const { rows } = await tx.query<Dish>(
          selectDish +
            joinDish +
            " WHERE r.city=$1 AND ($2::text IS NULL OR r.id=$2) ORDER BY r.rating DESC,d.price,d.id",
          [p.city, rid],
        );
        if (menu && !rows.length)
          throw new CommerceError("Restaurant unavailable", 404);
        const eligible = rows
          .filter(
            (d) =>
              validLabel(d.name) &&
              validLabel(d.restaurant) &&
              validLabel(d.cuisine) &&
              d.is_open &&
              compatible(p, d) &&
              (!f.cuisine ||
                d.cuisine.toLowerCase() === f.cuisine.toLowerCase()) &&
              (f.veg !== "true" || d.veg_type === "veg") &&
              d.price <=
                Math.min(
                  f.max_price ?? Infinity,
                  p.limits.max_total ?? Infinity,
                ) &&
              d.restaurant_rating >= f.min_rating &&
              d.spice_level >= f.min_spice &&
              eta(p, d) <=
                Math.min(f.max_eta ?? Infinity, p.limits.max_eta ?? Infinity),
          )
          .map((d) => ({ ...d, eta: eta(p, d) }));
        const matches = eligible.filter(
          (d) =>
            !f.q ||
            [d.name, d.restaurant].some((s) =>
              s.toLowerCase().includes(f.q!.toLowerCase()),
            ),
        );
        if (menu)
          return {
            alternatives:
              matches.length === 0 && f.q
                ? eligible.slice(0, 3).map((d) => ({
                    id: d.id,
                    name: d.name,
                    price: d.price,
                    eta: d.eta,
                  }))
                : [],
            is_open: rows[0].is_open,
            estimated_location: p.estimated,
            items: matches,
          };
        return Object.values(
          Object.groupBy(matches, (d) => d.restaurant_id),
        ).map((group) => {
          const list = group!,
            d = list[0];
          return {
            id: d.restaurant_id,
            name: d.restaurant,
            cuisine: d.cuisine,
            rating: d.restaurant_rating,
            min_price: d.price,
            eta: Math.min(...list.map((x) => x.eta)),
            estimated_location: p.estimated,
            matching_dishes: list.length,
            lat: d.lat,
            lng: d.lng,
            distance_km: distanceKm(p, d),
            origin: { lat: p.lat, lng: p.lng },
          };
        });
      });
    },
    view: () => run(userId, cart),
    edit(method: "post" | "put" | "delete", body: unknown, dish?: string) {
      const input =
        method === "post"
          ? z
              .strictObject({
                dish_id: dishId,
                quantity: quantity.default(1),
                limits: limits.optional(),
              })
              .parse(body)
          : null;
      const id = input?.dish_id ?? dishId.parse(dish);
      return run(userId, async (tx, p) => {
        const update =
          method === "put"
            ? z
                .strictObject({ quantity, limits: limits.optional() })
                .parse(body)
            : null;
        await restrict(tx, p, input?.limits ?? update?.limits ?? {});
        const current = await cart(tx, p);
        const old = current.items.find((i) => i.dish_id === id);
        if (!input && !old) throw new CommerceError("Cart item missing", 404);
        if (method === "delete")
          await tx.query(
            "DELETE FROM cart_items WHERE user_id=$1 AND dish_id=$2",
            [p.id, id],
          );
        else {
          const n = input
            ? quantity.parse((old?.quantity ?? 0) + input.quantity)
            : update!.quantity;
          if (
            !(await tx.query("SELECT id FROM dishes WHERE id=$1", [id])).rows
              .length
          )
            throw new CommerceError("Dish missing", 404);
          await tx.query(
            `INSERT INTO cart_items VALUES($1,$2,$3) ON CONFLICT(user_id,dish_id)
 DO UPDATE SET quantity=excluded.quantity`,
            [p.id, id, n],
          );
          // Host reductions consume unassigned portions first, then newest guest shares.
          if (old && n < old.quantity) {
            let left = n;
            const { rows } = await tx.query<{
              member: string;
              portions: number;
            }>(
              "SELECT member,portions FROM group_shares WHERE host=$1 AND dish=$2 ORDER BY joined_at,member",
              [p.id, id],
            );
            for (const row of rows) {
              if (left <= 0)
                await tx.query(
                  "DELETE FROM group_shares WHERE host=$1 AND dish=$2 AND member=$3",
                  [p.id, id, row.member],
                );
              else if (left < row.portions)
                await tx.query(
                  "UPDATE group_shares SET portions=$4 WHERE host=$1 AND dish=$2 AND member=$3",
                  [p.id, id, row.member, left],
                );
              left -= row.portions;
            }
          }
          validate(await cart(tx, p));
        }
        await tx.query(
          "UPDATE carts SET invite_hash=CASE WHEN EXISTS (SELECT 1 FROM cart_items WHERE user_id=$1) THEN invite_hash END,version=version+1 WHERE user_id=$1",
          [p.id],
        );
        p.version++;
        return cart(tx, p);
      });
    },
    preview: () =>
      run(userId, async (tx, p) => {
        const snapshot = await cart(tx, p);
        validate(snapshot);
        const result = await tx.query<{
          confirmation_id: string;
          expires_at: Date;
        }>(
          `INSERT INTO confirmations(user_id,cart_version,snapshot,expires_at)
 VALUES($1,$2,$3,now()+interval '5 minutes') RETURNING id AS confirmation_id,expires_at`,
          [p.id, p.version, JSON.stringify(snapshot)],
        );
        return { ...snapshot, ...result.rows[0] };
      }),
    async place(body: unknown) {
      const input = checkout.parse(body);
      const result = await run(userId, async (tx, p) => {
        const current = await cart(tx, p);
        validate(current);
        const {
          rows: [c],
        } = await tx.query<{ snapshot: unknown; first_approval_at: unknown }>(
          `SELECT snapshot,first_approval_at FROM confirmations
 WHERE id=$1 AND user_id=$2 AND cart_version=$3 AND consumed_at IS NULL AND expires_at>clock_timestamp()
 FOR UPDATE`,
          [input.confirmation_id, p.id, p.version],
        );
        if (!c || !isDeepStrictEqual(current, c.snapshot))
          throw new CommerceError("Obtain a fresh preview");
        if (current.over_budget && !input.approve_budget)
          throw new CommerceError("Budget approval required");
        if (current.high_value && !c.first_approval_at) {
          if (input.confirm_high_value)
            throw new CommerceError(
              "Submit the first approval separately without confirm_high_value",
            );
          await tx.query(
            "UPDATE confirmations SET first_approval_at=clock_timestamp() WHERE id=$1",
            [input.confirmation_id],
          );
          return null;
        }
        if (current.high_value && !input.confirm_high_value)
          throw new CommerceError("Second approval required above INR 2000");
        const consumed = await tx.query(
          "UPDATE confirmations SET consumed_at=clock_timestamp() WHERE id=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp() RETURNING id",
          [input.confirmation_id],
        );
        if (!consumed.rows.length)
          throw new CommerceError("Obtain a fresh preview");
        const {
          rows: [order],
        } = await tx.query<{ id: string }>(
          `INSERT INTO orders(user_id,confirmation_id,total,status)
 VALUES($1,$2,$3,'PLACED') RETURNING id,total,status,created_at`,
          [p.id, input.confirmation_id, current.total],
        );
        for (const i of current.items)
          await tx.query("INSERT INTO order_items VALUES($1,$2,$3,$4)", [
            order.id,
            i.dish_id,
            i.quantity,
            i.unit_price,
          ]);
        await tx.query("DELETE FROM cart_items WHERE user_id=$1", [p.id]);
        await tx.query(
          "UPDATE carts SET invite_hash=NULL,limits='{}',version=version+1 WHERE user_id=$1",
          [p.id],
        );
        return order;
      });
      if (!result)
        throw new CommerceError(
          "First approval saved. Ask again above INR 2000 before sending confirm_high_value.",
        );
      return result;
    },
    order(orderId: string, cancel = false) {
      const id = z.uuid().parse(orderId);
      return db.transaction(async (tx) => {
        const {
          rows: [order],
        } = await tx.query<{ status: string; age: number }>(
          `SELECT id,total,status,created_at,
 extract(epoch from clock_timestamp()-created_at)::float8 age FROM orders
 WHERE id=$1 AND user_id=$2 FOR UPDATE`,
          [id, userId],
        );
        if (!order) throw new CommerceError("Order missing", 404);
        const stages = [
          "PLACED",
          "ACCEPTED",
          "PREPARING",
          "OUT_FOR_DELIVERY",
          "DELIVERED",
          "CANCELLED",
        ];
        const stage = Math.min(4, Math.floor(order.age / 30));
        const index = Math.max(stage, stages.indexOf(order.status));
        if (cancel && index >= 2)
          throw new CommerceError("Cancellation window closed");
        const status = cancel ? "CANCELLED" : stages[index];
        if (status !== order.status)
          await tx.query("UPDATE orders SET status=$1 WHERE id=$2", [
            status,
            id,
          ]);
        const items = await tx.query(
          "SELECT dish_id,quantity,unit_price FROM order_items WHERE order_id=$1 ORDER BY dish_id",
          [id],
        );
        return { ...order, status, items: items.rows };
      });
    },
  };
}

export function commerce(db: Store) {
  const api = Router();
  api.get("/favorites", async (_, res) => {
    const saved = await db.query<{ dish_id: string }>(
      "SELECT dish_id FROM favorites WHERE user_id=$1 ORDER BY saved_at DESC",
      [res.locals.userId],
    );
    res.json(saved.rows.map((d) => d.dish_id));
  });
  api.put("/favorites/:dish", async (req, res) => {
    const id = dishId.parse(req.params.dish),
      user = res.locals.userId;
    await db.transaction(async (tx) => {
      const p = await customer(tx, user);
      const {
        rows: [d],
      } = await tx.query<Dish>(
        selectDish + joinDish + " WHERE d.id=$1 AND r.city=$2",
        [id, p.city],
      );
      if (!d || !validLabel(d.name) || !d.is_open || !compatible(p, d))
        throw new CommerceError("Dish unavailable");
      await tx.query(
        "INSERT INTO favorites(user_id,dish_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
        [user, id],
      );
    });
    res.status(204).end();
  });
  api.delete("/favorites/:dish", async (req, res) => {
    await db.query("DELETE FROM favorites WHERE user_id=$1 AND dish_id=$2", [
      res.locals.userId,
      dishId.parse(req.params.dish),
    ]);
    res.status(204).end();
  });
  api.get("/spending", async (req, res) => {
    const days = z.enum(["7", "30"]).parse(req.query.days ?? "30");
    // Aggregate orders before joining items so each checkout contributes once.
    const { rows } = await db.query<{
      period: string;
      amount: number;
      count: number;
      cuisine: string | null;
    }>(
      `WITH recent AS (
        SELECT id,total,CASE WHEN created_at>=now()-$2::int*interval '1 day' THEN 'current' ELSE 'previous' END AS period
        FROM orders WHERE user_id=$1 AND status<>'CANCELLED'
        AND created_at>=now()-$2::int*interval '2 days'
      )
      SELECT period,sum(total)::float8 AS amount,count(*)::int AS count,NULL::text AS cuisine FROM recent GROUP BY period
      UNION ALL
      SELECT 'category',sum(i.quantity::bigint*i.unit_price)::float8,0,r.cuisine
      FROM recent o JOIN order_items i ON i.order_id=o.id JOIN dishes d ON d.id=i.dish_id
      JOIN restaurants r ON r.id=d.restaurant_id WHERE o.period='current' GROUP BY r.cuisine`,
      [res.locals.userId, Number(days)],
    );
    const current = rows.find((r) => r.period === "current"),
      prior = rows.find((r) => r.period === "previous");
    const categories = new Map<string, number>();
    for (const row of rows)
      if (row.period === "category") {
        const name =
          row.cuisine && validLabel(row.cuisine) ? row.cuisine : "Other";
        categories.set(name, (categories.get(name) ?? 0) + row.amount);
      }
    res.json({
      total: current?.amount ?? 0,
      count: current?.count ?? 0,
      previous: prior?.amount ?? 0,
      previousCount: prior?.count ?? 0,
      categories: [...categories]
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount),
    });
  });
  api.get("/dashboard", async (_, res) => {
    const user = res.locals.userId;
    res.json(
      await db.transaction(async (tx) => {
        const p = await customer(tx, user);
        const basket = await cart(tx, p);
        const {
          rows: [memory],
        } = await tx.query<{ favorite_cuisine: string }>(
          "SELECT favorite_cuisine FROM accounts WHERE user_id=$1",
          [user],
        );
        const { rows } = await tx.query<
          Dish & { saved_at: Date | null; recent: number; mine: number }
        >(
          selectDish +
            ", f.saved_at, coalesce(stats.recent,0)::int recent, coalesce(stats.mine,0)::int mine" +
            joinDish +
            ` LEFT JOIN favorites f ON f.dish_id=d.id AND f.user_id=$1
        LEFT JOIN (SELECT i.dish_id, count(*) FILTER (WHERE o.created_at>=now()-interval '7 days') recent,
        count(*) FILTER (WHERE o.user_id=$1) mine FROM orders o JOIN order_items i ON o.id=i.order_id
        WHERE o.status<>'CANCELLED' AND (o.created_at>=now()-interval '7 days' OR o.user_id=$1) GROUP BY i.dish_id) stats ON stats.dish_id=d.id
        WHERE r.city=$2 AND r.is_open ORDER BY f.saved_at DESC NULLS LAST,d.id`,
          [user, p.city],
        );
        const room = (p.limits.max_total ?? Infinity) - basket.total;
        const items = rows
          .filter(
            (d) =>
              validLabel(d.name) &&
              validLabel(d.restaurant) &&
              validLabel(d.cuisine) &&
              compatible(p, d) &&
              eta(p, d) <= (p.limits.max_eta ?? Infinity),
          )
          .map((d) => ({
            id: d.id,
            name: d.name,
            restaurant: d.restaurant,
            price: d.price,
            rating: d.rating,
            eta: eta(p, d),
            cuisine: d.cuisine,
            allergens: d.allergens,
            recent: d.recent,
            saved: !!d.saved_at,
            reason: d.mine
              ? "Ordered before"
              : d.cuisine === memory?.favorite_cuisine
                ? "Favorite cuisine"
                : d.saved_at
                  ? "Saved by you"
                  : basket.total + d.price <= p.budget
                    ? "Within budget"
                    : "Highly rated",
            fits:
              d.price <= room &&
              (!basket.items.length ||
                basket.items[0].restaurant_id === d.restaurant_id),
            score:
              (d.mine ? 3 : 0) +
              (d.cuisine === memory?.favorite_cuisine ? 3 : 0) +
              (d.saved_at ? 2 : 0) +
              (basket.total + d.price <= p.budget ? 6 : 0) +
              d.rating -
              eta(p, d) / 80,
          }));
        const eligible = items.filter((d) => d.fits);
        const unique = (list: typeof items) =>
          list
            .filter((d, i) => list.findIndex((x) => x.name === d.name) === i)
            .slice(0, 6);
        return {
          picks: unique([...eligible].sort((a, b) => b.score - a.score)),
          trending: unique(
            eligible
              .filter((d) => d.recent > 0)
              .sort((a, b) => b.recent - a.recent || b.rating - a.rating),
          ),
          saved: items.filter((d) => d.saved),
        };
      }),
    );
  });
  api.post("/cart/preflight", async (req, res) => {
    const { text } = z
      .strictObject({ text: z.string().trim().min(1).max(1000) })
      .parse(req.body);
    res.json(await service(db, res.locals.userId).preflight(text));
  });
  api.delete("/cart/limits", async (_, res) => {
    res.json(await service(db, res.locals.userId).reset());
  });
  api.get("/restaurants", async (req, res) => {
    res.json(await service(db, res.locals.userId).lookup(req.query));
  });
  api.get("/restaurants/:id/menu", async (req, res) => {
    res.json(
      await service(db, res.locals.userId).lookup(req.query, req.params.id),
    );
  });
  api.get("/cart", async (_, res) => {
    res.json(await service(db, res.locals.userId).view());
  });
  api.post("/cart/items", async (req, res) => {
    res.json(await service(db, res.locals.userId).edit("post", req.body));
  });
  api.put("/cart/items/:id", async (req, res) => {
    res.json(
      await service(db, res.locals.userId).edit("put", req.body, req.params.id),
    );
  });
  api.delete("/cart/items/:id", async (req, res) => {
    res.json(
      await service(db, res.locals.userId).edit("delete", null, req.params.id),
    );
  });
  api.post("/orders/preview", async (_, res) => {
    res.json(await service(db, res.locals.userId).preview());
  });
  api.post("/orders", async (req, res) => {
    res.status(201).json(await service(db, res.locals.userId).place(req.body));
  });
  // An invitation grants add-only access to one existing single-restaurant cart.
  api.post("/group", async (req, res) => {
    const { cap } = z
      .strictObject({
        cap: z.number().int().positive().max(2147483647).optional(),
      })
      .parse(req.body ?? {});
    await db
      .transaction(async (tx) => {
        const p = await customer(tx, res.locals.userId);
        if (cap !== undefined) {
          const basket = await cart(tx, p);
          if (cap < basket.total || cap > (p.limits.max_total ?? Infinity))
            throw new CommerceError(
              "Choose a cap covering the cart without raising an existing limit.",
            );
          if (cap !== p.limits.max_total)
            await tx.query(
              "UPDATE carts SET limits=$1,version=version+1 WHERE user_id=$2",
              [JSON.stringify({ ...p.limits, max_total: cap }), p.id],
            );
        }
        const key = fresh();
        const result = await tx.query(
          "UPDATE carts SET invite_hash=$1,invite_until=now()+interval '30 minutes' WHERE user_id=$2 AND EXISTS(SELECT 1 FROM cart_items WHERE user_id=$2) RETURNING invite_until",
          [digest(key), res.locals.userId],
        );
        if (!result.rows.length)
          throw new CommerceError("Add a dish before starting a group.");
        return key;
      })
      .then((key) => res.json({ key }));
  });
  api.delete("/group", async (_, res) => {
    await db.query("UPDATE carts SET invite_hash=NULL WHERE user_id=$1", [
      res.locals.userId,
    ]);
    res.sendStatus(204);
  });
  // Stream revision numbers only. Invitation secrets never enter the URL.
  api.post("/group/events", async (req, res) => {
    const hash = digest(
      z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .parse(req.body.key),
    );
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    let previous = -1;
    const until = Date.now() + 24000;
    try {
      while (!res.destroyed && Date.now() < until) {
        const { rows } = await db.query<{ version: number }>(
          "SELECT version::int FROM carts WHERE invite_hash=$1 AND invite_until>clock_timestamp()",
          [hash],
        );
        const version = rows[0]?.version ?? null;
        if (version !== previous)
          res.write("data: " + JSON.stringify(version) + "\n\n");
        if (version === null) break;
        previous = version;
        await delay(1200);
      }
    } finally {
      res.end();
    }
  });
  api.post("/group/menu", async (req, res) => {
    const { key, dish_id } = z
      .strictObject({
        key: z.string().regex(/^[a-f0-9]{64}$/),
        dish_id: dishId.optional(),
      })
      .parse(req.body);
    const result = await db.transaction(async (tx) => {
      const host = (
        await tx.query<{ user_id: string }>(
          "SELECT user_id FROM carts WHERE invite_hash=$1",
          [digest(key)],
        )
      ).rows[0];
      if (!host) throw new CommerceError("Invitation expired or closed", 404);
      const p = await customer(tx, host.user_id);
      if (
        !(
          await tx.query(
            "SELECT 1 FROM carts WHERE user_id=$1 AND invite_hash=$2 AND invite_until>clock_timestamp()",
            [p.id, digest(key)],
          )
        ).rows.length
      )
        throw new CommerceError("Invitation expired or closed", 404);
      const current = await cart(tx, p);
      if (!current.items.length)
        throw new CommerceError("This group has closed");
      const member = (
        await tx.query<Pick<Customer, "diet" | "allergens" | "limits">>(
          "SELECT diet,allergens,limits FROM profiles JOIN carts ON profiles.id=carts.user_id WHERE profiles.id=$1",
          [res.locals.userId],
        )
      ).rows[0];
      // Borrow the transaction so checkout cannot race a guest addition.
      const owner = service(
        { query: tx.query.bind(tx), transaction: (fn) => fn(tx) },
        p.id,
      );
      const menu = await owner.lookup({}, current.items[0].restaurant_id);
      if (Array.isArray(menu)) throw new CommerceError("Menu unavailable");
      const items = menu.items
        .filter(
          (d) =>
            compatible(member, d) &&
            current.total + d.price <= (p.limits.max_total ?? Infinity),
        )
        .map(({ id, name, price }) => ({ id, name, price }));
      if (dish_id) {
        if (!items.some((d) => d.id === dish_id))
          throw new CommerceError("Dish unavailable for this group");
        await owner.edit("post", { dish_id, quantity: 1 });
        if (res.locals.userId !== p.id)
          await tx.query(
            `INSERT INTO group_shares(host,member,dish,portions) VALUES($1,$2,$3,1)
          ON CONFLICT(host,member,dish) DO UPDATE SET portions=group_shares.portions+1`,
            [p.id, res.locals.userId, dish_id],
          );
        return { added: true };
      }
      const { rows } = await tx.query<{
        member: string;
        dish: string;
        portions: number;
      }>(
        "SELECT member,dish,portions FROM group_shares WHERE host=$1 ORDER BY joined_at,member",
        [p.id],
      );
      const members = [p.id, ...new Set(rows.map((row) => row.member))];
      const people = members.map((id, index) => {
        const lines = current.items.flatMap((item) => {
          const shares = rows.filter((row) => row.dish === item.dish_id);
          const quantity =
            index === 0
              ? item.quantity - shares.reduce((n, r) => n + r.portions, 0)
              : (shares.find((r) => r.member === id)?.portions ?? 0);
          return quantity
            ? [
                {
                  name: item.name,
                  quantity,
                  amount: quantity * item.unit_price,
                },
              ]
            : [];
        });
        return {
          label: index === 0 ? "Host" : "Guest " + index,
          mine: id === res.locals.userId,
          lines,
          amount: lines.reduce((sum, l) => sum + l.amount, 0),
        };
      });
      const foods = await tx.query<Dish>(
        "SELECT d.* FROM dishes d JOIN cart_items i ON i.dish_id=d.id WHERE i.user_id=$1",
        [p.id],
      );
      const conflicts = foods.rows
        .filter((d) => !compatible(member, d))
        .map((d) => (validLabel(d.name) ? d.name : "Unavailable dish"));
      return {
        items,
        city: p.city,
        people,
        conflicts,
        excluded: menu.items.filter((d) => !compatible(member, d)).length,
        total: current.total,
        version: current.version,
        budget: p.limits.max_total ?? p.budget,
        hard: p.limits.max_total !== undefined,
        host: p.id === res.locals.userId,
      };
    });
    res.json(result);
  });
  async function historyFor(id: string) {
    const orders = await db.query<{
      id: string;
      status: string;
      created_at: Date;
      total: number;
      names: string[];
    }>(
      `SELECT o.id,o.status,o.created_at,o.total,array_agg(d.name ORDER BY i.dish_id) names
       FROM orders o JOIN order_items i ON i.order_id=o.id JOIN dishes d ON d.id=i.dish_id
       WHERE o.user_id=$1 GROUP BY o.id ORDER BY o.created_at DESC LIMIT 20`,
      [id],
    );
    const history = [];
    for (const order of orders.rows) {
      if (["DELIVERED", "CANCELLED"].includes(order.status))
        history.push(order);
      else
        history.push({ ...order, ...(await service(db, id).order(order.id)) });
    }
    return history;
  }
  api.get("/orders", async (_, res) => {
    res.json(await historyFor(res.locals.userId));
  });
  api.get("/orders/events", async (_, res) => {
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    });
    const start = Date.now();
    let last = "";
    while (!res.destroyed && Date.now() - start < 24000) {
      if (
        !(
          await db.query(
            "SELECT 1 FROM sessions WHERE digest=$1 AND expires_at>now()",
            [res.locals.digest],
          )
        ).rows.length
      )
        break;
      const orders = await historyFor(res.locals.userId);
      const payload = JSON.stringify(orders);
      if (payload !== last) res.write("data: " + payload + "\n\n");
      else res.write(": heartbeat\n\n");
      last = payload;
      if (!orders.some((o) => !["DELIVERED", "CANCELLED"].includes(o.status)))
        break;
      await delay(2500);
    }
    res.end();
  });
  api.get("/orders/:id", async (req, res) => {
    res.json(await service(db, res.locals.userId).order(req.params.id));
  });
  api.post("/orders/:id/cancel", async (req, res) => {
    res.json(await service(db, res.locals.userId).order(req.params.id, true));
  });
  return api;
}
