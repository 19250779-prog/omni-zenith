/**
 * .anticaps on/off — hapus otomatis pesan CAPS LOCK di group.
 * Pesan yang 85%+ hurufnya kapital (minimal 12 huruf) dianggap teriak.
 * Admin grup & allowlist bebas. Bot harus jadi admin buat hapus pesan.
 */

import { isOwner } from '../../lib/cek-akses.js'
import { isGroupAdmin } from '../../lib/akses-grup.js'
import { getAnticaps, setAnticaps, catatAudit } from '../../core/moderasi-grup.js'

const handler = async (m, { conn, usedPrefix, command }) => {
  if (!m.isGroup) return m.reply('Fitur anticaps cuma bisa dipakai di dalam group.')

  if (!(await isOwner(m.sender, conn)) && !(await isGroupAdmin(conn, m.chat, m.sender))) {
    return m.reply('Perintah ini cuma bisa diatur owner bot atau admin group.')
  }

  const aksi = String(m.args?.[0] || '').toLowerCase()

  if (aksi === 'status') {
    const aktif = getAnticaps(m.chat)
    return m.reply(
      [
        `╭─〔 ANTICAPS 〕`,
        '│',
        `│ Status : *${aktif ? 'AKTIF' : 'NONAKTIF'}*`,
        '│',
        aktif
          ? '│ Pesan CAPS LOCK (teriak) otomatis dihapus.\n│ Admin & allowlist bebas.'
          : '│ Moderasi caps sedang mati.',
        '╰──────────────',
      ].join('\n')
    )
  }

  if (!['on', 'off', 'aktif', 'enable', 'mati', 'disable'].includes(aksi)) {
    return m.reply(
      [
        `╭─〔 ANTICAPS 〕`,
        '│',
        '│ Hapus otomatis pesan yang ngetik CAPS LOCK semua.',
        '│',
        `│ ${usedPrefix}${command} on`,
        `│ ${usedPrefix}${command} off`,
        `│ ${usedPrefix}${command} status`,
        '╰──────────────',
      ].join('\n')
    )
  }

  const aktif = ['on', 'aktif', 'enable'].includes(aksi)
  setAnticaps(m.chat, aktif)
  catatAudit({ chatId: m.chat, aksi: aktif ? 'anticaps on' : 'anticaps off', oleh: m.sender })

  return m.reply(
    [
      `╭─〔 ANTICAPS 〕`,
      '│',
      `│ Status : *${aktif ? 'AKTIF' : 'NONAKTIF'}*`,
      '│',
      aktif ? '│ Pesan CAPS LOCK bakal dihapus bot.' : '│ Moderasi caps dimatiin.',
      '╰──────────────',
    ].join('\n')
  )
}

handler.command = /^anticaps$/i
handler.help = ['anticaps on/off']
handler.menuHelp = ['anticaps']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Hapus otomatis pesan CAPS LOCK (teriak) di group'
handler.groupOnly = true

export default handler