import { openLocal, verify } from './data.ts'
const db = openLocal()
try {
  console.table([await verify(db)])
} finally {
  await db.close()
}
