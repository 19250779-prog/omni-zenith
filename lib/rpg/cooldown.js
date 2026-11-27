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

import { checkCooldown, setCooldown } from './database.js'

function formatDuration(ms) {
  const totalSeconds = Math.ceil(ms / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  const parts = []
  if (days) parts.push(`${days} hari`)
  if (hours) parts.push(`${hours} jam`)
  if (minutes) parts.push(`${minutes} menit`)
  if (seconds && days === 0) parts.push(`${seconds} detik`)

  return parts.length ? parts.join(' ') : 'sebentar lagi'
}

async function enforceCooldown(m, commandName, durationMs) {
  if (!durationMs) return false

  const status = checkCooldown(m.sender, commandName)
  if (status.onCooldown) {
    await m.reply(`⏳ Tunggu *${formatDuration(status.remaining)}* lagi sebelum pakai perintah ini lagi ya.`)
    return true
  }

  setCooldown(m.sender, commandName, durationMs)
  return false
}

export { enforceCooldown, formatDuration }

export default { enforceCooldown, formatDuration }
