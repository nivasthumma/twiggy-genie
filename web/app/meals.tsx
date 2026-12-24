import { useState } from "react";
import { Clock3, Star, Check } from "lucide-react";
import {
  money,
  diets,
  type Profile,
  type MealRequest,
  type Comparison,
} from "./api";

const exclusions = [
  "peanut",
  "tree_nut",
  "egg",
  "gluten",
  "dairy",
  "soy",
  "shellfish",
];
export function MealForm({
  profile,
  occupied,
  busy,
  submit,
}: {
  profile: Profile;
  occupied: boolean;
  busy: boolean;
  submit: (value: MealRequest) => void;
}) {
  const [count, size] = useState(2),
    [budget, limit] = useState(String(profile.budget));
  const [people, set] = useState(() =>
    Array.from({ length: 8 }, () => ({
      diet: profile.diet,
      allergens: [] as string[],
    })),
  );
  if (occupied)
    return (
      <p>
        Planning starts with an empty cart. Review your current items or start a
        new chat first.
      </p>
    );
  return (
    <form
      className="mealForm"
      onSubmit={(e) => {
        e.preventDefault();
        submit({ budget: Number(budget), people: people.slice(0, count) });
      }}
    >
      <p>
        One serving each from one restaurant in {profile.city}. Your{" "}
        {diets[profile.diet].toLowerCase()} profile and all listed allergies
        apply to every dish.
      </p>
      <div className="mealFields">
        <label>
          Diners
          <select value={count} onChange={(e) => size(Number(e.target.value))}>
            {people.map((_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </select>
        </label>
        <label>
          Total budget (INR)
          <input
            type="number"
            min="1"
            max="100000"
            required
            value={budget}
            onChange={(e) => limit(e.target.value)}
          />
        </label>
      </div>
      {people.slice(0, count).map((person, i) => {
        const update = (change: Partial<typeof person>) =>
          set(people.map((p, j) => (i === j ? { ...p, ...change } : p)));
        return (
          <fieldset key={i}>
            <legend>Diner {i + 1}</legend>
            <select
              aria-label={"Diet for diner " + (i + 1)}
              value={person.diet}
              onChange={(e) => update({ diet: e.target.value })}
            >
              {Object.entries(diets).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <details>
              <summary>
                Allergies{" "}
                {person.allergens.length
                  ? "(" + person.allergens.length + ")"
                  : ""}
              </summary>
              <div className="avoidList">
                {exclusions.map((a) => (
                  <label key={a}>
                    <input
                      type="checkbox"
                      checked={person.allergens.includes(a)}
                      onChange={(e) =>
                        update({
                          allergens: e.target.checked
                            ? [...person.allergens, a]
                            : person.allergens.filter((x) => x !== a),
                        })
                      }
                    />
                    {a.replace("_", " ")}
                  </label>
                ))}
              </div>
            </details>
          </fieldset>
        );
      })}
      <button type="submit" className="primary wide" disabled={busy}>
        Compare meals
      </button>
    </form>
  );
}
export function MealCards({
  data,
  enabled,
  review,
}: {
  data: Comparison;
  enabled: boolean;
  review: (index: number) => void;
}) {
  const [index, choose] = useState(0);
  const card = data.cards[index];
  return (
    <section className="mealCompare" aria-label="Compare meals">
      <div className="mealGrid">
        {data.cards.map((option, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={i === index}
            onClick={() => choose(i)}
          >
            <strong>
              {option.label} {i === index && <Check />}
            </strong>
            <span>{option.restaurant}</span>
            <b>{money(option.total)}</b>
            <small>
              <Clock3 />
              {option.eta} min <Star />
              {option.rating.toFixed(1)}
            </small>
          </button>
        ))}
      </div>
      <div className="mealDetail" aria-live="polite">
        <div className="between">
          <strong>{card.restaurant}</strong>
          <span>{money(data.cap - card.total)} left</span>
        </div>
        {card.items.map((item, i) => (
          <div className="portion" key={i}>
            <small>
              Diner {i + 1} / {diets[item.diet] ?? "Profile"}
            </small>
            <span>{item.name}</span>
            <b>{money(item.price)}</b>
          </div>
        ))}
        <div className="between">
          <strong>Total for {card.items.length}</strong>
          <strong>{money(card.total)}</strong>
        </div>
        <small>
          Costs reflect individual servings. Ratings are the average across
          portions. Recheck dietary needs if you edit this cart.
        </small>
        {enabled ? (
          <button
            type="button"
            className="primary wide"
            onClick={() => review(index)}
          >
            Review meal {index + 1}
          </button>
        ) : (
          <small>Past comparison</small>
        )}
      </div>
    </section>
  );
}
