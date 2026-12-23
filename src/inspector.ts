import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { once } from "node:events";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { seed, readData } from "../db/data.ts";
import { createApp } from "./app.ts";

const db = new PGlite();
await seed(db, readData(".local/source.zip"));
const server = (await createApp(db)).listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const base = "http://127.0.0.1:" + addr.port;
  const response = await fetch(base + "/api/eval/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      city: "Bengaluru",
      diet: "veg",
      allergens: ["peanut"],
      budget: 500,
    }),
  });
  const { token } = await response.json();
  assert(token);
  const inspect = async (name?: string, args: object = {}) => {
    const cli = [
      "node_modules/@modelcontextprotocol/inspector/clients/cli/build/index.js",
      base + "/mcp",
      "--transport",
      "http",
      "--header",
      "Authorization: Bearer " + token,
      "--format",
      "json",
      "--method",
      name ? "tools/call" : "tools/list",
    ];
    if (name)
      cli.push("--tool-name", name, "--tool-args-json", JSON.stringify(args));
    const raw = await promisify(execFile)(
      process.env.INSPECTOR_NODE ?? process.execPath,
      cli,
      { timeout: 120000 },
    ).catch((e) => {
      throw Error(
        String(e.code+" "+e.signal+" "+e.stdout + " " + e.stderr)
          .replaceAll(token, "[redacted]")
          .slice(-450),
      );
    });
    const result = JSON.parse(raw.stdout);
    const data = result.result ?? result;
    console.log(name ?? "tools/list", Object.keys(data));
    assert(!data.isError, JSON.stringify(data.content));
    return name ? data.structuredContent : data.tools;
  };
  const tools = await inspect();
  assert.equal(tools.length, 8);
  for (const tool of tools) assert(tool.inputSchema && tool.outputSchema);
  const found = await inspect("search_restaurants", { q: "mysore", veg: true });
  assert(found.restaurants.some((r: { id: string }) => r.id === "R001"));
  const menu = await inspect("get_menu", { restaurant_id: "R001" });
  assert(menu.items.some((d: { id: string }) => d.id === "D0001"));
  assert.equal(
    (await inspect("add_to_cart", { dish_id: "D0001", quantity: 1 })).total,
    343,
  );
  assert.equal((await inspect("view_cart")).total, 343);
  const preview = await inspect("preview_order");
  assert(preview.confirmation_id);
  const order = await inspect("place_order", {
    confirmation_id: preview.confirmation_id,
    confirmed: true,
  });
  assert.equal(order.total, 343);
  assert.equal(
    (await inspect("track_order", { order_id: order.id })).id,
    order.id,
  );
  assert.equal(
    (await inspect("cancel_order", { order_id: order.id })).status,
    "CANCELLED",
  );
  console.log("Inspector passed discovery and all eight tool calls");
} finally {
  server.close();
  await db.close();
}
