import assert from "node:assert/strict";
import { postgres } from "../src/postgres.ts";
import { service } from "../src/commerce.ts";
import type { Store } from "../src/store.ts";
import { verify } from "./data.ts";

// Use a dedicated temporary identity and always roll back the enclosing
// transaction. Savepoints keep the service's normal rollback behavior.
const { db, close } = postgres();
const rollback = new Error("rollback successful smoke test");
let profile = "";
try {
  await verify(db);
  try {
    await db.transaction(async (tx) => {
      const {
        rows: [row],
      } = await tx.query<{ id: string }>(
        "INSERT INTO profiles(city,diet,allergens,budget) VALUES ('Bengaluru','veg',ARRAY['peanut'],500) RETURNING id",
      );
      profile = row.id;
      await tx.query("INSERT INTO carts(user_id) VALUES($1)", [profile]);
      const isolated: Store = {
        query: tx.query.bind(tx),
        async transaction(work) {
          await tx.exec("SAVEPOINT smoke");
          try {
            const result = await work(tx);
            await tx.exec("RELEASE SAVEPOINT smoke");
            return result;
          } catch (error) {
            await tx.exec("ROLLBACK TO SAVEPOINT smoke");
            throw error;
          }
        },
      };
      const shop = service(isolated, profile);
      await assert.rejects(
        shop.edit("post", { dish_id: "D0002" }),
        /incompatible/,
      );
      await shop.edit("post", { dish_id: "D0001", quantity: 6 });
      const { confirmation_id } = await shop.preview();
      const input = { confirmation_id, confirmed: true, approve_budget: true };
      const second = { ...input, confirm_high_value: true };
      await assert.rejects(shop.place(second), /separately/);
      await assert.rejects(shop.place(input), /First approval saved/);
      const order = await shop.place(second);
      assert.equal((await shop.order(order.id)).status, "PLACED");
      assert.equal((await shop.order(order.id, true)).status, "CANCELLED");
      assert.equal((await shop.view()).total, 0);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  assert.equal(
    (await db.query("SELECT id FROM profiles WHERE id=$1", [profile])).rows
      .length,
    0,
  );
  console.log(
    "Hosted catalogue, diet check, two-stage checkout and cancellation passed. Rollback verified.",
  );
} finally {
  await close();
}
