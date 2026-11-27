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

import os from 'os'
import { getDb } from '../../core/sqlite.js'
import { pluginStore, getAllCategories } from '../../core/pemuat-plugin.js'
import { getBotMode } from '../../core/mode-bot.js'
import { getDisabledFeatures, getDisabledCategories } from '../../core/feature-toggle.js'

function formatRuntime(totalSeconds) {
  const d = Math.floor(totalSeconds / 86400)
  const h = Math.floor((totalSeconds % 86400) / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = Math.floor(totalSeconds % 60)
  return (d > 0 ? `${d}h ` : '') + `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function formatBytes(bytes) {
  if (!bytes || bytes < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let i = 0
  let val = bytes
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024
    i++
  }
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

function hitungCount(db, table) {
  try {
    return db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get().total
  } catch {
    return 0
  }
}

const handler = async (m, { conn }) => {
  const db = getDb()

  const totalUsers = hitungCount(db, 'users')
  const totalOwners = hitungCount(db, 'owners')

  const chats = Object.values(conn.chats || {})
  const totalGroup = chats.filter((c) => (c.jid || '').endsWith('@g.us')).length
  const totalPersonal = chats.filter((c) => (c.jid || '').endsWith('@s.whatsapp.net')).length

  const mem = process.memoryUsage()
  const categories = (() => {
    try {
      return getAllCategories()
    } catch {
      return []
    }
  })()
  const disabledFeatures = (() => {
    try {
      return getDisabledFeatures() || []
    } catch {
      return []
    }
  })()
  const disabledCategories = (() => {
    try {
      return getDisabledCategories() || []
    } catch {
      return []
    }
  })()

  const mode = getBotMode() === 'self' ? '🔒 Self (owner only)' : '🌍 Public'
  const load1 = (typeof os?.loadavg === 'function' ? os.loadavg()[0].toFixed(2) : 'n/a')

  const report =
`╭──「 📊 *BOT STATISTICS* 」
│
│ 👤 *Terdaftar*   : ${totalUsers} user
│ 👑 *Owner*       : ${totalOwners} nomor
│ 👥 *Group*       : ${totalGroup} grup
│ 💬 *Personal*    : ${totalPersonal} chat
│
│ ⏱️ *Uptime*      : ${formatRuntime(process.uptime())}
│ 🧠 *RAM (rss)*   : ${formatBytes(mem.rss)}
│ 🧩 *Heap used*   : ${formatBytes(mem.heapUsed)} / ${formatBytes(mem.heapTotal)}
│ ⚙️  *Node*        : ${process.version}
│ 📈 *Load (1m)*   : ${load1}
│
│ 🔌 *Plugin*      : ${pluginStore.size} termuat
│ 🗂️  *Kategori*    : ${categories.length}
│ 🚫 *Fitur off*   : ${disabledFeatures.length} fitur, ${disabledCategories.length} kategori
│ 🎛️  *Mode*        : ${mode}
│
╰────────────────`

  await m.reply(report)
}

handler.command = /^(botstat|statistik|stats|dashboard)$/i
handler.help = ['botstat']
handler.tags = ['owner']
handler.description = 'Dashboard statistik bot (owner only)'
handler.ownerOnly = true

export default handler