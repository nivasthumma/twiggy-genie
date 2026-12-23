import { PGlite } from '@electric-sql/pglite'
import { unzipSync, strFromU8 } from 'fflate'
import { readFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

export function openLocal() {
  mkdirSync('.local', { recursive: true })
  return new PGlite('.local/postgres')
}

const tables = ['restaurants','dishes','eval_intents'] as const
export function readData(path: string) {
  const zip = unzipSync(readFileSync(path), {filter: f => f.name.endsWith('.json')})
  function parse(name: string, count: number) {
    const bytes = zip['twiggy_genie_v1/' + name + '.json']
    assert(bytes, 'Missing ' + name)
    const rows = JSON.parse(strFromU8(bytes))
    assert(Array.isArray(rows) && rows.length === count, 'Unexpected count for ' + name)
    return rows.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  }
  return { restaurants: parse('restaurants',120), dishes: parse('dishes',3000),
    eval_intents: parse('intents',40) }
}

import type {Store,Query} from '../src/store.ts'
export async function seed(db: Store, data: ReturnType<typeof readData>) {
  await db.transaction(async tx => {
    await tx.exec('CREATE TABLE IF NOT EXISTS migrations (version int PRIMARY KEY)')
    const applied = await tx.query('SELECT version FROM migrations WHERE version=1')
    if (!applied.rows.length) {
      await tx.exec(readFileSync(new URL('./001.sql', import.meta.url),'utf8'))
      await tx.exec('INSERT INTO migrations VALUES (1)')
    }
    // Only fixed identifiers enter SQL. All source data travels as parameters.
    for (const table of tables) {
      await tx.query(`INSERT INTO ${table}
        SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)
        ON CONFLICT (id) DO NOTHING`, [JSON.stringify(data[table])])
      // Fail on changed or duplicate records instead of silently losing edits.
      const result = await tx.query<{row:unknown}>(`SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY id`)
      assert.equal(result.rows.length, data[table].length)
      result.rows.forEach(({row},i) => assert.deepEqual(row,data[table][i]))
    }
    await verify(tx)
  })
}

export async function verify(db: Query) {
  const result = await db.query(`SELECT
    (SELECT count(*)::int FROM restaurants) restaurants,
    (SELECT count(*)::int FROM restaurants WHERE NOT is_open) closed,
    (SELECT count(distinct city)::int FROM restaurants) cities,
    (SELECT count(*)::int FROM dishes) dishes,
    (SELECT count(*)::int FROM eval_intents) intents,
    (SELECT count(*)::int FROM (SELECT restaurant_id FROM dishes
      GROUP BY restaurant_id HAVING count(*)=25) m) complete_menus`)
  assert.deepEqual(result.rows[0], {restaurants:120, closed:9, cities:6,
    dishes:3000, intents:40, complete_menus:120})
  return result.rows[0]
}

