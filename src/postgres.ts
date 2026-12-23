import { Pool, type PoolClient } from "pg";
import type { Store, Tx } from "./store.ts";

function connection(client: Pool | PoolClient): Tx {
  return {
    async query<T>(sql: string, params?: any[]) {
      const result = await client.query(sql, params);
      return { rows: result.rows as T[] };
    },
    exec: (sql) => client.query(sql),
  };
}
export function postgres() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL.replace(
      /([?&])sslmode=require(?=&|$)/,
      "$1sslmode=verify-full",
    ),
    max: 3,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 10000,
  });
  pool.on("error", (err) =>
    console.error("Idle PostgreSQL connection failed", err.name),
  );
  // Neon uses transaction pooling. Local settings must be applied per transaction.
  const production = process.env.TWIGGY_SCHEMA === "twiggy_live";
  const db: Store = {
    ...connection(pool),
    ...(production
      ? {
          query: <T>(sql: string, params?: any[]) =>
            db.transaction((tx) => tx.query<T>(sql, params)),
        }
      : {}),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        if (production)
          await client.query("SET LOCAL search_path TO twiggy_live");
        const result = await work(connection(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
  };
  return { db, close: () => pool.end() };
}
