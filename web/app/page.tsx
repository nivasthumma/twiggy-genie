"use client";
import { SubstituteCards } from "./substitutes";
import { OrderBuilder } from "./order-builder";
import { Dashboard } from "./dashboard";
import { MealForm, MealCards } from "./meals";
import { Compass, Utensils } from "lucide-react";
import { Discover, Orb } from "./discover";

import { Voice, Group, streamOrders } from "./extras";
import { UsersRound, History, Sunrise } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  MapPin,
  UserRound,
  ReceiptText,
  MessagesSquare,
  ShoppingBag,
  Sparkles,
  Plus,
  Activity,
  Moon,
  Sun,
  SlidersHorizontal,
  LoaderCircle,
  ArrowLeft,
  Truck,
  ShieldCheck,
} from "lucide-react";
import {
  diets,
  api,
  chat,
  money,
  initial,
  empty,
  labels,
  active,
  type Reply,
  type MealAction,
  type Order,
  type Cart,
  type Profile,
} from "./api";
import {
  Modal,
  Mark,
  Preferences,
  Basket,
  Account,
  Settings,
  Tracking,
} from "./panels";

const ideas = [
  ["Something spicy", "Find me something spicy under ₹300", "Under ₹300"],
  ["Masala dosa", "Order a masala dosa", "South Indian"],
  ["Biryani for two", "Biryani for two", "For sharing"],
];
type Turn = { user: string; reply?: Reply; trace: string[]; text: string };
const tools: Record<string, string> = {
  search_restaurants: "Search restaurants",
  get_menu: "Read menu",
  view_cart: "Check cart",
  add_to_cart: "Edit cart",
  preview_order: "Preview order",
  place_order: "Submit approval",
  track_order: "Track order",
  cancel_order: "Cancel order",
};
function Reason({ facts }: { facts: string[] }) {
  const [open, toggle] = useState(false);
  return (
    <div className="audit">
      <button aria-expanded={open} onClick={() => toggle(!open)}>
        Why this match? <span aria-hidden="true">{open ? "-" : "+"}</span>
      </button>
      {open && facts.map((f) => <div key={f}>{f}</div>)}
    </div>
  );
}
function Trace({ turn: t }: { turn: Turn }) {
  if (!t.trace.length) return null;
  const executions = new Map(t.reply?.execution?.map((e) => [e.step, e]));
  return (
    <details className="trace" open={!t.reply}>
      <summary>
        <Activity />
        MCP · {t.trace.length} tool call{t.trace.length > 1 ? "s" : ""}
        <ChevronDown />
      </summary>
      <ol>
        {t.trace.map((name, i) => {
          const e = executions.get(i + 1);
          return (
            <li key={i}>
              <span>{i + 1}</span>
              {tools[name] || name} <code>{name}</code>
              {e && (
                <div className="execution" data-result={e.status} key={i}>
                  <b>
                    {e.status} / {e.ms} ms
                  </b>
                  <div>Input &middot; {e.input}</div>Output &middot; {e.output}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {t.reply?.kind === "rejected" && (
        <small>Action rejected. Earlier steps may have been rolled back.</small>
      )}
    </details>
  );
}
function Tour({ close }: { close: () => void }) {
  const [step, next] = useState(0);
  const slides = [
    [
      "Set your preferences",
      "Open Preferences to set your city, diet, allergens and budget before choosing food.",
    ],
    [
      "Find a meal",
      "Use Discover to compare dishes or ask Genie for a recommendation with For now.",
    ],
    [
      "Review and track",
      "Review the cart and confirm explicitly. Track the simulated delivery in My orders.",
    ],
  ];
  return (
    <Modal title="Quick tour" close={close}>
      <div className="guide" key={step} aria-hidden="true">
        {step === 0 ? (
          <SlidersHorizontal />
        ) : step === 1 ? (
          <Compass />
        ) : (
          <Truck />
        )}
      </div>
      <div role="status" aria-atomic="true">
        <small>Step {step + 1} of 3</small>
        <h3>{slides[step][0]}</h3>
        <p>{slides[step][1]}</p>
      </div>
      <div className="between tourActions">
        <button
          className="link"
          onClick={() => (step ? next(step - 1) : close())}
        >
          {step ? "Back" : "Skip"}
        </button>
        <button
          className="primary"
          onClick={() => (step === 2 ? close() : next(step + 1))}
        >
          {step === 2 ? "Start exploring" : "Next"}
        </button>
      </div>
    </Modal>
  );
}
function Welcome({
  build,
  profile,
  orders,
  send,
  busy,
  account,
}: {
  profile: Profile;
  build: () => void;
  orders: Order[];
  account: boolean;
  send: (s: string) => void;
  busy: boolean;
}) {
  const [tour, setTour] = useState(false);
  const cap = Math.min(300, profile.budget);
  const recent = orders.find(
    (o) => o.status !== "CANCELLED" && o.names?.length,
  );
  return (
    <div className="welcome">
      {tour && <Tour close={() => setTour(false)} />}
      <Orb />
      <div className="eyebrow">
        <Sparkles /> Genie • food assistant
      </div>
      <h1>
        {recent ? (
          <>
            Welcome <em>back</em>
          </>
        ) : (
          <>
            What are you <em>craving?</em>
          </>
        )}
      </h1>
      <div className="myHome">
        <span>
          {profile.city} / {diets[profile.diet]} / {money(profile.budget)}
        </span>
        <button className="link" onClick={() => setTour(true)}>
          Quick tour
        </button>
      </div>
      <button className="buildOrder" disabled={busy} onClick={build}>
        <SlidersHorizontal /> Build a request <small>English / Hinglish</small>
      </button>
      {recent && (
        <button
          disabled={busy}
          className="again link"
          onClick={() => send("My usual")}
        >
          Last order: {recent.names?.join(", ")} · Suggest my usual
        </button>
      )}
      <p>
        {account ? (
          <>
            Try "Remember I like South Indian" or{" "}
            <button
              className="link"
              disabled={busy}
              onClick={() => send("What do you remember?")}
            >
              check my memory
            </button>
            .
          </>
        ) : (
          "Tell me your mood, budget or dietary needs. I'll find a match."
        )}
      </p>
      <div className="ideas">
        {ideas.map(([label, query, sub], i) => (
          <button
            key={label}
            disabled={busy}
            onClick={() =>
              send(
                i === 0
                  ? "Find me something spicy under " + cap + " INR"
                  : query,
              )
            }
          >
            <div className={"dish dish" + i} />
            <div className="tile">
              <div>
                <b>{label}</b>
                <small>{i === 0 ? "Under " + money(cap) : sub}</small>
              </div>
              <ArrowUpRight />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
export default function Page() {
  const [account, setAccount] = useState(false),
    [profile, setProfile] = useState<Profile>(initial),
    [cart, setCart] = useState<Cart>(empty),
    [orders, setOrders] = useState<Order[]>([]);
  const [panel, setPanel] = useState(""),
    [page, setPage] = useState("chat"),
    [draft, setDraft] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [dark, setDark] = useState(true);
  const [turns, setTurns] = useState<Turn[]>([]),
    [action, setAction] = useState(false),
    [cancelId, setCancelId] = useState(""),
    [focus, setFocus] = useState("");
  const token = useRef(""),
    locked = useRef(false),
    thread = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const [invite, setInvite] = useState(""),
    [link, setLink] = useState(""),
    [spoken, setSpoken] = useState(false),
    [trackingError, setTrackingError] = useState("");
  const [savedIds, saveIds] = useState<string[]>([]);
  const saves = {
    ids: savedIds,
    toggle: (id: string) =>
      void run(async () => {
        const saved = savedIds.includes(id);
        await api(
          "favorites/" + id,
          token.current,
          undefined,
          saved ? "DELETE" : "PUT",
        );
        saveIds(saved ? savedIds.filter((d) => d !== id) : [id, ...savedIds]);
      }),
  };
  function reorder(id: string) {
    send("Reorder for review", { reorder: id });
  }
  const latest = orders.find(active) ?? orders[0];
  const quantity = cart.items.reduce((n, i) => n + i.quantity, 0);
  const open = (name: string) => {
    setPanel(name);
    setError("");
  };
  const close = () => {
    if (!locked.current) open("");
  };
  const reset = () => {
    token.current = "";
    setInvite("");
    setLink("");
    setSpoken(false);
    window.speechSynthesis?.cancel();
    sessionStorage.removeItem("twiggy");
    setAccount(false);
    setCart(empty);
    setTurns([]);
    saveIds([]);
    setOrders([]);
    setAction(false);
    setProfile(initial);
    setDraft("");
    setPage("chat");
    setFocus("");
  };
  const remember = (value: string, member: boolean) => {
    token.current = value;
    setAccount(member);
    sessionStorage.setItem("twiggy", JSON.stringify({ value, member }));
  };
  async function guest() {
    if (!token.current) {
      const { token: t } = await api<{ token: string }>(
        "eval/token",
        "",
        profile,
      );
      remember(t, false);
    }
    return token.current;
  }
  async function refresh(t: string) {
    const [c, os, p] = await Promise.all([
      api<Cart>("cart", t),
      api<Order[]>("orders", t),
      api<Profile>("profile", t),
    ]);
    if (token.current === t) {
      setCart(c);
      setOrders(os);
      setProfile(p);
    }
  }
  async function run(fn: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Something went wrong";
      if (message.includes("Session expired")) reset();
      setError(message);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    setDark(localStorage.getItem("twiggy-theme") !== "light");
    const saved = sessionStorage.getItem("twiggy");
    if (saved) {
      const { value, member } = JSON.parse(saved);
      remember(value, member);
      void run(() => refresh(value));
    }
  }, []);
  const activeIds = orders
    .filter(active)
    .map((o) => o.id)
    .join(",");
  useEffect(() => {
    const join = () => {
      const key = location.hash.match(/^#group=([a-f0-9]{64})$/)?.[1];
      if (key) {
        setInvite(key);
        setPanel("group");
        history.replaceState(null, "", location.pathname);
      }
    };
    join();
    window.addEventListener("hashchange", join);
    return () => window.removeEventListener("hashchange", join);
  }, []);
  useEffect(() => {
    setTrackingError("");
    if (!activeIds) return;
    const ctrl = new AbortController(),
      t = token.current;
    void streamOrders(
      t,
      ctrl.signal,
      (next) => {
        if (token.current === t && !locked.current) setOrders(next);
      },
      setTrackingError,
    );
    return () => ctrl.abort();
  }, [activeIds]);
  useEffect(() => {
    if (!link) return;
    const t = token.current;
    const id = setInterval(async () => {
      if (locked.current) return;
      try {
        const c = await api<Cart>("cart", t);
        if (
          token.current === t &&
          !locked.current &&
          c.version > cart.version
        ) {
          setCart(c);
          setAction(false);
        }
      } catch {
        setLink("");
        setError("Could not refresh group cart. Check your connection.");
      }
    }, 2500);
    return () => clearInterval(id);
  }, [link, cart.version]);
  useEffect(() => {
    if (!quantity) setLink("");
  }, [quantity]);

  useEffect(() => {
    const el = thread.current;
    if (!el) return;
    const latest =
      (turns.at(-1)?.reply?.comparison || turns.at(-1)?.reply?.alternatives) &&
      el.querySelector("article:last-child :is(.mealCompare,.substitutes)");
    if (latest)
      el.scrollTop +=
        latest.getBoundingClientRect().top - el.getBoundingClientRect().top - 6;
    else el.scrollTop = el.scrollHeight;
  }, [turns, page, busy, activeIds]);
  function send(raw: string, action?: MealAction) {
    const message = raw.trim();
    if (!message || locked.current) return;
    setDraft("");
    setPage("chat");
    setPanel("");
    setAction(false);
    const turn: Turn = { user: message, trace: [], text: "" };
    setTurns([...turns, turn]);
    void run(async () => {
      try {
        const t = await guest();
        const result = await chat(
          t,
          message,
          (trace, text) => setTurns([...turns, { ...turn, trace, text }]),
          action,
        );
        setTurns([
          ...turns,
          { ...turn, trace: result.trace, text: result.message, reply: result },
        ]);
        if (result.cart) setCart(result.cart);
        if (spoken && window.speechSynthesis) {
          try {
            const speech = new SpeechSynthesisUtterance(result.message);
            speech.lang = "en-IN";
            window.speechSynthesis.cancel();
            window.speechSynthesis.speak(speech);
          } catch {
            setError("Speech playback unavailable.");
          }
        }
        setAction(true);
        await refresh(t);
      } catch (e) {
        setTurns((prev) =>
          prev.map((v, i) =>
            i !== prev.length - 1 || v.reply
              ? v
              : {
                  ...v,
                  reply: { kind: "error", message: "", trace: v.trace },
                  text: "I couldn’t finish that request. Check your cart before trying again.",
                },
          ),
        );
        if (token.current) await refresh(token.current).catch(() => {});
        throw e;
      }
    });
  }
  function change(id: string, n: number) {
    void run(async () => {
      const t = await guest();
      const updated = await api<Cart>(
        "cart/items/" + id,
        t,
        n ? { quantity: n } : undefined,
        n ? "PUT" : "DELETE",
      );
      setCart(updated);
      setAction(false);
    });
  }
  function save(p: Profile) {
    void run(async () => {
      const t = await guest();
      const { city, diet, budget, allergens, address, lat, lng } = p;
      await api(
        "profile",
        t,
        {
          city,
          diet,
          budget,
          allergens,
          address: address?.trim() || undefined,
          lat: lat ?? undefined,
          lng: lng ?? undefined,
        },
        "PUT",
      );
      setAction(false);
      setLink("");
      await refresh(t);
      setPanel("");
    });
  }
  function auth(kind: string, email: string, password: string) {
    void run(async () => {
      if (kind === "logout") {
        await api("auth/logout", token.current, {});
        reset();
        setPanel("");
        return;
      }
      const { city, diet, budget, allergens } = profile;
      const result = await api<{ token: string }>("auth/" + kind, "", {
        email,
        password,
        ...(kind === "signup"
          ? { profile: { city, diet, budget, allergens } }
          : {}),
      });
      const old = token.current;
      reset();
      remember(result.token, true);
      setPanel("");
      if (old) await api("auth/logout", old, {}).catch(() => {});
      await refresh(result.token);
    });
  }
  function cancel(id: string) {
    setCancelId(id);
    open("cancel");
  }
  function confirmCancel() {
    void run(async () => {
      const t = await guest();
      await api("orders/" + cancelId + "/cancel", t, {});
      setPanel("");
      await refresh(t);
    });
  }
  function browse(destination: string) {
    if (locked.current) return;
    setPanel("");
    void run(async () => {
      const t = await guest();
      saveIds(await api<string[]>("favorites", t));
      setPage(destination);
    });
  }
  function discover() {
    browse("discover");
  }
  async function addDish(id: string) {
    await run(async () => {
      const updated = await api<Cart>("cart/items", await guest(), {
        dish_id: id,
        quantity: 1,
      });
      setCart(updated);
      setAction(false);
    });
  }
  const basket = (
    <Basket
      budget={profile.budget}
      explore={discover}
      cart={cart}
      busy={busy}
      review={() => send("Review order")}
      change={change}
      clear={() => open("reset")}
    />
  );
  const prefs = <Preferences profile={profile} edit={() => open("settings")} />;
  const tracking = latest && (
    <Tracking order={latest} cancel={cancel} busy={busy} />
  );
  const alert = error && (
    <div className="alert" role="alert">
      {error}
    </div>
  );
  const goOrders = () => {
    setPage("orders");
    setPanel("");
    setFocus("");
    if (token.current) void run(() => refresh(token.current));
  };
  const selected = orders.find((o) => o.id === focus);
  return (
    <div className={"shell" + (dark ? " dark" : "")}>
      <a className="skipMain" href="#mainContent">
        Skip to main content
      </a>
      <header>
        <div className="bar">
          <button className="brand" onClick={() => setPage("chat")}>
            <Mark />
            <span>
              Twiggy <i>Genie</i>
            </span>
          </button>
          <nav aria-label="Main">
            {(
              [
                ["chat", "Genie chat", MessagesSquare],
                ["discover", "Discover", Compass],
                ["personal", "For you", Sparkles],
                ["orders", "My orders", ReceiptText],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={String(id)}
                disabled={busy && (id === "personal" || id === "discover")}
                aria-current={page === id ? "page" : undefined}
                onClick={() =>
                  id === "discover"
                    ? discover()
                    : id === "personal"
                      ? browse("personal")
                      : id === "chat"
                        ? setPage("chat")
                        : goOrders()
                }
              >
                <Icon />
                {String(label)}
              </button>
            ))}
          </nav>
          <div className="actions">
            <button className="city" onClick={() => open("settings")}>
              <MapPin />
              {profile.city}
              <ChevronDown />
            </button>
            <button
              aria-label="Toggle theme"
              aria-pressed={dark}
              className="icon theme"
              onClick={() => {
                localStorage.setItem("twiggy-theme", dark ? "light" : "dark");
                setDark(!dark);
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="mobileBag icon"
              aria-label={"Cart, " + quantity + " items"}
              onClick={() => open("cart")}
            >
              <ShoppingBag />
              <small>{quantity}</small>
            </button>
            <button
              className="account"
              aria-label={account ? "Account" : "Sign in"}
              onClick={() => open("account")}
            >
              <UserRound />
              <span>{account ? "Account" : "Sign in"}</span>
            </button>
          </div>
        </div>
      </header>
      <main id="mainContent" tabIndex={-1}>
        <div className="workspace">
          {!panel && alert}
          {page === "chat" ? (
            <>
              <div className="chatTop">
                <div className="quick">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => send("Suggest for now")}
                  >
                    <Sunrise />
                    For now
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => send("My usual")}
                  >
                    <History />
                    My usual
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => open("meal")}
                  >
                    <Utensils />
                    Plan meal
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => open("group")}
                  >
                    <UsersRound />
                    Group
                  </button>
                </div>
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => open("reset")}
                >
                  <Plus />
                  New chat
                </button>
              </div>
              {trackingError && <div role="alert">{trackingError}</div>}
              {latest && active(latest) && (
                <button aria-live="polite" className="live" onClick={goOrders}>
                  <Truck />
                  {labels[latest.status]} · Track order
                  <ChevronRight />
                </button>
              )}
              {!turns.length ? (
                <Welcome
                  build={() => open("builder")}
                  orders={orders}
                  profile={profile}
                  account={account}
                  busy={busy}
                  send={send}
                />
              ) : (
                <div
                  ref={thread}
                  className="thread"
                  role="log"
                  aria-label="Conversation"
                >
                  {turns.map((t, i) => {
                    const r = t.reply,
                      enabled = action && i === turns.length - 1 && !busy;
                    return (
                      <article key={i}>
                        <div className="user">{t.user}</div>
                        <div className="bot">
                          <Mark size={33} />
                          <div className="answer">
                            <strong>Genie</strong>
                            <Trace turn={t} />
                            {!r && t.trace.length > 0 && (
                              <div className="thinking" role="status">
                                {tools[t.trace.at(-1)!] ?? t.trace.at(-1)}…
                              </div>
                            )}
                            <div
                              className="response"
                              aria-live="polite"
                              aria-atomic="true"
                            >
                              {t.text || (
                                <span className="eta">
                                  <LoaderCircle className="spin" />
                                  Working on it…
                                </span>
                              )}
                            </div>
                            {t.reply?.explanation && (
                              <Reason facts={t.reply.explanation} />
                            )}
                            {enabled &&
                              r &&
                              ["preview", "reconfirm"].includes(r.kind) &&
                              r.cart?.version === cart.version && (
                                <div className="choices">
                                  <button
                                    className="primary"
                                    onClick={() => send("Yes")}
                                  >
                                    {r.kind === "preview"
                                      ? "Confirm order"
                                      : "Confirm again"}{" "}
                                    · {money(cart.total)}
                                  </button>
                                  <button
                                    className="secondary"
                                    onClick={() => send("No")}
                                  >
                                    Not now
                                  </button>
                                </div>
                              )}
                            {r?.comparison && (
                              <MealCards
                                data={r.comparison}
                                enabled={enabled}
                                review={(index) =>
                                  send("Review meal " + (index + 1), {
                                    selection: r.comparison!.id,
                                  })
                                }
                              />
                            )}
                            {enabled && r?.broaden && (
                              <div className="choices">
                                <button
                                  className="secondary"
                                  onClick={() =>
                                    send("Compare other foods", {
                                      selection: r.broaden,
                                    })
                                  }
                                >
                                  Compare other foods{" "}
                                  {r.cap !== undefined
                                    ? "up to " + money(r.cap)
                                    : ""}
                                </button>
                                <button
                                  className="link"
                                  onClick={() => send("No")}
                                >
                                  No thanks
                                </button>
                              </div>
                            )}
                            {r?.alternatives && (
                              <SubstituteCards
                                list={r.alternatives}
                                enabled={enabled}
                                select={(n) =>
                                  send("Choose alternative " + n, {
                                    selection: r.alternatives!.id,
                                  })
                                }
                                decline={() => send("No")}
                              />
                            )}
                            {enabled &&
                              r?.kind === "alternative" &&
                              !r.alternatives && (
                                <div className="choices refinements">
                                  <button
                                    className="secondary"
                                    onClick={() => send("Choose alternative")}
                                  >
                                    {r.replacement
                                      ? "Review replacement"
                                      : "Add suggestion"}
                                  </button>
                                  <button
                                    className="secondary"
                                    onClick={() => send("Show another option")}
                                  >
                                    Another option
                                  </button>
                                  <button
                                    className="secondary"
                                    onClick={() => send("Something cheaper")}
                                  >
                                    Cheaper option
                                  </button>
                                  <button
                                    className="secondary"
                                    onClick={() => send("Why this one?")}
                                  >
                                    Why this one?
                                  </button>
                                </div>
                              )}
                            {r?.order && (
                              <button
                                className="link"
                                onClick={() => {
                                  goOrders();
                                  setFocus(r.order!.id);
                                }}
                              >
                                <span aria-live="polite">
                                  {
                                    labels[
                                      orders.find((o) => o.id === r.order?.id)
                                        ?.status ?? ""
                                    ]
                                  }
                                </span>{" "}
                                View order <ChevronRight />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              <div className="composeWrap">
                <form
                  className="compose"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(draft);
                  }}
                >
                  <textarea
                    rows={2}
                    ref={input}
                    maxLength={600}
                    aria-label="Message Genie"
                    placeholder="Ask Genie for a dish, a cuisine or a craving…"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        send(draft);
                      }
                    }}
                  />
                  <div className="between">
                    <button
                      className="filter"
                      type="button"
                      onClick={() => open("settings")}
                    >
                      <SlidersHorizontal /> Preferences
                    </button>
                    <Voice
                      draft={draft}
                      write={setDraft}
                      notify={setError}
                      busy={busy}
                      spoken={spoken}
                      toggle={setSpoken}
                    />
                    <button
                      type="submit"
                      className="send"
                      aria-label="Send message"
                      disabled={busy || !draft.trim()}
                    >
                      {busy ? <LoaderCircle className="spin" /> : <ArrowUp />}
                    </button>
                  </div>
                </form>
                <div className="note">
                  <ShieldCheck />
                  Simulated orders only. Review your cart before confirming.
                </div>
              </div>
            </>
          ) : page === "personal" ? (
            <Dashboard
              key={JSON.stringify(profile)}
              profile={profile}
              orders={orders}
              token={token.current}
              cart={cart}
              saves={saves}
              busy={busy}
              add={addDish}
              reorder={reorder}
              discover={discover}
              review={() => send("Review order")}
            />
          ) : page === "discover" ? (
            <Discover
              saves={saves}
              key={JSON.stringify(profile)}
              token={token.current}
              cart={cart}
              profile={profile}
              busy={busy}
              add={addDish}
              review={() => setPage("chat")}
              checkout={() => send("Review order")}
            />
          ) : (
            <div className="history">
              <button
                className="link"
                onClick={() => (selected ? setFocus("") : setPage("chat"))}
              >
                <ArrowLeft />
                {selected ? "All orders" : "Genie chat"}
              </button>
              <h1>{selected ? "Order details" : "My orders"}</h1>
              {selected ? (
                <>
                  <Tracking order={selected} cancel={cancel} busy={busy} />
                  {selected.status !== "CANCELLED" && (
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => reorder(selected.id)}
                    >
                      Reorder at current prices
                    </button>
                  )}
                </>
              ) : orders.length ? (
                orders.map((o) => (
                  <button
                    key={o.id}
                    className="panel row"
                    onClick={() => setFocus(o.id)}
                  >
                    <ReceiptText />
                    <div>
                      <strong>{o.names?.join(", ")}</strong>
                      <small>
                        {new Date(o.created_at).toLocaleString("en-IN")} ·{" "}
                        {labels[o.status]}
                      </small>
                    </div>
                    <b>{money(o.total)}</b>
                    <ChevronRight />
                  </button>
                ))
              ) : (
                <div className="nothing">
                  <ReceiptText size={36} />
                  <h3>No orders yet</h3>
                  <button className="link" onClick={() => setPage("chat")}>
                    Ask Genie for a meal <ArrowUpRight />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        <aside>
          {page === "chat" && tracking}
          {basket}
          {prefs}
        </aside>
      </main>
      {panel && (
        <Modal
          close={close}
          title={
            (
              {
                builder: "Build a request",
                meal: "Plan a meal",
                group: "Group order",
                settings: "Your preferences",
                account: account ? "Your account" : "Welcome to Twiggy",
                cart: "Order overview",
                reset: "Start a new chat?",
                cancel: "Cancel this order?",
              } as Record<string, string>
            )[panel]
          }
        >
          {alert}
          {panel === "cart" && (
            <>
              {tracking}
              {basket}
              {prefs}
            </>
          )}
          {panel === "builder" && (
            <OrderBuilder
              profile={profile}
              existing={draft}
              useDraft={(message) => {
                setDraft(message);
                close();
                requestAnimationFrame(() => input.current?.focus());
              }}
            />
          )}
          {panel === "meal" && (
            <MealForm
              profile={profile}
              occupied={!!quantity}
              busy={busy}
              submit={(meal) => send("Plan a group meal", { meal })}
            />
          )}
          {panel === "group" && (
            <>
              <Group
                review={() => send("Review order")}
                guest={guest}
                invite={invite}
                link={link}
                setLink={setLink}
                busy={busy}
                run={run}
                hasItems={!!quantity}
              />
              {invite && (
                <button className="link wide" onClick={() => setInvite("")}>
                  Leave invitation
                </button>
              )}
            </>
          )}
          {panel === "settings" && (
            <Settings profile={profile} onSave={save} busy={busy} />
          )}
          {panel === "account" && (
            <Account logged={account} busy={busy} submit={auth} />
          )}
          {panel === "cancel" && (
            <>
              <p>This stops the simulated delivery. You can’t undo it.</p>
              <button
                className="primary wide"
                disabled={busy}
                onClick={confirmCancel}
              >
                Yes, cancel order
              </button>
            </>
          )}
          {panel === "reset" && (
            <>
              <p>
                This clears your chat, cart and temporary limits. Your profile
                and order history stay saved.
              </p>
              <button
                className="primary wide"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    if (token.current) {
                      const result = await chat(
                        token.current,
                        "start over",
                        () => {},
                      );
                      if (result.kind !== "cart") throw Error(result.message);
                    }
                    setCart(empty);
                    setTurns([]);
                    setAction(false);
                    setDraft("");
                    setPanel("");
                    setPage("chat");
                  })
                }
              >
                Clear and start over
              </button>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
