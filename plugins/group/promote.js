import { isOwner } from '../../lib/cek-akses.js'
import { isBotAdmin } from '../../lib/akses-grup.js'
import { getTargetJids } from '../../lib/target-user.js'

const handler = async (m, { conn, usedPrefix }) => {
  if (!await isOwner(m.sender, conn)) {
    return conn.sendMessage(m.chat, { text: '❌ Perintah ini khusus owner bot.' }, { quoted: m.raw })
  }
  if (!await isBotAdmin(conn, m.chat)) {
    return conn.sendMessage(m.chat, { text: '❌ Bot harus jadi admin dulu buat promote member.' }, { quoted: m.raw })
  }

  const targets = getTargetJids(m)
  if (!targets.length) {
    return conn.sendMessage(m.chat, {
      text: `Cara pakai:\n${usedPrefix}promote @user\natau reply pesan user dengan ${usedPrefix}promote`,
    }, { quoted: m.raw })
  }

  let success = 0
  const failed = []
  for (const jid of targets) {
    try {
      await conn.groupParticipantsUpdate(m.chat, [jid], 'promote')
      success++
    } catch {
      failed.push(jid)
    }
  }

  await conn.sendMessage(m.chat, {
    text: success
      ? `✅ ${success} member berhasil dijadiin admin.${failed.length ? `\n⚠️ ${failed.length} gagal (mungkin udah admin/bukan member).` : ''}`
      : '❌ Gagal promote member.',
    mentions: targets,
  }, { quoted: m.raw })
}

handler.command = /^promote$/i
handler.help = ['promote @user']
handler.tags = ['group']
handler.description = 'Menjadikan member sebagai admin grup'
handler.groupOnly = true

export default handler
