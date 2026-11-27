// Anti-spam group — deteksi flood & pesan berulang, strike 3x = kick
// Aktif per group: .antispam on/off (admin/owner)
import { getDb } from '../../core/sqlite.js'
import { isOwner } from '../../lib/cek-akses.js'

const WINDOW_MS = 5000
const MAX_PESAN = 6
const MAX_DUPLIKAT = 3
const STRIKES_KICK = 3

const riwayat = new Map() // `${chat}|${sender}` -> { waktu: [], teks: Map }

function enabled(chatId) {
  try {
    return getDb().prepare("SELECT value FROM group_settings WHERE chatId = ? AND key = 'antispam'").get(chatId)?.value === '1'
  } catch {
    return false
  }
}

function tambahStrike(chatId, sender) {
  const db = getDb()
  db.prepare(
    `INSERT INTO spam_strikes (chatId, senderJid, strikes, updatedAt) VALUES (?, ?, 1, ?)
     ON CONFLICT(chatId, senderJid) DO UPDATE SET strikes = strikes + 1, updatedAt = excluded.updatedAt`
  ).run(chatId, sender, Date.now())
  return db.prepare('SELECT strikes FROM spam_strikes WHERE chatId = ? AND senderJid = ?').get(chatId, sender)?.strikes || 1
}

async function cekAdmin(conn, chatId, sender) {
  if (await isOwner(sender, conn)) return true
  try {
    const meta = await conn.groupMetadata(chatId)
    return meta.participants.find((p) => p.id === sender)?.admin != null
  } catch {
    return false
  }
}

const handler = async (m, { conn, usedPrefix, command }) => {
  if (!m.isGroup) return m.reply('Fitur ini cuma buat di dalam group.')

  const aksi = (m.args[0] || '').toLowerCase()
  const db = getDb()

  if (aksi === 'on' || aksi === 'off') {
    if (!(await cekAdmin(conn, m.chat, m.sender))) {
      return m.reply('Only admin/owner group yang bisa setting anti-spam.')
    }
    db.prepare(
      `INSERT INTO group_settings (chatId, key, value) VALUES (?, 'antispam', ?)
       ON CONFLICT(chatId, key) DO UPDATE SET value = excluded.value`
    ).run(m.chat, aksi === 'on' ? '1' : '0')
    return m.reply(`🛡️ Anti-spam *${aksi === 'on' ? 'AKTIF' : 'MATI'}* di group ini.\n\nAturan: >${MAX_PESAN} pesan dalam ${WINDOW_MS / 1000} detik atau ${MAX_DUPLIKAT}x pesan sama → strike. ${STRIKES_KICK} strike = kick.`)
  }

  const status = db.prepare("SELECT value FROM group_settings WHERE chatId = ? AND key = 'antispam'").get(m.chat)?.value === '1'
  await m.reply(`🛡️ Anti-spam group ini: *${status ? 'AKTIF' : 'MATI'}*\n\nPakai: *${usedPrefix + command}* on/off`)
}

handler.before = async (m, { conn }) => {
  if (!m.isGroup || !enabled(m.chat)) return

  const sender = m.sender
  if (await cekAdmin(conn, m.chat, sender)) return

  const key = `${m.chat}|${sender}`
  const now = Date.now()
  let rec = riwayat.get(key)
  if (!rec) {
    rec = { waktu: [], teks: new Map() }
    riwayat.set(key, rec)
  }

  rec.waktu.push(now)
  while (rec.waktu.length && now - rec.waktu[0] > WINDOW_MS) rec.waktu.shift()

  const flood = rec.waktu.length > MAX_PESAN

  let duplikat = false
  const teks = (m.text || '').toLowerCase().trim()
  if (teks) {
    const n = (rec.teks.get(teks) || 0) + 1
    rec.teks.set(teks, n)
    if (rec.teks.size > 20) rec.teks = new Map([[teks, n]])
    duplikat = n >= MAX_DUPLIKAT
  }

  if (!flood && !duplikat) return

  riwayat.set(key, { waktu: [], teks: new Map() })

  try {
    await conn.sendMessage(m.chat, { delete: m.raw.key })
  } catch {
  }

  const strikes = tambahStrike(m.chat, sender)
  if (strikes >= STRIKES_KICK) {
    try {
      await conn.groupParticipantsUpdate(m.chat, [sender], 'remove')
      await conn.sendMessage(m.chat, { text: `👋 @${sender.split('@')[0]} dikeluarkan — spam kelewat sering (${strikes} strike).`.slice(0, 1000) })
    } catch {
    }
  } else {
    await conn.sendMessage(m.chat, {
      text: `🚨 Spam terdeteksi!\n@${sender.split('@')[0]} strike ${strikes}/${STRIKES_KICK}.\n${strikes >= STRIKES_KICK - 1 ? 'Satu kali lagi = keluar group.' : 'Kurangi speed-nya.'}`,
      mentions: [sender],
    })
  }
}

handler.command = /^(antispam|flood)$/i
handler.help = ['antispam on/off']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Deteksi spam otomatis, strike lalu kick'

export default handler