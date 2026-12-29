import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto'

/** Encrypts addresses (AES-256-GCM) and derives a keyed hash used only to spot duplicates. */
export function createVault(secret) {
  if (!secret || secret.length < 32) throw new Error('HIQO_SECRET must be at least 32 characters')
  const derive = (label) => Buffer.from(hkdfSync('sha256', secret, 'hiqo', label, 32))
  const encKey = derive('email-encryption')
  const macKey = derive('email-lookup')
  return {
    hash: (email) => createHmac('sha256', macKey).update(email).digest(),
    seal(email) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', encKey, iv)
      const body = Buffer.concat([cipher.update(email, 'utf8'), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), body])
    },
    open(raw) {
      const decipher = createDecipheriv('aes-256-gcm', encKey, raw.subarray(0, 12))
      decipher.setAuthTag(raw.subarray(12, 28))
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
    },
  }
}
