import { getDb } from './sqlite.js'

export function catatPemakaian(command, senderJid) {
  try {
    getDb().prepare('INSERT INTO command_usage (command, senderJid, usedAt) VALUES (?, ?, ?)')
      .run(command, senderJid, Date.now())
  } catch {
  }
}

export function topCommand(limit = 10) {
  return getDb().prepare(
    'SELECT command, COUNT(*) AS total, MAX(usedAt) AS terakhir FROM command_usage GROUP BY command ORDER BY total DESC LIMIT ?'
  ).all(limit)
}

export function topUser(limit = 10) {
  return getDb().prepare(
    'SELECT senderJid, COUNT(*) AS total FROM command_usage GROUP BY senderJid ORDER BY total DESC LIMIT ?'
  ).all(limit)
}

export function totalPemakaian() {
  try {
    return getDb().prepare('SELECT COUNT(*) AS total FROM command_usage').get().total
  } catch {
    return 0
  }
}

// riwayat milik satu pemakai (buat command .riwayat)
export function riwayatPemakaian(senderJid, limit = 20) {
  try {
    return getDb()
      .prepare('SELECT command, usedAt FROM command_usage WHERE senderJid = ? ORDER BY usedAt DESC LIMIT ?')
      .all(senderJid, Math.min(Number(limit) || 20, 50))
  } catch {
    return []
  }
}

// rekap per command untuk satu pemakai: berapa kali + terakhir kapan
export function rangkumPemakaian(senderJid) {
  try {
    return getDb()
      .prepare(
        `SELECT command, COUNT(*) AS total, MAX(usedAt) AS terakhir
         FROM command_usage WHERE senderJid = ?
         GROUP BY command ORDER BY total DESC`
      ).all(senderJid)
  } catch {
    return []
  }
}

export function setGroupSetting(chatId, key, value) {
  getDb().prepare(
    'INSERT INTO group_settings (chatId, key, value) VALUES (?, ?, ?) ON CONFLICT(chatId, key) DO UPDATE SET value = excluded.value'
  ).run(chatId, key, value == null ? null : String(value))
}

export function getGroupSetting(chatId, key) {
  const row = getDb().prepare('SELECT value FROM group_settings WHERE chatId = ? AND key = ?').get(chatId, key)
  return row ? row.value : null
}

export function isCommandOffDiGroup(chatId, command) {
  try {
    return getGroupSetting(chatId, `offcmd:${command}`) === '1'
  } catch {
    return false
  }
}

export function offCommandDiGroup(chatId, command) {
  setGroupSetting(chatId, `offcmd:${command}`, '1')
}

export function onCommandDiGroup(chatId, command) {
  try {
    getDb().prepare('DELETE FROM group_settings WHERE chatId = ? AND key = ?').run(chatId, `offcmd:${command}`)
  } catch {
  }
}

export function daftarCommandOff(chatId) {
  try {
    return getDb()
      .prepare("SELECT key FROM group_settings WHERE chatId = ? AND key LIKE 'offcmd:%'")
      .all(chatId)
      .map((r) => r.key.replace('offcmd:', ''))
  } catch {
    return []
  }
}

export default {
  catatPemakaian, topCommand, topUser, totalPemakaian, riwayatPemakaian, rangkumPemakaian,
  setGroupSetting, getGroupSetting,
  isCommandOffDiGroup, offCommandDiGroup, onCommandDiGroup, daftarCommandOff,
}