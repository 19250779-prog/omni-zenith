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

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import Database from 'better-sqlite3'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_DIR = path.join(__dirname, '..', 'data', 'database')
const DB_PATH = path.join(DB_DIR, 'Omni Zenith.sqlite')

let db = null

function applySchema(instance) {
  instance.exec(`
    CREATE TABLE IF NOT EXISTS users (
      jid TEXT PRIMARY KEY,
      pushName TEXT,
      registeredAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prefixes (
      chatId TEXT PRIMARY KEY,
      prefix TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS anticall_status (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS group_welcome (
      chatId TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS group_antilink (
      chatId TEXT PRIMARY KEY,
      gc_enabled INTEGER NOT NULL DEFAULT 0,
      ch_enabled INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS owners (
      number TEXT PRIMARY KEY,
      addedAt INTEGER NOT NULL,
      addedBy TEXT
    );

    CREATE TABLE IF NOT EXISTS antilink_strikes (
      chatId TEXT NOT NULL,
      senderJid TEXT NOT NULL,
      type TEXT NOT NULL,
      strikes INTEGER NOT NULL DEFAULT 0,
      updatedAt INTEGER NOT NULL,
      PRIMARY KEY (chatId, senderJid, type)
    );

    CREATE TABLE IF NOT EXISTS schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chatId TEXT NOT NULL,
      senderJid TEXT,
      pesan TEXT NOT NULL,
      waktu INTEGER NOT NULL,
      createdAt INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      repeatRule TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jid TEXT NOT NULL,
      nama TEXT NOT NULL,
      isi TEXT NOT NULL,
      createdAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS command_usage (
      command TEXT NOT NULL,
      senderJid TEXT NOT NULL,
      usedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spam_strikes (
      chatId TEXT NOT NULL,
      senderJid TEXT NOT NULL,
      strikes INTEGER NOT NULL DEFAULT 0,
      updatedAt INTEGER NOT NULL,
      PRIMARY KEY (chatId, senderJid)
    );

    CREATE TABLE IF NOT EXISTS group_badwords (
      chatId TEXT NOT NULL,
      word TEXT NOT NULL,
      PRIMARY KEY (chatId, word)
    );

    CREATE TABLE IF NOT EXISTS group_settings (
      chatId TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT,
      PRIMARY KEY (chatId, key)
    );

    CREATE TABLE IF NOT EXISTS ai_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chatId TEXT NOT NULL,
      nomor TEXT NOT NULL,
      role TEXT NOT NULL,
      isi TEXT NOT NULL,
      createdAt INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_history
      ON ai_history (chatId, nomor, id);

    CREATE TABLE IF NOT EXISTS ai_notes (
      chatId TEXT NOT NULL,
      nomor TEXT NOT NULL,
      key TEXT NOT NULL,
      isi TEXT NOT NULL,
      updatedAt INTEGER NOT NULL,
      PRIMARY KEY (chatId, nomor, key)
    );

    CREATE TABLE IF NOT EXISTS ai_facts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chatId TEXT NOT NULL,
      nomor TEXT NOT NULL,
      isi TEXT NOT NULL,
      createdAt INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_facts
      ON ai_facts (chatId, nomor, id);

    CREATE TABLE IF NOT EXISTS group_warns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chatId TEXT NOT NULL,
      nomor TEXT NOT NULL,
      senderJid TEXT NOT NULL,
      alasan TEXT NOT NULL DEFAULT '',
      oleh TEXT NOT NULL DEFAULT '',
      dibuat INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_group_warns
      ON group_warns (chatId, nomor, dibuat);

    CREATE TABLE IF NOT EXISTS wallet_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jid TEXT NOT NULL,
      jenis TEXT NOT NULL,
      jumlah REAL NOT NULL,
      kategori TEXT NOT NULL DEFAULT 'lainnya',
      catatan TEXT NOT NULL DEFAULT '',
      createdAt INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_wallet_entries
      ON wallet_entries (jid, createdAt);

    CREATE TABLE IF NOT EXISTS wallet_budget (
      jid TEXT PRIMARY KEY,
      nominal REAL NOT NULL,
      updatedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS habit_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jid TEXT NOT NULL,
      nama TEXT NOT NULL,
      targetMingguan INTEGER NOT NULL DEFAULT 7,
      createdAt INTEGER NOT NULL,
      UNIQUE (jid, nama)
    );

    CREATE TABLE IF NOT EXISTS habit_logs (
      habitId INTEGER NOT NULL,
      jid TEXT NOT NULL,
      tanggal TEXT NOT NULL,
      createdAt INTEGER NOT NULL,
      PRIMARY KEY (habitId, tanggal)
    );

    CREATE INDEX IF NOT EXISTS idx_habit_logs
      ON habit_logs (jid, tanggal);
  `)

  const scheduleColumns = instance.prepare('PRAGMA table_info(schedules)').all()
  if (!scheduleColumns.some((column) => column.name === 'repeatRule')) {
    instance.exec("ALTER TABLE schedules ADD COLUMN repeatRule TEXT NOT NULL DEFAULT ''")
  }
}

function readLegacyJson(filePath) {
  if (!fs.existsSync(filePath)) return null

  try {
    const raw = fs.readFileSync(filePath, 'utf-8').trim()
    return raw ? JSON.parse(raw) : null
  } catch (err) {
    console.log(`  \x1b[33m⚠\x1b[0m  Gagal baca database lama "${path.basename(filePath)}": ${err.message}`)
    return null
  }
}

function markMigrated(filePath) {
  try {
    fs.renameSync(filePath, `${filePath}.migrated`)
  } catch {

  }
}

function migrateLegacyData(instance) {
  const userCount = instance.prepare('SELECT COUNT(*) AS total FROM users').get().total
  const usersJsonPath = path.join(DB_DIR, 'users.json')

  if (userCount === 0) {
    const legacyUsers = readLegacyJson(usersJsonPath)
    if (legacyUsers && Object.keys(legacyUsers).length) {
      const insertUser = instance.prepare(
        'INSERT OR IGNORE INTO users (jid, pushName, registeredAt) VALUES (?, ?, ?)'
      )
      const insertMany = instance.transaction((entries) => {
        for (const [jid, data] of entries) {
          insertUser.run(jid, data?.pushName ?? null, data?.registeredAt ?? Date.now())
        }
      })
      insertMany(Object.entries(legacyUsers))
      console.log(`  \x1b[32m✓\x1b[0m  Migrasi database: ${Object.keys(legacyUsers).length} user dipindah dari users.json ke SQLite`)
    }
  }
  if (fs.existsSync(usersJsonPath)) markMigrated(usersJsonPath)

  const prefixCount = instance.prepare('SELECT COUNT(*) AS total FROM prefixes').get().total
  const prefixJsonPath = path.join(DB_DIR, 'prefix.json')

  if (prefixCount === 0) {
    const legacyPrefixes = readLegacyJson(prefixJsonPath)
    if (legacyPrefixes && Object.keys(legacyPrefixes).length) {
      const insertPrefix = instance.prepare(
        'INSERT OR IGNORE INTO prefixes (chatId, prefix) VALUES (?, ?)'
      )
      const insertMany = instance.transaction((entries) => {
        for (const [chatId, prefix] of entries) {
          insertPrefix.run(chatId, prefix)
        }
      })
      insertMany(Object.entries(legacyPrefixes))
      console.log(`  \x1b[32m✓\x1b[0m  Migrasi database: ${Object.keys(legacyPrefixes).length} prefix custom dipindah dari prefix.json ke SQLite`)
    }
  }
  if (fs.existsSync(prefixJsonPath)) markMigrated(prefixJsonPath)
}

export function getDb() {
  if (db) return db

  fs.mkdirSync(DB_DIR, { recursive: true })

  db = new Database(DB_PATH)
  db.pragma('journal_mode = WAL')
  applySchema(db)
  migrateLegacyData(db)

  return db
}

export default { getDb }