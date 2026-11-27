/**
 * .auditlog — riwayat tindakan admin/moderasi di group.
 * Mencatat: warn/unwarn/clearwarn, mute/unmute, kick, anticaps, slowmode,
 * allowlist, promote/demote, add/remove member.
 */

import { isOwner, normalizeNumber } from '../../lib/cek-akses.js'
import { isGroupAdmin, findParticipant } from '../../lib/akses-grup.js'
import { daftarAudit } from '../../core/moderasi-grup.js'

const JENIS = {
  'warn': '⚠️ Warn',
  'unwarn': '↩️ Unwarn',
  'clearwarn': '🧹 Clear warn',
  'mute': '🔇 Mute',
  'unmute': '🔊 Unmute',
  'kick': '👢 Kick',
  'promote': '⬆️ Promote',
  'demote': '⬇️ Demote',
  'add': '➕ Add member',
  'remove': '➖ Remove member',
  'anticaps on': '🔡 Anticaps ON',
  'anticaps off': '🔡 Anticaps OFF',
  'slowmode off': '🐢 Slowmode OFF',
  'allowlist add': '🛡️ Allowlist +',
  'allowlist del': '🛡️ Allowlist −',
}

function label(aksi) {
  if (JENIS[aksi]) return JENIS[aksi]
  if (/^slowmode \d+dtk$/.test(aksi)) return `🐢 Slowmode ${aksi.replace('slowmode ', '').replace('dtk', ' detik')}`
  return `• ${aksi}`
}

function waktuLalu(ms) {
  const selisih = Date.now() - Number(ms)
  const menit = Math.floor(selisih / 60000)
  if (menit < 1) return 'baru aja'
  if (menit < 60) return `${menit} menit lalu`
  const jam = Math.floor(menit / 60)
  if (jam < 24) return `${jam} jam lalu`
  const hari = Math.floor(jam / 24)
  if (hari < 30) return `${hari} hari lalu`
  return new Date(Number(ms)).toLocaleDateString('id-ID')
}

const handler = async (m, { conn, usedPrefix, command }) => {
  if (!m.isGroup) return m.reply('Fitur auditlog cuma bisa dipakai di dalam group.')
  if (!(await isOwner(m.sender, conn)) && !(await isGroupAdmin(conn, m.chat, m.sender))) {
    return m.reply('Perintah ini cuma bisa dilihat owner bot atau admin group.')
  }

  const limit = Math.min(Math.max(Number(m.args?.[0]) || 20, 1), 100)
  const rows = daftarAudit(m.chat, limit)

  if (!rows.length) {
    return m.reply(`📋 Belum ada tindakan admin yang tercatat.\n\nYang tercatat: warn, mute, kick, anticaps, slowmode, allowlist, promote/demote.`)
  }

  let meta = null
  try { meta = await conn.groupMetadata(m.chat) } catch { }

  const nama = (nomor) => {
    if (!nomor) return ''
    const p = meta ? findParticipant(meta, `${nomor}@s.whatsapp.net`) : null
    return p?.name || p?.notify || (nomor ? `+${nomor}` : '')
  }

  const isi = rows.map((row) => {
    const bagian = [label(row.aksi)]
    if (row.target) bagian.push(`→ *${nama(row.target)}* (@${row.target})`)
    const oleh = row.oleh ? `oleh ${nama(row.oleh) || `@${row.oleh}`}` : ''
    return `• ${bagian.join(' ')}${row.alasan ? `\n  _${row.alasan}_` : ''}${oleh ? `\n  ${oleh} • ${waktuLalu(row.dibuat)}` : ` • ${waktuLalu(row.dibuat)}`}`
  }).join('\n\n')

  return m.reply(
    `📋 *Audit Log Group* (${rows.length} tindakan)\n\n${isi}\n\nLihat lebih banyak: *${usedPrefix}${command} 50*`
  )
}

handler.command = /^auditlog$/i
handler.help = ['auditlog [jumlah]']
handler.menuHelp = ['auditlog']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Riwayat tindakan admin/moderasi di group'
handler.groupOnly = true

export default handler