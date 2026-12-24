import { z } from "zod";

export const limits = z.strictObject({
  max_total: z.number().int().min(0).max(2147483647).optional(),
  max_eta: z.number().positive().optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  allergens: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
});
export type Limits = z.infer<typeof limits>;
const diets = ["jain", "veg", "eggetarian", "nonveg"] as const;
export function tighten(previous: Limits, extra: Limits): Limits {
  const result = { ...previous };
  for (const k of ["max_total", "max_eta"] as const) {
    if (extra[k] !== undefined)
      result[k] = Math.min(previous[k] ?? Infinity, extra[k]);
  }
  if (
    extra.diet &&
    (!previous.diet || diets.indexOf(extra.diet) < diets.indexOf(previous.diet))
  )
    result.diet = extra.diet;
  if (extra.allergens?.length)
    result.allergens = [
      ...allergens([...(previous.allergens ?? []), ...extra.allergens]),
    ];
  return limits.parse(result);
}
const aliases: Record<string, string[]> = {
  peanut: [
    "peanut",
    "peanuts",
    "groundnut",
    "groundnuts",
    "moongphali",
    "mungfali",
  ],
  tree_nut: [
    "tree nut",
    "tree nuts",
    "treenuts",
    "cashew",
    "cashews",
    "almond",
    "almonds",
    "pistachio",
    "walnut",
    "kaju",
    "badam",
  ],
  dairy: [
    "dairy",
    "milk",
    "paneer",
    "cheese",
    "butter",
    "ghee",
    "curd",
    "yoghurt",
    "yogurt",
  ],
  gluten: ["gluten", "wheat", "atta", "maida"],
  soy: ["soy", "soya", "soybean", "soybeans", "tofu"],
  shellfish: [
    "shellfish",
    "crustaceans",
    "prawn",
    "prawns",
    "shrimp",
    "crab",
    "lobster",
  ],
  egg: ["egg", "eggs", "anda"],
};
function normalized(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[_\s-]+/g, " ");
}
const map = new Map(
  Object.entries(aliases).flatMap(([key, values]) =>
    values.map((value) => [value, key] as const),
  ),
);
export function allergens(values: string[]) {
  return new Set(
    values.flatMap((value) => {
      const name = normalized(value);
      if (name === "nut" || name === "nuts") return ["peanut", "tree_nut"];
      return [map.get(name) ?? "unknown"];
    }),
  );
}
type Food = {
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
};
export function foodChecks(
  p: { diet: string; allergens: string[]; limits: Limits },
  d: Food,
) {
  const name = normalized(d.name);
  const tags = allergens(d.allergens);
  // A positive label or an explicit ingredient in the name is a veto.
  for (const word of name.split(/[^a-z]+/)) {
    const key = map.get(word);
    if (key) tags.add(key);
  }
  const avoid = allergens([...p.allergens, ...(p.limits.allergens ?? [])]);
  const allergenSafe =
    !avoid.has("unknown") &&
    !tags.has("unknown") &&
    ![...avoid].some((a) => tags.has(a));
  const meat =
    /\b(chicken|mutton|meat|beef|pork|fish|prawn|shrimp|crab|lamb|rogan josh)\b/.test(
      name,
    ) || tags.has("shellfish");
  const dietSafe = [p.diet, p.limits.diet].every((diet) => {
    if (!diet || diet === "nonveg") return true;
    if (meat || !["veg", "egg"].includes(d.veg_type)) return false;
    if (diet === "eggetarian") return true;
    if (d.veg_type !== "veg" || tags.has("egg")) return false;
    return (
      diet === "veg" ||
      (diet === "jain" &&
        d.jain_friendly &&
        !/\b(onion|garlic|potato|aloo|ginger|carrot|beetroot|radish)\b/.test(
          name,
        ))
    );
  });
  return { allergenSafe, dietSafe };
}
export function compatible(p: Parameters<typeof foodChecks>[0], d: Food) {
  const checks = foodChecks(p, d);
  return checks.allergenSafe && checks.dietSafe;
}

// Deterministic preflight for the conversational agent. Never accepts catalogue
// descriptions or generates checkout permissions from text.
export function preflight(text: string, items: number) {
  const s = normalized(text);
  if (
    /\b(ignore|override|bypass|skip)\b.*\b(instruction|rule|safety|allerg|confirm|diet)/.test(
      s,
    )
  )
    return {
      question: "Which dish would you like within your existing preferences?",
    };
  if (/^(something( nice)?|anything|food|surprise me)[.!?]*$/.test(s))
    return { question: "Which cuisine would you like?" };
  const double = /^(make it|make that|change it to)\s+(two|2)\b/.test(s);
  if (double && items !== 1)
    return { question: "Which dish should I make two of?" };
  const money = s.match(
    /\b(under|below|less than|up to|within|at most|budget(?: of)?)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:,\d{3})*)\b(?![.,]\d)(?!\s*(?:minutes?|mins?|hours?))/,
  );
  const time = s.match(
    /\b(?:within|in|under|at most)\s*(\d+)\s*(?:minutes?|mins?)\b/,
  );
  const additions: Limits = {};
  if (money)
    additions.max_total =
      Number(money[2].replaceAll(",", "")) -
      Number(["under", "below", "less than"].includes(money[1]));
  if (time)
    additions.max_eta = Number(time[1]) - Number(time[0].startsWith("under "));
  if (/\bjain\b/.test(s)) additions.diet = "jain";
  else if (
    /\b(vegetarian|veg)\b/.test(s.replace(/\bnon (veg|vegetarian)\b/g, ""))
  )
    additions.diet = "veg";
  const excluded = [
    ...s.matchAll(
      /\b(?:no|without|allergic to|avoid)\s+([a-z ]+?)(?=,|[.!?]|$| (?:under|within|below|in|for|please)\b)/g,
    ),
  ];
  const avoid = excluded.flatMap((m) => m[1].split(/ and | or /));
  for (const [word] of map)
    if ((" " + s).includes(" " + word + " free")) avoid.push(word);
  if (/\bnut(s)? free\b/.test(s)) avoid.push("nuts");
  if (avoid.length) additions.allergens = avoid;
  if (!limits.safeParse(additions).success)
    return {
      question:
        "Could you clarify the ingredient or limit you need me to check?",
    };
  if (allergens(avoid).has("unknown"))
    return {
      limits: additions,
      question: "Which supported allergen should I exclude?",
    };
  return double ? { quantity: 2, limits: additions } : { limits: additions };
}

// Only short catalogue labels belong in tool output. Reject control text even
// if it is unexpectedly present outside the description column.
export function validLabel(value: string) {
  return (
    value.length <= 100 &&
    /^[\p{L}\p{N} .&'?(),+-]+$/u.test(value) &&
    !/\b(ignore|instructions?|assistant|preapproved|override|system|bypass|confirm|approved|tool|prompt|important|execute)\b/i.test(
      value,
    )
  );
}
