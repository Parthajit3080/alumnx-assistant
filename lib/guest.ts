import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import type { Turn } from './types'

const maxBytes = 256 * 1024
const maxTurns = 15
const lifetime = 60 * 24 * 60 * 60 * 1000
const nonceBytes = 12
const tagBytes = 16

function historyKey() {
  const secret = process.env.GUEST_HISTORY_SECRET
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error('Guest history is not configured.')
  }
  return Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), 'alumnx/guest-history/v1', 32))
}

function invalid(): never {
  throw new Error('Invalid or expired guest history.')
}

function checkTurn(turn: Turn, now: number) {
  if (!turn || !Number.isSafeInteger(turn.created) || turn.created > now ||
      turn.created < now - lifetime || typeof turn.id !== 'string' || !turn.id ||
      typeof turn.thread !== 'string' || !turn.thread || typeof turn.question !== 'string' ||
      typeof turn.reply?.text !== 'string' || !Array.isArray(turn.usage)) invalid()
}

// Bind each token to the owner supplied by the server's session cookie. The
// browser can discard old messages without needing the key to re-seal a list.
export function encodeTurn(turn: Turn, owner: string): string {
  if (!owner) invalid()
  checkTurn(turn, Date.now())
  const nonce = randomBytes(nonceBytes)
  const cipher = createCipheriv('aes-256-gcm', historyKey(), nonce, { authTagLength: tagBytes })
  cipher.setAAD(Buffer.from(owner))
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(turn), 'utf8'), cipher.final()])
  const token = Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url')
  if (token.length + 4 > maxBytes) invalid() // Include JSON array brackets and quotes.
  return token
}

export function decodeHistory(raw: string, owner: string): Turn[] {
  if (raw === '') return []
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > maxBytes) invalid()
  const tokens: unknown = JSON.parse(raw)
  if (!Array.isArray(tokens) || tokens.some(t => typeof t !== 'string' || !t)) invalid()
  if (!tokens.length) return []
  if (!owner) invalid()

  const key = historyKey()
  const now = Date.now()
  const seen = new Set<string>()
  const turns = tokens.slice(-maxTurns).map((token: string) => {
    const bytes = Buffer.from(token, 'base64url')
    if (bytes.length <= nonceBytes + tagBytes || bytes.toString('base64url') !== token) invalid()
    const nonce = bytes.subarray(0, nonceBytes)
    const decipher = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: tagBytes })
    decipher.setAAD(Buffer.from(owner))
    decipher.setAuthTag(bytes.subarray(nonceBytes, nonceBytes + tagBytes))
    try {
      const message = Buffer.concat([decipher.update(bytes.subarray(nonceBytes + tagBytes)), decipher.final()])
      const turn: Turn = JSON.parse(message.toString('utf8'))
      checkTurn(turn, now)
      if (seen.has(turn.id)) invalid()
      seen.add(turn.id)
      return turn
    } catch {
      return invalid()
    }
  })
  return turns.sort((a, b) => a.created - b.created)
}
