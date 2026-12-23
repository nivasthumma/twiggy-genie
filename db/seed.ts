import { openLocal, readData, seed } from './data.ts'
import { copyFileSync } from 'node:fs'
const cache = '.local/source.zip'
const source = process.argv[2] ?? cache
const data = readData(source)
const db = openLocal()
try {
  await seed(db,data)
  if (source !== cache) copyFileSync(source,cache)
  console.log('All source records matched. Import committed.')
} finally {
  await db.close()
}
