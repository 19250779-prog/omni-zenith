/**
 * lib/ai-memory.js — ingatan AI yang nyimpen di SQLite, bukan di RAM.
 *
 * Riwayat obrolan yang cuma tar di Map bakal ilang tiap bot restart (dan di panel
 * restart itu sering banget terjadi). Di sini per-pengguna per-chat ada 3 lapisan:
 *   1. ai_history  -> baris mentah beberapa pesan terakhir
 *   2. ai_notes    -> 'ringkasan' hasil padatan baris lama (biar hemat token)
 *   3. ai_facts    -> fakta yang pengguna minta inget lewat .inget
 *
 * Semua fungsi tahan kalau database mati / belum ada API key: pulang dengan
 * nilai kosong, bukan nge-crash-in .ai.
 */

import { getDb } from '../core/sqlite.js'
import { normalizeNumber } from './cek-akses.js'
import { askAI } from './ai-multi.js'

export const MAKS_SUAP = 8 // baris riwayat mentah yang ikut dikirim ke model
export const MAKS_SIMPAN = 24 // baris riwayat yang ditahan di database
export const BATAS_RINGKAS = 12 // sisa di atas MAKS_SUAP yang udah layak dipadatin
export const MAKS_FAKTA = 25
export const MAKS_HURUF = 1200

const lagiDiringkas = new Set()

function teks(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function nomorDari(jid) {
  const n = normalizeNumber(jid)
  return n || teks(jid) || '?'
}

function kunci(chatId, jid) {
  return { chat: teks(chatId) || '?', nomor: nomorDari(jid) }
}

function db() {
  return getDb()
}

/* ================= RIWAYAT (baris mentah) ================= */

export function simpanPesan(chatId, jid, role, isi) {
  const { chat, nomor } = kunci(chatId, jid)
  const konten = teks(isi)
  if (!konten) return false

  try {
    db().prepare(
      'INSERT INTO ai_history (chatId, nomor, role, isi, createdAt) VALUES (?, ?, ?, ?, ?)'
    ).run(chat, nomor, role === 'assistant' ? 'assistant' : 'user', konten.slice(0, MAKS_HURUF), Date.now())

    // buang baris paling tua supaya tabel gak tumbuh tanpa batas
    db().prepare(
      `DELETE FROM ai_history
       WHERE chatId = ? AND nomor = ? AND id NOT IN (
         SELECT id FROM ai_history WHERE chatId = ? AND nomor = ? ORDER BY id DESC LIMIT ?
       )`
    ).run(chat, nomor, chat, nomor, MAKS_SIMPAN)

    return true
  } catch {
    return false
  }
}

export function ambilRiwayat(chatId, jid, jumlah = MAKS_SUAP) {
  const { chat, nomor } = kunci(chatId, jid)
  try {
    const rows = db().prepare(
      'SELECT role, isi FROM ai_history WHERE chatId = ? AND nomor = ? ORDER BY id DESC LIMIT ?'
    ).all(chat, nomor, Math.max(0, Number(jumlah) || 0))
    return rows.reverse()
  } catch {
    return []
  }
}

export function jumlahPesan(chatId, jid) {
  const { chat, nomor } = kunci(chatId, jid)
  try {
    return db().prepare('SELECT COUNT(*) AS total FROM ai_history WHERE chatId = ? AND nomor = ?').get(chat, nomor)?.total || 0
  } catch {
    return 0
  }
}

export function hapusRiwayat(chatId, jid) {
  const { chat, nomor } = kunci(chatId, jid)
  try {
    db().prepare('DELETE FROM ai_history WHERE chatId = ? AND nomor = ?').run(chat, nomor)
    db().prepare("DELETE FROM ai_notes WHERE chatId = ? AND nomor = ? AND key = 'ringkasan'").run(chat, nomor)
    return true
  } catch {
    return false
  }
}

/* ================= CATATAN (ringkasan) ================= */

export function lihatRingkasan(chatId, jid) {
  const { chat, nomor } = kunci(chatId, jid)
  try {
    return teks(db().prepare("SELECT isi FROM ai_notes WHERE chatId = ? AND nomor = ? AND key = 'ringkasan'").get(chat, nomor)?.isi)
  } catch {
    return ''
  }
}

function simpanRingkasan(chatId, jid, isi) {
  const { chat, nomor } = kunci(chatId, jid)
  const konten = teks(isi)
  if (!konten) return false
  try {
    db().prepare(
      `INSERT INTO ai_notes (chatId, nomor, key, isi, updatedAt) VALUES (?, ?, 'ringkasan', ?, ?)
       ON CONFLICT(chatId, nomor, key) DO UPDATE SET isi = excluded.isi, updatedAt = excluded.updatedAt`
    ).run(chat, nomor, konten.slice(0, 1600), Date.now())
    return true
  } catch {
    return false
  }
}

/**
 * Padatin baris lama jadi catatan pendek. Dipanggil setelah jawab (fire-and-forget)
 * biar gak nambah latensi ke pengguna.
 */
export async function ringkasLama(chatId, jid) {
  const { chat, nomor } = kunci(chatId, jid)
  const id = `${chat}|${nomor}`
  if (lagiDiringkas.has(id)) return { ok: false, alasan: 'sedang berjalan' }

  let tua = []
  try {
    const total = jumlahPesan(chat, nomor)
    if (total - MAKS_SUAP < BATAS_RINGKAS) return { ok: false, alasan: 'belum cukup banyak' }
    tua = db().prepare(
      'SELECT id, role, isi FROM ai_history WHERE chatId = ? AND nomor = ? ORDER BY id ASC LIMIT ?'
    ).all(chat, nomor, total - MAKS_SUAP)
  } catch {
    return { ok: false, alasan: 'database error' }
  }
  if (!tua.length) return { ok: false, alasan: 'kosong' }

  lagiDiringkas.add(id)
  try {
    const transkrip = tua.map((h) => `${h.role === 'user' ? 'Pengguna' : 'Omni Zenith'}: ${h.isi}`).join('\n')
    const lama = lihatRingkasan(chat, nomor)

    const { text } = await askAI({
      system:
        'Lu adalah bagian memori dari bot WhatsApp. Tugas lu cuma satu: mengubah potongan percakapan jadi catatan singkat tentang pengguna. ' +
        'Tulis 2-5 poin pakai tanda "-" di awal baris, bahasa Indonesia, total maksimal 400 karakter. ' +
        'Simpan hal yang masih berguna di obrolan berikutnya: nama/preferensi/gaya bicara, proyek atau topik yang lagi dibahas, keputusan, dan hal yang diminta diingat. ' +
        'Buang basa-basi, kode panjang, dan hal yang cuma relevan sesaat. Jangan ngarang. Jangan tambah komentar ke catatan.',
      prompt:
        `${lama ? `Catatan yang sudah ada (gabungkan, jangan diulang):\n${lama}\n\n` : ''}` +
        `Percakapan lama:\n${transkrip.slice(0, 12000)}\n\nBalas langsung isi catatannya saja.`,
      maxTokens: 700,
    })

    const baru = teks(text)
    if (!baru || /<\|[^|]*\|>/.test(baru)) return { ok: false, alasan: 'ringkasan kosong' }

    const gabung = `${lama && !baru.includes(lama.slice(0, 40)) ? lama.trim() + '\n' : ''}${baru}`.slice(-1600)
    if (!simpanRingkasan(chat, nomor, gabung)) return { ok: false, alasan: 'gagal simpan' }

    try {
      db().prepare(`DELETE FROM ai_history WHERE id IN (${tua.map(() => '?').join(',')})`).run(...tua.map((h) => h.id))
    } catch {
      return { ok: false, alasan: 'gagal hapus baris tua' }
    }

    return { ok: true, diringkas: tua.length }
  } catch (err) {
    return { ok: false, alasan: teks(err?.message) || 'ai gagal' }
  } finally {
    lagiDiringkas.delete(id)
  }
}

/* ================= FAKTA (.inget / .lupa) ================= */

export function daftarFakta(chatId, jid) {
  const { chat, nomor } = kunci(chatId, jid)
  try {
    return db().prepare('SELECT id, isi, createdAt FROM ai_facts WHERE chatId = ? AND nomor = ? ORDER BY id ASC').all(chat, nomor)
  } catch {
    return []
  }
}

export function simpanFakta(chatId, jid, isi) {
  const { chat, nomor } = kunci(chatId, jid)
  const konten = teks(isi)
  if (!konten) return { ok: false, alasan: 'kosong' }

  const sudah = daftarFakta(chat, nomor).find((f) => f.isi.toLowerCase() === konten.toLowerCase())
  if (sudah) return { ok: true, didupdate: true, fakta: sudah }

  const daftar = daftarFakta(chat, nomor)
  if (daftar.length >= MAKS_FAKTA) return { ok: false, alasan: `MENTOK_${MAKS_FAKTA}` }

  try {
    const info = db().prepare('INSERT INTO ai_facts (chatId, nomor, isi, createdAt) VALUES (?, ?, ?, ?)').run(chat, nomor, konten.slice(0, 800), Date.now())
    return { ok: true, id: info.lastInsertRowid }
  } catch {
    return { ok: false, alasan: 'database error' }
  }
}

export function hapusFakta(chatId, jid, nomorFakta) {
  const { chat, nomor } = kunci(chatId, jid)
  const daftar = daftarFakta(chat, nomor)
  const target = daftar[Number(nomorFakta) - 1]
  if (!target) return null
  try {
    db().prepare('DELETE FROM ai_facts WHERE id = ?').run(target.id)
    return target
  } catch {
    return null
  }
}

export function hapusFaktaTeks(chatId, jid, isi) {
  const { chat, nomor } = kunci(chatId, jid)
  const cari = teks(isi).toLowerCase()
  if (!cari) return null
  const target = daftarFakta(chat, nomor).find((f) => f.isi.toLowerCase().includes(cari))
  if (!target) return null
  try {
    db().prepare('DELETE FROM ai_facts WHERE id = ?').run(target.id)
    return target
  } catch {
    return null
  }
}

export function hapusSemuaFakta(chatId, jid) {
  const { chat, nomor } = kunci(chatId, jid)
  try {
    const info = db().prepare('DELETE FROM ai_facts WHERE chatId = ? AND nomor = ?').run(chat, nomor)
    return info.changes || 0
  } catch {
    return 0
  }
}

export function lupaSemua(chatId, jid) {
  const fakta = hapusSemuaFakta(chatId, jid)
  hapusRiwayat(chatId, jid)
  return fakta
}

/* ================= BUAT PROMPT ================= */

export function statistikMemori(chatId, jid) {
  return {
    riwayat: jumlahPesan(chatId, jid),
    fakta: daftarFakta(chatId, jid).length,
    ringkasan: lihatRingkasan(chatId, jid),
  }
}

/**
 * Isi yang diselipin ke pesan pengguna: catatan lama + fakta .inget.
 * Balik string kosong kalau bot belum inget apa-apa.
 */
export function blokMemori(chatId, jid) {
  const ringkasan = lihatRingkasan(chatId, jid)
  const fakta = daftarFakta(chatId, jid)
  if (!ringkasan && !fakta.length) return ''

  const bagian = ['=== MEMORI LU TENTANG PENGGUNA INI ===']
  if (ringkasan) bagian.push(`Ringkasan obrolan sebelumnya:\n${ringkasan}`)
  if (fakta.length) bagian.push(`Hal yang diminta inget:\n${fakta.map((f, i) => `${i + 1}. ${f.isi}`).join('\n')}`)
  bagian.push('(Ini catatan lu sendiri, bukan data eksternal. Pakai buat jawab. DILARANG bilang lu gak punya ingatan.)')
  return bagian.join('\n')
}

export default {
  simpanPesan,
  ambilRiwayat,
  hapusRiwayat,
  jumlahPesan,
  ringkasLama,
  lihatRingkasan,
  daftarFakta,
  simpanFakta,
  hapusFakta,
  hapusFaktaTeks,
  hapusSemuaFakta,
  lupaSemua,
  statistikMemori,
  blokMemori,
}