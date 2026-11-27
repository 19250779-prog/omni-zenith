/**
 * Omni Zenith — mesin moderasi grup: anticaps, slowmode, mute, allowlist, auditlog.
 *
 * WhatsApp resmi nggak punya "mute member per orang" kayak Discord, jadi
 * mute di sini dijalankan bot: pesan member yang di-mute dihapus otomatis
 * sampai masa mute habis. Slowmode & anticaps juga dihapus pesannya.
 *
 * State semua di SQLite (data/database/Omni Zenith.sqlite) biar awet restart.
 * Handler dipasang lewat attachModerasiGrupHandler(conn) di index.js —
 * sama kayak pengawas-grup.js, harus lihat SEMUA pesan bukan cuma command.
 */

import { getDb } from './sqlite.js'
import { normalizeNumber, isOwner } from '../lib/cek-akses.js'
import { isGroupAdmin, isBotAdmin } from '../lib/akses-grup.js'

let sudahSiap = false

export function pastikanTabel(db = getDb()) {
  if (sudahSiap) return db

  db.exec(`
    CREATE TABLE IF NOT EXISTS group_mutes (
      chatId TEXT NOT NULL,
      nomor TEXT NOT NULL,
      until INTEGER NOT NULL,
      oleh TEXT NOT NULL DEFAULT '',
      dibuat INTEGER NOT NULL,
      PRIMARY KEY (chatId, nomor)
    );

    CREATE TABLE IF NOT EXISTS group_allowlist (
      chatId TEXT NOT NULL,
      nomor TEXT NOT NULL,
      oleh TEXT NOT NULL DEFAULT '',
      dibuat INTEGER NOT NULL,
      PRIMARY KEY (chatId, nomor)
    );

    CREATE TABLE IF NOT EXISTS group_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chatId TEXT NOT NULL,
      aksi TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      alasan TEXT NOT NULL DEFAULT '',
      oleh TEXT NOT NULL DEFAULT '',
      dibuat INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_group_audit
      ON group_audit (chatId, dibuat DESC);
  `)

  sudahSiap = true
  return db
}

function bersih(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/* ============================ pengaturan group ============================ */
function getSetting(chatId, key) {
  try {
    return getDb().prepare('SELECT value FROM group_settings WHERE chatId = ? AND key = ?').get(chatId, key)?.value ?? null
  } catch {
    return null
  }
}

function setSetting(chatId, key, value) {
  getDb().prepare(
    `INSERT INTO group_settings (chatId, key, value) VALUES (?, ?, ?)
     ON CONFLICT(chatId, key) DO UPDATE SET value = excluded.value`
  ).run(chatId, key, String(value))
}

export function getAnticaps(chatId) {
  return getSetting(chatId, 'anticaps') === '1'
}

export function setAnticaps(chatId, aktif) {
  setSetting(chatId, 'anticaps', aktif ? '1' : '0')
}

export function getSlowmode(chatId) {
  const n = Number(getSetting(chatId, 'slowmode') || 0)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

export function setSlowmode(chatId, detik) {
  if (detik > 0) setSetting(chatId, 'slowmode', String(Math.floor(detik)))
  else {
    try {
      getDb().prepare("DELETE FROM group_settings WHERE chatId = ? AND key = 'slowmode'").run(chatId)
    } catch { }
  }
}

/* ============================ mute ============================ */
export function muteUser(chatId, nomor, until, oleh = '') {
  pastikanTabel()
  getDb().prepare(
    `INSERT INTO group_mutes (chatId, nomor, until, oleh, dibuat) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chatId, nomor) DO UPDATE SET until = excluded.until, oleh = excluded.oleh, dibuat = excluded.dibuat`
  ).run(chatId, nomor, until, oleh, Date.now())
}

export function unmuteUser(chatId, nomor) {
  pastikanTabel()
  return getDb().prepare('DELETE FROM group_mutes WHERE chatId = ? AND nomor = ?').run(chatId, nomor).changes > 0
}

export function daftarMute(chatId) {
  pastikanTabel()
  try {
    return getDb().prepare('SELECT * FROM group_mutes WHERE chatId = ? AND until > ? ORDER BY until ASC').all(chatId, Date.now())
  } catch {
    return []
  }
}

export function getMute(chatId, nomor) {
  pastikanTabel()
  const row = getDb().prepare('SELECT * FROM group_mutes WHERE chatId = ? AND nomor = ? AND until > ?').get(chatId, nomor, Date.now())
  return row || null
}

export function bersihkanMute(chatId) {
  pastikanTabel()
  try {
    getDb().prepare('DELETE FROM group_mutes WHERE chatId = ? AND until <= ?').run(chatId, Date.now())
  } catch { }
}

/* ============================ allowlist ============================ */
export function addAllowlist(chatId, nomor, oleh = '') {
  pastikanTabel()
  getDb().prepare(
    `INSERT INTO group_allowlist (chatId, nomor, oleh, dibuat) VALUES (?, ?, ?, ?)
     ON CONFLICT(chatId, nomor) DO NOTHING`
  ).run(chatId, nomor, oleh, Date.now())
}

export function removeAllowlist(chatId, nomor) {
  pastikanTabel()
  return getDb().prepare('DELETE FROM group_allowlist WHERE chatId = ? AND nomor = ?').run(chatId, nomor).changes > 0
}

export function daftarAllowlist(chatId) {
  pastikanTabel()
  try {
    return getDb().prepare('SELECT * FROM group_allowlist WHERE chatId = ? ORDER BY dibuat ASC').all(chatId)
  } catch {
    return []
  }
}

export function isAllowlisted(chatId, senderJid) {
  pastikanTabel()
  const nomor = normalizeNumber(senderJid)
  if (!nomor) return false
  return Boolean(getDb().prepare('SELECT nomor FROM group_allowlist WHERE chatId = ? AND nomor = ?').get(chatId, nomor))
}

/* ============================ audit log ============================ */
export function catatAudit({ chatId, aksi, target = '', alasan = '', oleh = '' }) {
  pastikanTabel()
  try {
    getDb().prepare('INSERT INTO group_audit (chatId, aksi, target, alasan, oleh, dibuat) VALUES (?, ?, ?, ?, ?, ?)')
      .run(chatId, aksi, bersih(target), bersih(alasan).slice(0, 300), normalizeNumber(oleh) || bersih(oleh), Date.now())
  } catch {
    // pencatatan jangan pernah nyusahin aksi utama
  }
}

export function daftarAudit(chatId, limit = 20) {
  pastikanTabel()
  try {
    return getDb().prepare('SELECT * FROM group_audit WHERE chatId = ? ORDER BY dibuat DESC LIMIT ?').all(chatId, Math.min(Math.max(limit, 1), 100))
  } catch {
    return []
  }
}

/* ============================ enforcement ============================ */
function teksPesan(message) {
  if (!message) return ''
  const m = message.extendedTextMessage || message.conversation || message.imageMessage || message.videoMessage || message.documentMessage
  if (!m) return ''
  return typeof m === 'string' ? m : (m.text || m.caption || '')
}

async function hapusPesan(conn, raw) {
  const participants = [...new Set([raw.key.participant, raw.key.participantAlt].filter(Boolean))]
  const keys = (participants.length ? participants : [undefined]).map((participant) => ({
    remoteJid: raw.key.remoteJid,
    fromMe: false,
    id: raw.key.id,
    participant,
  }))

  for (const key of keys) {
    try {
      await conn.sendMessage(key.remoteJid, { delete: key })
      return true
    } catch { }
  }
  return false
}

// Kasih tahu sekali per (chat+nomor+jenis) per 5 menit, jangan spam.
const noticeCache = new Map()
const JEDA_NOTICE = 5 * 60 * 1000

async function kirimNotice(conn, chatId, senderJid, jenis, text) {
  const kunci = `${chatId}:${normalizeNumber(senderJid)}:${jenis}`
  const terakhir = noticeCache.get(kunci) || 0
  if (Date.now() - terakhir < JEDA_NOTICE) return
  noticeCache.set(kunci, Date.now())
  try {
    await conn.sendMessage(chatId, { text, mentions: [senderJid] })
  } catch { }
}

const botBukanAdminCache = new Map()

async function kirimNoticeButuhAdmin(conn, chatId) {
  const terakhir = botBukanAdminCache.get(chatId) || 0
  if (Date.now() - terakhir < 30 * 60 * 1000) return
  botBukanAdminCache.set(chatId, Date.now())
  try {
    await conn.sendMessage(chatId, {
      text: [
        '╭─〔 MODERASI GRUP 〕',
        '│',
        '│ Moderasi gabisa jalan — bot belum jadi admin.',
        '│ Jadikan bot admin biar bisa hapus pesan.',
        '╰──────────────',
      ].join('\n'),
    })
  } catch { }
}

function apakahCaps(teks) {
  const huruf = teks.replace(/[^A-Za-z]/g, '')
  if (huruf.length < 12) return false
  const besar = huruf.replace(/[^A-Z]/g, '').length
  return besar / huruf.length >= 0.85
}

// slowmode: chatId|nomor -> timestamp pesan terakhir
const pesanTerakhir = new Map()

function slowmodeLolos(chatId, nomor, intervalDetik) {
  const kunci = `${chatId}:${nomor}`
  const terakhir = pesanTerakhir.get(kunci) || 0
  const sekarang = Date.now()
  const lolos = sekarang - terakhir >= intervalDetik * 1000
  pesanTerakhir.set(kunci, sekarang)
  if (pesanTerakhir.size > 3000) {
    for (const [k, v] of pesanTerakhir) {
      if (sekarang - v > 10 * 60 * 1000) pesanTerakhir.delete(k)
    }
  }
  return lolos
}

export function attachModerasiGrupHandler(conn) {
  if (!conn?.ev?.on) return conn

  conn.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return

    for (const raw of messages) {
      try {
        const chatId = raw.key?.remoteJid
        if (!chatId || !chatId.endsWith('@g.us') || raw.key?.fromMe || !raw.message) continue

        const sender = raw.key.participant || raw.key.participantAlt || ''
        const nomor = normalizeNumber(sender)
        if (!nomor) continue

        // Owner bot & allowlist bebas dari semua moderasi
        if (await isOwner(sender, conn)) continue
        if (isAllowlisted(chatId, sender)) continue

        pastikanTabel()
        const teks = teksPesan(raw.message)
        const sekarang = Date.now()

        // 1. MUTE — paling prioritas, berlaku buat siapa aja (kecuali allowlist/owner)
        const mute = getMute(chatId, nomor)
        if (mute) {
          if (!await isBotAdmin(conn, chatId)) {
            await kirimNoticeButuhAdmin(conn, chatId)
            continue
          }
          await hapusPesan(conn, raw)
          const sisa = Math.max(1, Math.ceil((mute.until - sekarang) / 60000))
          await kirimNotice(conn, chatId, sender, 'mute',
            `🔇 @${nomor} lagi di-mute (sisa ±${sisa} menit). Pesan dihapus otomatis.`)
          continue
        }

        // Sisanya admin group bebas
        if (await isGroupAdmin(conn, chatId, sender)) continue

        // 2. SLOWMODE
        const interval = getSlowmode(chatId)
        if (interval > 0) {
          if (!await isBotAdmin(conn, chatId)) {
            await kirimNoticeButuhAdmin(conn, chatId)
          } else if (!slowmodeLolos(chatId, nomor, interval)) {
            await hapusPesan(conn, raw)
            await kirimNotice(conn, chatId, sender, 'slowmode',
              `🐢 @${nomor} pelan-pelan! Slowmode ${interval} detik per pesan.`)
            continue
          } else {
            slowmodeLolos(chatId, nomor, interval) // sudah di-set di atas
          }
        }

        // 3. ANTICAPS
        if (getAnticaps(chatId) && apakahCaps(teks)) {
          if (!await isBotAdmin(conn, chatId)) {
            await kirimNoticeButuhAdmin(conn, chatId)
          } else {
            await hapusPesan(conn, raw)
            await kirimNotice(conn, chatId, sender, 'anticaps',
              `🔡 @${nomor} ngetik CAPS LOCK semua dihapus. Jangan teriak-teriak di sini.`)
          }
        }
      } catch (err) {
        console.log(`  \x1b[33m⚠\x1b[0m  Moderasi grup: ${err?.message || err}`)
      }
    }
  })

  return conn
}

export default {
  pastikanTabel,
  getAnticaps, setAnticaps,
  getSlowmode, setSlowmode,
  muteUser, unmuteUser, daftarMute, getMute, bersihkanMute,
  addAllowlist, removeAllowlist, daftarAllowlist, isAllowlisted,
  catatAudit, daftarAudit,
  attachModerasiGrupHandler,
}