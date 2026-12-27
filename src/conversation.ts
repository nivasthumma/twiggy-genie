// Translate only explicit phrases. Never infer confirmation from part of a sentence.
export function normalizeRequest(raw: string) {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "");
  if (/^(haan ji|hanji|haan confirm karo|haan order karo)$/.test(s))
    return "yes";
  if (/^(nahi|nahin|mat karo|rehne do)$/.test(s)) return "no";
  if (/^(mera order (kaha|kahan) hai|order track karo)$/.test(s))
    return "track order";
  if (/^(mera )?cart dikhao$/.test(s)) return "show cart";
  if (/^(mera )?usual( wala)?( dikhao)?$/.test(s)) return "my usual";
  if (/^(abhi kya khau|kuch suggest karo)$/.test(s)) return "suggest for now";
  if (/^(ise |isko )?do kar do$/.test(s)) return "make it two";
  if (/^(ise |isko )?ek kar do$/.test(s)) return "make it one";
  if (/^(option|dusra|doosra) (lelo|add karo)$/.test(s))
    return "choose alternative";
  if (/\b(mat karo|mat karna|nahi chahiye|nahin chahiye)\b/.test(s))
    return "no";
  return s
    .replace(
      /\b(ek|do|teen|chaar|char|paanch|das)\b(?= (?:masala|paneer|chicken|veg|dosa|idli|biryani|egg|mysore|plate))/g,
      (w) =>
        (
          ({
            ek: "one",
            do: "two",
            teen: "three",
            chaar: "four",
            char: "four",
            paanch: "five",
            das: "ten",
          }) as Record<string, string>
        )[w],
    )
    .replace(/^(?:mujhe|mere liye|bhai) /, "")
    .replace(
      /\b(?:order kar do|order karo|mangwa do|chahiye|lao|de do|please kar do)$/,
      "",
    )
    .replace(/\bplate[s]? /g, "")
    .replace(/\bkam teekha\b/g, "less spicy")
    .replace(/\b(teekha|tikha)\b/g, "spicy")
    .replace(/\bshakahari\b/g, "vegetarian")
    .replace(/(\d+) (?:rupaye |rupees |rs )?se (?:kam|neeche)/g, "under $1")
    .replace(/(\d+) (?:minute|min) (?:mein|me)\b/g, "within $1 minutes")
    .replace(/\b(moongfali|mungfali)\b/g, "peanut")
    .replace(/\bdoodh\b/g, "dairy")
    .replace(
      /\b(?:bina ([a-z]+)(?: ke)?|([a-z]+) (?:ke bina|mat dalna|se allergy hai|nahi|nahin))\b/g,
      (_, a, b) => ", without " + (a || b) + ", ",
    )
    .trim();
}
export function mealAt(date: Date) {
  const hour = new Date(date.getTime() + 330 * 60000).getUTCHours();
  if (hour >= 6 && hour < 11)
    return { name: "breakfast", match: /dosa|idli|upma|paratha/i };
  if (hour >= 11 && hour < 16)
    return { name: "lunch", match: /thali|rice|biryani|khichdi/i };
  if (hour >= 16 && hour < 19)
    return { name: "evening snack", match: /chaat|puri|vada|dabeli|roll/i };
  if (hour >= 19 && hour < 23)
    return { name: "dinner", match: /paneer|dal|biryani|thali|chicken/i };
  return { name: "late-night meal", match: /salad|upma|idli|khichdi/i };
}
