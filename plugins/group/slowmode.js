/**
 * .slowmode 5 — batasi jeda kirim pesan per member (detik).
 * Member yang kirim pesan terlalu cepat dihapus pesannya.
 * Admin grup & allowlist bebas. 0 / off = mati.
 */

import { isOwner } from '../../lib/cek-akses.js'
import { isGroupAdmin } from '../../lib/akses-grup.js'
import { getSlowmode, setSlowmode, catatAudit } from '../../core/moderasi-grup.js'

const handler = async (m, { conn, usedPrefix, command }) => {
  if (!m.isGroup) return m.reply('Fitur slowmode cuma bisa dipakai di dalam group.')

  if (!(await isOwner(m.sender, conn)) && !(await isGroupAdmin(conn, m.chat, m.sender))) {
    return m.reply('Perintah ini cuma bisa diatur owner bot atau admin group.')
  }

  const arg = String(m.args?.[0] || '').toLowerCase()
  const aktif = getSlowmode(m.chat)

  if (arg === 'status') {
    return m.reply(
      [
        '╭─〔 SLOWMODE 〕',
        '│',
        `│ Status : *${aktif ? `AKTIF (${aktif} detik)` : 'NONAKTIF'}*`,
        '│',
        aktif
          ? '│ Pesan yang kecepetan bakal dihapus.\n│ Admin & allowlist bebas.'
          : '│ Belum ada batasan jeda pesan.',
        '╰──────────────',
      ].join('\n')
    )
  }

  if (!arg) {
    return m.reply(
      [
        '╭─〔 SLOWMODE 〕',
        '│',
        '│ Batasi jeda kirim pesan tiap member (detik).',
        `│ Status sekarang: *${aktif ? `${aktif} detik` : 'NONAKTIF'}*`,
        '│',
        `│ ${usedPrefix}${command} 5   → minimal jeda 5 detik`,
        `│ ${usedPrefix}${command} 0   → matikan`,
        `│ ${usedPrefix}${command} off → matikan`,
        `│ ${usedPrefix}${command} status`,
        '╰──────────────',
      ].join('\n')
    )
  }

  if (['off', 'mati', 'disable'].includes(arg)) {
    setSlowmode(m.chat, 0)
    catatAudit({ chatId: m.chat, aksi: 'slowmode off', oleh: m.sender })
    return m.reply('✅ Slowmode dimatiin, member bebas kirim pesan lagi.')
  }

  const detik = Number(arg)
  if (!Number.isInteger(detik) || detik < 0 || detik > 3600) {
    return m.reply('⚠️ Angkanya harus bilangan bulat 0–3600 detik.\nContoh: *' + usedPrefix + command + ' 5*')
  }

  setSlowmode(m.chat, detik)
  catatAudit({ chatId: m.chat, aksi: detik ? `slowmode ${detik}dtk` : 'slowmode off', oleh: m.sender })

  return m.reply(
    detik
      ? `🐢 Slowmode *${detik} detik* aktif. Pesan member yang kecepetan bakal dihapus.\nAdmin & allowlist bebas.`
      : '✅ Slowmode dimatiin.'
  )
}

handler.command = /^slowmode$/i
handler.help = ['slowmode <detik>', 'slowmode off']
handler.menuHelp = ['slowmode']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Batasi jeda kirim pesan per member di group'
handler.groupOnly = true

export default handler