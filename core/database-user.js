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

import { getDb } from './sqlite.js'

function toUserRecord(row) {
  if (!row) return null
  return { pushName: row.pushName, registeredAt: row.registeredAt }
}

export async function touchUser(jid, pushName) {
  const db = getDb()
  const existing = db.prepare('SELECT pushName, registeredAt FROM users WHERE jid = ?').get(jid)

  if (!existing) {
    const registeredAt = Date.now()
    db.prepare('INSERT INTO users (jid, pushName, registeredAt) VALUES (?, ?, ?)').run(jid, pushName, registeredAt)
    return { pushName, registeredAt }
  }

  if (existing.pushName !== pushName) {
    db.prepare('UPDATE users SET pushName = ? WHERE jid = ?').run(pushName, jid)
    return { pushName, registeredAt: existing.registeredAt }
  }

  return toUserRecord(existing)
}

export async function getUser(jid) {
  const db = getDb()
  const row = db.prepare('SELECT pushName, registeredAt FROM users WHERE jid = ?').get(jid)
  return toUserRecord(row)
}

export default { touchUser, getUser }
