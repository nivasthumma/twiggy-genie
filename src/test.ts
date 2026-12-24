import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { PGlite } from '@electric-sql/pglite'
import { readData, seed } from '../db/data.ts'
import { createApp } from './app.ts'
import { digest, fresh } from './auth.ts'

test('authentication HTTP integration',async t => {
  const db = new PGlite()
  t.after(() => db.close())
  await seed(db,readData('.local/source.zip'))
  const app = await createApp(db)
  const server = app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(() => {server.close()})
  const address = server.address()
  assert(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:'+address.port+'/api/'
  async function call(path:string, status:number, body?:unknown, token?:string) {
    const r = await fetch(base+path,{
      method: body===undefined ? 'GET' : path==='profile' ? 'PUT' : 'POST',
      headers:{'content-type':'application/json',authorization:'Bearer '+(token ?? '')},
      body:JSON.stringify(body)
    })
    assert.equal(r.headers.get('cache-control'),'no-store')
    assert.equal(r.headers.get('x-content-type-options'),'nosniff')
    assert.equal(r.headers.get('referrer-policy'),'no-referrer')
    assert.equal(r.status,status,path)
    if (status===200) return r.json()
  }
  const profile = {city:'Pune',diet:'eggetarian',allergens:['Peanut','peanut'],budget:500}
  const login = {email:'demo@example.org',password:fresh()}
  const input = {...login,profile}
  const {token} = await call('auth/signup',200,input)
  await t.test('duplicate signup rolls back, wrong password fails',async () => {
    await call('auth/signup',409,input)
    assert.equal((await db.query('SELECT id FROM profiles')).rows.length,1)
    await call('auth/login',401,{...login,password:fresh()})
    const session = await call('auth/login',200,login)
    assert.notEqual(session.token,token)
    assert.deepEqual(await call('profile',200,undefined,session.token),await call('profile',200,undefined,token))
  })
  await t.test('fresh evaluator identities, strict ownership and cart version',async () => {
    const a = await call('eval/token',200,profile)
    const b = await call('eval/token',200,profile)
    assert.deepEqual(Object.keys(a),['token'])
    const first = await call('profile',200,undefined,a.token)
    const second = await call('profile',200,undefined,b.token)
    assert.notEqual(first.id,second.id)
    assert.deepEqual(first.allergens,['peanut'])
    await call('profile',400,{...profile,id:second.id},a.token)
    const edit = {...profile,address:'Test street',lat:18.52,lng:73.85,budget:100}
    assert.equal((await call('profile',200,edit,a.token)).budget,100)
    assert.deepEqual(await call('profile',200,undefined,b.token),second)
    assert.deepEqual((await db.query('SELECT version::int FROM carts WHERE user_id=$1',[first.id])).rows,[{version:1}])
  })
  await t.test('invalid profiles, missing, revoked and expired tokens fail',async () => {
    await call('eval/token',400,{...profile,diet:'unknown'})
    await call('profile',400,{...profile,lat:50},token)
    await call('profile',401)
    await call('auth/logout',204,{},token)
    await call('profile',401,undefined,token)
    const other = await call('eval/token',200,profile)
    await db.query("UPDATE sessions SET expires_at=now() WHERE digest=$1",[digest(other.token)])
    await call('profile',401,undefined,other.token)
  })
})
