import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { PGlite } from "@electric-sql/pglite";
import { seed, readData } from "../db/data.ts";
import { createApp } from "./app.ts";
import { mealAt, normalizeRequest } from "./conversation.ts";
import { preflight } from "./guardrails.ts";

test("India dayparts and conservative Hinglish commands", () => {
  for (const [time, name] of [
    ["00:30", "breakfast"],
    ["05:30", "lunch"],
    ["10:30", "evening snack"],
    ["13:30", "dinner"],
    ["17:30", "late-night meal"],
  ])
    assert.equal(mealAt(new Date("2026-01-01T" + time + "Z")).name, name);
  assert.equal(normalizeRequest("haan mat karo"), "no");
  assert.notEqual(normalizeRequest("haan lekin ruko"), "yes");
  const limits = preflight(
    normalizeRequest("mujhe masala dosa 300 se kam bina moongfali ke"),
    0,
  ).limits;
  assert.equal(limits?.max_total, 299);
  for (const suffix of ["me", "mein"]) {
    const parsed = preflight(
      normalizeRequest(
        "Mujhe masala dosa 400 rupaye se kam 60 minute " + suffix + " chahiye",
      ),
      0,
    );
    assert.equal(parsed.limits?.max_eta, 60);
    assert.equal(parsed.limits?.max_total, 399);
  }
  assert(limits?.allergens?.includes("peanut"));
});

test("group ordering and private memory over authenticated HTTP", async (t) => {
  delete process.env.GENIE_LLM_URL;
  const db = new PGlite();
  await seed(db, readData(".local/source.zip"));
  const server = (await createApp(db)).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.close();
    await db.close();
  });
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port + "/api/";
  async function request(
    path: string,
    key = "",
    body?: object,
    status = 200,
    method = body ? "POST" : "GET",
  ) {
    const res = await fetch(base + path, {
      method,
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const value = res.status === 204 ? null : await res.json();
    assert.equal(
      res.status,
      status,
      path + JSON.stringify(value).slice(0, 200),
    );
    return value;
  }
  const profile = {
    diet: "veg",
    city: "Bengaluru",
    budget: 1500,
    allergens: [],
  };
  const host = (await request("eval/token", "", profile)).token;
  const guest = (await request("eval/token", "", profile)).token;
  const say = (message: string, key = host) =>
    request("chat", key, { message });
  await request("group", host, {}, 409);
  const initial = await say("mujhe do masala dosa order kar do");
  assert.equal(initial.kind, "preview", JSON.stringify(initial));
  assert.equal(initial.cart.items[0].quantity, 2);
  assert(
    initial.explanation.some((fact: string) => fact.includes("ranked options")),
  );
  const audit = JSON.stringify(initial.execution);
  for (const secret of [
    host,
    initial.cart.confirmation_id,
    "mujhe",
    "allergens",
  ])
    assert(!audit.includes(secret));
  await t.test(
    "cart reports a new allergen conflict and blocks approval",
    async () => {
      const owner = (await request("eval/token", "", profile)).token;
      await request("cart/items", owner, { dish_id: "D0003", quantity: 1 });
      await request(
        "profile",
        owner,
        { ...profile, allergens: ["gluten"] },
        200,
        "PUT",
      );
      const changed = await request("cart", owner);
      assert.equal(changed.checks.allergens, false);
      assert.equal(changed.checks.diet, true);
      const blocked = await say("review order", owner);
      assert.equal(blocked.kind, "rejected");
      assert(blocked.execution.some((e: any) => e.status === "Blocked"));
    },
  );
  assert.equal((await say("isko ek kar do")).cart.items[0].quantity, 1);
  const { key } = await request("group", host, {});
  await request("group/menu", "", { key }, 401);
  await request("group/menu", guest, { key, dish_id: "D9999" }, 409);
  const menu = await request("group/menu", guest, { key });
  assert(menu.items.length);
  assert(!("address" in menu));
  const dish_id = initial.cart.items[0].dish_id;

  await t.test(
    "favorites are private, idempotent and hidden when restrictions change",
    async () => {
      const owner = (await request("eval/token", "", profile)).token;
      await request("favorites/D0002", owner, {}, 409, "PUT");
      await request("favorites/D0003", owner, {}, 204, "PUT");
      await request("favorites/D0003", owner, {}, 204, "PUT");
      assert.deepEqual(await request("favorites", owner), ["D0003"]);
      assert.deepEqual(await request("favorites", guest), []);
      assert.equal((await request("dashboard", owner)).saved[0].id, "D0003");
      await request(
        "profile",
        owner,
        { ...profile, allergens: ["gluten"] },
        200,
        "PUT",
      );
      assert.equal((await request("dashboard", owner)).saved.length, 0);
      await request("favorites/D0003", owner, undefined, 204, "DELETE");
      assert.deepEqual(await request("favorites", owner), []);
    },
  );
  await t.test(
    "trending respects cancellations and reorder isolates users and previews current prices",
    async () => {
      const owner = (await request("eval/token", "", profile)).token;
      await request("cart/items", owner, { dish_id: "D0003", quantity: 2 });
      await say("review order", owner);
      const placed = await say("yes", owner);
      const reorder = placed.order.id;
      const repeat = (key: string) =>
        request("chat", key, { message: "Reorder for review", reorder });
      assert.equal((await repeat(guest)).kind, "clarify");
      assert.equal(
        (await request("dashboard", owner)).trending.find(
          (d: any) => d.id === "D0003",
        ).recent,
        1,
      );
      await request(
        "profile",
        owner,
        { ...profile, allergens: ["gluten"] },
        200,
        "PUT",
      );
      assert.equal((await repeat(owner)).kind, "clarify");
      assert.equal((await request("cart", owner)).total, 0);
      await request("profile", owner, profile, 200, "PUT");
      await db.query("UPDATE dishes SET price=price+1 WHERE id='D0003'");
      try {
        await db.query(
          "UPDATE orders SET created_at=now()-interval '8 days' WHERE id=$1",
          [reorder],
        );
        const past = await request("spending?days=7", owner);
        assert.equal(past.previous, placed.order.total);
        assert.equal(past.count, 0);
        assert.equal((await request("spending?days=30", owner)).count, 1);
        await db.query("UPDATE orders SET created_at=now() WHERE id=$1", [
          reorder,
        ]);
        const spend = await request("spending?days=7", owner);
        assert.equal(spend.total, placed.order.total);
        assert.equal(spend.categories[0].amount, spend.total);
        assert.equal((await request("spending", guest)).total, 0);
        const check = await repeat(owner);
        assert.deepEqual(
          check.execution.map((e: any) => e.name),
          check.trace,
        );
        assert(
          check.execution.every(
            (e: any) => e.ms >= 0 && !JSON.stringify(e).includes(reorder),
          ),
        );
        assert(Object.values(check.cart.checks).every(Boolean));
        assert.equal(check.kind, "preview", JSON.stringify(check));
        assert.equal(check.cart.total, placed.order.total + 2);
        assert.equal(check.cart.items[0].quantity, 2);
        assert.equal((await repeat(owner)).kind, "clarify");
        assert.equal((await request("orders", owner)).length, 1);
      } finally {
        await db.query("UPDATE dishes SET price=price-1 WHERE id='D0003'");
      }
      await request("orders/" + reorder + "/cancel", owner, {});
      assert.equal((await request("spending", owner)).total, 0);
      assert(
        !(await request("dashboard", owner)).trending.some(
          (d: any) => d.id === "D0003",
        ),
      );
    },
  );
  await t.test(
    "concurrent group additions, accounting, conflicts, cap and revocation",
    async () => {
      const account = async (allergens: string[] = []) =>
        (await request("eval/token", "", { ...profile, allergens })).token;
      const owner = await account(),
        a = await account(),
        b = await account(),
        restricted = await account(["gluten"]);
      await request("cart/items", owner, { dish_id: "D0003", quantity: 1 });
      const share = await request("group", owner, { cap: 1029 });
      const read = (t: string) => request("group/menu", t, share);
      const add = (t: string, status = 200) =>
        request("group/menu", t, { ...share, dish_id: "D0003" }, status);
      assert((await read(restricted)).conflicts.includes("Rava Upma"));
      await add(restricted, 409);
      await Promise.all([add(a), add(b)]);
      const summary = await read(a);
      assert.equal(summary.host, false);
      assert.equal(summary.hard, true);
      assert.equal(summary.total, 1029);
      assert.equal(summary.budget, 1029);
      assert.deepEqual(
        summary.people.map((p: any) => p.amount),
        [343, 343, 343],
      );
      assert.equal(summary.people.filter((p: any) => p.mine).length, 1);
      assert(!JSON.stringify(summary).includes(owner));
      await add(a, 409);
      await request("cart/items/D0003", owner, { quantity: 1 }, 200, "PUT");
      assert.equal(
        (await read(owner)).people.reduce(
          (n: number, p: any) => n + p.amount,
          0,
        ),
        343,
      );
      const next = await request("group", owner, {});
      await request("group/menu", a, share, 404);
      assert.equal((await request("group/menu", owner, next)).people.length, 1);
      await request("group", owner, undefined, 204, "DELETE");
      await request("group/menu", b, next, 404);
    },
  );
  await t.test("group edits respect the host's explicit cap", async () => {
    const owner = (await request("eval/token", "", profile)).token;
    const cap = initial.cart.items[0].unit_price;
    assert(cap > 0);
    await request("cart/items", owner, {
      dish_id,
      quantity: 1,
      limits: { max_total: cap },
    });
    const invitation = await request("group", owner, {});
    await request("group/menu", guest, { ...invitation, dish_id }, 409);
    assert.equal((await request("cart", owner)).total, cap);
  });
  await t.test(
    "a guest edit between approvals requires two fresh approvals",
    async () => {
      const owner = (await request("eval/token", "", profile)).token;
      const preview = await say("Order 10 masala dosa", owner);
      assert(preview.cart.total > 2000);
      const invitation = await request("group", owner, {});
      assert.equal((await say("yes", owner)).kind, "reconfirm");
      await request("group/menu", guest, {
        ...invitation,
        dish_id: preview.cart.items[0].dish_id,
      });
      assert.equal((await say("yes", owner)).kind, "rejected");
      assert.equal((await say("review order", owner)).kind, "preview");
      assert.equal((await say("yes", owner)).kind, "reconfirm");
      assert.deepEqual(await request("orders", owner), []);
      assert.equal((await say("yes", owner)).kind, "placed");
      assert.equal((await request("orders", owner)).length, 1);
    },
  );
  await t.test(
    "profile changes invalidate both the group link and preview",
    async () => {
      const owner = (await request("eval/token", "", profile)).token;
      await request("cart/items", owner, { dish_id, quantity: 1 });
      const invitation = await request("group", owner, {});
      const preview = await request("orders/preview", owner, {});
      await request("profile", owner, { ...profile, budget: 800 }, 200, "PUT");
      await request("group/menu", guest, invitation, 404);
      await request(
        "orders",
        owner,
        { confirmation_id: preview.confirmation_id, confirmed: true },
        409,
      );
      assert.deepEqual(await request("orders", owner), []);
    },
  );
  const restricted = (
    await request("eval/token", "", {
      ...profile,
      allergens: ["unrecognized allergen"],
    })
  ).token;
  assert.equal(
    (await request("group/menu", restricted, { key })).items.length,
    0,
  );
  await request("group/menu", restricted, { key, dish_id }, 409);
  const preview = await request("orders/preview", host, {});
  await request(
    "orders",
    guest,
    { confirmation_id: preview.confirmation_id, confirmed: true },
    409,
  );
  await request("group/menu", guest, { key, dish_id });
  assert.equal((await request("cart", guest)).total, 0);
  assert.equal((await say("haan")).kind, "rejected");
  assert.equal((await say("review order")).cart.items[0].quantity, 2);
  assert.equal((await say("haan ji")).kind, "placed");
  await request("group/menu", guest, { key }, 404);
  assert.equal((await say("my usual", guest)).kind, "clarify");
  const memory = await say("mera usual");
  assert.equal(memory.suggestion.id, dish_id);
  assert.equal((await request("cart", host)).total, 0);
  assert.equal((await say("mera order kahan hai")).kind, "tracking");
  assert.equal((await say("cancel order")).kind, "cancelled");
  assert.equal((await say("my usual")).kind, "clarify");
  const now = await say("abhi kya khau");
  assert.equal(now.kind, "alternative");
  assert.match(now.message, /India time/);
  await say("choose alternative");
  const old = await request("group", host, {});
  await request("group", host, undefined, 204, "DELETE");
  await request("group/menu", guest, old, 404);
  const expired = await request("group", host, {});
  await db.query("UPDATE carts SET invite_until=now()-interval '1 minute'");
  await request("group/menu", guest, expired, 404);
});
