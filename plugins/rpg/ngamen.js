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

const LOCATIONS = [
  { name: 'Perempatan Lampu Merah', min: 3000, max: 10000 },
  { name: 'Warung Kopi', min: 5000, max: 15000 },
  { name: 'Depan Minimarket', min: 4000, max: 12000 },
  { name: 'Kafe', min: 8000, max: 25000 },
  { name: 'Angkringan', min: 2000, max: 8000 },
]

const handler = async (rawM, tools) => {
  const { m, sock } = buildRpgContext(rawM, tools)

  if (await enforceCooldown(m, 'ngamen', 120_000)) return

  const user = getUser(m.sender)
  const staminaCost = 10

  if (user.rpg.stamina < staminaCost) {
    return m.reply(`⚡ Stamina tidak cukup. Butuh *${staminaCost}*, sisa *${user.rpg.stamina}*. Istirahat dulu ya.`)
  }

  user.rpg.stamina -= staminaCost
  await m.react('🎸')

  const loc = LOCATIONS[Math.floor(Math.random() * LOCATIONS.length)]
  const earning = Math.floor(Math.random() * (loc.max - loc.min + 1)) + loc.min

  await m.reply(`🎸 Ngamen di *${loc.name}*...`)
  await new Promise((r) => setTimeout(r, 3000))

  user.koin += earning
  trackQuestProgress(user, 'earn', earning)
  const expGain = Math.floor(earning / 20)
  saveUser(m.sender, user)

  await addExpWithLevelCheck(sock, m, user, expGain)

  let txt = `🎸 *Hasil Ngamen*\n\n`
  txt += `Lokasi: *${loc.name}*\n`
  txt += `💵 Pendapatan: +${rupiah(earning)}\n📈 EXP: +${expGain}\n⚡ Stamina: -${staminaCost}`

  await m.reply(txt)
}

handler.command = /^ngamen$/i
handler.help = ['ngamen', 'nyanyi', 'konser']
handler.tags = ['rpg']
handler.category = 'rpg'
handler.groupOnly = true
handler.description = 'Ngamen di jalanan untuk mencari koin'

export default handler
