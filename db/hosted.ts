import { readData, seed, verify } from "./data.ts";
import { postgres } from "../src/postgres.ts";
import { createApp } from "../src/app.ts";
const data = readData(process.argv[2] ?? ".local/source.zip");
const { db, close } = postgres();
try {
  await seed(db, data);
  await createApp(db);
  console.table([await verify(db)]);
} finally {
  await close();
}
