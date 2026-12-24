import {
  Heart,
  Clock3,
  Star,
  RotateCcw,
  Plus,
  ArrowUpRight,
} from "lucide-react";
import { useState, useEffect } from "react";
import { money, api, diets, type Cart, type Order, type Profile } from "./api";
const pictures = [
  /dosa/,
  /idli/,
  /medu vada/,
  /lemon rice|jeera rice|khichdi/,
  /paneer masala|kadai paneer|chilli paneer/,
  /biryani|fried rice/,
  /paratha/,
  /dal makhani/,
  /noodles/,
  /manchurian/,
  /bhel|chaat/,
  /salad/,
  /thali/,
  /pav bhaji/,
  /brownie/,
  /jamun/,
  /chettinad/,
  /butter chicken/,
  /chicken bowl/,
  /kung pao/,
  /fish/,
  /crab/,
  /prawn/,
  /rogan/,
  /vada pav|dabeli/,
  /pani puri/,
  /kathi/,
  /chole/,
  /rasmalai/,
  /custard/,
  /chikki/,
  /upma/,
];
export function Food({ name }: { name: string }) {
  const index = pictures.findIndex((pattern) =>
    pattern.test(name.toLowerCase()),
  );
  const pos = index < 0 ? 12 : index;
  return (
    <span
      aria-hidden="true"
      className="foodPhoto"
      style={{
        backgroundImage: "url(/menu-" + Math.floor(pos / 16) + ".webp)",
        backgroundPosition:
          ((pos % 4) * 100) / 3 +
          "% " +
          (Math.floor((pos % 16) / 4) * 100) / 3 +
          "%",
      }}
    />
  );
}
export type Saves = { ids: string[]; toggle: (id: string) => void };
export function Save({
  id,
  name,
  saves,
  busy,
}: {
  id: string;
  name: string;
  saves: Saves;
  busy: boolean;
}) {
  const saved = saves.ids.includes(id);
  return (
    <button
      className="love"
      aria-label={(saved ? "Unsave " : "Save ") + name}
      aria-pressed={saved}
      disabled={busy}
      onClick={() => saves.toggle(id)}
    >
      <Heart />
    </button>
  );
}
type Dish = {
  id: string;
  name: string;
  restaurant: string;
  price: number;
  rating: number;
  eta: number;
  allergens: string[];
  reason: string;
  recent: number;
  fits: boolean;
};
type Feed = { picks: Dish[]; trending: Dish[]; saved: Dish[] };
export function Dashboard({
  profile,
  orders,
  token,
  cart,
  saves,
  add,
  busy,
  reorder,
  discover,
  review,
}: {
  profile: Profile;
  orders: Order[];
  token: string;
  cart: Cart;
  saves: Saves;
  busy: boolean;
  add: (id: string) => Promise<void>;
  reorder: (id: string) => void;
  discover: () => void;
  review: () => void;
}) {
  const [data, show] = useState<Feed>(),
    [failed, fail] = useState(false),
    [attempt, retry] = useState(0),
    [tab, select] = useState<keyof Feed>("picks");
  const last = orders.find((o) => o.status !== "CANCELLED");
  useEffect(() => {
    let current = true;
    fail(false);
    api<Feed>("dashboard", token)
      .then((feed) => {
        if (current) show(feed);
      })
      .catch(() => {
        if (current) fail(true);
      });
    return () => {
      current = false;
    };
  }, [token, cart.version, saves.ids, attempt]);
  return (
    <section className="personal">
      <div className="dashHero">
        <div>
          <small>
            {profile.city} / {diets[profile.diet]} / {money(profile.budget)}
          </small>
          <h1>{last ? "Welcome back" : "Made for you"}</h1>
          <button className="link" onClick={discover}>
            Browse restaurants <ArrowUpRight />
          </button>
        </div>
        <Food name={data?.picks[0]?.name ?? "masala dosa"} />
      </div>
      {last && (
        <div className="repeatMeal">
          <div>
            <small>Order again at current prices</small>
            <b>{last.names?.join(", ")}</b>
          </div>
          <button
            className="secondary"
            disabled={busy || !!cart.items.length}
            onClick={() => reorder(last.id)}
          >
            <RotateCcw />
            Reorder
          </button>
        </div>
      )}
      {cart.items.length > 0 && (
        <button className="link" disabled={busy} onClick={review}>
          Review cart in chat · {money(cart.total)}
        </button>
      )}
      <Spending
        key={token}
        revision={orders
          .filter((o) => o.status !== "CANCELLED")
          .map((o) => o.id)
          .join()}
        token={token}
        budget={profile.budget}
        picks={data?.picks ?? []}
      />
      <div className="dashTabs">
        {(["picks", "trending", "saved"] as const).map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => select(t)}>
            {
              { picks: "Your picks", trending: "Trending", saved: "Favorites" }[
                t
              ]
            }
          </button>
        ))}
      </div>
      <p>
        {tab === "trending"
          ? "Most ordered in your city in the last 7 days, excluding cancellations."
          : tab === "saved"
            ? "Your saved dishes that match this city and your current preferences."
            : "Based on your budget, preferences, favorites and past orders."}
      </p>
      <small>Images illustrate dish styles. Check the listed allergens.</small>
      {failed ? (
        <button className="link" onClick={() => retry(attempt + 1)}>
          Retry loading dishes
        </button>
      ) : !data ? (
        <div role="status">Finding matches…</div>
      ) : !data[tab].length ? (
        <div className="nothing">
          <h3>
            {tab === "saved"
              ? "No matching favorites yet"
              : tab === "trending"
                ? "No recent matching orders"
                : "No matching dishes"}
          </h3>
          <button className="link" onClick={discover}>
            Explore restaurants
          </button>
        </div>
      ) : (
        <div key={tab} className="dashGrid">
          {data[tab].map((d) => (
            <article key={d.id} className="dishTile">
              <div className="tilePhoto">
                <Food name={d.name} />
                <Save {...d} saves={saves} busy={busy} />
              </div>
              <div className="dishInfo">
                <small>
                  {tab === "trending"
                    ? d.recent + " recent order" + (d.recent === 1 ? "" : "s")
                    : d.reason}
                </small>
                <h3>{d.name}</h3>
                <span>{d.restaurant}</span>
                <small>
                  <Clock3 /> {d.eta} min · <Star /> {d.rating}
                </small>
                <small>
                  {d.allergens.length
                    ? "Contains " + d.allergens.join(", ").replaceAll("_", " ")
                    : "No allergens listed"}
                </small>
                <div className="between">
                  <b>{money(d.price)}</b>
                  <button
                    className="primary"
                    disabled={busy || !d.fits}
                    aria-label={"Add " + d.name}
                    onClick={() => add(d.id)}
                  >
                    <Plus />
                    {d.fits ? "Add" : "Unavailable"}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

type Report = {
  count: number;
  total: number;
  previous: number;
  previousCount: number;
  categories: { name: string; amount: number }[];
};
function Spending({
  revision,
  token,
  budget,
  picks,
}: {
  token: string;
  budget: number;
  picks: Dish[];
  revision: string;
}) {
  const [open, toggle] = useState(false),
    [days, period] = useState(30),
    [data, show] = useState<Report | null>(),
    [attempt, retry] = useState(0);
  useEffect(() => {
    if (!open) return;
    let live = true;
    show(undefined);
    api<Report>("spending?days=" + days, token)
      .then((d) => {
        if (live) show(d);
      })
      .catch(() => {
        if (live) show(null);
      });
    return () => {
      live = false;
    };
  }, [open, days, attempt, token, revision]);
  const average = data?.count ? Math.round(data.total / data.count) : 0;
  const pick = picks
    .filter((d) => d.fits && d.price < average && d.price <= budget)
    .sort((a, b) => a.price - b.price)[0];
  return (
    <section className="audit spending">
      <button aria-expanded={open} onClick={() => toggle(!open)}>
        Genie spending insights{" "}
        <span aria-hidden="true">{open ? "-" : "+"}</span>
      </button>
      {open && (
        <>
          <div className="between">
            <small>Simulated orders / excludes cancellations</small>
            <div>
              {[7, 30].map((n) => (
                <button
                  key={n}
                  aria-pressed={days === n}
                  onClick={() => period(n)}
                >
                  {n} days
                </button>
              ))}
            </div>
          </div>
          {data === undefined ? (
            "Loading totals..."
          ) : data === null ? (
            <button onClick={() => retry(attempt + 1)}>
              Retry spending report
            </button>
          ) : (
            <>
              <div className="spendStats">
                <div>
                  Total spent<strong>{money(data.total)}</strong>
                </div>
                <div>
                  Orders<strong>{data.count}</strong>
                </div>
                <div>
                  Per order
                  <strong>{data.count ? money(average) : "N/A"}</strong>
                </div>
              </div>
              <div>
                {data.previousCount
                  ? data.total === data.previous
                    ? "Same total as the previous " + days + " days"
                    : money(Math.abs(data.total - data.previous)) +
                      (data.total >= data.previous ? " more" : " less") +
                      " than the previous " +
                      days +
                      " days"
                  : "No orders in the previous " + days + " days"}
              </div>
              {!data.count ? (
                <p>Your first order in this period will unlock a breakdown.</p>
              ) : (
                <>
                  {data.categories.map((c) => (
                    <div key={c.name}>
                      <div className="between">
                        {c.name}
                        <b>
                          {money(c.amount)} &middot;{" "}
                          {Math.round(
                            (c.amount * 100) / Math.max(1, data.total),
                          )}
                          %
                        </b>
                      </div>
                      <div className="meter">
                        <div
                          style={{
                            width:
                              (100 * c.amount) / Math.max(1, data.total) + "%",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  <p>
                    Average order &middot; {money(average)} / {money(budget)}{" "}
                    usual budget
                  </p>
                  <b>
                    {average > budget
                      ? "Your average is " +
                        money(average - budget) +
                        " over budget."
                      : "Your average fits your budget."}
                  </b>
                  {pick && (
                    <p>
                      For a lighter bill, try {pick.name} from {pick.restaurant}{" "}
                      at {money(pick.price)} for one. This is the lowest priced
                      of your personalized picks below your average and within
                      budget.
                    </p>
                  )}
                  <small>
                    Genie compares checkout totals with your current per-order
                    budget. Suggestions use rules and your recommended dishes.
                  </small>
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
