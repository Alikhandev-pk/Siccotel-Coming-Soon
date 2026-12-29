// Vercel function. Same rules as the Node server, stored in Redis.
import { createRedisStore, redisConfig } from '../server/redis-store.js'
import { createSubscribeHandler } from '../server/subscribe.js'

let handler

async function handle(request) {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  if (!handler) {
    const config = redisConfig()
    if (!config || !process.env.HIQO_SECRET) {
      console.error('[subscribe] storage is not configured: set HIQO_SECRET and connect a Redis database')
      return new Response('{"ok":false,"error":"server"}', { status: 503, headers })
    }
    handler = createSubscribeHandler(createRedisStore(config))
  }
  const req = {
    method: request.method,
    headers: Object.fromEntries(request.headers),
    socket: { remoteAddress: request.headers.get('x-real-ip') || 'unknown' }, // set by Vercel's edge
    async *[Symbol.asyncIterator]() { for await (const chunk of request.body ?? []) yield chunk },
  }
  let status = 200, body = ''
  await handler(req, {
    setHeader: (k, v) => headers.set(k, v),
    writeHead: (s, h) => { status = s; for (const [k, v] of Object.entries(h)) headers.set(k, v) },
    end: (b) => { body = b },
  })
  return new Response(body, { status, headers })
}

export const POST = handle
export const GET = handle
