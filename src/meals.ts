import { z } from "zod";
import { compatible } from "./guardrails.ts";
import type { menu } from "./mcp.ts";

const person = z.strictObject({
  diet: z.enum(["veg", "nonveg", "jain", "eggetarian"]),
  allergens: z
    .array(
      z.enum([
        "peanut",
        "tree_nut",
        "egg",
        "gluten",
        "dairy",
        "soy",
        "shellfish",
      ]),
    )
    .max(7),
});
export const group = z.strictObject({
  budget: z.number().int().min(1).max(100000),
  people: z.array(person).min(1).max(8),
});
export type Group = z.infer<typeof group>;
type Dish = z.infer<typeof menu>["items"][number];
export type Venue = { name: string; id: string; items: Dish[] };
type Pick = { items: Dish[]; total: number; points: number; eta: number };
export type Plan = Pick & {
  restaurant: string;
  restaurantId: string;
  label: string;
};
const cheap = (a: Pick, b: Pick) =>
  a.total - b.total || b.points - a.points || a.eta - b.eta;
const quick = (a: Pick, b: Pick) => a.eta - b.eta || cheap(a, b);
const rated = (a: Pick, b: Pick) => b.points - a.points || cheap(a, b);
// Each menu family can fill at most one diner's slot. A bit in the
// mask records which diners already have a serving. At most 256 masks.
function distinct(options: Dish[][], cap: number): Dish[] | undefined {
  const families = new Map<string, Dish[]>();
  options.forEach((dishes, i) => {
    for (const d of dishes) {
      const key = d.name
        .toLowerCase()
        .replace(/\s*\([^)]*\)$/, "")
        .trim();
      const list = families.get(key) ?? [];
      if (
        !list[i] ||
        d.price < list[i].price ||
        (d.price === list[i].price && d.rating > list[i].rating)
      )
        list[i] = d;
      families.set(key, list);
    }
  });
  const full = (1 << options.length) - 1;
  if (families.size < options.length) return;
  const best = new Map<number, { items: Dish[]; cost: number }>([
    [0, { items: [], cost: 0 }],
  ]);
  for (const available of families.values()) {
    // Snapshot so one family cannot be used twice on this pass.
    for (const [mask, prev] of [...best]) {
      available.forEach((d, i) => {
        const next = mask | (1 << i);
        if (next === mask) return;
        const cost = prev.cost + d.price;
        if (cost > cap || cost >= (best.get(next)?.cost ?? Infinity)) return;
        const items = prev.items.slice();
        items[i] = d;
        best.set(next, { items, cost });
      });
    }
  }
  return best.get(full)?.items;
}

export function candidates(venue: Venue, people: Group["people"], cap: number) {
  // Menus have already passed host and shared allergen filters.
  const options = people.map((p) =>
    venue.items.filter((d) => compatible({ ...p, limits: {} }, d)),
  );
  if (options.some((list) => !list.length)) return [];
  const build = (items: Dish[]): Pick => ({
    items,
    total: items.reduce((s, d) => s + d.price, 0),
    points: items.reduce((s, d) => s + Math.round(d.rating * 100), 0),
    eta: Math.max(0, ...items.map((d) => d.eta)),
  });
  const cheapest = (list: Dish[]) =>
    list.reduce((a, b) =>
      a.price < b.price || (a.price === b.price && a.rating >= b.rating)
        ? a
        : b,
    );
  const low = build(options.map(cheapest));
  if (low.total > cap) return [];
  // The first ETA threshold at which the cheapest assignment fits is optimal.
  let fast = low;
  for (const eta of [...new Set(venue.items.map((d) => d.eta))].sort(
    (a, b) => a - b,
  )) {
    const lists = options.map((list) => list.filter((d) => d.eta <= eta));
    if (lists.some((list) => !list.length)) continue;
    const value = build(lists.map(cheapest));
    if (value.total <= cap) {
      fast = value;
      break;
    }
  }
  // Multiple-choice knapsack. Retain only strictly better ratings as cost rises.
  let frontier = [build([])];
  for (const list of options) {
    const byCost = new Map<number, Pick>();
    for (const prev of frontier)
      for (const d of list) {
        const total = prev.total + d.price;
        if (total > cap) continue;
        const next = build([...prev.items, d]);
        const old = byCost.get(total);
        if (!old || rated(next, old) < 0) byCost.set(total, next);
      }
    let best = -1;
    frontier = [...byCost.values()].sort(cheap).filter((p) => {
      if (p.points <= best) return false;
      best = p.points;
      return true;
    });
  }
  const varied = people.length > 1 ? distinct(options, cap) : undefined;
  const choices = [low, fast, frontier.at(-1)!];
  if (varied) choices.push(build(varied));
  return choices.map((p, index) => ({
    ...p,
    restaurant: venue.name,
    restaurantId: venue.id,
    label: index === 3 ? "Variety" : "",
  }));
}
export function comparePlans(all: Plan[]) {
  const result: Plan[] = [];
  const key = (p: Plan) =>
    p.items
      .map((d) => d.id)
      .sort()
      .join(",");
  for (const [label, compare] of [
    ["Lowest cost", cheap],
    ["Highest rated", rated],
    ["Fastest", quick],
  ] as const) {
    const top = [...all].sort(compare)[0];
    if (!top) break;
    const same = result.find((p) => key(p) === key(top));
    if (same) same.label += " + " + label.toLowerCase();
    else result.push({ ...top, label });
  }
  const varied = all.filter((p) => p.label === "Variety").sort(cheap)[0];
  if (varied && !result.some((p) => key(p) === key(varied)))
    result.push(varied);
  for (const p of [...all].sort(rated)) {
    if (result.length >= 3) break;
    if (!result.some((r) => r.restaurantId === p.restaurantId))
      result.push({ ...p, label: "Also fits" });
  }
  return result;
}
export function parseMeal(s: string): Group | undefined {
  const match =
    /^(?:plan|suggest) (?:a |my )?(?:group )?(?:meal|lunch|dinner) for ([1-8])(?: people| friends)? (under|within|up to) (?:\u20b9|inr |rs )?(\d+(?:,\d{3})*)$/.exec(
      s,
    );
  if (!match) return;
  const budget =
    Number(match[3].replaceAll(",", "")) - Number(match[2] === "under");
  return group.safeParse({
    budget,
    people: Array.from({ length: Number(match[1]) }, () => ({
      diet: "nonveg",
      allergens: [],
    })),
  }).data;
}
