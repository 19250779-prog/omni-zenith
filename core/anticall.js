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

export async function isAnticallActive() {
  const db = getDb()
  const row = db.prepare('SELECT enabled FROM anticall_status WHERE id = 1').get()
  return !!row?.enabled
}

export async function setAnticallStatus(enabled) {
  const db = getDb()
  db.prepare(
    'INSERT INTO anticall_status (id, enabled) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled'
  ).run(enabled ? 1 : 0)
  return enabled
}

export default { isAnticallActive, setAnticallStatus }
