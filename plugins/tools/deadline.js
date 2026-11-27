// Pengingat tenggat: deadline tugas/seminar + masa berlaku dokumen (SIM/STNK/pajak).
// Bot nge-chat sendiri H-7 / H-3 / H-1 / hari-H, data di SQLite jadi aman pas restart.

import { getDb } from '../../core/sqlite.js'

const HARI = 86400000
const ZONA = 'Asia/Jakarta'

let connRef = null

const KATEGORI = {
  tugas: [3, 1, 0],
  kerja: [3, 1, 0],
  seminar: [1, 0],
  acara: [1, 0],
  tagihan: [7, 3, 1, 0],
  dokumen: [7, 3, 1, 0],
  pajak: [7, 3, 1, 0],
}

function pastiinTabel() {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS deadline_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jid TEXT NOT NULL,
      chatId TEXT NOT NULL,
      nama TEXT NOT NULL,
      kategori TEXT NOT NULL DEFAULT 'tugas',
      jatuhTempo INTEGER NOT NULL,
      pengingat TEXT NOT NULL DEFAULT '',
      terkirim TEXT NOT NULL DEFAULT '',
      createdAt INTEGER NOT NULL,
      selesai INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_deadline_items ON deadline_items (jatuhTempo, selesai);
  `)
}

const ambilAngka = (n) => String(n || '').replace(/\D/g, '')

function ejaBulan(i) {
  return ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][i]
}

function tanggalWIB(ms) {
  const d = new Date(ms)
  const jam = d.toLocaleString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: ZONA })
  return `${d.getDate()} ${ejaBulan(d.getMonth())} ${d.getFullYear()} · ${jam} WIB`
}

// besok + n hari, jam 23:59 lokal biar seharian masih kekejar
function hariBesok(tambahan) {
  const d = new Date()
  d.setDate(d.getDate() + 1 + tambahan)
  d.setHours(23, 59, 0, 0)
  return d.getTime()
}

// '20/11/2026 19:00' | '2026-11-20' | 'besok' | 'lusa' | '5hari'
function bacaTanggal(teks) {
  const t = String(teks || '').trim().toLowerCase()
  if (!t) return 0

  if (t === 'besok') return hariBesok(0)
  if (t === 'lusa') return hariBesok(1)

  const relative = /^(\d+)\s*(h|hr|hari|d|day)$/.exec(t)
  if (relative) return hariBesok(Number(relative[1]) - 1)

  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ ,]+(\d{1,2})[:.](\d{2}))?/)
  if (iso) {
    const jam = iso[4] ? String(iso[4]).padStart(2, '0') : '23'
    const d = new Date(`${iso[1]}-${String(iso[2]).padStart(2, '0')}-${String(iso[3]).padStart(2, '0')}T${jam}:${iso[5] || '00'}:00`)
    return Number.isFinite(d.getTime()) ? d.getTime() : 0
  }

  const id = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?(?:[ ,]+(\d{1,2})[:.](\d{2}))?/)
  if (id) {
    const tahun = id[3] ? (Number(id[3]) < 100 ? 2000 + Number(id[3]) : Number(id[3])) : new Date().getFullYear()
    const jam = id[4] ? String(id[4]).padStart(2, '0') : '23'
    const d = new Date(`${tahun}-${String(id[2]).padStart(2, '0')}-${String(id[1]).padStart(2, '0')}T${jam}:${id[5] || '00'}:00`)
    if (!Number.isFinite(d.getTime())) return 0
    if (!id[3] && d.getTime() < Date.now() - HARI) d.setFullYear(d.getFullYear() + 1)
    return d.getTime()
  }

  return 0
}

const sisaHari = (ms) => Math.ceil((ms - Date.now()) / HARI)

const labelSisa = (hari) => (hari <= 0 ? 'HARI-H' : hari === 1 ? 'H-1' : `H-${hari}`)

async function kirimPengingat() {
  if (!connRef) return
  pastiinTabel()

  const db = getDb()
  const rows = db
    .prepare('SELECT * FROM deadline_items WHERE selesai = 0 AND jatuhTempo >= ? ORDER BY jatuhTempo')
    .all(Date.now() - 3 * HARI)

  for (const r of rows) {
    const leads = String(r.pengingat || '').split(',').map(Number).filter((n) => Number.isFinite(n))
    const sudah = String(r.terkirim || '').split(',').filter(Boolean)
    let kena = false

    for (const n of leads) {
      if (Date.now() >= r.jatuhTempo - n * HARI && !sudah.includes(String(n))) {
        sudah.push(String(n))
        kena = true
      }
    }
    if (!kena) continue

    const hari = sisaHari(r.jatuhTempo)
    const teks = [
      hari < 0 ? `🔴 *LEWAT ${Math.abs(hari)} hari*` : `⏰ *${labelSisa(hari)}*`,
      `📌 ${r.nama}`,
      `🏷️ ${r.kategori}`,
      `🗓️ ${tanggalWIB(r.jatuhTempo)}`,
      '',
      hari <= 1 ? '_Tinggal sedikit, kerjain sekarang._' : '_Kalau udah beres: .deadline selesai ' + r.id + '_',
    ].join('\n')

    try {
      await connRef.sendMessage(r.chatId || r.jid, { text: teks })
    } catch {}

    db.prepare('UPDATE deadline_items SET terkirim = ? WHERE id = ?').run(sudah.join(','), r.id)
  }
}

const timer = setInterval(() => {
  try {
    kirimPengingat().catch(() => {})
  } catch {}
}, 60000)
if (typeof timer?.unref === 'function') timer.unref()

const handler = async (m, { args, usedPrefix, command }) => {
  const sub = (args[0] || '').toLowerCase()

  try {
    pastiinTabel()
  } catch (err) {
    return m.reply(`❌ Database belum siap: ${err?.message || err}`)
  }

  const db = getDb()

  if (sub === 'list' || sub === 'lihat') {
    const rows = db
      .prepare('SELECT * FROM deadline_items WHERE jid = ? AND selesai = 0 ORDER BY jatuhTempo LIMIT 20')
      .all(m.sender)

    if (!rows.length) return m.reply(`Belum ada pengingat.\nTambah: *${usedPrefix}${command} judul | 20/11/2026*`)

    return m.reply(
      `🗂️ *Pengingat kamu* (${rows.length})\n\n` +
        rows.map((r) => `#${r.id} ${r.nama}\n   ${labelSisa(sisaHari(r.jatuhTempo))} · ${tanggalWIB(r.jatuhTempo)} · ${r.kategori}`).join('\n\n') +
        `\n\nBeres: *${usedPrefix}${command} selesai <id>* · Hapus: *${usedPrefix}${command} del <id>*`
    )
  }

  if (sub === 'del' || sub === 'hapus') {
    const id = Number(ambilAngka(args[1]))
    if (!id) return m.reply(`Hapus: *${usedPrefix}${command} del <id>*`)
    const info = db.prepare('DELETE FROM deadline_items WHERE id = ? AND jid = ?').run(id, m.sender)
    return m.reply(info.changes ? `🗑️ Pengingat #${id} dihapus.` : `#${id} nggak ditemukan di daftar kamu.`)
  }

  if (sub === 'selesai' || sub === 'done') {
    const id = Number(ambilAngka(args[1]))
    if (!id) return m.reply(`Tandai beres: *${usedPrefix}${command} selesai <id>*`)
    const info = db.prepare('UPDATE deadline_items SET selesai = 1 WHERE id = ? AND jid = ?').run(id, m.sender)
    return m.reply(info.changes ? `✅ Pengingat #${id} ditandai selesai.` : `#${id} nggak ditemukan di daftar kamu.`)
  }

  if (sub === 'atur') {
    const id = Number(ambilAngka(args[1]))
    const leads = String(args[2] || '').split(/[ ,]+/).map((n) => Number(ambilAngka(n))).filter((n) => Number.isFinite(n) && n >= 0 && n <= 90)
    if (!id || !leads.length) return m.reply(`Atur kapan diingatkan:\n*${usedPrefix}${command} atur <id> 7,3,1*`)
    const info = db.prepare('UPDATE deadline_items SET pengingat = ?, terkirim = \'\' WHERE id = ? AND jid = ?').run(leads.sort((a, b) => b - a).join(','), id, m.sender)
    return m.reply(info.changes ? `⏰ Pengingat #${id}: H-${leads.sort((a, b) => b - a).join(' / H-')}` : `#${id} nggak ditemukan.`)
  }

  const potong = String(args.join(' ')).split('|')
  const nama = potong[0].trim()
  const tanggal = bacaTanggal(potong[1] || '')

  if (!nama || nama.toLowerCase() === 'bantu') {
    return m.reply(
      `⏰ *Pengingat tenggat & dokumen*\n\n` +
        `Pakai:\n` +
        `• *${usedPrefix}${command} judul | tanggal*\n` +
        `• *${usedPrefix}dokumen SIM | 05/11/2026*\n\n` +
        `Format tanggal: *20/11/2026*, *2026-11-20*, *20/11 19:00*, *besok*, *lusa*, *5hari*\n` +
        `Dokumen/tagihan diingetin H-7/H-3/H-1/hari-H, tugas H-3/H-1/hari-H.\n\n` +
        `Lainnya:\n` +
        `• *${usedPrefix}${command} list*\n` +
        `• *${usedPrefix}${command} atur <id> 7,1*\n` +
        `• *${usedPrefix}${command} selesai <id>*\n` +
        `• *${usedPrefix}${command} del <id>*`
    )
  }

  if (!tanggal) return m.reply(`🗓️ Tanggal nggak kebaca: *${potong[1] || '(kosong)'}*\nContoh: *${usedPrefix}${command} ${nama} | 20/11/2026*`)
  if (tanggal < Date.now() - HARI) return m.reply('🗓️ Itu tanggal lama. Minimal besok, bro.')

  const kata = `${nama} ${sub} ${command}`.toLowerCase()
  const kategori = /sim|stnk|pajak|npwp|paspor|sertifikat|lisensi|tagihan|invoice|spp|cicilan|dokumen/.test(kata)
    ? 'dokumen'
    : /seminar|webinar|acara|ulang tahun|meet|event/.test(kata)
      ? 'seminar'
      : /kerja|kantor|rapat|report|tugas|skripsi|prd|deadline/.test(kata)
        ? 'kerja'
        : 'tugas'

  const leads = KATEGORI[kategori] || KATEGORI.tugas
  const info = db
    .prepare('INSERT INTO deadline_items (jid, chatId, nama, kategori, jatuhTempo, pengingat, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(m.sender, m.chat, nama.slice(0, 90), kategori, tanggal, leads.join(','), Date.now())

  return m.reply(
    `✅ Pengingat #${info.lastInsertRowid} disimpan\n\n` +
      `📌 ${nama}\n🗓️ ${tanggalWIB(tanggal)}\n🏷️ ${kategori}\n` +
      `⏰ Diingetin H-${leads.join(' / H-')} di chat ini.`
  )
}

handler.before = async (m, { conn }) => {
  connRef = conn
}

handler.command = /^(deadline|tenggat|dokumen)$/i
handler.help = ['deadline <judul> | <tanggal>', 'deadline list', 'deadline atur <id> 7,1']
handler.menuHelp = handler.help
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Simpan deadline tugas atau masa berlaku dokumen, bot nge-chat H-7/H-3/H-1/hari-H'

export default handler