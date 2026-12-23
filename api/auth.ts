import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import type { Transaction, PGlite } from '@electric-sql/pglite'

export const digest = (token: string) => createHash('sha256').update(token).digest('hex')
export const fresh = () => randomBytes(32).toString('hex')

export function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve,reject) =>
    scrypt(password, salt, 64, {N:131072, r:8, p:1, maxmem:256*1024*1024},
      (error,key) => error ? reject(error) : resolve(key)))
}

export async function authenticate(db: PGlite, email: string, password: string) {
  const { rows: [account] } = await db.query<{
    user_id:string, salt:string, password_hash:string
  }>('SELECT * FROM accounts WHERE email=$1',[email])
  // Do the expensive work even for unknown emails.
  const key = await derive(password,account?.salt ?? fresh())
  if (account && timingSafeEqual(key,Buffer.from(account.password_hash,'hex')))
    return account.user_id
}

export async function issue(db: Transaction | PGlite, userId: string) {
  const token = fresh()
  await db.query(`INSERT INTO sessions(digest,user_id,expires_at)
    VALUES ($1,$2,now()+interval '24 hours')`,[digest(token),userId])
  return {token}
}
