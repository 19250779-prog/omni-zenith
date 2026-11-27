import { isOwner } from '../../lib/cek-akses.js'
import { participantIsAdmin, getParticipantJid } from '../../lib/akses-grup.js'

const handler = async (m, { conn }) => {
  if (!await isOwner(m.sender, conn)) {
    return conn.sendMessage(m.chat, { text: '❌ Perintah ini khusus owner bot.' }, { quoted: m.raw })
  }
  try {
    const metadata = await conn.groupMetadata(m.chat)
    const admins = (metadata.participants || []).filter(participantIsAdmin)

    if (!admins.length) {
      return conn.sendMessage(m.chat, { text: 'Nggak ada data admin buat grup ini.' }, { quoted: m.raw })
    }

    const jids = admins.map((p) => getParticipantJid(p, p.id))
    const lines = admins.map((p, i) => {
      const role = p.admin === 'superadmin' || p.isSuperAdmin ? '👑 Superadmin' : '🛡️ Admin'
      return `${role} — @${(jids[i] || '').split('@')[0]}`
    })

    await conn.sendMessage(m.chat, {
      text: `📋 Daftar Admin — ${metadata.subject || 'Grup ini'}\n\n${lines.join('\n')}`,
      mentions: jids,
    }, { quoted: m.raw })
  } catch (error) {
    await conn.sendMessage(m.chat, { text: `❌ Gagal ambil data admin.\n\n${error?.message || 'Terjadi kesalahan.'}` }, { quoted: m.raw })
  }
}

handler.command = /^(listadmin|listadmins|admlist|cekadmin)$/i
handler.help = ['listadmin']
handler.tags = ['group']
handler.description = 'Menampilkan daftar admin grup'
handler.groupOnly = true

export default handler
