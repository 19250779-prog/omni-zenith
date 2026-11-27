import { getBotMode, setBotMode } from '../../core/mode-bot.js'

const handler = async (m, { usedPrefix }) => {
  let target = m.command === 'self' || m.command === 'public' ? m.command : (m.args[0] || '').toLowerCase()

  if (target !== 'self' && target !== 'public') {
    const now = getBotMode() === 'self' ? 'Self' : 'Public'
    await m.reply(`Mode bot sekarang: *${now}*\n\n${usedPrefix}self → cuma owner yang bisa pakai\n${usedPrefix}public → semua orang bisa pakai`)
    return
  }

  if (getBotMode() === target) {
    await m.reply(`Bot udah di mode *${target === 'self' ? 'Self' : 'Public'}*.`)
    return
  }

  setBotMode(target)
  await m.reply(
    target === 'self'
      ? 'Mode *Self* aktif. Cuma owner yang bisa pakai bot.'
      : 'Mode *Public* aktif. Semua orang bisa pakai bot.'
  )
}

handler.command = /^(mode|self|public)$/i
handler.help = ['self', 'public', 'mode']
handler.tags = ['owner']
handler.description = 'Ganti mode bot: self (owner only) / public'
handler.ownerOnly = true

export default handler