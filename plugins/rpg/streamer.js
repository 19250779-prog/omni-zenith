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
import { extendCooldown } from '../../lib/rpg/database.js'
import { rupiah } from '../../lib/rpg/format.js'
import { trackQuestProgress } from '../../lib/rpg/quest-progress.js'

const handler = async (rawM, tools) => {
  const { m, sock } = buildRpgContext(rawM, tools)

  if (await enforceCooldown(m, 'streamer', 180_000)) return

  const user = getUser(m.sender)
  const staminaCost = 20

  if (user.rpg.stamina < staminaCost) {
    return m.reply(`⚡ Stamina tidak cukup. Butuh *${staminaCost}*, sisa *${user.rpg.stamina}*.`)
  }

  user.rpg.stamina -= staminaCost
  await m.react('🎥')
  await m.reply('🎥 Live streaming dimulai...')
  await new Promise((r) => setTimeout(r, 3500))

  const gacha = Math.random()

  if (gacha < 0.15) {
    saveUser(m.sender, user)
    extendCooldown(m.sender, 'streamer', 300_000)

    await m.react('🚫')
    return m.reply(`🚫 *Akun Di-banned Platform!*\n\nTidak dapat donasi apa-apa, kena penalti larangan streaming 5 menit ekstra.\n⚡ Stamina: -${staminaCost}`)
  }

  const earning = Math.floor(Math.random() * 30000) + 10000
  const saweranPaus = gacha > 0.85 ? Math.floor(Math.random() * 100000) + 50000 : 0
  const totalEarning = earning + saweranPaus

  user.koin += totalEarning
  trackQuestProgress(user, 'earn', totalEarning)
  const expGain = Math.floor(totalEarning / 30)
  saveUser(m.sender, user)

  await addExpWithLevelCheck(sock, m, user, expGain)

  await m.react('✅')
  let txt = `🎥 *Live Streaming Selesai*\n\n💵 Pendapatan Iklan: +${rupiah(earning)}\n`
  if (saweranPaus > 0) txt += `🐳 Saweran Sultan: +${rupiah(saweranPaus)}\n`
  txt += `📈 EXP: +${expGain}\n⚡ Stamina: -${staminaCost}`

  await m.reply(txt)
}

handler.command = /^(streamer|live|vtuber)$/i
handler.help = ['streamer', 'live', 'vtuber']
handler.tags = ['rpg']
handler.category = 'rpg'
handler.groupOnly = true
handler.description = 'Live streaming untuk mendapat donasi (risiko dibanned)'

export default handler
