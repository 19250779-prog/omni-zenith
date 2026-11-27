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

import { getDb } from './sqlite.js';

function ensureSchema() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS feature_toggles (
      name TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      updatedAt INTEGER NOT NULL
    )
  `);
  return db;
}

export function isFeatureEnabled(name, categoryName = null) {
  const db = ensureSchema();
  const row = db.prepare('SELECT enabled FROM feature_toggles WHERE name = ? AND type = ?').get(name, 'command');
  
  let featureEnabled = true;
  if (row) {
    featureEnabled = row.enabled === 1;
  }

  if (categoryName && featureEnabled) {
    return isCategoryEnabled(categoryName);
  }

  return featureEnabled;
}

export function isCategoryEnabled(categoryName) {
  const db = ensureSchema();
  const row = db.prepare('SELECT enabled FROM feature_toggles WHERE name = ? AND type = ?').get(categoryName, 'category');
  if (row) {
    return row.enabled === 1;
  }
  return true;
}

export function setFeatureEnabled(name, enabled) {
  const db = ensureSchema();
  const now = Date.now();
  db.prepare(`
    INSERT INTO feature_toggles (name, type, enabled, updatedAt)
    VALUES (?, 'command', ?, ?)
    ON CONFLICT(name) DO UPDATE SET enabled = ?, updatedAt = ?
  `).run(name, enabled ? 1 : 0, now, enabled ? 1 : 0, now);
}

export function setCategoryEnabled(categoryName, enabled) {
  const db = ensureSchema();
  const now = Date.now();
  db.prepare(`
    INSERT INTO feature_toggles (name, type, enabled, updatedAt)
    VALUES (?, 'category', ?, ?)
    ON CONFLICT(name) DO UPDATE SET enabled = ?, updatedAt = ?
  `).run(categoryName, enabled ? 1 : 0, now, enabled ? 1 : 0, now);
}

export function getDisabledFeatures() {
  const db = ensureSchema();
  const rows = db.prepare("SELECT name FROM feature_toggles WHERE type = 'command' AND enabled = 0").all();
  return rows.map(r => r.name);
}

export function getDisabledCategories() {
  const db = ensureSchema();
  const rows = db.prepare("SELECT name FROM feature_toggles WHERE type = 'category' AND enabled = 0").all();
  return rows.map(r => r.name);
}

export function getAllToggleStatus() {
  const db = ensureSchema();
  return db.prepare("SELECT * FROM feature_toggles").all();
}

export default {
  isFeatureEnabled,
  isCategoryEnabled,
  setFeatureEnabled,
  setCategoryEnabled,
  getDisabledFeatures,
  getDisabledCategories,
  getAllToggleStatus
};
