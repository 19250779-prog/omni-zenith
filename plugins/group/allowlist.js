/**
 * .allowlist @user — daftar member yang bebas dari moderasi bot
 * (anticaps, slowmode, mute). Bukan whitelist command.
 */

import { isOwner, normalizeNumber } from '../../lib/cek-akses.js'
import { isGroupAdmin } from '../../lib/akses-grup.js'
import { getTargetJids } from '../../lib/target-user.js'
import { addAllowlist, removeAllowlist, daftarAllowlist, catatAudit } from '../../core/moderasi-grup.js'

const handler = async (m, { conn, usedPrefix, command }) => {
  if (!m.isGroup) return m.reply('Fitur allowlist cuma bisa dipakai di dalam group.')
  if (!(await isOwner(m.sender, conn)) && !(await isGroupAdmin(conn, m.chat, m.sender))) {
    return m.reply('Perintah ini cuma bisa diatur owner bot atau admin group.')
  }

  const args = [...(m.args || [])]
  const sub = String(args[0] || '').toLowerCase()

  if (!args.length || ['list', 'daftar'].includes(sub)) {
    const daftar = daftarAllowlist(m.chat)
    if (!daftar.length) return m.reply(`✅ Allowlist kosong.\nTambahin: *${usedPrefix}${command} @user*`)

    let meta = null
    try { meta = await conn.groupMetadata(m.chat) } catch { }

    const { findParticipant } = await import('../../lib/akses-grup.js')
    const isi = daftar.map((row, i) => {
      const p = meta ? findParticipant(meta, `${row.nomor}@s.whatsapp.net`) : null
      const nama = p?.name || p?.notify || `+${row.nomor}`
      return `${i + 1}. ${nama} (@${row.nomor})`
    }).join('\n')

    return m.reply(
      `🛡️ *Allowlist moderasi:*\n\n${isi}\n\nMember di daftar ini bebas dari anticaps/slowmode/mute.\nHapus: *${usedPrefix}${command} del @user*`
    )
  }

  const hapus = ['del', 'hapus', 'remove', 'rm'].includes(sub)
  if (hapus) args.shift()

  let targets = getTargetJids(m)
  if (!targets.length && /^\d{7,15}$/.test(String(args[0] || '').replace(/[^\d]/g, ''))) {
    const nomor = String(args.shift()).replace(/[^\d]/g, '')
    targets = [`${nomor}@s.whatsapp.net`]
  }

  if (!targets.length) {
    return m.reply(
      hapus
        ? `Reply atau mention orangnya: *${usedPrefix}${command} del @user*`
        : `Reply atau mention orangnya: *${usedPrefix}${command} @user*`
    )
  }

  const hasil = []
  for (const jid of targets) {
    const nomor = normalizeNumber(jid)
    if (!nomor) continue

    if (hapus) {
      const ok = removeAllowlist(m.chat, nomor)
      if (ok) catatAudit({ chatId: m.chat, aksi: 'allowlist del', target: nomor, oleh: m.sender })
      hasil.push(ok ? `✅ @${nomor} dihapus dari allowlist.` : `ℹ️ @${nomor} emang nggak ada di allowlist.`)
    } else {
      addAllowlist(m.chat, nomor, normalizeNumber(m.sender))
      catatAudit({ chatId: m.chat, aksi: 'allowlist add', target: nomor, oleh: m.sender })
      hasil.push(`🛡️ @${nomor} masuk allowlist — bebas dari anticaps/slowmode/mute.`)
    }
  }

  return conn.sendMessage(m.chat, { text: hasil.join('\n\n').slice(0, 3000), mentions: targets }, { quoted: m.raw })
}

handler.command = /^(allowlist)$/i
handler.help = ['allowlist @user', 'allowlist del @user', 'allowlist']
handler.menuHelp = ['allowlist']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Daftar member bebas dari moderasi bot (anticaps/slowmode/mute)'
handler.groupOnly = true

export default handler