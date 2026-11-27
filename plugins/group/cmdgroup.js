// Matikan/nyalain command tertentu khusus di group ini (admin group)
import { offCommandDiGroup, onCommandDiGroup, daftarCommandOff } from '../../core/penggunaan-command.js'
import { isOwner } from '../../lib/cek-akses.js'
import { findPluginByCommand } from '../../core/pemuat-plugin.js'

async function cekAdmin(conn, chatId, sender) {
  if (await isOwner(sender, conn)) return true
  try {
    const meta = await conn.groupMetadata(chatId)
    return meta.participants.find((p) => p.id === sender)?.admin != null
  } catch {
    return false
  }
}

const handler = async (m, { conn, usedPrefix, command, args }) => {
  if (!m.isGroup) return m.reply('Ini fitur khusus group.')
  if (!(await cekAdmin(conn, m.chat, m.sender))) return m.reply('Only admin/owner group.')

  const aksi = (args[0] || 'list').toLowerCase()
  const target = (args[1] || '').toLowerCase().replace(/^[./!]/, '').trim()

  if (aksi === 'off' || aksi === 'mati') {
    if (!target) return m.reply('Format: *' + usedPrefix + command + ' off <command>*\nContoh: *' + usedPrefix + command + ' off sticker*')
    if (!findPluginByCommand(target)) return m.reply(`Command *.${target}* nggak dikenal.`)
    offCommandDiGroup(m.chat, target)
    return m.reply(`🔌 Command *.${target}* sekarang *mati* di group ini.`)
  }

  if (aksi === 'on' || aksi === 'nyala' || aksi === 'hidup') {
    if (!target) return m.reply('Format: *' + usedPrefix + command + ' on <command>*')
    onCommandDiGroup(m.chat, target)
    return m.reply(`✅ Command *.${target}* nyala lagi di group ini.`)
  }

  const daftar = daftarCommandOff(m.chat)
  await m.reply(
    `🔌 *Command dimatikan di group ini* (${daftar.length}):\n${daftar.length ? daftar.map((c) => '• .' + c).join('\n') : '_- (nggak ada)_'}\n\n` +
    `Pakai:\n*${usedPrefix + command}* off <cmd> → matikan\n*${usedPrefix + command}* on <cmd> → nyalakan`
  )
}

handler.command = /^(cmdgroup|cmdoff|offcmd)$/i
handler.help = ['cmdgroup off/on/list <command>']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Admin group bisa matiin command tertentu di groupnya'

export default handler