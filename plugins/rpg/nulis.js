/**
 * ╔═════════════════════════════════════════════╗
 * ║                 OMNI ZENITH                  ║
 * ║       Beyond Knowledge, Beyond Limits.        ║
 * ╠═════════════════════════════════════════════╣
 * ║  Intelligent Automation Engine               ║
 * ║  WhatsApp AI • Plugins • Commands            ║
 * ╚═════════════════════════════════════════════╝
 *
 * @name       Omni Zenith
 * @version    2.0.0
 * @runtime    Node.js
 * @platform   WhatsApp
 * @modules    AI, Plugins, Commands & Automation
 * @license    See LICENSE file
 */

import { getUser, saveUser } from '../../lib/rpg/database.js'
import { buildRpgContext } from '../../lib/rpg/context.js'
import { addExpWithLevelCheck } from '../../lib/rpg/level.js'
import { enforceCooldown } from '../../lib/rpg/cooldown.js'
import { rupiah } from '../../lib/rpg/format.js'
import { trackQuestProgress } from '../../lib/rpg/quest-progress.js'

const handler = async (rawM, tools) => {
  const { m, sock } = buildRpgContext(rawM, tools)

  if (await enforceCooldown(m, 'nulis', 120_000)) return

  const user = getUser(m.sender)
  const staminaCost = 10

  if (user.rpg.stamina < staminaCost) {
    return m.reply(`⚡ Stamina tidak cukup. Butuh *${staminaCost}*, sisa *${user.rpg.stamina}*. Istirahat dulu ya.`)
  }

  user.rpg.stamina -= staminaCost
  await m.react('📝')
  await m.reply('📝 Merangkai kata demi kata...')
  await new Promise((r) => setTimeout(r, 3000))

  const gacha = Math.random()

  if (gacha < 0.15) {
    saveUser(m.sender, user)
    await m.react('🚮')
    return m.reply(`Naskah ditolak penerbit. Royalti: 0.\n⚡ Stamina: -${staminaCost}`)
  }

  if (gacha > 0.9) {
    const viralRoyalti = Math.floor(Math.random() * 60000) + 30000
    user.koin += viralRoyalti
  trackQuestProgress(user, 'earn', viralRoyalti)
    const expGain = Math.floor(viralRoyalti / 20)
    saveUser(m.sender, user)
    await addExpWithLevelCheck(sock, m, user, expGain)

    await m.react('🌟')
    return m.reply(
      `🌟 *Ceritamu Viral!*\n\nJadi best seller.\n💵 Royalti: +${rupiah(viralRoyalti)}\n📈 EXP: +${expGain}\n⚡ Stamina: -${staminaCost}`
    )
  }

  const earning = Math.floor(Math.random() * 15000) + 5000
  user.koin += earning
  trackQuestProgress(user, 'earn', earning)
  const expGain = Math.floor(earning / 20)
  saveUser(m.sender, user)

  await addExpWithLevelCheck(sock, m, user, expGain)

  await m.react('✅')
  await m.reply(`📝 *Royalti Cair*\n\n💵 Pendapatan: +${rupiah(earning)}\n📈 EXP: +${expGain}\n⚡ Stamina: -${staminaCost}`)
}

handler.command = /^nulis$/i
handler.help = ['nulis', 'author', 'pengarang']
handler.tags = ['rpg']
handler.category = 'rpg'
handler.groupOnly = true
handler.description = 'Menulis cerpen atau artikel untuk dapat royalti'

export default handler
