import { isOwner } from '../../lib/cek-akses.js'
import { isBotAdmin } from '../../lib/akses-grup.js'

const handler = async (m, { conn }) => {
  if (!await isOwner(m.sender, conn)) {
    return conn.sendMessage(m.chat, { text: '❌ Perintah ini khusus owner bot.' }, { quoted: m.raw })
  }
  if (!await isBotAdmin(conn, m.chat)) {
    return conn.sendMessage(m.chat, { text: '❌ Bot harus jadi admin dulu buat reset link grup.' }, { quoted: m.raw })
  }

  try {
    const code = await conn.groupRevokeInvite(m.chat)
    await conn.sendMessage(m.chat, {
      text: `♻️ Link lama udah nggak berlaku. Link baru:\nhttps://chat.whatsapp.com/${code}`,
    }, { quoted: m.raw })
  } catch (error) {
    await conn.sendMessage(m.chat, { text: `❌ Gagal reset link grup.\n\n${error?.message || 'Terjadi kesalahan.'}` }, { quoted: m.raw })
  }
}

handler.command = /^(revoke|resetlink)$/i
handler.help = ['revoke']
handler.tags = ['group']
handler.description = 'Reset link invite grup (link lama jadi mati)'
handler.groupOnly = true

export default handler
