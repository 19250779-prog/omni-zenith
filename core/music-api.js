/**
 * ╔══════════════════════════════════════╗
 * ║          Omni Zenith - MUSIC TOKEN        ║
 * ╚══════════════════════════════════════╝
 *
 * Dulu file ini juga jalanin HTTP server lokal (search YouTube,
 * simpen favorite/history di data/music.json). Sekarang semua itu
 * udah pindah ke portal (portal.jack-ai.my.id/api/music/*), jadi
 * file ini disederhanain cuma jadi utilitas bikin & verifikasi
 * token HMAC — dipakai plugin (yt-music.js) buat "login" ke portal
 * tanpa perlu bot online/publik sama sekali (stateless).
 *
 * PENTING: MUSIC_SESSION_SECRET di .env bot ini HARUS SAMA PERSIS
 * dengan MUSIC_SESSION_SECRET di environment portal (Cloudflare
 * Pages), soalnya keduanya saling verifikasi tanda tangan yang
 * sama.
 */

import crypto from 'node:crypto'

const SESSION_SECRET =
  process.env.MUSIC_SESSION_SECRET || 'f3776fefc1b725031f5c5f8ec7a90357485ecaa6a406fedf9153d73ef3901144'

/* =========================================================
 * SESSION TOKEN
 * =======================================================*/

export function createMusicToken(userId) {
  const cleanUserId = String(userId || 'anonymous')
  const timestamp = Date.now()

  const payload = `${cleanUserId}.${timestamp}`

  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('hex')

  return `${cleanUserId}.${timestamp}.${signature}`
}

export function verifyMusicToken(token) {
  if (!token || typeof token !== 'string') {
    return null
  }

  const parts = token.split('.')

  if (parts.length < 3) {
    return null
  }

  const signature = parts.pop()
  const timestamp = parts.pop()
  const userId = parts.join('.')

  if (!userId || !timestamp || !signature) {
    return null
  }

  const timestampNumber = Number(timestamp)

  if (!Number.isFinite(timestampNumber)) {
    return null
  }

  // Token berlaku 30 hari, sama kayak yang diverifikasi di portal.
  const maxAge = 30 * 24 * 60 * 60 * 1000

  if (Date.now() - timestampNumber > maxAge) {
    return null
  }

  if (timestampNumber > Date.now() + 5 * 60 * 1000) {
    return null
  }

  const payload = `${userId}.${timestamp}`

  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('hex')

  const a = Buffer.from(signature)
  const b = Buffer.from(expected)

  const valid =
    a.length === b.length &&
    crypto.timingSafeEqual(a, b)

  if (!valid) {
    return null
  }

  return { userId, timestamp: timestampNumber }
}

export default { createMusicToken, verifyMusicToken }
