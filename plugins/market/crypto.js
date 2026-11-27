/**
 * Plugin market crypto — harga, funding, open interest, volume, dominasi,
 * fear & greed. Data: Binance public API, CoinGecko, alternative.me (gratis).
 */

import { hargaBinance, fundingRate, openInterest, dominasiCrypto, fearGreed } from '../../lib/market/fetcher.js'
import { formatHarga, formatBesar } from '../../lib/market/quote.js'

const CRYPTO_DEFAULT = {
  btcprice: 'BTC',
  ethprice: 'ETH',
}

const handler = async (m, { usedPrefix, command }) => {
  const cmd = String(command || '').toLowerCase()

  /* ---------- harga crypto ---------- */
  if (CRYPTO_DEFAULT[cmd] || cmd === 'cryptovolume') {
    const pair = CRYPTO_DEFAULT[cmd] || String(m.args?.[0] || 'BTC').toUpperCase()

    await m.reply(`⏳ Ambil harga *${pair}*...`)

    try {
      const d = await hargaBinance(pair)
      const naik = d.perubahanPersen >= 0

      const baris = [
`💰 *${d.simbol}*  ${naik ? '🟢' : '🔴'}`,
'',
`Harga   : *$${formatHarga(d.harga)}*`,
`24 jam  : ${naik ? '+' : ''}${d.perubahanPersen.toFixed(2)}%`,
`Tinggi  : $${formatHarga(d.tertinggi)}`,
`Rendah  : $${formatHarga(d.terendah)}`,
`Volume  : ${formatBesar(d.volume)} ${d.simbol.replace(/USDT|USDC|FDUSD$/, '')} (≈ $${formatBesar(d.quoteVolume)})`,
      ]
      return m.reply(baris.join('\n'))
    } catch (err) {
      return m.reply(`❌ Gagal ambil harga: ${err?.message || err}\nContoh: *${usedPrefix}btcprice* / *${usedPrefix}cryptovolume sol*`)
    }
  }

  /* ---------- funding rate ---------- */
  if (cmd === 'fundingrate') {
    const pair = String(m.args?.[0] || 'BTC').toUpperCase()
    await m.reply(`⏳ Ambil funding rate *${pair}*...`)
    try {
      const d = await fundingRate(pair)
      const persen = (d.rate * 100).toFixed(4)
      const makna = d.rate > 0.0001 ? 'long bayar short (sentimen bullish)' : d.rate < -0.0001 ? 'short bayar long (sentimen bearish)' : 'netral'
      return m.reply(
        [
`📊 *Funding Rate ${d.simbol}*`,
'',
`Rate    : *${persen}%*`,
`Artinya : ${makna}`,
`Update  : ${d.waktu.toLocaleString('id-ID')}`,
'',
`_Funding rate kontrak perpetual. Sumber: ${d.sumber}._`,
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal ambil funding rate: ${err?.message || err}`)
    }
  }

  /* ---------- open interest ---------- */
  if (cmd === 'openinterest') {
    const pair = String(m.args?.[0] || 'BTC').toUpperCase()
    await m.reply(`⏳ Ambil open interest *${pair}*...`)
    try {
      const d = await openInterest(pair)
      return m.reply(
        [
`📈 *Open Interest ${d.simbol}*`,
'',
`OI      : *${formatBesar(d.oi)}* kontrak`,
`Harga   : $${formatHarga(d.harga)}`,
`Update  : ${d.waktu.toLocaleString('id-ID')}`,
'',
`OI naik  = dana baru masuk, tren kuat.`,
`OI turun = posisi ditutup, tren melemah.`,
'',
`_Sumber: ${d.sumber}._`,
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal ambil open interest: ${err?.message || err}`)
    }
  }

  /* ---------- dominasi ---------- */
  if (cmd === 'dominance') {
    await m.reply('⏳ Ambil data dominasi market cap...')
    try {
      const d = await dominasiCrypto()
      const baris = [
'🌍 *Dominasi Market Cap Crypto*',
'',
`BTC     : *${d.btc?.toFixed(1) ?? '?'}%*`,
`ETH     : *${d.eth?.toFixed(1) ?? '?'}%*`,
`Lainnya : ${d.btc != null && d.eth != null ? (100 - d.btc - d.eth).toFixed(1) : '?'}%`,
'',
`Total market cap : $${formatBesar(d.totalMarketCap)}`,
`Volume 24 jam    : $${formatBesar(d.totalVolume)}`,
`Perubahan 24 jam : ${d.perubahanMarketCap24h != null ? `${d.perubahanMarketCap24h.toFixed(2)}%` : '-'}`,
'',
'_Sumber: CoinGecko. BTC dominan naik = altcoin biasanya melemah._',
      ]
      return m.reply(baris.join('\n'))
    } catch (err) {
      return m.reply(`❌ Gagal ambil dominasi: ${err?.message || err}`)
    }
  }

  /* ---------- fear & greed ---------- */
  if (cmd === 'feargreed') {
    await m.reply('⏳ Ambil Fear & Greed Index...')
    try {
      const d = await fearGreed()
      const emoji = d.klasifikasi.includes('Extreme') ? (d.klasifikasi.includes('Fear') ? '😱' : '🤑') : d.klasifikasi === 'Fear' ? '😨' : d.klasifikasi === 'Greed' ? '😏' : '😐'
      return m.reply(
        [
`🎭 *Crypto Fear & Greed Index*`,
'',
`Skor         : *${d.nilai}/100* ${emoji}`,
`Klasifikasi  : *${d.klasifikasi}*`,
`Update       : ${d.waktu.toLocaleString('id-ID')}`,
'',
'📌 Bacaan:',
'• Extreme Fear = banyak yang panik, sering jadi area beli',
'• Extreme Greed = euforia, hati-hati koreksi',
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal ambil Fear & Greed: ${err?.message || err}`)
    }
  }

  return m.reply(`Perintah crypto nggak kebaca. Coba: *${usedPrefix}btcprice*, *${usedPrefix}feargreed*`)
}

handler.command = /^(btcprice|ethprice|cryptovolume|fundingrate|openinterest|dominance|feargreed)$/i
handler.help = ['btcprice', 'ethprice', 'cryptovolume [coin]', 'fundingrate [coin]', 'openinterest [coin]', 'dominance', 'feargreed']
handler.menuHelp = ['btcprice', 'ethprice', 'fundingrate', 'openinterest', 'cryptovolume', 'dominance', 'feargreed']
handler.tags = ['market']
handler.category = 'market'
handler.description = 'Data crypto: harga, funding rate, open interest, dominasi, fear & greed'

export default handler