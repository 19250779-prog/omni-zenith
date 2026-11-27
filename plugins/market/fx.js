/**
 * Plugin pair forex/emas — xauusd, eurusd, gbpusd.
 * Harga + ringkasan teknikal singkat. Data: Yahoo Finance.
 */

import { hargaYahoo } from '../../lib/market/fetcher.js'
import { klinesOtomatis, formatHarga } from '../../lib/market/quote.js'
import * as ind from '../../lib/market/indicators.js'

const PAIR = {
  xauusd: 'XAUUSD',
  eurusd: 'EURUSD',
  gbpusd: 'GBPUSD',
}

const handler = async (m, { command }) => {
  const simbol = PAIR[String(command || '').toLowerCase()]
  if (!simbol) return

  await m.reply(`⏳ Ambil data *${simbol}*...`)

  try {
    const [harga, candles] = await Promise.all([
      hargaYahoo(`${simbol}=X`),
      klinesOtomatis(simbol, '1h', { limit: 100, range: '1mo' }),
    ])

    const naik = (harga.perubahanPersen ?? 0) >= 0
    const t = ind.trendcheck(candles)
    const nilaiRsi = ind.rsi(candles.map((c) => c.close)).filter((v) => v !== null).pop()

    const baris = [
`🥇 *${simbol}* ${naik ? '🟢' : '🔴'}`,
'',
`Harga     : *${formatHarga(harga.harga)}*`,
`Perubahan : ${harga.perubahanPersen != null ? `${naik ? '+' : ''}${harga.perubahanPersen.toFixed(2)}%` : '-'}`,
`Update    : ${harga.waktu.toLocaleString('id-ID')}`,
    ]

    if (candles.length >= 60) {
      baris.push(
        '',
        '*Kondisi teknikal (1H):*',
        `• Tren   : ${t.arah}`,
        `• RSI(14): ${nilaiRsi != null ? nilaiRsi.toFixed(1) : '-'}`,
        `• SMA20  : ${t.sma20 ? formatHarga(t.sma20) : '-'} | SMA50: ${t.sma50 ? formatHarga(t.sma50) : '-'}`,
      )
    }

    baris.push('', '_Info edukasi, bukan saran finansial. Dari Yahoo Finance._')
    return m.reply(baris.join('\n'))
  } catch (err) {
    return m.reply(`❌ Gagal ambil data ${simbol}: ${err?.message || err}`)
  }
}

handler.command = /^(xauusd|eurusd|gbpusd)$/i
handler.help = ['xauusd', 'eurusd', 'gbpusd']
handler.menuHelp = ['xauusd', 'eurusd', 'gbpusd']
handler.tags = ['market']
handler.category = 'market'
handler.description = 'Harga & ringkasan teknikal emas (XAUUSD) dan pair forex utama'

export default handler