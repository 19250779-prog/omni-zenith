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

import { isAnticallActive } from './anticall.js'

const ANTICALL_WARNING_TEXT = '*⚠️ SISTEM ANTI CALL AKTIF*\n\nHarap agar tidak call/menelfon bot.'

export function attachAnticallHandler(conn) {
  conn.ev.on('call', async (calls) => {
    for (const call of calls) {
      if (call.status !== 'offer') continue

      try {
        const active = await isAnticallActive()
        if (!active) continue

        await conn.rejectCall(call.id, call.from)
        await conn.sendMessage(call.chatId, { text: ANTICALL_WARNING_TEXT })
      } catch (err) {
        console.log(`  \x1b[31m✗\x1b[0m  Error di sistem Anti Call: ${err.message}`)
      }
    }
  })
}

export default { attachAnticallHandler }
