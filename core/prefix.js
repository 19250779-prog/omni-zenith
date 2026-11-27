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

import { settings } from '../config/settings.js'
import { getDb } from './sqlite.js'

export async function getActivePrefix(chatId) {
  const db = getDb()
  const row = db.prepare('SELECT prefix FROM prefixes WHERE chatId = ?').get(chatId)
  return row?.prefix || settings.defaultPrefix
}

export async function setPrefix(chatId, newPrefix) {
  const db = getDb()
  db.prepare(
    'INSERT INTO prefixes (chatId, prefix) VALUES (?, ?) ON CONFLICT(chatId) DO UPDATE SET prefix = excluded.prefix'
  ).run(chatId, newPrefix)
  return newPrefix
}

export async function resetPrefix(chatId) {
  const db = getDb()
  db.prepare('DELETE FROM prefixes WHERE chatId = ?').run(chatId)
  return settings.defaultPrefix
}

export default { getActivePrefix, setPrefix, resetPrefix }
