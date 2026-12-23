import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { readData, seed } from "../db/data.ts";
import { postgres } from "./postgres.ts";
import { createApp } from "./app.ts";
import handler, { shutdown } from "../api/index.ts";

test("hosted adapter and function entry point over local PostgreSQL protocol", async () => {
  const engine = new PGlite();
  const socket = new PGLiteSocketServer({
    db: engine,
    port: 0,
    host: "127.0.0.1",
  });
  await socket.start();
  const old = process.env.DATABASE_URL;
  process.env.DATABASE_URL =
    "postgresql://postgres@" + socket.getServerConn() + "/postgres";
  const { db, close } = postgres();
  const server = createServer((req, res) => handler(req as any, res as any));
  try {
    try {
      await seed(db, readData(".local/source.zip"));
      await createApp(db);
    } finally {
      await close();
    }

    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address !== "string");
    const base = "http://127.0.0.1:" + address.port + "/api/";
    let token = "";
    async function post(path: string, body: object) {
      const r = await fetch(base + path, {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
      assert(r.ok, path + " " + r.status);
      return r.json();
    }
    token = (
      await post("eval/token", {
        city: "Bengaluru",
        diet: "veg",
        budget: 500,
        allergens: [],
      })
    ).token;
    await post("cart/items", { dish_id: "D0001" });
    const preview = await post("orders/preview", {});
    assert.equal(preview.estimated_location, true);
    const order = await post("orders", {
      confirmation_id: preview.confirmation_id,
      confirmed: true,
    });
    assert.equal(order.total, 343);
  } finally {
    server.close();
    await shutdown();

    await socket.stop();
    await engine.close();
    if (old === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
  }
});
