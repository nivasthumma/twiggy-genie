import { money, type Substitutes } from "./api";
export function SubstituteCards({
  list,
  enabled,
  select,
  decline,
}: {
  list: Substitutes;
  enabled: boolean;
  select: (n: number) => void;
  decline: () => void;
}) {
  return (
    <section className="substitutes" aria-label="Ranked substitutes">
      <strong>Compare substitutes</strong>
      <p>
        {list.options.length > 1
          ? "Price differences are for all portions compared with option 1."
          : "One distinct match found."}{" "}
        {list.cap !== undefined ? "Cart cap " + money(list.cap) + "." : ""}
      </p>
      {list.options.map((item, i) => (
        <div className="swapOption" key={i}>
          <div className="between">
            <strong>
              {i + 1}. {item.name}
            </strong>
            <b>{money(item.subtotal)}</b>
          </div>
          <small>
            {item.restaurant} &middot; {item.eta} min
          </small>
          <div>{item.reason}</div>
          <div>
            {list.quantity} &times; {money(item.price)}{" "}
            {i > 0 && (
              <b>
                {item.difference === 0
                  ? "Same price"
                  : money(Math.abs(item.difference)) +
                    (item.difference < 0 ? " less" : " more")}
              </b>
            )}
          </div>
          <div className="between">
            <span>
              Cart {money(item.total)}{" "}
              {item.total > 2000 ? " / two approvals" : ""}
            </span>
            {enabled && (
              <button
                className="secondary"
                aria-label={"Review option " + (i + 1) + " " + item.name}
                onClick={() => select(i + 1)}
              >
                {i === 0 ? "Add suggestion" : "Add for review"}
              </button>
            )}
          </div>
        </div>
      ))}
      {enabled && (
        <>
          <small>
            Adding a dish opens a preview. Checkout still needs your approval.
          </small>
          <button className="link" onClick={decline}>
            Keep my cart unchanged
          </button>
        </>
      )}
    </section>
  );
}
