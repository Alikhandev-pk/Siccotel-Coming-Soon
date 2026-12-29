// Prints the decrypted subscriber list as CSV:  npm run -s subscribers:export > list.csv
import { createRedisStore, redisConfig } from './redis-store.js'

const redis = redisConfig()
const store = redis ? createRedisStore(redis) : (await import('./store.js')).createStore()
const cell = (v) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`
console.log('email,subscribed_at')
for (const { email, createdAt } of await store.all()) console.log(`${cell(email)},${createdAt}`)
store.close()
