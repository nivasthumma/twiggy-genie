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
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

test("hosted adapter and function entry point over local PostgreSQL protocol", async () => {
  const engine = new PGlite();
  const socket = new PGLiteSocketServer({
    db: engine,
    port: 0,
    maxConnections: 3,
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
    const url = new URL("/mcp", base);
    assert.equal((await fetch(url, { method: "POST" })).status, 401);
    const headers = { Authorization: "Bearer " + token };
    assert.equal((await fetch(url, { headers })).status, 405);
    assert.equal(
      (
        await fetch(url, {
          method: "POST",
          headers: { ...headers, origin: "https://untrusted.invalid" },
        })
      ).status,
      403,
    );
    const client = new Client({ name: "twiggy-test", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(url, { requestInit: { headers } }),
    );
    try {
      const call = (name: string, args: Record<string, unknown> = {}) =>
        client
          .callTool({ name, arguments: args })
          .then((result) => CallToolResultSchema.parse(result));
      assert.equal((await client.listTools()).tools.length, 8);
      assert.equal(
        (await call("place_order", { confirmed: true })).isError,
        true,
      );
      assert.equal(
        (await call("add_to_cart", { dish_id: "D0002" })).isError,
        true,
      );
      assert.equal((await call("view_cart")).structuredContent?.total, 0);
      const item = { dish_id: "D0001" };
      const alternatives = await call("get_menu", {
        restaurant_id: "R001",
        q: "chicken",
        limits: { max_total: 350 },
      });
      assert(Array.isArray(alternatives.structuredContent?.alternatives));
      assert.equal(
        (await call("add_to_cart", { ...item, limits: { max_total: 300 } }))
          .isError,
        true,
      );
      await call("add_to_cart", item);
      const first = await call("preview_order");
      assert(first.structuredContent?.confirmation_id);
      const confirm = {
        confirmation_id: first.structuredContent.confirmation_id,
        confirmed: true,
      };
      assert.equal(
        (await call("add_to_cart", { ...item, action: "set", quantity: 6 }))
          .structuredContent?.total,
        2058,
      );
      assert.equal((await call("place_order", confirm)).isError, true);
      const second = await call("preview_order");
      const high = {
        ...confirm,
        confirmation_id: second.structuredContent?.confirmation_id,
        approve_budget: true,
      };
      assert.equal(
        (await call("place_order", { ...high, confirm_high_value: true }))
          .isError,
        true,
      );
      assert.equal((await call("place_order", high)).isError, true);
      assert.equal(
        (await call("add_to_cart", { ...item, action: "remove" }))
          .structuredContent?.total,
        0,
      );
      const principal = token;
      token = (
        await post("eval/token", {
          city: "Bengaluru",
          diet: "veg",
          budget: 500,
          allergens: ["gluten"],
        })
      ).token;
      await post("cart/items", item);
      const foreign = await post("orders/preview", {});
      assert.equal((await call("view_cart")).structuredContent?.total, 0);
      await call("add_to_cart", item);
      assert.equal(
        (
          await call("place_order", {
            ...confirm,
            confirmation_id: foreign.confirmation_id,
          })
        ).isError,
        true,
      );
      token = principal;
      assert.equal(
        (await fetch(base + "auth/logout", { method: "POST", headers })).status,
        204,
      );
      assert.equal((await fetch(url, { method: "POST", headers })).status, 401);
    } finally {
      await client.close();
    }
  } finally {
    server.close();
    await shutdown();

    await socket.stop();
    await engine.close();
    if (old === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
  }
});
