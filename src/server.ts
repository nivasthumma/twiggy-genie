import { openLocal } from '../db/data.ts'
import { createApp } from './app.ts'

const db = openLocal()
const app = await createApp(db)
const port = Number(process.env.PORT ?? 3001)
const server = app.listen(port,'127.0.0.1',() => console.log('Twiggy API at http://127.0.0.1:'+port))
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,() => {
  server.close(() => void db.close())
})
