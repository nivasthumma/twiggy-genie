import { once } from "node:events";
import { PGlite } from "@electric-sql/pglite";
import { seed, readData } from "../db/data.ts";
import { createApp } from "./app.ts";

export async function testTarget() {
  const target = process.env.TWIGGY_LIVE_URL;
  if (target) {
    const url = new URL(target);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    )
      throw Error("Expected a public HTTPS origin");
    return { base: url.origin, live: true, close: async () => {} };
  }
  const db = new PGlite();
  await seed(db, readData(".local/source.zip"));
  const server = (await createApp(db)).listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("No port");
  return {
    base: "http://127.0.0.1:" + addr.port,
    live: false,
    close: async () => {
      server.close();
      await db.close();
    },
  };
}
