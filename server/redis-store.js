import { createVault } from './vault.js'

const KEY = 'hiqo:subscribers'

export const redisConfig = (env = process.env) => {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN
  return url && token ? { url, token } : null
}

/** Subscriber store for serverless hosts, where the disk is temporary. Uses the Upstash REST API. */
export function createRedisStore({ url, token }, secret = process.env.HIQO_SECRET) {
  const vault = createVault(secret)
  const run = async (...command) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(8000),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || body.error) throw new Error(`redis: ${body.error || res.status}`)
    return body.result
  }
  return {
    // HSETNX is atomic, so simultaneous sign-ups cannot create a duplicate.
    async add(email) {
      const value = JSON.stringify({ e: vault.seal(email).toString('base64'), t: new Date().toISOString() })
      return (await run('HSETNX', KEY, vault.hash(email).toString('hex'), value)) === 1
    },
    async all() {
      return ((await run('HVALS', KEY)) || []).map((v) => JSON.parse(v))
        .map(({ e, t }) => ({ email: vault.open(Buffer.from(e, 'base64')), createdAt: t }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    },
    close() {},
  }
}
