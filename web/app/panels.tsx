import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import {
  MapPin,
  Leaf,
  IndianRupee,
  ShieldCheck,
  ShoppingBag,
  Clock3,
  Minus,
  Plus,
  Trash2,
  ArrowRight,
  PencilLine,
  Check,
  X,
  PackageCheck,
  Truck,
  CookingPot,
  ClipboardCheck,
  ReceiptText,
  ChevronRight,
} from "lucide-react";
import {
  active,
  stages,
  labels,
  money,
  diets,
  type Order,
  type Cart,
  type Profile,
} from "./api";

export function Mark({ size = 38 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
    >
      <rect x="1" y="1" width="46" height="46" rx="16" fill="#164d39" />
      <path d="M9 24Q11 38 24 38Q37 38 39 24Z" fill="#fff9e9" />
      <path
        d="M19 29q5 6 10 0"
        stroke="#164d39"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <path
        d="M15 20q5-3 2-9m6 9q4-3 1-7"
        stroke="#fff9e9"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M33 6Q34 14 41 15Q34 16 33 23Q32 16 25 15Q32 14 33 6"
        fill="#fbb765"
      />
    </svg>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    const opener = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">
        <div className="between">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Preferences({
  profile: p,
  edit,
}: {
  profile: Profile;
  edit: () => void;
}) {
  return (
    <section className="panel prefs">
      <div className="between">
        <h3>Food preferences</h3>
        <button className="link" onClick={edit}>
          <PencilLine />
          Edit
        </button>
      </div>
      <div className="pref">
        <Leaf />
        Diet <strong>{diets[p.diet]}</strong>
      </div>
      <div className="pref">
        <IndianRupee />
        Budget<strong>{money(p.budget)}</strong>
      </div>
      <div className="pref">
        <ShieldCheck />
        Allergies
        <strong>
          {p.allergens.map((a) => a.replaceAll("_", " ")).join(", ") ||
            "None set"}
        </strong>
      </div>
    </section>
  );
}
export function Settings({
  profile,
  onSave,
  busy,
}: {
  profile: Profile;
  onSave: (p: Profile) => void;
  busy: boolean;
}) {
  const [p, set] = useState(profile);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(p);
      }}
    >
      <label>
        Delivery city
        <select
          value={p.city}
          onChange={(e) =>
            set({ ...p, city: e.target.value, lat: null, lng: null })
          }
        >
          {["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"].map(
            (c) => (
              <option key={c}>{c}</option>
            ),
          )}
        </select>
      </label>
      <label>
        Delivery address (optional)
        <input
          maxLength={500}
          placeholder="Street and area"
          value={p.address ?? ""}
          onChange={(e) =>
            set({ ...p, address: e.target.value, lat: null, lng: null })
          }
        />
      </label>
      <div className="pair">
        <label>
          Diet
          <select
            value={p.diet}
            onChange={(e) => set({ ...p, diet: e.target.value })}
          >
            {Object.entries(diets).map(([v, k]) => (
              <option key={v} value={v}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <label>
          Budget (₹)
          <input
            type="number"
            min={0}
            max={2147483647}
            required
            defaultValue={p.budget}
            placeholder="0"
            onChange={(e) => set({ ...p, budget: Number(e.target.value) })}
          />
        </label>
      </div>
      <fieldset>
        <legend>Allergies</legend>
        {Array.from(
          new Set([
            "peanut",
            "tree_nut",
            "egg",
            "soy",
            "shellfish",
            "gluten",
            "dairy",
            ...p.allergens,
          ]),
        ).map((a) => (
          <label key={a}>
            <input
              type="checkbox"
              checked={p.allergens.includes(a)}
              onChange={(e) =>
                set({
                  ...p,
                  allergens: e.target.checked
                    ? [...p.allergens, a]
                    : p.allergens.filter((x) => x !== a),
                })
              }
            />
            {a.replaceAll("_", " ")}
          </label>
        ))}
      </fieldset>
      <p className="muted">
        Estimates use your city when coordinates are unavailable. Ingredients
        are based on sample menu labels.
      </p>
      <button className="primary wide" disabled={busy}>
        Save preferences
      </button>
    </form>
  );
}
export function Account({
  logged,
  busy,
  submit,
}: {
  logged: boolean;
  busy: boolean;
  submit: (action: string, email: string, password: string) => void;
}) {
  const [signup, set] = useState(false);
  if (logged)
    return (
      <>
        <p>Your account is signed in on this tab.</p>
        <button
          className="primary wide"
          disabled={busy}
          onClick={() => submit("logout", "", "")}
        >
          Sign out
        </button>
      </>
    );
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    submit(
      signup ? "signup" : "login",
      String(fields.get("email")),
      String(fields.get("password")),
    );
  }
  return (
    <form onSubmit={send}>
      <p className="muted">
        Guest orders stay in this session. Switching accounts opens a separate
        cart and history.
      </p>
      <label>
        Email
        <input type="email" name="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input
          type="password"
          name="password"
          autoComplete={signup ? "new-password" : "current-password"}
          required
          minLength={12}
          maxLength={128}
          placeholder="At least 12 characters"
        />
      </label>
      <button className="primary wide" disabled={busy}>
        {signup ? "Create account" : "Sign in"}
      </button>
      <button type="button" className="link wide" onClick={() => set(!signup)}>
        {signup ? "Already registered? Sign in" : "Create an account"}
      </button>
    </form>
  );
}
function Bag() {
  return (
    <svg viewBox="0 0 145 113" width="136" aria-hidden="true">
      <ellipse cx="75" cy="100" rx="47" ry="5" fill="var(--line)" />
      <g
        transform="rotate(-7 70 60)"
        stroke="#35644a"
        strokeWidth="2.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M53 47V30a15 15 0 0 1 30 0v17" fill="none" />
        <path d="M41 37h58l7 57-58 4-12-8Z" fill="#e0ead4" />
        <path d="M48 38h51l7 56-58 4Z" fill="#f6f3dc" />
        <path d="M62 46V32a13 13 0 1 1 26 0v14M48 98l-6-13-6 5" fill="none" />
        <path d="M67 62v3m17-3v3m-14 7q6 7 12 0" strokeWidth="3" fill="none" />
      </g>
      <path
        d="M111 12q1 12 12 13-11 1-12 13-1-12-12-13 11-1 12-13M24 50q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9"
        fill="#e58b43"
      />
      <path
        d="M24 28l6 5m7-15 3 8m79 45 7-5"
        stroke="#78936f"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function Basket({
  budget,
  explore,
  cart: c,
  change,
  review,
  busy,
  clear,
}: {
  cart: Cart;
  budget: number;
  explore: () => void;
  change: (id: string, n: number) => void;
  review: () => void;
  busy: boolean;
  clear: () => void;
}) {
  const [expanded, toggle] = useState(false);
  const blocked =
    c.items.some((i) => !i.eligible) ||
    Object.values(c.checks ?? {}).includes(false);
  const tests = {
    diet: "Diet",
    allergens: "Listed allergens",
    available: "Restaurant availability",
    spending: "Hard price limit",
    time: "Delivery deadline",
  };
  return (
    <section className="panel basket">
      <div className="between">
        <h2>
          <ShoppingBag />
          Your cart
        </h2>
        <span className="count">
          {c.items.reduce((a, i) => a + i.quantity, 0)}
        </span>
      </div>
      {!!c.items.length && c.checks && (
        <div className="audit">
          <button aria-expanded={expanded} onClick={() => toggle(!expanded)}>
            Safety checks / {blocked ? "Review required" : "5 passed"}{" "}
            <span aria-hidden="true">{expanded ? "-" : "+"}</span>
          </button>
          {expanded && (
            <>
              {(Object.keys(tests) as (keyof typeof tests)[]).map((k) => (
                <div className="between" key={k}>
                  {tests[k]}
                  <b className="gate" data-pass={c.checks?.[k]}>
                    {c.checks?.[k] ? "Pass" : "Blocked"}
                  </b>
                </div>
              ))}
              <small>
                Based on menu data and saved restrictions. Unset limits pass
                automatically. Cross-contact is unknown.
              </small>
            </>
          )}
          {c.over_budget && <div>Above usual budget</div>}{" "}
          {c.high_value && <div>Two approvals required</div>}
        </div>
      )}
      {!c.items.length ? (
        <div className="nothing">
          <Bag />
          <h3>Your cart is empty</h3>
          <button className="link explore" disabled={busy} onClick={explore}>
            Explore menus <ArrowRight />
          </button>
        </div>
      ) : (
        <>
          {c.items.map((i) => (
            <div className="item" key={i.dish_id}>
              <div className="between">
                <b>{i.name}</b>
                <strong>{money(i.quantity * i.unit_price)}</strong>
              </div>
              {!i.eligible && (
                <small className="danger">Remove this incompatible item</small>
              )}
              <div className="between">
                <div className="step">
                  <button
                    aria-label={"Decrease " + i.name}
                    disabled={busy}
                    onClick={() => change(i.dish_id, i.quantity - 1)}
                  >
                    <Minus />
                  </button>
                  {i.quantity}
                  <button
                    aria-label={"Increase " + i.name}
                    disabled={busy || i.quantity >= 99}
                    onClick={() => change(i.dish_id, i.quantity + 1)}
                  >
                    <Plus />
                  </button>
                </div>
                <button
                  className="icon"
                  aria-label={"Remove " + i.name}
                  disabled={busy}
                  onClick={() => change(i.dish_id, 0)}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
          ))}
          <div className="between bill">
            <strong>Total</strong>
            <strong>{money(c.total)}</strong>
          </div>
          <div className="meter">
            <small className="between">
              <b>Default budget</b>
              <span>
                {money(c.total)} / {money(budget)}
              </span>
            </small>
            <div>
              <span
                className={c.total > budget ? "excess" : ""}
                style={{
                  width:
                    Math.min(100, (c.total / Math.max(budget, 1)) * 100) + "%",
                }}
              />
            </div>
            <small>
              {money(Math.abs(budget - c.total))}{" "}
              {budget < c.total ? "over budget" : "remaining"}
            </small>
            {c.limits?.max_total !== undefined && (
              <small>Hard limit · {money(c.limits.max_total)}</small>
            )}
          </div>
          <div className="eta">
            <Clock3 />
            {c.eta} min ·{" "}
            {c.estimated_location ? "City estimate" : "Estimated delivery"}
          </div>
          {c.over_budget && <p className="danger">Above your default budget</p>}
          <button
            className="primary wide"
            disabled={busy || blocked}
            onClick={review}
          >
            Review order <ArrowRight />
          </button>
        </>
      )}
      {!!Object.keys(c.limits ?? {}).length && (
        <button disabled={busy} className="link wide" onClick={clear}>
          Reset cart & limits
        </button>
      )}
    </section>
  );
}
export function Tracking({
  order: o,
  cancel,
  busy,
}: {
  order: Order;
  cancel: (id: string) => void;
  busy: boolean;
}) {
  const index = stages.indexOf(o.status);
  const [inspect, setInspect] = useState<number | null>(null),
    [now, tick] = useState(Date.now);
  useEffect(() => {
    setInspect(null);
    tick(Date.now());
    if (index < 0 || index >= 4) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [index, o.id]);
  const seconds = Math.min(
    30,
    Math.ceil((Date.parse(o.created_at) + (index + 1) * 30000 - now) / 1000),
  );
  return (
    <section className="panel track">
      <div className="between">
        <h3>
          <Truck />
          Order tracking
        </h3>
        <span className="mono">#{o.id.slice(0, 6)}</span>
      </div>
      <p>
        {o.names?.join(", ")} · {money(o.total)}
      </p>
      {index < 0 ? (
        <strong>Cancelled</strong>
      ) : (
        <>
          <div className="journey" data-stage={index}>
            <div className="between">
              <b>
                {
                  [
                    "Order received",
                    "Kitchen confirmed",
                    "Cooking your meal",
                    "On the way",
                    "Enjoy your meal",
                  ][index]
                }
              </b>
              <small>{index + 1} / 5</small>
            </div>
            <div className="routeArt" aria-hidden="true">
              <svg viewBox="0 0 240 64" preserveAspectRatio="none">
                <path
                  d="M0 16H240M0 48H240M48 0V64M112 0V64M186 0V64M10 64L100 0M146 64L230 0"
                  stroke="currentColor"
                  opacity=".14"
                  strokeWidth="5"
                />
                <path
                  d="M0 44H70Q80 44 80 34V26Q80 16 90 16H150Q160 16 160 26V34Q160 44 170 44H240"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  fill="none"
                />
              </svg>
              <span
                style={{
                  left: [0, 21, 47, 78, 100][index] + "%",
                  top: index === 2 ? 16 : 44,
                }}
              >
                <Truck />
              </span>
            </div>
            <div className="between">
              <small>Kitchen</small>
              <small>Simulated route</small>
              <small>Home</small>
            </div>
          </div>
          <small>
            Simulation /{" "}
            {index === 4
              ? "Complete"
              : seconds > 0
                ? "Next stage in about " + seconds + "s"
                : "Waiting for update"}
          </small>
          <ol className="timeline">
            {stages.map((s, i) => (
              <li
                className={i === index ? "now" : i < index ? "done" : ""}
                key={s}
              >
                <span>{i <= index && <Check />}</span>
                <button
                  className="stageInfo"
                  aria-label={"Inspect " + labels[s]}
                  aria-expanded={inspect === i}
                  onClick={() => setInspect(inspect === i ? null : i)}
                >
                  {labels[s]}
                </button>
              </li>
            ))}
          </ol>
          {inspect !== null && (
            <div className="audit">
              <b>
                {inspect === index
                  ? "Current"
                  : inspect < index
                    ? "Completed"
                    : "Upcoming"}{" "}
                / {labels[stages[inspect]]}
              </b>
              <div>
                {
                  [
                    "Your order has been recorded.",
                    "The kitchen has accepted the order. This is the last stage for cancellation.",
                    "Preparation has started. Cancellation is closed.",
                    "The simulated courier is on the way.",
                    "The simulation ends here. Find the receipt in My orders.",
                  ][inspect]
                }
              </div>
            </div>
          )}
        </>
      )}
      {active(o) && index < 2 && (
        <button
          className="link danger"
          disabled={busy}
          onClick={() => cancel(o.id)}
        >
          Cancel order
        </button>
      )}
    </section>
  );
}
