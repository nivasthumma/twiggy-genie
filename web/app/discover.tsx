import dynamic from "next/dynamic";
import { Map as MapIcon, List } from "lucide-react";
const VenueMap = dynamic(() => import("./venue-map"), {
  ssr: false,
  loading: () => <div role="status">Loading map...</div>,
});
import { Food, Save, type Saves } from "./dashboard";
import { Modal } from "./panels";
import { useMemo, useState, useEffect } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Clock3,
  Star,
  Plus,
  Search,
  Check,
  Flame,
  Leaf,
  Compass,
} from "lucide-react";
import { api, money, diets, type Profile, type Cart } from "./api";

export type Restaurant = {
  lat: number;
  lng: number;
  origin: { lat: number; lng: number };
  estimated_location: boolean;
  distance_km: number;
  id: string;
  name: string;
  rating: number;
  cuisine: string;
  eta: number;
  min_price: number;
  matching_dishes: number;
};
type Dish = {
  id: string;
  name: string;
  price: number;
  eta: number;
  rating: number;
  veg_type: string;
  allergens: string[];
  spice_level: number;
};

export function Discover({
  saves,
  token,
  profile,
  cart,
  add,
  busy,
  review,
  checkout,
}: {
  saves: Saves;
  token: string;
  profile: Profile;
  cart: Cart;
  busy: boolean;
  add: (id: string) => Promise<void>;
  review: () => void;
  checkout: () => void;
}) {
  const [query, setQuery] = useState(""),
    [sort, setSort] = useState("rating"),
    [quick, setQuick] = useState(false),
    [budget, setBudget] = useState(false);
  const [selected, select] = useState<Restaurant>(),
    [response, setData] = useState<{
      path: string;
      places: Restaurant[];
      dishes: Dish[];
    }>(),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  const [pair, setPair] = useState<Dish[]>([]),
    [comparing, compare] = useState(false);
  useEffect(() => {
    setPair([]);
    compare(false);
  }, [selected?.id, cart.version, quick, budget]);
  const [mapped, setMapped] = useState(false),
    [radius, setRadius] = useState(0),
    [focused, focus] = useState(""),
    [previousQuery, remember] = useState("");
  function visit(r: Restaurant) {
    remember(query);
    focus(r.id);
    select(r);
  }
  const restaurant = cart.items[0]?.restaurant_id;
  const ceiling =
    Math.min(
      cart.limits?.max_total ?? Infinity,
      budget ? profile.budget : Infinity,
    ) - cart.total;
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (quick) params.set("max_eta", "30");
  if (Number.isFinite(ceiling))
    params.set("max_price", String(Math.max(0, ceiling)));
  const path =
    "restaurants" +
    (selected ? "/" + selected.id + "/menu" : "") +
    "?" +
    params.toString();
  useEffect(() => {
    let active = true;
    setData(undefined);
    setError("");
    const id = setTimeout(async () => {
      try {
        const result = await api<Restaurant[] | { items: Dish[] }>(path, token);
        if (active)
          setData(
            Array.isArray(result)
              ? { path, places: result, dishes: [] }
              : { path, places: [], dishes: result.items },
          );
      } catch (e) {
        if (active)
          setError(e instanceof Error ? e.message : "Unable to load menu");
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(id);
    };
  }, [token, path, retry, cart.version]);
  const data = response?.path === path ? response : undefined;
  const places = useMemo(
    () =>
      (data?.places ?? [])
        .filter(
          (r) =>
            (!restaurant || restaurant === r.id) &&
            (!radius || r.distance_km <= radius),
        )
        .sort((a, b) =>
          sort === "distance"
            ? a.distance_km - b.distance_km
            : sort === "price"
              ? a.min_price - b.min_price
              : sort === "eta"
                ? a.eta - b.eta
                : b.rating - a.rating,
        ),
    [data, restaurant, radius, sort],
  );
  const dishes = [...(data?.dishes ?? [])].sort((a, b) =>
    sort === "price"
      ? a.price - b.price
      : sort === "eta"
        ? a.eta - b.eta
        : b.rating - a.rating,
  );
  function clear() {
    setQuery("");
    setRadius(0);
    setQuick(false);
    setBudget(false);
  }
  return (
    <div className={mapped && !selected ? "discover showingMap" : "discover"}>
      <div className="between">
        <button
          className="link"
          onClick={() => {
            if (selected) {
              select(undefined);
              setQuery(previousQuery);
            } else review();
          }}
        >
          <ArrowLeft />
          {selected ? "Restaurants" : "Genie chat"}
        </button>
        <span className="context">
          <Leaf />
          {diets[profile.diet]} · {profile.city}
        </span>
      </div>
      {selected ? (
        <div className="venueHero">
          <div>
            <small>
              {selected.cuisine} / {profile.city}
            </small>
            <h1>{selected.name}</h1>
            <span>
              <Star /> {selected.rating} · From {money(selected.min_price)} ·{" "}
              {selected.eta} min &middot; {selected.distance_km.toFixed(1)} km
            </span>
          </div>
          <img
            src={"/store-" + (Number(selected.id.slice(1)) % 4) + ".svg"}
            alt=""
          />
        </div>
      ) : (
        <div className="geoBar">
          <h1>Discover food</h1>
          <div className="geoModes" role="group" aria-label="Restaurant view">
            <button aria-pressed={!mapped} onClick={() => setMapped(false)}>
              <List />
              List
            </button>
            <button aria-pressed={mapped} onClick={() => setMapped(true)}>
              <MapIcon />
              Map
            </button>
          </div>
        </div>
      )}
      <p>
        {selected
          ? "Illustrative images · Prices per serving"
          : restaurant
            ? "Showing your cart’s restaurant. Empty your cart to switch."
            : "Explore open restaurants that match your food preferences."}
      </p>
      <div className="searchbox">
        <Search />
        <input
          type="search"
          aria-label="Search menu"
          maxLength={100}
          placeholder={
            selected ? "Search this menu" : "Search for a dish or restaurant"
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="facets">
        <button aria-pressed={quick} onClick={() => setQuick(!quick)}>
          <Clock3 />
          30 min or less
        </button>
        <button aria-pressed={budget} onClick={() => setBudget(!budget)}>
          Within {money(profile.budget)}
        </button>
        <select
          aria-label="Sort results"
          value={selected && sort === "distance" ? "rating" : sort}
          onChange={(e) => setSort(e.target.value)}
        >
          {!selected && <option value="distance">Nearest</option>}
          <option value="rating">Top rated</option>
          <option value="eta">Fastest</option>
          <option value="price">Lowest price</option>
        </select>
      </div>
      {!selected && (
        <div className="geoFilter">
          <label>
            Delivery radius{" "}
            <select
              aria-label="Delivery radius"
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
            >
              <option value="0">All distances</option>
              {[1, 3, 5, 10, 15].map((k) => (
                <option key={k} value={k}>
                  {k} km
                </option>
              ))}
            </select>
          </label>
          <small aria-live="polite">
            {data ? places.length + " nearby" : "Searching"} &middot;{" "}
            {profile.lat == null ? "City estimate" : "Profile location"}
          </small>
        </div>
      )}
      {restaurant && (
        <div className="between basketLink">
          <strong>Cart · {money(cart.total)}</strong>
          <button className="link" disabled={busy} onClick={checkout}>
            Review in chat <ChevronRight />
          </button>
        </div>
      )}
      {!!pair.length && (
        <div className="between compareBar">
          <button className="link" onClick={() => setPair([])}>
            Clear
          </button>
          <span>{pair.length === 1 ? "Pick one more dish" : "2 selected"}</span>
          <button
            className="secondary"
            disabled={pair.length !== 2}
            onClick={() => compare(true)}
          >
            Compare dishes
          </button>
        </div>
      )}
      {comparing && pair.length === 2 && (
        <Modal title="Compare dishes" close={() => compare(false)}>
          <div className="pairing">
            {pair.map((d) => (
              <div key={d.id}>
                <h3>{d.name}</h3>
                <strong>{money(d.price)}</strong>
                <p>
                  <Clock3 /> {d.eta} min
                </p>
                <p>
                  <Star /> {d.rating} / 5
                </p>
                <p>Spice · {d.spice_level}/5</p>
                <small>
                  {d.allergens.length
                    ? "Contains " + d.allergens.join(", ").replaceAll("_", " ")
                    : "No allergens listed"}
                </small>
                <p>
                  Cart after adding
                  <br />
                  <b>{money(d.price + cart.total)}</b>
                </p>
                <button
                  className="primary wide"
                  disabled={
                    busy ||
                    (cart.items.find((i) => i.dish_id === d.id)?.quantity ??
                      0) >= 99
                  }
                  onClick={() => {
                    compare(false);
                    void add(d.id);
                  }}
                >
                  Add dish
                </button>
              </div>
            ))}
          </div>
          <p className="muted">
            These are simulated menu labels. Check ingredients before relying on
            allergen information.
          </p>
        </Modal>
      )}
      <div className="results" key={selected?.id ?? "all"}>
        {error ? (
          <div role="alert">
            {error}
            <button className="link" onClick={() => setRetry(retry + 1)}>
              Try again
            </button>
          </div>
        ) : !data ? (
          <div role="status">
            Checking available menus...
            <div className="entries shimmer" aria-hidden="true">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} />
              ))}
            </div>
          </div>
        ) : !(places.length + dishes.length) ? (
          <div className="nothing">
            <Compass />
            <h3>No matches for these filters</h3>
            <button className="link" onClick={clear}>
              Reset filters
            </button>
          </div>
        ) : mapped && !selected ? (
          <VenueMap
            places={places}
            focused={focused}
            focus={focus}
            radius={radius}
            visit={visit}
          />
        ) : (
          <div className="entries">
            {places.length > 0 && (
              <small className="caption">Storefronts are illustrations</small>
            )}
            {places.map((r) => (
              <button
                key={r.id}
                className="place venue"
                onClick={() => {
                  visit(r);
                }}
              >
                <img
                  className="storefront"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  width="320"
                  height="100"
                  src={"/store-" + (Number(r.id.slice(1)) % 4) + ".svg"}
                />
                <span className="name">
                  <b>{r.name}</b>
                  <span className="perks">
                    {r.eta <= 30 && <span>Quick delivery</span>}
                    {r.rating >= 4.5 && <span>Highly rated</span>}
                    <span>
                      {cart.total + r.min_price <= profile.budget
                        ? "Budget options"
                        : "Above budget"}
                    </span>
                  </span>
                  <small>
                    {r.cuisine} · {r.matching_dishes}{" "}
                    {r.matching_dishes === 1 ? "match" : "matches"}
                  </small>
                  <small>
                    {r.distance_km.toFixed(1)} km &middot; From{" "}
                    {money(r.min_price)} · {r.eta} min
                  </small>
                </span>
                <span className="stars">
                  <Star />
                  {r.rating}
                </span>
                <ChevronRight />
              </button>
            ))}
            {dishes.map((d) => {
              const picked = pair.some((item) => item.id === d.id);
              const count =
                cart.items.find((i) => i.dish_id === d.id)?.quantity ?? 0;
              return (
                <div className="place menuTile" key={d.id}>
                  <div className="menuArt">
                    <Food name={d.name} />
                    <Save id={d.id} name={d.name} saves={saves} busy={busy} />
                  </div>
                  <span className="name">
                    <b>{d.name}</b>
                    <small>
                      {d.veg_type} · {d.eta} min · {money(d.price)}{" "}
                      {d.spice_level >= 4 && <Flame />}
                    </small>
                    <small>
                      {d.allergens.length
                        ? "Contains " +
                          d.allergens.join(", ").replaceAll("_", " ")
                        : "No allergens listed"}
                    </small>
                    <small>
                      {cart.total + d.price > profile.budget
                        ? "Above default budget"
                        : ""}
                    </small>
                    <button
                      className="link comparePick"
                      aria-pressed={picked}
                      disabled={!picked && pair.length >= 2}
                      onClick={() =>
                        setPair(
                          picked
                            ? pair.filter((item) => item.id !== d.id)
                            : [...pair, d],
                        )
                      }
                    >
                      {picked ? <Check /> : <Plus />}Compare
                    </button>
                  </span>
                  <button
                    className="primary"
                    disabled={busy || count >= 99}
                    aria-label={"Add " + d.name}
                    onClick={() => void add(d.id)}
                  >
                    {count ? (
                      <>
                        <Check />
                        {count}
                      </>
                    ) : (
                      <Plus />
                    )}{" "}
                    Add
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function Orb() {
  return (
    <svg className="orb" aria-hidden="true" viewBox="0 0 220 126">
      <defs>
        <linearGradient id="plasma" x2=".8" y2="1">
          <stop stopColor="#a4fff8" />
          <stop offset=".4" stopColor="#4bdbff" />
          <stop offset=".7" stopColor="#9b88ff" />
          <stop offset="1" stopColor="#f7aeff" />
        </linearGradient>
        <radialGradient id="core" cx=".4" cy=".25" r=".78">
          <stop stopColor="#81ffee" />
          <stop offset=".45" stopColor="#567efe" />
          <stop offset=".83" stopColor="#6544d5" />
          <stop offset="1" stopColor="#dca2ff" />
        </radialGradient>
      </defs>
      <g fill="none" stroke="url(#plasma)" transform="translate(110 63)">
        <ellipse rx="94" ry="26" transform="rotate(-14)" opacity=".5" />
        <ellipse rx="84" ry="28" transform="rotate(16)" opacity=".25" />
        <circle r="43" fill="url(#core)" />
        {Array.from({ length: 18 }, (_, i) => (
          <ellipse
            key={i}
            rx={42 + i * 0.5}
            ry={29 + i * 0.35}
            transform={"rotate(" + i * 10 + ")"}
            opacity=".45"
          />
        ))}
        <path
          d="M-11 -6v8M11 -6v8M-6 12q6 5 12 0"
          stroke="white"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle cx="74" cy="-34" r="3" fill="#80f9f8" />
        <circle cx="-65" cy="34" r="2" fill="#c3b0ff" />
      </g>
    </svg>
  );
}
