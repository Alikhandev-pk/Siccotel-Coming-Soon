const EMAIL = /^[^\s@"(),:;<>[\\\]]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/i
const MAX_BODY = 2048
const WINDOW_MS = 10 * 60 * 1000
const MAX_PER_WINDOW = 8

export function normaliseEmail(value) {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  if (email.length > 254 || email.indexOf('@') > 64 || email.includes('..') || !EMAIL.test(email)) return null
  return email
}

async function readBody(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw Object.assign(new Error('too large'), { status: 413 })
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/** POST /api/subscribe  { email, company? }   ("company" is a honeypot) */
export function createSubscribeHandler(store) {
  const hits = new Map()

  const limited = (ip) => {
    const now = Date.now()
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k)
    const hit = hits.get(ip)
    if (!hit || hit.reset < now) {
      hits.set(ip, { count: 1, reset: now + WINDOW_MS })
      return false
    }
    return ++hit.count > MAX_PER_WINDOW
  }

  return async function subscribe(req, res) {
    const send = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(JSON.stringify(body))
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return send(405, { ok: false, error: 'method' })
    }
    // JSON only, and same-site only: a cross-site form post cannot satisfy both.
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(415, { ok: false, error: 'type' })
    const site = req.headers['sec-fetch-site']
    if (site && site !== 'same-origin') return send(403, { ok: false, error: 'origin' })

    const forwarded = process.env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']
    const ip = forwarded ? String(forwarded).split(',').pop().trim() : req.socket.remoteAddress
    if (limited(ip)) return send(429, { ok: false, error: 'rate' })

    try {
      const body = await readBody(req)
      if (body?.company) return send(200, { ok: true })
      const email = normaliseEmail(body?.email)
      if (!email) return send(422, { ok: false, error: 'email' })
      // The reply is identical for new and existing addresses, so the endpoint
      // cannot be used to find out who has signed up.
      await store.add(email)
      return send(200, { ok: true })
    } catch (err) {
      if (err.status === 413) return send(413, { ok: false, error: 'size' })
      if (err instanceof SyntaxError) return send(400, { ok: false, error: 'json' })
      console.error('[subscribe]', err)
      return send(500, { ok: false, error: 'server' })
    }
  }
}
