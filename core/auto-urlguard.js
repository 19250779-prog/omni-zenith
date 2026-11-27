/**
 * Omni Zenith URL GUARD - mode otomatis di grup
 *
 * Tiap pesan grup yang berisi link diperiksa di belakang layar.
 * Link berisiko dihapus (kalau bot admin) + diberi peringatan.
 * Link aman TIDAK dibalas apa-apa.
 *
 * Admin & owner bebas. Default AKTIF di semua grup; matikan per grup lewat .autourl off
 */

import { getDb } from './sqlite.js'
import { extractMessageText } from './antilink.js'
import { isOwner } from '../lib/cek-akses.js'
import { findParticipant, participantIsAdmin, getParticipantJid, isBotAdmin } from '../lib/akses-grup.js'
import { CONFIG } from '../lib/urlguard/config.js'
import { analyzeUrl } from '../lib/urlguard/index.js'
import { extractUrls } from '../lib/urlguard/parser.js'
import { isTrustedHost } from '../lib/urlguard/trusted.js'
import { defang } from '../lib/urlguard/report.js'

const COMMAND_RE = /^\s*\S?\s*(urlcheck|safelink|urlguard)\b/i

const seenIds = new Set()
const metadataCache = new Map()
const senderHits = new Map()
let active = 0

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// antre: kalau slot penuh, tunggu giliran (maks 60 detik) daripada melewatkan link tanpa dicek
async function acquireSlot() {
  const deadline = Date.now() + 60000
  while (active >= CONFIG.auto.maxConcurrent) {
    if (Date.now() > deadline) return false
    await sleep(300)
  }
  active++
  return true
}

/* ───────── status per grup (default AKTIF) ───────── */

let tableReady = false
function table() {
  const db = getDb()
  if (!tableReady) {
    db.exec('CREATE TABLE IF NOT EXISTS group_urlguard (chatId TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1)')
    tableReady = true
  }
  return db
}

export function getAutoUrlStatus(groupId) {
  const row = table().prepare('SELECT enabled FROM group_urlguard WHERE chatId = ?').get(groupId)
  return row ? Boolean(row.enabled) : true
}

export function setAutoUrlStatus(groupId, enabled) {
  table()
    .prepare('INSERT INTO group_urlguard (chatId, enabled) VALUES (?, ?) ON CONFLICT(chatId) DO UPDATE SET enabled = excluded.enabled')
    .run(groupId, enabled ? 1 : 0)
  return getAutoUrlStatus(groupId)
}

/* ───────── helper ───────── */

async function getMetadata(conn, groupId) {
  const cached = metadataCache.get(groupId)
  if (cached && cached.expiresAt > Date.now()) return cached.metadata
  const metadata = await conn.groupMetadata(groupId)
  metadataCache.set(groupId, { metadata, expiresAt: Date.now() + 15000 })
  return metadata
}

function remember(id) {
  seenIds.add(id)
  if (seenIds.size > 500) seenIds.delete(seenIds.values().next().value)
}

function throttled(sender) {
  const now = Date.now()
  const hits = (senderHits.get(sender) || []).filter((t) => now - t < 60000)
  if (hits.length >= CONFIG.auto.perSenderPerMinute) {
    senderHits.set(sender, hits)
    return true
  }
  hits.push(now)
  senderHits.set(sender, hits)
  return false
}

async function deleteMessage(conn, raw, senderJid) {
  // sama seperti anti-link: key dibangun ulang supaya delete nggak diabaikan di sistem LID
  const base = { remoteJid: raw.key.remoteJid, fromMe: false, id: raw.key.id }
  const participants = [...new Set([raw.key.participant, raw.key.participantAlt, senderJid].filter(Boolean))]
  const keys = participants.map((participant) => ({ ...base, participant }))
  if (!keys.length) keys.push(raw.key)

  for (const key of keys) {
    try {
      await conn.sendMessage(key.remoteJid, { delete: key })
      return true
    } catch (err) {
      console.log(`  \x1b[33m⚠\x1b[0m  URL Guard gagal hapus pesan (${key.participant || '-'}): ${err.message}`)
    }
  }
  return false
}

const SEV_ORDER = { HIGH: 0, MEDIUM: 1, LOW: 2 }

function noticeText({ worst, deleted, botAdmin, targetJid }) {
  const { risk, parsed, official } = worst
  const reasons = [...risk.findings]
    .sort((a, b) => (SEV_ORDER[a.severity] ?? 3) - (SEV_ORDER[b.severity] ?? 3))
    .filter((f, i, arr) => arr.findIndex((x) => x.message === f.message) === i)
    .slice(0, 3)

  const status = deleted
    ? 'Link berisiko terdeteksi dan pesan dihapus.'
    : risk.score >= CONFIG.auto.deleteScore
      ? botAdmin
        ? 'Link berisiko terdeteksi, tapi pesan gagal dihapus.'
        : 'Link berisiko terdeteksi. Bot bukan admin, jadi nggak bisa menghapus pesan.'
      : 'Link ini mencurigakan, hati-hati.'

  const lines = [
    '╭─〔 URL GUARD 〕',
    '│',
    `│ ${status}`,
    '│',
    `│ Pengirim : @${String(targetJid).split('@')[0]}`,
    `│ Domain   : ${defang(parsed.hostname)}`,
    `│ Risiko   : ${risk.level} (${risk.score}/100)`,
    '│',
    '│ Alasan:',
    ...reasons.map((f) => `│ • ${f.message}`),
  ]

  if (official?.brand && official.strength === 'HIGH') {
    lines.push('│', `│ Mengatasnamakan ${official.brand}.`, `│ Website resminya: ${official.official}`)
  }

  lines.push('│', '│ Jangan login atau isi data pribadi', '│ lewat link tersebut.', '╰──────────────')
  return lines.join('\n')
}

/* ───────── proses utama ───────── */

async function run(conn, raw) {
  const groupId = String(raw?.key?.remoteJid || '')
  if (!groupId.endsWith('@g.us')) return
  if (raw.key.fromMe || !raw.message) return

  const id = raw.key.id
  if (!id || seenIds.has(id)) return
  remember(id)

  if (!getAutoUrlStatus(groupId)) return

  const text = extractMessageText(raw.message)
  if (!text || COMMAND_RE.test(text)) return

  const urls = extractUrls(text, CONFIG.auto.maxUrlsPerMessage).filter((u) => {
    try {
      return !isTrustedHost(new URL(u).hostname)
    } catch {
      return false
    }
  })
  if (!urls.length) return

  const senderJid = String(raw.key.participant || raw.key.participantAlt || raw.participant || '')
  if (!senderJid) return

  let metadata
  try {
    metadata = await getMetadata(conn, groupId)
  } catch {
    return
  }

  const participant = findParticipant(metadata, senderJid)
  if ((await isOwner(senderJid, conn)) || (participant && participantIsAdmin(participant))) return

  if (throttled(senderJid)) return
  if (!(await acquireSlot())) return

  let results
  try {
    results = (
      await Promise.all(urls.map((u) => analyzeUrl(u, { mode: 'auto' }).catch(() => null)))
    ).filter(Boolean)
  } finally {
    active--
  }

  if (!results.length) return

  const worst = results.reduce((a, b) => (b.risk.score > a.risk.score ? b : a))
  if (worst.risk.score < CONFIG.auto.warnScore) return

  const botAdmin = await isBotAdmin(conn, groupId, metadata)
  const targetJid = getParticipantJid(participant, senderJid) || senderJid

  let deleted = false
  if (worst.risk.score >= CONFIG.auto.deleteScore && botAdmin) {
    deleted = await deleteMessage(conn, raw, senderJid)
  }

  await conn.sendMessage(
    groupId,
    { text: noticeText({ worst, deleted, botAdmin, targetJid }), mentions: [targetJid] },
    deleted ? undefined : { quoted: raw }
  )
}

/** Dipanggil router tanpa await: pemeriksaan (bisa puluhan detik) nggak menahan pesan lain. */
export function handleAutoUrlGuard(conn, raw) {
  run(conn, raw).catch((err) => console.error('[AUTO URLGUARD]', err))
}

export default { handleAutoUrlGuard, getAutoUrlStatus, setAutoUrlStatus }