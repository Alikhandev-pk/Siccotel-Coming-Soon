import { createServer } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGzip } from 'node:zlib'
import { createStore } from './store.js'
import { createSubscribeHandler } from './subscribe.js'

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const PORT = Number(process.env.PORT) || 3000
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2',
}
const SECURITY = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

const store = createStore()
const subscribe = createSubscribeHandler(store)

const server = createServer((req, res) => {
  let pathname
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  } catch {
    res.writeHead(400).end()
    return
  }
  if (pathname === '/api/subscribe') return subscribe(req, res)

  const file = path.join(DIST, pathname === '/' ? 'index.html' : pathname)
  const stat = file.startsWith(DIST + path.sep) && statSync(file, { throwIfNoEntry: false })
  if (!stat || !stat.isFile() || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
    return
  }
  const ext = path.extname(file)
  const gzip = /\.(html|js|css|svg)$/.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')
  res.writeHead(200, {
    ...SECURITY,
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    Vary: 'Accept-Encoding',
    ...(gzip ? { 'Content-Encoding': 'gzip' } : { 'Content-Length': stat.size }),
  })
  if (req.method === 'HEAD') return res.end()
  const stream = createReadStream(file)
  gzip ? stream.pipe(createGzip()).pipe(res) : stream.pipe(res)
})

server.listen(PORT, () => console.log(`HIQO running at http://localhost:${PORT}`))
