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

const handler = async (rawM, tools) => {
  const { m } = buildRpgContext(rawM, tools)
  const user = getUser(m.sender)
  const args = m.args || []
  const sub = args[0]?.toLowerCase()

  if (sub === 'on') {
    user.settings.levelupNotif = true
    saveUser(m.sender, user)
    return m.reply(`✅ *Notifikasi Level Up RPG*\n\nStatus: ON\nKamu akan menerima notifikasi saat naik level.`)
  }

  if (sub === 'off') {
    user.settings.levelupNotif = false
    saveUser(m.sender, user)
    return m.reply(`❌ *Notifikasi Level Up RPG*\n\nStatus: OFF\nNotifikasi level up dinonaktifkan.`)
  }

  const status = user.settings.levelupNotif !== false ? 'ON' : 'OFF'
  return m.reply(
    `🔔 *Notifikasi Level Up RPG*\n\nStatus saat ini: ${status}\n\n\`${m.prefix}leveluprpg on\` - Aktifkan\n\`${m.prefix}leveluprpg off\` - Nonaktifkan`
  )
}

handler.command = /^leveluprpg$/i
handler.help = ['leveluprpg', 'lvluprpg', 'rpglevelup']
handler.tags = ['rpg']
handler.category = 'rpg'
handler.groupOnly = true
handler.description = 'Toggle notifikasi level up RPG'

export default handler
