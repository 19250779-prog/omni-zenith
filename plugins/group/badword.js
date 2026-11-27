// Bad word filter — hapus pesan yang mengandung kata terlarang, strike 3x = kick
import { getDb } from '../../core/sqlite.js'
import { isOwner } from '../../lib/cek-akses.js'

const cache = new Map() // chatId -> { kata: [words], at: ts }

function daftarKata(chatId) {
  const c = cache.get(chatId)
  if (c && Date.now() - c.at < 30000) return c.kata
  let kata = []
  try {
    kata = getDb().prepare('SELECT word FROM group_badwords WHERE chatId = ?').all(chatId).map((r) => r.word.toLowerCase())
  } catch {
  }
  cache.set(chatId, { kata, at: Date.now() })
  return kata
}

function setOn(chatId, on) {
  getDb().prepare(
    `INSERT INTO group_settings (chatId, key, value) VALUES (?, 'badword', ?)
     ON CONFLICT(chatId, key) DO UPDATE SET value = excluded.value`
  ).run(chatId, on ? '1' : '0')
}

const isOn = (chatId) => {
  try {
    return getDb().prepare("SELECT value FROM group_settings WHERE chatId = ? AND key = 'badword'").get(chatId)?.value === '1'
  } catch {
    return false
  }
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
  if (!(await cekAdmin(conn, m.chat, m.sender))) return m.reply('Only admin/owner group.')

  const db = getDb()
  const aksi = (m.args[0] || '').toLowerCase()

  if (aksi === 'add' && m.args.length > 1) {
    const kata = m.args.slice(1).join(' ').toLowerCase()
    db.prepare('INSERT OR IGNORE INTO group_badwords (chatId, word) VALUES (?, ?)').run(m.chat, kata)
    cache.delete(m.chat)
    return m.reply(`🚫 Kata *"${kata}"* masuk daftar terlarang group ini.`)
  }

  if (aksi === 'del' && m.args.length > 1) {
    const kata = m.args.slice(1).join(' ').toLowerCase()
    const info = db.prepare('DELETE FROM group_badwords WHERE chatId = ? AND word = ?').run(m.chat, kata)
    cache.delete(m.chat)
    return m.reply(info.changes ? `✅ Kata *"${kata}"* dihapus dari daftar.` : `Kata itu nggak ada di daftar.`)
  }

  if (aksi === 'on' || aksi === 'off') {
    setOn(m.chat, aksi === 'on')
    return m.reply(`🚫 Badword filter *${aksi === 'on' ? 'AKTIF' : 'MATI'}*.`)
  }

  const kata = daftarKata(m.chat)
  return m.reply(
    `🚫 *Badword filter* — ${isOn(m.chat) ? 'AKTIF ✅' : 'MATI ❌'}\n\n` +
    `Daftar kata (${kata.length}):\n${kata.length ? kata.map((k) => '• ' + k).join('\n') : '(kosong)'}\n\n` +
    `Pakai:\n*${usedPrefix + command}* add <kata>\n*${usedPrefix + command}* del <kata>\n*${usedPrefix + command}* on/off`
  )
}

handler.before = async (m, { conn }) => {
  if (!m.isGroup || !isOn(m.chat) || !m.text) return
  if (await cekAdmin(conn, m.chat, m.sender)) return

  const teks = m.text.toLowerCase()
  const kena = daftarKata(m.chat).find((k) => teks.includes(k))
  if (!kena) return

  try {
    await conn.sendMessage(m.chat, { delete: m.raw.key })
  } catch {
  }

  const db = getDb()
  db.prepare(
    `INSERT INTO spam_strikes (chatId, senderJid, strikes, updatedAt) VALUES (?, ?, 1, ?)
     ON CONFLICT(chatId, senderJid) DO UPDATE SET strikes = strikes + 1, updatedAt = excluded.updatedAt`
  ).run(m.chat, m.sender, Date.now())
  const strikes = db.prepare('SELECT strikes FROM spam_strikes WHERE chatId = ? AND senderJid = ?').get(m.chat, m.sender)?.strikes || 1

  if (strikes >= 3) {
    try {
      await conn.groupParticipantsUpdate(m.chat, [m.sender], 'remove')
    } catch {
    }
    await conn.sendMessage(m.chat, { text: `👋 @${m.sender.split('@')[0]} kick — 3x pakai kata terlarang "${kena}".`, mentions: [m.sender] })
  } else {
    await conn.sendMessage(m.chat, { text: `🚫 @${m.sender.split('@')[0]} hapus kata terlarang ya. Strike ${strikes}/3.`, mentions: [m.sender] })
  }
}

handler.command = /^(badword|kataharam|bawar)$/i
handler.help = ['badword add/del/on/off/list']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Filter kata terlarang per group'

export default handler