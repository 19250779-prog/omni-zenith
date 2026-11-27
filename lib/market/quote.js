/**
 * lib/market/quote.js — deteksi otomatis sumber harga.
 * Crypto (BTC/ETH/dst atau simbol USDT) → Binance, selain itu → Yahoo.
 */

import { hargaBinance, klinesBinance, hargaYahoo, klinesYahoo } from './fetcher.js'

const CRYPTO_KHUSUS = new Set([
  'BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'DOT',
  'LTC', 'TRX', 'ATOM', 'UNI', 'NEAR', 'ARB', 'OP', 'APT', 'SUI', 'SEI',
  'INJ', 'FIL', 'ETC', 'BCH', 'XLM', 'ALGO', 'VET', 'ICP', 'MANA', 'SAND',
  'SHIB', 'PEPE', 'WIF', 'BONK', 'WLD', 'ORDI', 'HBAR', 'FTM', 'GALA', 'CHZ',
])

function miripCrypto(simbol) {
  const s = String(simbol || '').toUpperCase().trim()
  if (!s) return false
  if (CRYPTO_KHUSUS.has(s)) return true
  if (/USDT|USDC|FDUSD$/.test(s)) return true
  return false
}

export async function hargaOtomatis(simbol) {
  if (miripCrypto(simbol)) {
    try {
      return { ...await hargaBinance(simbol), sumber: 'Binance' }
    } catch (err) {
      // Crypto nggak ada di Binance? Coba Yahoo sebagai gantinya (mis. PAXG)
      return { ...await hargaYahoo(simbol), sumber: 'Yahoo Finance' }
    }
  }
  return { ...await hargaYahoo(simbol), sumber: 'Yahoo Finance' }
}

export async function klinesOtomatis(simbol, interval = '1h', opsi = {}) {
  if (miripCrypto(simbol)) {
    try {
      return await klinesBinance(simbol, interval, opsi.limit || 200)
    } catch {
      return await klinesYahoo(simbol, interval, opsi.range || '1mo')
    }
  }
  return await klinesYahoo(simbol, interval, opsi.range || '1mo')
}

export function formatHarga(harga) {
  const n = Number(harga)
  if (!Number.isFinite(n)) return '-'
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (n >= 1) return n.toFixed(4).replace(/\.?0+$/, '')
  return n.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
}

export function formatBesar(nilai) {
  const n = Number(nilai)
  if (!Number.isFinite(n)) return '-'
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)} T`
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} M`
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} jt`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} rb`
  return String(Math.round(n * 100) / 100)
}

export default { hargaOtomatis, klinesOtomatis, formatHarga, formatBesar, miripCrypto }