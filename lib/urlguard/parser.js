import { CONFIG } from './config.js'

export function extractUrl(input) {
  if (!input) return null

  const match = String(input).match(/https?:\/\/[^\s<>"']+/i)
  if (!match) return null

  // buang tanda baca & format WhatsApp (*tebal* _miring_ ~coret~) di ujung
  return match[0].replace(/[)\],.!?*_~]+$/, '')
}

// semua URL di satu pesan (http/https atau diawali www.), unik, dibatasi
export function extractUrls(input, limit = 3) {
  const found = String(input || '').match(/(?:https?:\/\/|www\.)[^\s<>"']+/gi) || []
  const out = []

  for (let raw of found) {
    raw = raw.replace(/[)\],.!?*_~]+$/, '')
    if (/^www\./i.test(raw)) raw = `https://${raw}`
    if (!out.includes(raw)) out.push(raw)
    if (out.length >= limit) break
  }

  return out
}

export function parseUrl(input) {
  const url = extractUrl(input)

  if (!url) throw new Error('URL tidak ditemukan.')
  if (url.length > CONFIG.maxUrlLength) throw new Error('URL terlalu panjang.')

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('Format URL tidak valid.')
  }

  return {
    original: url,
    protocol: parsed.protocol.replace(':', ''),
    hostname: parsed.hostname,
    port: parsed.port || null,
    pathname: parsed.pathname,
    search: parsed.search,
    hash: parsed.hash,
    username: parsed.username,
    password: parsed.password,
    origin: parsed.origin,
    href: parsed.href,
  }
}