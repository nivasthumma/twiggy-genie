import {chat} from './agent.ts'
import {mcp} from './mcp.ts'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { readFileSync } from 'node:fs'
import type { Store } from './store.ts'
import {commerce,CommerceError} from './commerce.ts'
import { fresh, derive, issue, authenticate, digest } from './auth.ts'

const profile = z.strictObject({
  city:z.enum(['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune']),
  diet:z.enum(['veg','jain','eggetarian','nonveg']),
  allergens:z.array(z.string().trim().toLowerCase().min(1).max(60)).max(50)
    .transform(items => [...new Set(items)]),
  budget:z.number().int().min(0).max(2147483647),
  address:z.string().trim().min(1).max(500).optional(),
  lat:z.number().min(-90).max(90).optional(),
  lng:z.number().min(-180).max(180).optional()
}).refine(p => (p.lat === undefined) === (p.lng === undefined))
const credentials = z.strictObject({
  email:z.string().trim().toLowerCase().pipe(z.email()),
  password:z.string().min(12).max(128)
})
const signup = credentials.extend({profile})
function fields(p:z.infer<typeof profile>) {
  return [p.city,p.diet,p.allergens,p.budget,p.address ?? null,p.lat ?? null,p.lng ?? null]
}

export async function createApp(db:Store, migrate=true) {
  if(migrate) await db.transaction(async tx => {
    const versions = await tx.query('SELECT version FROM migrations WHERE version=2')
    if (!versions.rows.length) {
      await tx.exec(readFileSync(new URL('../db/002.sql',import.meta.url),'utf8'))
      await tx.exec('INSERT INTO migrations VALUES (2)')
    }
    if(!(await tx.query('SELECT version FROM migrations WHERE version=3')).rows.length){
      await tx.exec(readFileSync(new URL('../db/003.sql',import.meta.url),'utf8'))
      await tx.exec('INSERT INTO migrations VALUES (3)')
    }
    if(!(await tx.query('SELECT version FROM migrations WHERE version=4')).rows.length){
      await tx.exec(readFileSync(new URL('../db/004.sql',import.meta.url),'utf8'))
      await tx.exec('INSERT INTO migrations VALUES (4)')
    }
    if(!(await tx.query('SELECT version FROM migrations WHERE version=5')).rows.length){
      await tx.exec(readFileSync(new URL('../db/005.sql',import.meta.url),'utf8'))
      await tx.exec('INSERT INTO migrations VALUES (5)')
    }
    if(!(await tx.query('SELECT version FROM migrations WHERE version=6')).rows.length){
      await tx.exec(readFileSync(new URL('../db/006.sql',import.meta.url),'utf8'))
      await tx.exec('INSERT INTO migrations VALUES (6)')
    }
    if(!(await tx.query('SELECT version FROM migrations WHERE version=7')).rows.length){
      await tx.exec(readFileSync(new URL('../db/007.sql',import.meta.url),'utf8'))
      await tx.exec('INSERT INTO migrations VALUES (7)')
    }
    if(!(await tx.query('SELECT version FROM migrations WHERE version=8')).rows.length){
      await tx.exec(readFileSync(new URL('../db/008.sql',import.meta.url),'utf8'))
      await tx.exec('INSERT INTO migrations VALUES (8)')
    }
  })
  const app = express()
  app.disable('x-powered-by')
  if (process.env.VERCEL) app.set('trust proxy',1)
  app.use((_req,res,next) => { res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'}); next() })
  app.use(express.json({limit:'16kb'}))
  app.use(['/api/auth','/api/eval'],rateLimit({windowMs:60000,limit:60}))

  function register(evaluator:boolean):express.RequestHandler {
    return async (req,res) => {
      const input = evaluator ? undefined : signup.parse(req.body)
      const p = input?.profile ?? profile.parse(req.body)
      const salt = fresh()
      const hash = input && (await derive(input.password,salt)).toString('hex')
      const result = await db.transaction(async tx => {
        const {rows:[{id}]} = await tx.query<{id:string}>(`INSERT INTO profiles
          (city,diet,allergens,budget,address,lat,lng)
          VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,fields(p))
        if (input) await tx.query('INSERT INTO accounts(user_id,email,salt,password_hash) VALUES ($1,$2,$3,$4)',
          [id,input.email,salt,hash])
        await tx.query('INSERT INTO carts(user_id) VALUES ($1)',[id])
        return issue(tx,id)
      })
      res.json(result)
    }
  }
  app.post('/api/auth/signup',register(false))
  app.post('/api/eval/token',register(true))
  app.post('/api/auth/login',async (req,res) => {
    const {email,password} = credentials.parse(req.body)
    const id = await authenticate(db,email,password)
    if (!id) return res.status(401).json({error:'Invalid credentials'})
    res.json(await issue(db,id))
  })

  app.use(async (req,res,next) => {
    const token = /^Bearer ([0-9a-f]{64})$/i.exec(req.get('authorization') ?? '')?.[1]
    const session = token && (await db.query<{user_id:string}>(
      'SELECT user_id FROM sessions WHERE digest=$1 AND expires_at>now()',[digest(token)])).rows[0]
    if (!session) return res.status(401).json({error:'Valid bearer token required'})
    res.locals.userId = session.user_id
    res.locals.digest = digest(token)
    next()
  })
  app.all('/mcp',mcp(db))
  app.post('/api/chat',chat(db))
  app.post('/api/auth/logout',async (_req,res) => {
    await db.query('DELETE FROM sessions WHERE digest=$1',[res.locals.digest])
    res.sendStatus(204)
  })
  const columns = 'id,city,diet,allergens,budget,address,lat,lng'
  app.get('/api/profile',async (_req,res) => {
    res.json((await db.query('SELECT '+columns+' FROM profiles WHERE id=$1',[res.locals.userId])).rows[0])
  })
  app.put('/api/profile',async (req,res) => {
    const p = profile.parse(req.body)
    const updated = await db.transaction(async tx => {
      const result = await tx.query(`UPDATE profiles SET city=$1,diet=$2,allergens=$3,
        budget=$4,address=$5,lat=$6,lng=$7 WHERE id=$8 RETURNING ${columns}`,
        [...fields(p),res.locals.userId])
      await tx.query('UPDATE carts SET invite_hash=NULL,version=version+1 WHERE user_id=$1',[res.locals.userId])
      return result.rows[0]
    })
    res.json(updated)
  })
  app.use('/api',commerce(db))
  const errors:express.ErrorRequestHandler = (err,_req,res,_next) => {
    if(err instanceof CommerceError) res.status(err.status).json({error:err.message})
    else if (err instanceof z.ZodError || err.status===400) res.status(400).json({error:'Invalid request'})
    else if (err.status===413) res.sendStatus(413)
    else if (err.code==='23505') res.status(409).json({error:'Account already registered'})
    else {
      console.error('Request failure',_req.path,err.name,err.code)
      if(process.env.NODE_TEST_CONTEXT) console.error(err.message)
      res.status(500).json({error:'Internal error'})
    }
  }
  app.use(errors)
  return app
}
