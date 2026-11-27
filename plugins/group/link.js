import { isOwner } from '../../lib/cek-akses.js'
import { isBotAdmin } from '../../lib/akses-grup.js'

const handler = async (m, { conn }) => {
  if (!await isOwner(m.sender, conn)) {
    return conn.sendMessage(m.chat, { text: '❌ Perintah ini khusus owner bot.' }, { quoted: m.raw })
  }
  if (!await isBotAdmin(conn, m.chat)) {
    return conn.sendMessage(m.chat, { text: '❌ Bot harus jadi admin dulu buat ambil link invite grup.' }, { quoted: m.raw })
  }

  try {
    const code = await conn.groupInviteCode(m.chat)
    await conn.sendMessage(m.chat, { text: `🔗 Link grup:\nhttps://chat.whatsapp.com/${code}` }, { quoted: m.raw })
  } catch (error) {
    await conn.sendMessage(m.chat, { text: `❌ Gagal ambil link grup.\n\n${error?.message || 'Terjadi kesalahan.'}` }, { quoted: m.raw })
  }
}

handler.command = /^(link|linkgrup|invitelink)$/i
handler.help = ['link']
handler.tags = ['group']
handler.description = 'Ambil link invite grup'
handler.groupOnly = true

export default handler
