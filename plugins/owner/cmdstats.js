// Statistik pemakaian command — data nyata dari router
import { topCommand, topUser, totalPemakaian } from '../../core/penggunaan-command.js'

const handler = async (m, { usedPrefix, command }) => {
  const total = totalPemakaian()
  if (!total) return m.reply('Belum ada data pemakaian command yang tercatat.')

  const cmd = topCommand(10)
  const usr = topUser(5)

  const nomer = (n) => {
    const jid = (n || '').split('@')[0]
    return jid ? `+${jid}` : '?'
  }

  await m.reply(
    `📊 *STATISTIK PEMAKAIAN*\n\n` +
    `Total command tercatat: *${total}*\n\n` +
    `🏆 *Top 10 command:*\n` +
    cmd.map((c, i) => `${i + 1}. *.${c.command}* — ${c.total}x`).join('\n') +
    `\n\n👑 *Top 5 user:*\n` +
    usr.map((u, i) => `${i + 1}. ${nomer(u.senderJid)} — ${u.total}x`).join('\n')
  )
}

handler.command = /^(cmdstats|statcmd|topstats)$/i
handler.help = ['cmdstats']
handler.tags = ['owner']
handler.ownerOnly = true
handler.description = 'Peringkat command & user paling aktif (owner only)'

export default handler