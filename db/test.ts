import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readData, seed, verify } from './data.ts'

test('v1 import is atomic and repeatable', async t => {
  const data = readData('.local/source.zip')
  const db = new PGlite()
  t.after(() => db.close())
  const bad = structuredClone(data)
  bad.dishes[0].restaurant_id = 'R999'
  await assert.rejects(seed(db,bad), {code:'23503'})
  assert.deepEqual((await db.query("SELECT to_regclass('restaurants') AS name")).rows,[{name:null}])
  await seed(db,data)
  await seed(db,data)
  await verify(db)
  await assert.rejects(db.exec("UPDATE dishes SET price=-1 WHERE id='D0001'"), {code:'23514'})
})
