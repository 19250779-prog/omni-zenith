/**
 * lib/market/journal-db.js — penyimpanan jurnal trading, strategi,
 * paper trade, watchlist, dan price alert di SQLite.
 */

import { getDb } from '../../core/sqlite.js'
import { normalizeNumber } from '../cek-akses.js'

let siap = false

function pastikan() {
  if (siap) return
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS market_journal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jid TEXT NOT NULL,
      pair TEXT NOT NULL,
      arah TEXT NOT NULL,
      entry REAL NOT NULL,
      exit REAL,
      lot REAL,
      pnl REAL,
      rr REAL,
      emosi TEXT NOT NULL DEFAULT '',
      catatan TEXT NOT NULL DEFAULT '',
      dibuat INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_market_journal
      ON market_journal (jid, dibuat DESC);

    CREATE TABLE IF NOT EXISTS market_strategies (
      jid TEXT NOT NULL,
      nama TEXT NOT NULL,
      isi TEXT NOT NULL,
      updatedAt INTEGER NOT NULL,
      PRIMARY KEY (jid, nama)
    );

    CREATE TABLE IF NOT EXISTS market_paper (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jid TEXT NOT NULL,
      pair TEXT NOT NULL,
      arah TEXT NOT NULL,
      entry REAL NOT NULL,
      lot REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      exit REAL,
      pnl REAL,
      dibuat INTEGER NOT NULL,
      ditutup INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_market_paper
      ON market_paper (jid, status, dibuat DESC);

    CREATE TABLE IF NOT EXISTS market_virtual (
      jid TEXT PRIMARY KEY,
      saldo REAL NOT NULL DEFAULT 10000
    );

    CREATE TABLE IF NOT EXISTS market_watchlist (
      jid TEXT NOT NULL,
      simbol TEXT NOT NULL,
      catatan TEXT NOT NULL DEFAULT '',
      dibuat INTEGER NOT NULL,
      PRIMARY KEY (jid, simbol)
    );

    CREATE TABLE IF NOT EXISTS market_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jid TEXT NOT NULL,
      chatId TEXT NOT NULL,
      simbol TEXT NOT NULL,
      arah TEXT NOT NULL,
      target REAL NOT NULL,
      hargaPasang REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'aktif',
      dibuat INTEGER NOT NULL,
      terpicu INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_market_alerts
      ON market_alerts (status, simbol);
  `)
  siap = true
}

function nomor(jid) {
  return normalizeNumber(jid) || String(jid || '')
}

/* ============================ jurnal ============================ */
export function tambahJurnal(jid, data) {
  pastikan()
  const r = getDb().prepare(
    'INSERT INTO market_journal (jid, pair, arah, entry, exit, lot, pnl, rr, emosi, catatan, dibuat) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    nomor(jid), String(data.pair || '').toUpperCase(), data.arah === 'sell' ? 'sell' : 'buy',
    Number(data.entry) || 0, data.exit != null ? Number(data.exit) : null,
    data.lot != null ? Number(data.lot) : null,
    data.pnl != null ? Number(data.pnl) : null,
    data.rr != null ? Number(data.rr) : null,
    String(data.emosi || '').slice(0, 100), String(data.catatan || '').slice(0, 500), Date.now()
  )
  return Number(r.lastInsertRowid)
}

export function jurnalTerakhir(jid, limit = 15) {
  pastikan()
  try {
    return getDb().prepare('SELECT * FROM market_journal WHERE jid = ? ORDER BY dibuat DESC LIMIT ?').all(nomor(jid), Math.min(limit, 100))
  } catch {
    return []
  }
}

export function ambilJurnal(jid, id) {
  pastikan()
  return getDb().prepare('SELECT * FROM market_journal WHERE jid = ? AND id = ?').get(nomor(jid), Number(id)) || null
}

export function statistikJurnal(jid) {
  pastikan()
  try {
    const rows = getDb().prepare("SELECT pnl FROM market_journal WHERE jid = ? AND pnl IS NOT NULL").all(nomor(jid))
    const menang = rows.filter((r) => r.pnl > 0)
    const kalah = rows.filter((r) => r.pnl <= 0)
    const totalProfit = menang.reduce((a, r) => a + r.pnl, 0)
    const totalLoss = Math.abs(kalah.reduce((a, r) => a + r.pnl, 0))
    return {
      total: rows.length,
      menang: menang.length,
      kalah: kalah.length,
      winrate: rows.length ? (menang.length / rows.length) * 100 : null,
      profitFactor: totalLoss > 0 ? totalProfit / totalLoss : (totalProfit > 0 ? Infinity : null),
      netProfit: totalProfit - totalLoss,
    }
  } catch {
    return { total: 0, menang: 0, kalah: 0, winrate: null, profitFactor: null, netProfit: 0 }
  }
}

export function hapusJurnal(jid, id) {
  pastikan()
  return getDb().prepare('DELETE FROM market_journal WHERE jid = ? AND id = ?').run(nomor(jid), Number(id)).changes > 0
}

/* ============================ strategi ============================ */
export function simpanStrategi(jid, nama, isi) {
  pastikan()
  getDb().prepare(
    `INSERT INTO market_strategies (jid, nama, isi, updatedAt) VALUES (?, ?, ?, ?)
     ON CONFLICT(jid, nama) DO UPDATE SET isi = excluded.isi, updatedAt = excluded.updatedAt`
  ).run(nomor(jid), String(nama || '').slice(0, 60), String(isi || '').slice(0, 2000), Date.now())
}

export function daftarStrategi(jid) {
  pastikan()
  try {
    return getDb().prepare('SELECT * FROM market_strategies WHERE jid = ? ORDER BY updatedAt DESC').all(nomor(jid))
  } catch {
    return []
  }
}

export function ambilStrategi(jid, nama) {
  pastikan()
  return getDb().prepare('SELECT * FROM market_strategies WHERE jid = ? AND nama = ?').get(nomor(jid), String(nama || '')) || null
}

export function hapusStrategi(jid, nama) {
  pastikan()
  return getDb().prepare('DELETE FROM market_strategies WHERE jid = ? AND nama = ?').run(nomor(jid), String(nama || '')).changes > 0
}

/* ============================ paper trade ============================ */
const SALDO_AWAL = 10000

export function saldoVirtual(jid) {
  pastikan()
  const row = getDb().prepare('SELECT saldo FROM market_virtual WHERE jid = ?').get(nomor(jid))
  return row ? row.saldo : SALDO_AWAL
}

export function setSaldoVirtual(jid, saldo) {
  pastikan()
  getDb().prepare(
    `INSERT INTO market_virtual (jid, saldo) VALUES (?, ?)
     ON CONFLICT(jid) DO UPDATE SET saldo = excluded.saldo`
  ).run(nomor(jid), Number(saldo) || 0)
}

export function resetSaldoVirtual(jid) {
  setSaldoVirtual(jid, SALDO_AWAL)
  return SALDO_AWAL
}

export function bukaPosisi(jid, pair, arah, entry, lot) {
  pastikan()
  const saldo = saldoVirtual(jid)
  const margin = Math.abs(Number(entry) * Number(lot))
  if (margin > saldo) throw new Error(`saldo virtual nggak cukup (butuh ±${margin.toFixed(2)}, saldo ${saldo.toFixed(2)})`)
  const r = getDb().prepare(
    "INSERT INTO market_paper (jid, pair, arah, entry, lot, status, dibuat) VALUES (?, ?, ?, ?, ?, 'open', ?)"
  ).run(nomor(jid), String(pair || '').toUpperCase(), arah === 'sell' ? 'sell' : 'buy', Number(entry), Number(lot), Date.now())
  return Number(r.lastInsertRowid)
}

export function posisiTerbuka(jid) {
  pastikan()
  try {
    return getDb().prepare("SELECT * FROM market_paper WHERE jid = ? AND status = 'open' ORDER BY dibuat DESC").all(nomor(jid))
  } catch {
    return []
  }
}

export function tutupPosisi(jid, id, exit) {
  pastikan()
  const pos = getDb().prepare("SELECT * FROM market_paper WHERE jid = ? AND id = ? AND status = 'open'").get(nomor(jid), Number(id))
  if (!pos) return null

  const pnl = pos.arah === 'buy'
    ? (Number(exit) - pos.entry) * pos.lot
    : (pos.entry - Number(exit)) * pos.lot

  getDb().prepare("UPDATE market_paper SET status = 'closed', exit = ?, pnl = ?, ditutup = ? WHERE id = ?")
    .run(Number(exit), pnl, Date.now(), pos.id)
  setSaldoVirtual(jid, saldoVirtual(jid) + pnl)

  return { ...pos, exit: Number(exit), pnl }
}

export function riwayatPaper(jid, limit = 15) {
  pastikan()
  try {
    return getDb().prepare("SELECT * FROM market_paper WHERE jid = ? AND status = 'closed' ORDER BY ditutup DESC LIMIT ?").all(nomor(jid), Math.min(limit, 100))
  } catch {
    return []
  }
}

/* ============================ watchlist ============================ */
export function tambahWatchlist(jid, simbol, catatan = '') {
  pastikan()
  getDb().prepare(
    `INSERT INTO market_watchlist (jid, simbol, catatan, dibuat) VALUES (?, ?, ?, ?)
     ON CONFLICT(jid, simbol) DO UPDATE SET catatan = excluded.catatan`
  ).run(nomor(jid), String(simbol || '').toUpperCase(), String(catatan || '').slice(0, 200), Date.now())
}

export function daftarWatchlist(jid) {
  pastikan()
  try {
    return getDb().prepare('SELECT * FROM market_watchlist WHERE jid = ? ORDER BY dibuat DESC').all(nomor(jid))
  } catch {
    return []
  }
}

export function hapusWatchlist(jid, simbol) {
  pastikan()
  return getDb().prepare('DELETE FROM market_watchlist WHERE jid = ? AND simbol = ?').run(nomor(jid), String(simbol || '').toUpperCase()).changes > 0
}

/* ============================ price alert ============================ */
export function tambahAlert(jid, chatId, simbol, arah, target) {
  pastikan()
  const r = getDb().prepare(
    "INSERT INTO market_alerts (jid, chatId, simbol, arah, target, hargaPasang, status, dibuat) VALUES (?, ?, ?, ?, ?, ?, 'aktif', ?)"
  ).run(nomor(jid), chatId, String(simbol || '').toUpperCase(), arah === 'turun' ? 'turun' : 'naik', Number(target), 0, Date.now())
  return Number(r.lastInsertRowid)
}

export function daftarAlert(jid) {
  pastikan()
  try {
    return getDb().prepare("SELECT * FROM market_alerts WHERE jid = ? AND status = 'aktif' ORDER BY dibuat DESC").all(nomor(jid))
  } catch {
    return []
  }
}

export function hapusAlert(jid, id) {
  pastikan()
  return getDb().prepare("DELETE FROM market_alerts WHERE jid = ? AND id = ? AND status = 'aktif'").run(nomor(jid), Number(id)).changes > 0
}

/** Dipakai poller: ambil semua alert aktif (semua user) lalu tandai terpicu. */
export function alertAktifSemua() {
  pastikan()
  try {
    return getDb().prepare("SELECT * FROM market_alerts WHERE status = 'aktif' ORDER BY dibuat ASC").all()
  } catch {
    return []
  }
}

export function tandaiAlertTerpicu(id, harga) {
  pastikan()
  getDb().prepare("UPDATE market_alerts SET status = 'terpicu', terpicu = ?, hargaPasang = ? WHERE id = ?")
    .run(Date.now(), Number(harga) || 0, Number(id))
}

export function perbaruiHargaPasang(id, harga) {
  pastikan()
  getDb().prepare('UPDATE market_alerts SET hargaPasang = ? WHERE id = ?').run(Number(harga) || 0, Number(id))
}

export default {
  tambahJurnal, jurnalTerakhir, ambilJurnal, statistikJurnal, hapusJurnal,
  simpanStrategi, daftarStrategi, ambilStrategi, hapusStrategi,
  saldoVirtual, setSaldoVirtual, resetSaldoVirtual,
  bukaPosisi, posisiTerbuka, tutupPosisi, riwayatPaper,
  tambahWatchlist, daftarWatchlist, hapusWatchlist,
  tambahAlert, daftarAlert, hapusAlert, alertAktifSemua, tandaiAlertTerpicu, perbaruiHargaPasang,
}