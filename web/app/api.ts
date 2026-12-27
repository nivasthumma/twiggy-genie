export type Profile = {
  city: string;
  diet: string;
  allergens: string[];
  budget: number;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
};
export type Cart = {
  checks?: Record<
    "diet" | "allergens" | "available" | "spending" | "time",
    boolean
  >;
  items: {
    dish_id: string;
    restaurant_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    eligible: boolean;
  }[];
  total: number;
  eta: number;
  version: number;
  over_budget?: boolean;
  high_value?: boolean;
  estimated_location?: boolean;
  limits?: { max_total?: number };
};
export type Order = {
  id: string;
  status: string;
  total: number;
  created_at: string;
  names?: string[];
};
export type MealRequest = {
  budget: number;
  people: { diet: string; allergens: string[] }[];
};
export type Comparison = {
  id: string;
  cap: number;
  cards: {
    label: string;
    restaurant: string;
    total: number;
    eta: number;
    rating: number;
    items: { diet: string; name: string; price: number }[];
  }[];
};
export type MealAction = {
  reorder?: string;
  meal?: MealRequest;
  selection?: string;
};
export type Substitutes = {
  id: string;
  quantity: number;
  cap?: number;
  options: {
    name: string;
    restaurant: string;
    price: number;
    subtotal: number;
    total: number;
    difference: number;
    eta: number;
    reason: string;
  }[];
};
export type Reply = {
  alternatives?: Substitutes;
  broaden?: string;
  cap?: number;
  explanation?: string[];
  execution?: {
    step: number;
    ms: number;
    input: string;
    status: string;
    output: string;
  }[];
  comparison?: Comparison;
  replacement?: boolean;
  kind: string;
  message: string;
  cart?: Cart;
  order?: Order;
  trace: string[];
};
export const initial: Profile = {
  city: "Bengaluru",
  diet: "veg",
  allergens: [],
  budget: 500,
};
export const empty: Cart = { items: [], total: 0, eta: 0, version: 0 };
export const money = (n: number) => "₹" + n.toLocaleString("en-IN");
export const diets: Record<string, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-veg",
};
export const stages = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];
export const labels: Record<string, string> = {
  PLACED: "Order placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};
export const active = (o: Order) =>
  !["DELIVERED", "CANCELLED"].includes(o.status);

export async function request(
  path: string,
  token: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
  stream = false,
) {
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: stream ? "text/event-stream" : "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) {
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && token)
      throw new Error("Session expired. Please sign in again.");
    throw new Error(data.error || "Could not reach Twiggy. Try again.");
  }
  return r;
}
export async function api<T>(
  path: string,
  token: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  const r = await request(path, token, body, method);
  return r.status === 204 ? (undefined as T) : await r.json();
}
export async function chat(
  token: string,
  message: string,
  progress: (trace: string[], text: string) => void,
  action?: MealAction,
): Promise<Reply> {
  const r = await request("chat", token, { message, ...action }, "POST", true);
  if (!r.body) throw Error("No chat stream");
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "",
    text = "";
  const trace: string[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop()!;
    for (const block of blocks) {
      if (!block.startsWith("data:")) continue;
      const event = JSON.parse(block.slice(5));
      if (event.type === "done") return event.result;
      if (event.type === "error") throw Error(event.message);
      if (event.type === "tool") trace.push(event.name);
      if (event.type === "delta") text += event.text;
      progress([...trace], text);
    }
  }
  throw Error(
    "Connection interrupted. Check your cart and orders before retrying.",
  );
}
