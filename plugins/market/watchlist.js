/**
 * Plugin watchlist & alert — simpan aset pantauan, pasang peringatan harga.
 * Alert dicek otomatis oleh core/market-alerts.js tiap 2 menit.
 */

import * as db from '../../lib/market/journal-db.js'
import { hargaOtomatis, formatHarga } from '../../lib/market/quote.js'

const handler = async (m, { usedPrefix, command }) => {
  const cmd = String(command || '').toLowerCase()

  /* ---------- watchlist ---------- */
  if (cmd === 'watchlist') {
    const args = [...(m.args || [])]
    const sub = String(args[0] || '').toLowerCase()

    if (sub === 'del' || sub === 'hapus') {
      const simbol = String(args[1] || '').toUpperCase()
      if (!simbol) return m.reply(`Format: *${usedPrefix}watchlist del btc*`)
      return m.reply(db.hapusWatchlist(m.sender, simbol) ? `🗑️ ${simbol} dihapus dari watchlist.` : `ℹ️ ${simbol} emang nggak ada di watchlist.`)
    }

    if (!sub || sub === 'list') {
      const daftar = db.daftarWatchlist(m.sender)
      if (!daftar.length) return m.reply(`👀 Watchlist masih kosong.\nTambahin: *${usedPrefix}watchlist xauusd*`)

      await m.reply(`⏳ Cek harga ${daftar.length} aset...`)
      const baris = ['👀 *Watchlist kamu:*', '']
      for (const item of daftar) {
        try {
          const d = await hargaOtomatis(item.simbol)
          const naik = (d.perubahanPersen ?? 0) >= 0
          const harga = d.harga != null ? formatHarga(d.harga) : '?'
          const ubah = d.perubahanPersen != null ? `${naik ? '+' : ''}${d.perubahanPersen.toFixed(2)}%` : ''
          baris.push(`• *${item.simbol}* : ${harga} ${ubah ? `${naik ? '🟢' : '🔴'} ${ubah}` : ''}${item.catatan ? ` — _${item.catatan}_` : ''}`)
        } catch {
          baris.push(`• *${item.simbol}* : gagal ambil harga`)
        }
      }
      baris.push('', `Hapus: *${usedPrefix}watchlist del <simbol>*`)
      return m.reply(baris.join('\n'))
    }

    // tambah: watchlist xauusd [catatan]
    const simbol = String(args[0] || '').toUpperCase()
    if (!simbol) return m.reply(`Format: *${usedPrefix}watchlist <simbol> [catatan]*\nContoh: *${usedPrefix}watchlist xauusd tunggu breakout 2400*`)
    const catatan = args.slice(1).join(' ')
    db.tambahWatchlist(m.sender, simbol, catatan)
    return m.reply(`✅ *${simbol}* masuk watchlist.${catatan ? `\nCatatan: _${catatan}_` : ''}\nLihat semua: *${usedPrefix}watchlist*`)
  }

  /* ---------- pricealert ---------- */
  if (cmd === 'pricealert') {
    const args = [...(m.args || [])]
    const sub = String(args[0] || '').toLowerCase()

    if (sub === 'del' || sub === 'hapus') {
      const id = Number(args[1])
      if (!Number.isFinite(id)) return m.reply(`Format: *${usedPrefix}pricealert del <id>*\nLihat id di *${usedPrefix}pricealert list*`)
      return m.reply(db.hapusAlert(m.sender, id) ? `🗑️ Alert #${id} dihapus.` : `❌ Alert #${id} nggak ketemu.`)
    }

    if (sub === 'list') {
      const daftar = db.daftarAlert(m.sender)
      if (!daftar.length) return m.reply(`⏰ Belum ada alert aktif.\nPasang: *${usedPrefix}pricealert btc 50000*`)
      const isi = daftar.map((a) => `#${a.id} ${a.simbol} ${a.arah === 'naik' ? 'naik ke' : 'turun ke'} ${a.target}`).join('\n')
      return m.reply(`⏰ *Alert aktif:*\n\n${isi}\n\nHapus: *${usedPrefix}pricealert del <id>*\n\n_Dicek otomatis tiap ±2 menit._`)
    }

    // pricealert <simbol> <target>
    const simbol = String(args[0] || '').toUpperCase()
    const target = Number(String(args[1] || '').replace(',', '.'))
    if (!simbol || !Number.isFinite(target) || target <= 0) {
      return m.reply(
`⏰ *Price Alert*
Bot ngincer harga & kabarin kamu pas kena.

*${usedPrefix}pricealert btc 50000* → kabarin pas BTC ≥ 50000
*${usedPrefix}pricealert btc 40000* → kabarin pas BTC ≤ 40000
*${usedPrefix}pricealert list*
*${usedPrefix}pricealert del <id>*

Arah (naik/turun) ditentuin otomatis dari harga sekarang.`
      )
    }

    await m.reply(`⏳ Cek harga sekarang...`)
    try {
      const d = await hargaOtomatis(simbol)
      const arah = d.harga < target ? 'naik' : 'turun'
      const id = db.tambahAlert(m.sender, m.chat, simbol, arah, target)
      db.perbaruiHargaPasang(id, d.harga)

      return m.reply(
        [
`⏰ *Alert #${id} dipasang!*`,
'',
`Aset   : ${simbol}`,
`Sekarang : ${formatHarga(d.harga)}`,
`Target : ${formatHarga(target)} (${arah})`,
'',
`_Bot cek tiap ±2 menit & langsung ngabarin di chat ini._`,
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal pasang alert: ${err?.message || err}`)
    }
  }

  /* ---------- targetalert ---------- */
  if (cmd === 'targetalert') {
    // alias: sama kayak pricealert, tapi wording target
    const simbol = String(m.args?.[0] || '').toUpperCase()
    const target = Number(String(m.args?.[1] || '').replace(',', '.'))
    if (!simbol || !Number.isFinite(target) || target <= 0) {
      return m.reply(`🎯 Target alert = pricealert dengan nama lain.\n*${usedPrefix}targetalert xauusd 2400*\nLihat semua: *${usedPrefix}pricealert list*`)
    }
    try {
      const d = await hargaOtomatis(simbol)
      const arah = d.harga < target ? 'naik' : 'turun'
      const id = db.tambahAlert(m.sender, m.chat, simbol, arah, target)
      db.perbaruiHargaPasang(id, d.harga)
      return m.reply(`🎯 Target ${simbol} *${formatHarga(target)}* (${arah}) dicatat (alert #${id}).\nBot bakal ngabarin pas kena.`)
    } catch (err) {
      return m.reply(`❌ Gagal: ${err?.message || err}`)
    }
  }

  return m.reply(`Perintah nggak kebaca. Coba: *${usedPrefix}watchlist btc* / *${usedPrefix}pricealert btc 50000*`)
}

handler.command = /^(watchlist|pricealert|targetalert)$/i
handler.help = ['watchlist <simbol> [catatan]', 'pricealert <simbol> <harga>', 'targetalert <simbol> <harga>', 'pricealert list|del <id>']
handler.menuHelp = ['watchlist', 'pricealert', 'targetalert']
handler.tags = ['market']
handler.category = 'market'
handler.description = 'Watchlist aset & peringatan harga otomatis'

export default handler