import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../src/app.ts";
import { seed, readData } from "../db/data.ts";
delete process.env.GENIE_LLM_URL;
const db = new PGlite();
await seed(db, readData(".local/source.zip"));
(await createApp(db)).listen(
  Number(process.env.TWIGGY_TEST_PORT || 3001),
  "127.0.0.1",
);
