// Resolve only unambiguous references. A price comparison uses one serving.
type Line = { name: string; unit_price: number; quantity: number };
export function resolveLine<T extends Line>(
  lines: T[],
  phrase: string,
): T | undefined {
  const key = phrase
    .trim()
    .replace(/^(?:the|my) /, "")
    .replace(/ (?:item|dish|one)$/, "");
  if (!key || key === "it" || key === "that")
    return lines.length === 1 ? lines[0] : undefined;
  const high = key === "most expensive" || key === "priciest";
  if (high || key === "cheapest") {
    const prices = lines.map((l) => l.unit_price);
    const price = high ? Math.max(...prices) : Math.min(...prices);
    const hits = lines.filter((l) => l.unit_price === price);
    return hits.length === 1 ? hits[0] : undefined;
  }
  const exact = lines.filter((l) => l.name.toLowerCase() === key);
  const hits = exact.length
    ? exact
    : lines.filter((l) =>
        (" " + l.name.toLowerCase() + " ").includes(" " + key + " "),
      );
  return hits.length === 1 ? hits[0] : undefined;
}
export function budgetOnly(text: string) {
  return /^(?:please )?(?:(?:keep|set|limit) (?:it|everything|(?:my |the )?(?:total|order|cart|budget)) (?:to )?)?(?:under|within|up to|at most|below|less than|budget(?: of)?)\s*(?:\u20b9|rs\.?|inr)?\s*[\d,]+(?: rupees| inr)?(?: please)?$/.test(
    text,
  );
}

export function editRequest(text: string) {
  const s = text
    .replace(/^(?:actually|instead|please)[, ]+/, "")
    .replace(/ please$/, "");
  // The server has already applied price and time constraints in preflight.
  const core = s.replace(
    /\s+(?:under|within|below|at most|up to)\s*(?:\u20b9|inr|rs\.?)?\s*\d+(?: minutes?| mins?)?$/,
    "",
  );
  const goals = "(?:cheaper|less spicy|milder|faster)";
  const compare = core.match(
    new RegExp(
      "^(?:(?:make|find|get|show) (?:me )?(?:the )?(.+?) )?(" +
        goals +
        "(?: and " +
        goals +
        ")?)(?: instead)?$",
    ),
  );
  if (compare)
    return { source: compare[1] ?? "it", goal: compare[2], propose: true };
  if (/^(?:something|a) (?:cheaper|less spicy|faster)(?: option)?$/.test(core))
    return { source: "it", goal: core, propose: true };
  const swap = s.match(/^(?:swap|replace) (.+?) (?:for|with|to) (.+)$/);
  if (swap) return { source: swap[1], goal: swap[2], propose: false };
  return undefined;
}
