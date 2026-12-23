import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { PGlite } from "@electric-sql/pglite";
import { readData, seed } from "../db/data.ts";
import { createApp } from "./app.ts";
import { eta } from "./commerce.ts";

test("commerce HTTP", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await seed(db, readData(".local/source.zip"));
  const server = (await createApp(db)).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert(address && typeof address !== "string");
  const profile = {
    city: "Bengaluru",
    diet: "veg",
    allergens: ["tree nut"],
    budget: 500,
    lat: 13.04221,
    lng: 77.61355,
  };
  const port = address.port;
  function client(token = "") {
    return async (
      path: string,
      body?: unknown,
      status = 200,
      method = body === undefined ? "GET" : "POST",
    ) => {
      const response = await fetch(
        "http://127.0.0.1:" + port + "/api/" + path,
        {
          method,
          headers: {
            authorization: "Bearer " + token,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        },
      );
      const data = await response.json();
      assert.equal(
        response.status,
        status,
        path + " " + JSON.stringify(data).slice(0, 150),
      );
      return data;
    };
  }
  const user = async (p: object = profile) =>
    client((await client()("eval/token", p)).token);
  const a = await user(),
    b = await user();
  const item = { dish_id: "D0001" };
  const preview = () => a("orders/preview", {});
  const approve = async () => ({
    confirmation_id: (await preview()).confirmation_id,
    confirmed: true,
  });
  await t.test(
    "search applies all constraints to the same dish and omits descriptions",
    async () => {
      await client()("cart", undefined, 401);
      const q =
        "?q=mysore&veg=true&min_rating=4.7&max_eta=10&max_price=343&cuisine=South%20Indian&min_spice=4";
      const result = await a("restaurants" + q);
      assert(result.some((r: any) => r.id === "R001"));
      const menu = await a("restaurants/R001/menu" + q);
      assert.equal(menu.items[0].id, item.dish_id);
      assert.equal(menu.items[0].eta, 10);
      assert(!("description" in menu.items[0]));
      for (const [from, to] of [
        ["343", "342"],
        ["10", "9"],
        ["4.7", "4.8"],
        ["South", "North"],
        ["spice=4", "spice=5"],
      ]) {
        assert.equal(
          (await a("restaurants/R001/menu" + q.replace(from, to))).items.length,
          0,
        );
      }
      assert.equal(
        eta({ lat: 0, lng: 0 }, { lat: 0, lng: 1, prep_minutes: 10 }),
        277,
      );
      await a("restaurants?max_eta=-1", undefined, 400);
    },
  );
  await t.test(
    "closed, allergy, diet, wrong city, missing dish and invalid quantity roll back",
    async () => {
      for (const dish_id of ["D0301", "D0002", "D0003", "D0026"])
        await a("cart/items", { dish_id }, 409);
      await a("cart/items", { dish_id: "D9999" }, 404);
      await a("cart/items", { ...item, quantity: 0 }, 400);
      await a("orders/preview", {}, 409);
      for (const diet of ["jain", "eggetarian"]) {
        const call = await user({ ...profile, diet });
        await call(
          "cart/items",
          { dish_id: diet === "jain" ? "D0001" : "D0002" },
          409,
        );
      }
    },
  );
  await t.test(
    "cart increments, sets, removes and isolates users",
    async () => {
      assert.equal((await a("cart/items", item)).total, 343);
      assert.equal((await a("cart/items", item)).total, 686);
      assert.equal((await b("cart")).total, 0);
      await a("cart/items/D0001", { quantity: 1 }, 200, "PUT");
      await a("cart/items", { dish_id: "D0005" });
      assert.equal(
        (await a("cart/items/D0005", undefined, 200, "DELETE")).total,
        343,
      );
      await b("cart/items", item);
    },
  );
  await t.test(
    "missing, foreign, stale, expired and changed snapshots fail",
    async () => {
      await a("orders", {}, 400);
      const original = await approve();
      await b("orders", original, 409);
      await a("cart/items/D0001", { quantity: 2 }, 200, "PUT");
      await a("orders", original, 409);
      const stale = await approve();
      await a("profile", profile, 200, "PUT");
      await a("orders", stale, 409);
      const expired = await approve();
      await db.query("UPDATE confirmations SET expires_at=now() WHERE id=$1", [
        expired.confirmation_id,
      ]);
      await a("orders", expired, 409);
      const changed = await approve();
      await db.exec("UPDATE dishes SET price=344 WHERE id='D0001'");
      await a("orders", changed, 409);
      await db.exec(
        "UPDATE dishes SET price=343 WHERE id='D0001'; UPDATE restaurants SET is_open=false WHERE id='R001'",
      );
      await a("orders/preview", {}, 409);
      await a("orders", changed, 409);
      await db.exec("UPDATE restaurants SET is_open=true WHERE id='R001'");
    },
  );
  await t.test(
    "budget and high value checks, order isolation, cancellation and replay",
    async () => {
      await a("cart/items/D0001", { quantity: 6 }, 200, "PUT");
      const input = await approve();
      await a("orders", input, 409);
      const approved = { ...input, approve_budget: true };
      await a("orders", approved, 409);
      const final = { ...approved, confirm_high_value: true };
      const order = await a("orders", final, 201);
      assert.equal(order.total, 2058);
      assert.equal((await a("cart")).total, 0);
      await a("orders", final, 409);
      const path = "orders/" + order.id;
      await b(path, undefined, 404);
      await b(path + "/cancel", {}, 404);
      assert.equal((await a(path)).items[0].unit_price, 343);
      assert.equal((await a(path + "/cancel", {})).status, "CANCELLED");
      assert.equal((await a(path)).status, "CANCELLED");
    },
  );
  await t.test("concurrent placement and elapsed-time lifecycle", async () => {
    await a("cart/items", item);
    const input = await approve();
    const results = await Promise.allSettled([
      a("orders", input, 201),
      a("orders", input, 201),
    ]);
    const ok = results.filter((x) => x.status === "fulfilled");
    assert.equal(ok.length, 1);
    assert.equal((await db.query("SELECT id FROM orders")).rows.length, 2);
    const id = ok[0].value.id;
    const path = "orders/" + id;
    for (const [i, status] of [
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ].entries()) {
      await db.query(
        "UPDATE orders SET created_at=now()-$1::int*interval '30 seconds' WHERE id=$2",
        [i, id],
      );
      assert.equal((await a(path)).status, status);
      if (i >= 2) await a(path + "/cancel", {}, 409);
    }
  });
});
