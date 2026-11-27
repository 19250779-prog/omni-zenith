/**
 * Omni Zenith — poller market alert.
 *
 * Tiap 2 menit cek semua alert aktif (pricealert/targetalert) di tabel
 * market_alerts. Kalau harga udah nembus target, tandai terpicu dan kirim
 * pesan WA ke chat asal pemasangan alert.
 *
 * Kenapa poller, bukan listener? Alert harus jalan walau nggak ada pesan
 * masuk — jadi interval sendiri, dipasang di index.js pas socket siap.
 */

import { alertAktifSemua, tandaiAlertTerpicu } from '../lib/market/journal-db.js'
import { hargaOtomatis, formatHarga } from '../lib/market/quote.js'

const INTERVAL = 2 * 60 * 1000

// Referensi conn disimpen di sini (bukan closure) biar tiap reconnect
// startMarketAlertPoller bisa ganti socket lama yang udah mati.
let timer = null
let connAktif = null
let lagiJalan = false

async function cekAlert() {
  if (lagiJalan || !connAktif) return
  lagiJalan = true

  try {
    const alert = alertAktifSemua()
    if (!alert.length) return

    // Grup per simbol biar satu fetch dipakai banyak alert
    const perSimbol = new Map()
    for (const a of alert) {
      if (!perSimbol.has(a.simbol)) perSimbol.set(a.simbol, [])
      perSimbol.get(a.simbol).push(a)
    }

    for (const [simbol, daftar] of perSimbol) {
      let harga = null
      try {
        harga = (await hargaOtomatis(simbol)).harga
      } catch {
        continue // simbol gagal — cek lagi nanti
      }
      if (harga == null) continue

      for (const a of daftar) {
        const kena = a.arah === 'naik' ? harga >= a.target : harga <= a.target
        if (!kena) continue

        tandaiAlertTerpicu(a.id, harga)

        const nomor = a.jid ? a.jid.replace(/^(\d+)/, '+$1') : ''
        const mentions = nomor ? [nomor] : []

        try {
          await connAktif.sendMessage(a.chatId, {
            text: [
 `🚨 *PRICE ALERT TERPICU!*`,
 '',
 `Aset   : *${a.simbol}*`,
 `Target : ${a.arah === 'naik' ? 'naik ke' : 'turun ke'} ${formatHarga(a.target)}`,
 `Harga  : *${formatHarga(harga)}*`,
 '',
 `Pasang : ${new Date(a.dibuat).toLocaleString('id-ID')}`,
 '',
 `_Cek setup-nya sebelum entry — alert cuma info harga, bukan sinyal._`,
            ].join('\n'),
            mentions,
          })
        } catch (err) {
          console.log(`  \x1b[33m⚠\x1b[0m  Gagal kirim alert #${a.id}: ${err?.message || err}`)
        }
      }
    }
  } catch (err) {
    console.log(`  \x1b[33m⚠\x1b[0m  Poller alert: ${err?.message || err}`)
  } finally {
    lagiJalan = false
  }
}

export function startMarketAlertPoller(conn) {
  // Selalu update referensi socket — dipanggil lagi tiap reconnect
  // (connection.js bikin socket baru & manggil onReady ulang).
  connAktif = conn

  if (timer) return

  timer = setInterval(() => {
    void cekAlert()
  }, INTERVAL)

  timer.unref?.()
  console.log(`  \x1b[32m✓\x1b[0m  [Market] Poller alert aktif (cek tiap 2 menit).`)
}

export function stopMarketAlertPoller() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

export default { startMarketAlertPoller, stopMarketAlertPoller }