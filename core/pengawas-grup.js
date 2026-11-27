/**
 * Omni Zenith — pengawas grup: auto-FAQ + pencatat aktivitas + kotak feedback.
 *
 * Kenapa di core? Router (core/router-pesan.js) cuma manggil hook `before`
 * KALAU command-nya kebaca. Auto-FAQ dan hitung aktivitas harus lihat SEMUA
 * pesan (termasuk yang nggak pakai prefix), jadi dia pasang listener sendiri
 * lewat attachPengawasGrupHandler(conn) — sama kayak core/welcome-handler.js.
 *
 * Semua state di SQLite (data/database/Omni Zenith.sqlite) biar aman terhadap restart.
 */

import { getDb } from './sqlite.js'
import { normalizeNumber } from '../lib/cek-akses.js'

const HARI_INI = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD, aman buat index

let sudahSiap = false

export function pastikanTabel(db = getDb()) {
  if (sudahSiap) return db
  db.exec(`
    CREATE TABLE IF NOT EXISTS group_faq (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chatId TEXT NOT NULL,
      pola TEXT NOT NULL,
      jawaban TEXT NOT NULL,
      dibuat INTEGER NOT NULL,
      kena INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_group_faq ON group_faq (chatId, pola);

    CREATE TABLE IF NOT EXISTS group_activity (
      chatId TEXT NOT NULL,
      senderJid TEXT NOT NULL,
      hari TEXT NOT NULL,
      pesan INTEGER NOT NULL DEFAULT 0,
      media INTEGER NOT NULL DEFAULT 0,
      tautan INTEGER NOT NULL DEFAULT 0,
      kata INTEGER NOT NULL DEFAULT 0,
      updatedAt INTEGER NOT NULL,
      PRIMARY KEY (chatId, senderJid, hari)
    );

    CREATE INDEX IF NOT EXISTS idx_group_activity ON group_activity (chatId, hari);

    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      senderJid TEXT NOT NULL,
      nama TEXT NOT NULL DEFAULT '',
      chatId TEXT NOT NULL DEFAULT '',
      isi TEXT NOT NULL,
      jenis TEXT NOT NULL DEFAULT 'saran',
      dikirimOwner INTEGER NOT NULL DEFAULT 0,
      dibuat INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_feedback ON feedback (dibuat DESC);
  `)
  sudahSiap = true
  return db
}

/* ============================ FAQ ============================ */
const normal = (s) => String(s || '')
  .toLowerCase()
  .replace(/[^a-z0-9\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

export function faqAktif(chatId) {
  try {
    return getDb().prepare("SELECT value FROM group_settings WHERE chatId = ? AND key = 'autofaq'").get(chatId)?.value === '1'
  } catch {
    return false
  }
}

export function setFaqAktif(chatId, aktif) {
  pastikanTabel()
  getDb().prepare(
    `INSERT INTO group_settings (chatId, key, value) VALUES (?, 'autofaq', ?)
     ON CONFLICT(chatId, key) DO UPDATE SET value = excluded.value`
  ).run(chatId, aktif ? '1' : '0')
}

export function tambahFaq(chatId, pola, jawaban) {
  pastikanTabel()
  const db = getDb()
  const ada = db.prepare('SELECT id FROM group_faq WHERE chatId = ? AND pola = ?').get(chatId, pola)
  if (ada) {
    db.prepare('UPDATE group_faq SET jawaban = ? WHERE id = ?').run(jawaban, ada.id)
    return { id: ada.id, diperbarui: true }
  }
  const r = db.prepare('INSERT INTO group_faq (chatId, pola, jawaban, dibuat) VALUES (?, ?, ?, ?)').run(chatId, pola, jawaban, Date.now())
  return { id: r.lastInsertRowid, diperbarui: false }
}

export function hapusFaq(chatId, id) {
  pastikanTabel()
  return getDb().prepare('DELETE FROM group_faq WHERE chatId = ? AND id = ?').run(chatId, Number(id)).changes > 0
}

export function daftarFaq(chatId) {
  pastikanTabel()
  try {
    return getDb().prepare('SELECT id, pola, jawaban, kena FROM group_faq WHERE chatId = ? ORDER BY id').all(chatId)
  } catch {
    return []
  }
}

// kecocokan sederhana: semua kata kunci pola harus ada di teks (kata panjang >= 3),
// atau pola muncul utuh sebagai frasa. Cukup buat FAQ grup, tanpa NLP library.
export function cocokFaq(pola, teks) {
  const p = normal(pola)
  const t = normal(teks)
  if (!p || !t) return false
  if (t.includes(p)) return true
  const kata = p.split(' ').filter((w) => w.length >= 3)
  if (!kata.length) return p.split(' ').every((w) => t.includes(w))
  const kena = kata.filter((w) => t.includes(w)).length
  return kena === kata.length || (kata.length >= 2 && kena / kata.length >= 0.85)
}

const pending = new Map() // `${chat}|${faqId}` -> waktu balas terakhir
const JEDA_FAQ = 10 * 60 * 1000

export function cariFaq(chatId, teks) {
  if (faqAktif(chatId) === false) return null
  const isi = normal(teks)
  if (!isi || isi.length < 4) return null
  const now = Date.now()
  for (const f of daftarFaq(chatId)) {
    if (!cocokFaq(f.pola, teks)) continue
    const kunci = `${chatId}|${f.id}`
    if (pending.get(kunci) && now - pending.get(kunci) < JEDA_FAQ) return null
    pending.set(kunci, now)
    for (const [k, v] of pending) if (now - v > JEDA_FAQ * 6) pending.delete(k)
    getDb().prepare('UPDATE group_faq SET kena = kena + 1 WHERE id = ?').run(f.id)
    return f
  }
  return null
}

/* ============================ aktivitas ============================ */
export function catatAktivitas(chatId, senderJid, info = {}) {
  try {
    pastikanTabel()
    getDb().prepare(
      `INSERT INTO group_activity (chatId, senderJid, hari, pesan, media, tautan, kata, updatedAt)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?)
       ON CONFLICT(chatId, senderJid, hari)
       DO UPDATE SET pesan = pesan + 1, media = media + excluded.media, tautan = tautan + excluded.tautan,
                     kata = kata + excluded.kata, updatedAt = excluded.updatedAt`
    ).run(chatId, senderJid, HARI_INI(), info.media ? 1 : 0, info.tautan ? 1 : 0, info.kata || 0, Date.now())
  } catch {
    // pencatatan nggak boleh nyusahin pesan user
  }
}

export function ringkasAktivitas(chatId, opts = {}) {
  try {
    pastikanTabel()
    const hari = opts.hari || 1
    const daftar = getDb()
      .prepare(
        `SELECT senderJid, SUM(pesan) AS pesan, SUM(media) AS media, SUM(tautan) AS tautan, SUM(kata) AS kata
         FROM group_activity
         WHERE chatId = ? AND hari >= date('now', ?)
         GROUP BY senderJid ORDER BY pesan DESC`
      ).all(chatId, `-${hari} day`)
    const total = getDb()
      .prepare(
        `SELECT COUNT(DISTINCT senderJid) AS orang, COALESCE(SUM(pesan),0) AS pesan,
                COALESCE(SUM(media),0) AS media, COALESCE(SUM(tautan),0) AS tautan, COALESCE(SUM(kata),0) AS kata
         FROM group_activity WHERE chatId = ? AND hari >= date('now', ?)`
      ).get(chatId, `-${hari} day`)
    const jam = getDb()
      .prepare(
        `SELECT substr(datetime(updatedAt/1000,'unixepoch','localtime'),12,2) AS jam, SUM(pesan) AS n
         FROM group_activity WHERE chatId = ? AND hari >= date('now', ?)
         GROUP BY jam ORDER BY n DESC LIMIT 3`
      ).all(chatId, `-${hari} day`)
    return { daftar, total, jam }
  } catch {
    return { daftar: [], total: { orang: 0, pesan: 0, media: 0, tautan: 0, kata: 0 }, jam: [] }
  }
}

/* ============================ feedback ============================ */
export function simpanFeedback({ senderJid, nama, chatId, isi, jenis = 'saran' }) {
  pastikanTabel()
  const r = getDb()
    .prepare('INSERT INTO feedback (senderJid, nama, chatId, isi, jenis, dibuat) VALUES (?, ?, ?, ?, ?, ?)')
    .run(senderJid || '', nama || '', chatId || '', isi, jenis, Date.now())
  return Number(r.lastInsertRowid)
}

export function tandaiTerkirim(id) {
  try {
    getDb().prepare('UPDATE feedback SET dikirimOwner = 1 WHERE id = ?').run(id)
  } catch {}
}

export function daftarFeedback(limit = 20) {
  try {
    pastikanTabel()
    return getDb().prepare('SELECT * FROM feedback ORDER BY dibuat DESC LIMIT ?').all(Math.min(limit, 100))
  } catch {
    return []
  }
}

export function jumlahFeedback() {
  try {
    pastikanTabel()
    return getDb().prepare('SELECT COUNT(*) AS n FROM feedback').get().n
  } catch {
    return 0
  }
}

/* ============================ handler events ============================ */
function teksDari(message) {
  if (!message) return ''
  const m = message.extendedTextMessage || message.conversation || message.imageMessage || message.videoMessage || message.documentMessage
  if (!m) return ''
  return typeof m === 'string' ? m : (m.text || m.caption || '')
}

function tipeMedia(message) {
  return ['imageMessage', 'videoMessage', 'stickerMessage', 'documentMessage', 'audioMessage'].some((k) => message?.[k])
}

export function attachPengawasGrupHandler(conn) {
  if (!conn?.ev?.on) return conn

  conn.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return

    for (const raw of messages) {
      try {
        const chat = raw.key?.remoteJid
        if (!chat || !chat.endsWith('@g.us') || raw.key?.fromMe) continue
        const isi = teksDari(raw.message)
        const sender = raw.key?.participant || `${normalizeNumber(conn.user?.id || '')}@s.whatsapp.net`

        if (isi || tipeMedia(raw.message)) {
          const kata = isi ? isi.trim().split(/\s+/).length : 0
          catatAktivitas(chat, sender, { media: tipeMedia(raw.message), tautan: /https?:\/\/\S+/i.test(isi), kata })
        }

        // FAQ: jangan nyahut kalau pesannya command bot
        if (!isi || isi.startsWith('/') || isi.startsWith('.') || isi.startsWith('#')) continue
        const faq = cariFaq(chat, isi)
        if (!faq) continue

        await conn.sendMessage(chat, { text: `🤖 *Jawaban otomatis*\n\n${faq.jawaban}\n\n_${mintamaaf(faq.pola)}_` }, { quoted: raw })
      } catch (err) {
        console.log(`  \x1b[33m⚠\x1b[0m  Pengawas grup: ${err?.message || err}`)
      }
    }
  })

  return conn
}

const mintamaaf = (pola) => `Kalau kurang pas, balas pertanyaan aslinya ya (FAQ: "${pola}")`

export default {
  pastikanTabel, faqAktif, setFaqAktif, tambahFaq, hapusFaq, daftarFaq, cariFaq, cocokFaq,
  catatAktivitas, ringkasAktivitas,
  simpanFeedback, daftarFeedback, jumlahFeedback, tandaiTerkirim,
  attachPengawasGrupHandler,
}