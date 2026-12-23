import { createApp } from "../src/app.ts";
import { postgres } from "../src/postgres.ts";
import type { Request, Response } from "express";

// Reuse the pool across requests on the same warm instance.
let pool: ReturnType<typeof postgres> | undefined;
export async function shutdown() {
  await pool?.close();
  pool = undefined;
  app = undefined;
}
let app: ReturnType<typeof createApp> | undefined;
export default async function handler(req: Request, res: Response) {
  pool ??= postgres();
  app ??= createApp(pool.db, false);
  return (await app)(req, res);
}
