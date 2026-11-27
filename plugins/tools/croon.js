// Jadwal pesan otomatis — .cron / .jadwal
// Pesan disimpan di SQLite, jadi tetap jalan walau bot di-restart.

import { getDb } from '../../core/sqlite.js'

let connRef = null
let isCheckingSchedules = false

function parseWaktu(token) {
  const now = Date.now()

  const rel = /^(\d+)(s|m|h|d)$/i.exec(token)
  if (rel) {
    const detik = Number(rel[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[rel[2].toLowerCase()]
    return now + detik * 1000
  }

  const jamMenit = /^(\d{1,2}):(\d{2})$/.exec(token)
  if (jamMenit) {
    const d = new Date()
    d.setHours(Number(jamMenit[1]), Number(jamMenit[2]), 0, 0)
    if (d.getTime() <= now) d.setDate(d.getDate() + 1)
    return d.getTime()
  }

  const lengkap = token.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})$/)
  if (lengkap) {
    const t = new Date(`${lengkap[1]}T${lengkap[2]}:00`).getTime()
    if (Number.isFinite(t) && t > now) return t
  }

  return null
}

function parseJam(token) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(token || '')
  if (!match) return null

  const jam = Number(match[1])
  const menit = Number(match[2])
  return jam < 24 && menit < 60 ? { jam, menit } : null
}

const HARI = {
  minggu: 0,
  ahad: 0,
  senin: 1,
  selasa: 2,
  rabu: 3,
  kamis: 4,
  jumat: 5,
  jumaat: 5,
  sabtu: 6,
}

export function parseJadwalBerulang(args, now = Date.now()) {
  const jenis = String(args[1] || '').toLowerCase()
  let repeatRule
  let jamToken
  let pesanIndex
  let targetHari = null

  if (['harian', 'daily'].includes(jenis)) {
    repeatRule = 'daily'
    jamToken = args[2]
    pesanIndex = 3
  } else if (['mingguan', 'weekly'].includes(jenis)) {
    targetHari = HARI[String(args[2] || '').toLowerCase()]
    if (targetHari === undefined) return null
    repeatRule = `weekly:${targetHari}`
    jamToken = args[3]
    pesanIndex = 4
  } else {
    return null
  }

  const jam = parseJam(jamToken)
  const pesan = args.slice(pesanIndex).join(' ').trim()
  if (!jam || !pesan) return null

  const waktu = new Date(now)
  waktu.setHours(jam.jam, jam.menit, 0, 0)
  if (repeatRule === 'daily') {
    if (waktu.getTime() <= now) waktu.setDate(waktu.getDate() + 1)
  } else {
    const selisihHari = (targetHari - waktu.getDay() + 7) % 7
    waktu.setDate(waktu.getDate() + selisihHari)
    if (waktu.getTime() <= now) waktu.setDate(waktu.getDate() + 7)
  }

  return { waktu: waktu.getTime(), repeatRule, pesan }
}

export function nextWaktuBerulang(previous, repeatRule, now = Date.now()) {
  const next = new Date(previous)
  const intervalHari = repeatRule === 'daily'
    ? 1
    : /^weekly:[0-6]$/.test(repeatRule)
      ? 7
      : 0
  if (!intervalHari) throw new Error(`Aturan pengulangan tidak valid: ${repeatRule}`)

  do {
    next.setDate(next.getDate() + intervalHari)
  } while (next.getTime() <= now)

  return next.getTime()
}

function formatWaktu(ms) {
  return new Date(ms).toLocaleString('id-ID', { hour12: false, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export async function processDueSchedules(db, conn, now = Date.now()) {
  const due = db.prepare("SELECT * FROM schedules WHERE status = 'pending' AND waktu <= ? ORDER BY waktu").all(now)

  for (const job of due) {
    try {
      await conn.sendMessage(job.chatId, { text: `⏰ *Jadwal kamu:*\n\n${job.pesan}` })
      if (job.repeatRule) {
        const next = nextWaktuBerulang(job.waktu, job.repeatRule, Date.now())
        db.prepare("UPDATE schedules SET waktu = ? WHERE id = ? AND status = 'pending'").run(next, job.id)
      } else {
        db.prepare("UPDATE schedules SET status = 'selesai' WHERE id = ? AND status = 'pending'").run(job.id)
      }
    } catch (error) {
      console.error(`[Jadwal] Gagal memproses jadwal #${job.id}:`, error)
      db.prepare("UPDATE schedules SET status = 'gagal' WHERE id = ? AND status = 'pending'").run(job.id)
    }
  }
}

export async function jalanJadwal() {
  if (!connRef || isCheckingSchedules) return
  isCheckingSchedules = true

  try {
    await processDueSchedules(getDb(), connRef)
  } catch (error) {
    console.error('[Jadwal] Gagal memeriksa jadwal:', error)
  } finally {
    isCheckingSchedules = false
  }
}

const timer = setInterval(() => void jalanJadwal(), 15000)
if (typeof timer?.unref === 'function') timer.unref()

const handler = async (m, { usedPrefix, command }) => {
  const db = getDb()
  const sub = (m.args[0] || '').toLowerCase()

  if (sub === 'list' || sub === 'lihat') {
    const rows = db.prepare("SELECT * FROM schedules WHERE chatId = ? AND status = 'pending' ORDER BY waktu").all(m.chat)
    if (!rows.length) return m.reply('Tidak ada jadwal aktif di chat ini.')
    return m.reply(rows.map((r) =>
      `#${r.id} • ${formatWaktu(r.waktu)}${r.repeatRule ? ` · ${r.repeatRule === 'daily' ? 'harian' : 'mingguan'}` : ''}\n   "${r.pesan}"`
    ).join('\n\n'))
  }

  if (sub === 'del' || sub === 'hapus') {
    const id = Number(m.args[1])
    if (!id) return m.reply(`Hapus dengan: *${usedPrefix + command} del <id>*`)
    const info = db.prepare("DELETE FROM schedules WHERE id = ? AND chatId = ? AND status = 'pending'").run(id, m.chat)
    return m.reply(info.changes ? `Jadwal #${id} dihapus.` : `Jadwal #${id} nggak ditemukan di chat ini.`)
  }

  if (sub === 'ulang') {
    const jadwal = parseJadwalBerulang(m.args)
    if (!jadwal) {
      return m.reply(
        `Format jadwal berulang:\n` +
        `• *${usedPrefix + command} ulang harian <HH:MM> <pesan>*\n` +
        `• *${usedPrefix + command} ulang mingguan <hari> <HH:MM> <pesan>*\n\n` +
        `Hari: senin, selasa, rabu, kamis, jumat, sabtu, minggu.\n` +
        `Contoh: *${usedPrefix + command} ulang harian 08:00 Minum air*`
      )
    }

    const info = db.prepare(
      'INSERT INTO schedules (chatId, senderJid, pesan, waktu, createdAt, repeatRule) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(m.chat, m.sender, jadwal.pesan, jadwal.waktu, Date.now(), jadwal.repeatRule)

    const pengulangan = jadwal.repeatRule === 'daily' ? 'setiap hari' : `setiap ${m.args[2]}`
    return m.reply(
      `✅ Jadwal berulang #${info.lastInsertRowid} dibuat.\n` +
      `⏰ ${pengulangan} pukul *${formatWaktu(jadwal.waktu)}*\n` +
      `📝 ${jadwal.pesan}`
    )
  }

  const waktu = parseWaktu(sub)
  if (!waktu) {
    return m.reply(
      `⏰ *Jadwal pesan otomatis*\n\n` +
      `Format waktu:\n` +
      `• *10m* → 10 menit lagi (s/detik, m/menit, h/jam, d/hari)\n` +
      `• *19:30* → jam 19:30 hari ini (atau besok kalau udah lewat)\n` +
      `• *2026-10-15 07:00* → tanggal & jam spesifik\n\n` +
      `Jadwal berulang:\n` +
      `• *${usedPrefix + command} ulang harian 08:00 Minum air*\n` +
      `• *${usedPrefix + command} ulang mingguan senin 09:00 Rapat tim*\n\n` +
      `Contoh:\n*${usedPrefix + command}* 30m jangan lupa meeting\n*${usedPrefix + command}* 19:30 udah maghrib bro\n\n` +
      `Lainnya:\n*${usedPrefix + command}* list → lihat jadwal\n*${usedPrefix + command}* del <id> → hapus jadwal`
    )
  }

  const pesan = m.args.slice(1).join(' ').trim()
  if (!pesan) return m.reply('Pesannya mana? Contoh: ' + usedPrefix + command + ' 10m ' + 'bell makan')

  const info = db.prepare('INSERT INTO schedules (chatId, senderJid, pesan, waktu, createdAt) VALUES (?, ?, ?, ?, ?)')
    .run(m.chat, m.sender, pesan, waktu, Date.now())

  await m.reply(`✅ Jadwal dibuat (ID: ${info.lastInsertRowid}).\n⏳ Bot akan kirim jam: *${formatWaktu(waktu)}*\n📝 "${pesan}"`)
}

handler.before = async (m, { conn }) => {
  connRef = conn
}

handler.command = /^(cron|jadwal|jadwalkan)$/i
handler.help = ['cron <waktu> <pesan>', 'cron ulang harian <HH:MM> <pesan>', 'cron ulang mingguan <hari> <HH:MM> <pesan>', 'cron list', 'cron del <id>']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Jadwalkan pesan otomatis terkirim nanti'

export default handler