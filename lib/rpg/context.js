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

import { settings } from '../../config/settings.js'
import { formatRpgText } from './format.js'
import { resolveTarget, getMentionedJids, getQuotedSender } from './target.js'

function buildRpgContext(m, { conn, usedPrefix }) {
  const enriched = m

  enriched.prefix = usedPrefix || settings.defaultPrefix
  enriched.mentionedJid = getMentionedJids(m)
  enriched.quoted = enriched.quoted
    ? { sender: getQuotedSender(m), message: enriched.quoted }
    : getQuotedSender(m)
      ? { sender: getQuotedSender(m), message: null }
      : null
  enriched.targetJid = resolveTarget(m)

  enriched.reply = async (text, extra = {}) => {
    const formatted = extra.rpgFormat === false ? text : formatRpgText(text)
    const payload = { text: formatted, ...extra }
    delete payload.rpgFormat
    return conn.sendMessage(m.chat, payload, { quoted: m.raw })
  }

  enriched.react = async (emoji) => {
    try {
      await conn.sendMessage(m.chat, { react: { text: emoji, key: m.raw.key } })
    } catch {

    }
  }

  return { m: enriched, sock: conn }
}

export { buildRpgContext }

export default { buildRpgContext }
