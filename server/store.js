import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createVault } from './vault.js'

function loadSecret(dir) {
  if (process.env.HIQO_SECRET) return process.env.HIQO_SECRET
  const file = path.join(dir, 'secret.key')
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' })
  return readFileSync(file, 'utf8').trim()
}

/** Subscriber store for a normal server: SQLite on disk, addresses encrypted at rest. */
export function createStore(dir = process.env.HIQO_DATA_DIR || path.resolve('data')) {
  mkdirSync(dir, { recursive: true })
  const vault = createVault(loadSecret(dir))
  const db = new DatabaseSync(path.join(dir, 'subscribers.db'))
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS subscribers (
      id INTEGER PRIMARY KEY,
      email_hash BLOB NOT NULL UNIQUE,
      email_enc BLOB NOT NULL,
      created_at TEXT NOT NULL
    ) STRICT;
  `)
  const insert = db.prepare(
    'INSERT INTO subscribers (email_hash, email_enc, created_at) VALUES (?, ?, ?) ON CONFLICT(email_hash) DO NOTHING',
  )
  return {
    /** Resolves true when the address is new, false when it was already stored. */
    async add(email) {
      return Number(insert.run(vault.hash(email), vault.seal(email), new Date().toISOString()).changes) === 1
    },
    async all() {
      return db.prepare('SELECT email_enc, created_at FROM subscribers ORDER BY id').all()
        .map((row) => ({ email: vault.open(Buffer.from(row.email_enc)), createdAt: row.created_at }))
    },
    close: () => db.close(),
  }
}
