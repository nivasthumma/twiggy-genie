import { useState } from "react";
import { diets, money, type Profile } from "./api";

export function OrderBuilder({
  profile,
  existing,
  useDraft,
}: {
  profile: Profile;
  existing: string;
  useDraft: (message: string) => void;
}) {
  const [hinglish, change] = useState(false),
    [dish, choose] = useState("masala dosa"),
    [amount, limit] = useState(String(profile.budget)),
    [minutes, deadline] = useState(""),
    [priority, prefer] = useState(""),
    [replace, allow] = useState(false);
  const cap = Number(amount);
  const valid = Number.isInteger(cap) && cap > 0 && cap <= 100000;
  const subject = priority + dish;
  const message = hinglish
    ? "Mujhe " +
      subject +
      " " +
      amount +
      " rupaye se kam" +
      (minutes ? " " + minutes + " minute mein" : "") +
      " chahiye"
    : (priority ? "Find the " : "Order a ") +
      subject +
      " under " +
      amount +
      " INR" +
      (minutes ? " within " + minutes + " minutes" : "");
  return (
    <form
      className="mealForm builder"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && (!existing.trim() || replace)) useDraft(message);
      }}
    >
      <div className="languages">
        {["English", "Hinglish"].map((name, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={hinglish === Boolean(i)}
            onClick={() => change(Boolean(i))}
          >
            {name}
          </button>
        ))}
      </div>
      <small>
        {profile.city} / {diets[profile.diet]} /{" "}
        {profile.allergens.length
          ? "Avoid " + profile.allergens.join(", ")
          : "No saved allergens"}
      </small>
      <label>
        Dish
        <select value={dish} onChange={(e) => choose(e.target.value)}>
          {[
            "masala dosa",
            "idli",
            "paneer biryani",
            "veg thali",
            "chicken biryani",
            "chilli paneer",
            "veg hakka noodles",
          ]
            .filter((d) => !d.includes("chicken") || profile.diet === "nonveg")
            .map((d) => (
              <option key={d}>{d}</option>
            ))}
        </select>
      </label>
      <label>
        Priority
        <select value={priority} onChange={(e) => prefer(e.target.value)}>
          <option value="">Best match</option>
          <option value="cheapest ">Lowest price</option>
          <option value="fastest ">Fastest delivery</option>
        </select>
      </label>
      <label>
        Cart total under (INR)
        <input
          type="number"
          min="1"
          max="100000"
          required
          value={amount}
          onChange={(e) => limit(e.target.value)}
        />
      </label>
      <label>
        Delivery within
        <select value={minutes} onChange={(e) => deadline(e.target.value)}>
          <option value="">No new deadline</option>
          {[20, 30, 45, 60].map((n) => (
            <option key={n} value={n}>
              {n} minutes
            </option>
          ))}
        </select>
      </label>
      <div className="audit" aria-live="polite">
        {valid ? (
          <>
            <strong>{message}</strong>
            <div>
              Up to {money(cap - 1)} for the entire cart. Existing restrictions
              still apply.
            </div>
          </>
        ) : (
          "Enter a whole amount from 1 to 100,000."
        )}
      </div>
      <small>
        Genie checks the menu after you send. You review the order before
        checkout.
      </small>
      {existing.trim() && (
        <label>
          <input
            type="checkbox"
            checked={replace}
            onChange={(e) => allow(e.target.checked)}
          />{" "}
          Replace my unsent message
        </label>
      )}
      <button
        className="primary"
        disabled={!valid || Boolean(existing.trim() && !replace)}
      >
        Use draft
      </button>
    </form>
  );
}
