/**
 * Plugin indikator teknikal — market summary, trendcheck, volatilitas,
 * ATR, RSI, MACD, fibonacci, pivot, candle, pattern.
 * Data klines: Binance (crypto) / Yahoo (saham & forex), dihitung lokal.
 */

import { klinesOtomatis, hargaOtomatis, formatHarga } from '../../lib/market/quote.js'
import * as ind from '../../lib/market/indicators.js'

async function ambilKlines(m, defaultSimbol) {
  const simbol = String(m.args?.[0] || defaultSimbol).toUpperCase()
  return { simbol, candles: await klinesOtomatis(simbol, '1h', { limit: 200, range: '3mo' }) }
}

const handler = async (m, { usedPrefix, command }) => {
  const cmd = String(command || '').toLowerCase()

  /* ---------- ringkasan kondisi market ---------- */
  if (cmd === 'market') {
    await m.reply('⏳ Analisis kondisi market...')
    try {
      const { simbol, candles } = await ambilKlines(m, 'BTC')
      const ringkas = ind.ringkasanMarket(candles)
      const closes = candles.map((c) => c.close)
      const naik = ringkas.tren.startsWith('NAIK')

      const baris = [
`📊 *Market ${simbol}* (1H)`,
'',
`Harga      : *${formatHarga(ringkas.harga)}*`,
`Tren       : *${ringkas.tren}* ${naik ? '📈' : ringkas.tren === 'SIDEWAY' ? '↔️' : '📉'}`,
`SMA20      : ${formatHarga(ringkas.sma20)}`,
`SMA50      : ${formatHarga(ringkas.sma50)}`,
`RSI(14)    : ${ringkas.rsi != null ? ringkas.rsi.toFixed(1) : '-'}`,
`ATR(14)    : ${ringkas.atr != null ? formatHarga(ringkas.atr) : '-'} (${ringkas.atrPersen?.toFixed(2) ?? '?'}%)`,
`Volatilitas: ${ringkas.volatilitasPersen?.toFixed(2) ?? '?'}% (std dev 20)`,
'',
`_Analisis dari 200 candle 1 jam terakhir. Bukan saran finansial._`,
      ]
      return m.reply(baris.join('\n'))
    } catch (err) {
      return m.reply(`❌ Gagal analisis: ${err?.message || err}`)
    }
  }

  /* ---------- trendcheck ---------- */
  if (cmd === 'trendcheck') {
    await m.reply('⏳ Ngecek arah tren...')
    try {
      const { simbol, candles } = await ambilKlines(m, 'BTC')
      const t = ind.trendcheck(candles)
      const skorText = `${t.skor > 0 ? '+' : ''}${t.skor}`

      const baris = [
`🧭 *Trendcheck ${simbol}* (1H)`,
'',
`Arah   : *${t.arah}* (skor ${skorText})`,
'',
'*Rincian suara indikator:*',
`• Harga ${t.rincian.hargaVsSma20}`,
`• ${t.rincian.sma20VsSma50}`,
`• ${t.rincian.macd}`,
`• Histogram ${t.rincian.histogram}`,
t.rincian.rsi != null ? `• RSI ${t.rincian.rsi}` : '',
'',
'_Skor +5 sampai -5 dari kombinasi 6 indikator. Info edukasi, bukan saran beli/jual._',
      ].filter(Boolean)
      return m.reply(baris.join('\n'))
    } catch (err) {
      return m.reply(`❌ Gagal trendcheck: ${err?.message || err}`)
    }
  }

  /* ---------- volatility ---------- */
  if (cmd === 'volatility') {
    await m.reply('⏳ Ngitung volatilitas...')
    try {
      const { simbol, candles } = await ambilKlines(m, 'BTC')
      const closes = candles.map((c) => c.close)
      const dev20 = ind.deviasiStandar(closes, 20)
      const dev50 = ind.deviasiStandar(closes, 50)
      const nilaiAtr = ind.atr(candles).filter((v) => v !== null).pop()
      const harga = closes[closes.length - 1]
      const rentangRata = candles.slice(-20).reduce((a, c) => a + (c.high - c.low), 0) / 20

      const klasifikasi = dev20 && harga ? (dev20 / harga) * 100 > 3 ? 'TINGGI ⚠️' : (dev20 / harga) * 100 > 1.5 ? 'SEDANG' : 'RENDAH' : '-'

      const baris = [
`🌊 *Volatilitas ${simbol}* (1H)`,
'',
`Klasifikasi : *${klasifikasi}*`,
`Std dev 20  : ${dev20 ? formatHarga(dev20) : '-'} (${((dev20 / harga) * 100).toFixed(2)}%)`,
`Std dev 50  : ${dev50 ? formatHarga(dev50) : '-'} (${((dev50 / harga) * 100).toFixed(2)}%)`,
`ATR(14)     : ${nilaiAtr ? formatHarga(nilaiAtr) : '-'}`,
`Range rata² : ${formatHarga(rentangRata)} / candle`,
'',
'_Volatilitas tinggi = gerak besar, risiko & peluang sama besar. Atur lot & SL lebih kecil._',
      ]
      return m.reply(baris.join('\n'))
    } catch (err) {
      return m.reply(`❌ Gagal hitung volatilitas: ${err?.message || err}`)
    }
  }

  /* ---------- ATR ---------- */
  if (cmd === 'atr') {
    const periode = Math.max(5, Math.min(50, Number(m.args?.[1]) || 14))
    await m.reply(`⏳ Ngitung ATR(${periode})...`)
    try {
      const { simbol, candles } = await ambilKlines(m, 'XAUUSD')
      const nilai = ind.atr(candles, periode).filter((v) => v !== null).pop()
      const harga = candles[candles.length - 1].close
      if (nilai == null) return m.reply('❌ Datanya kurang buat ATR.')

      return m.reply(
        [
`📏 *ATR(${periode}) ${simbol}*`,
'',
`ATR  : *${formatHarga(nilai)}*`,
`ATR% : ${((nilai / harga) * 100).toFixed(2)}% dari harga`,
'',
`Harga: ${formatHarga(harga)}`,
'',
'_ATR = rata-rata rentang gerak per candle. Patokan SL: 1–2x ATR dari entry._',
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal hitung ATR: ${err?.message || err}`)
    }
  }

  /* ---------- RSI ---------- */
  if (cmd === 'rsi') {
    const periode = Math.max(5, Math.min(50, Number(m.args?.[1]) || 14))
    await m.reply(`⏳ Ngitung RSI(${periode})...`)
    try {
      const { simbol, candles } = await ambilKlines(m, 'BTC')
      const closes = candles.map((c) => c.close)
      const nilai = ind.rsi(closes, periode).filter((v) => v !== null).pop()
      if (nilai == null) return m.reply('❌ Datanya kurang buat RSI.')

      const zona = nilai >= 70 ? 'OVERBOUGHT ⚠️' : nilai <= 30 ? 'OVERSOLD 🟢' : nilai >= 55 ? 'bullish moderat' : nilai <= 45 ? 'bearish moderat' : 'netral'
      return m.reply(
        [
`📈 *RSI(${periode}) ${simbol}*`,
'',
`RSI  : *${nilai.toFixed(1)}*`,
`Zona : ${zona}`,
'',
`>70  = overbought (waspada koreksi)`,
`<30  = oversold (potensi pantul)`,
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal hitung RSI: ${err?.message || err}`)
    }
  }

  /* ---------- MACD ---------- */
  if (cmd === 'macd') {
    await m.reply('⏳ Ngitung MACD...')
    try {
      const { simbol, candles } = await ambilKlines(m, 'BTC')
      const closes = candles.map((c) => c.close)
      const { garis, sinyal, histogram } = ind.macd(closes)
      const i = closes.length - 1

      const cross = garis[i] > sinyal[i] && garis[i - 1] <= sinyal[i - 1] ? 'GOLDEN CROSS 🟢 (sinyal naik)'
        : garis[i] < sinyal[i] && garis[i - 1] >= sinyal[i - 1] ? 'DEATH CROSS 🔴 (sinyal turun)'
          : garis[i] > sinyal[i] ? 'MACD di atas sinyal (bullish)' : 'MACD di bawah sinyal (bearish)'

      return m.reply(
        [
`📉 *MACD(12,26,9) ${simbol}*`,
'',
`MACD line : ${garis[i].toFixed(2)}`,
`Sinyal    : ${sinyal[i].toFixed(2)}`,
`Histogram : ${histogram[i].toFixed(2)}`,
'',
`Sinyal    : *${cross}*`,
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal hitung MACD: ${err?.message || err}`)
    }
  }

  /* ---------- fibonacci ---------- */
  if (cmd === 'fibonacci') {
    await m.reply('⏳ Ngitung level Fibonacci...')
    try {
      const { simbol, candles } = await ambilKlines(m, 'XAUUSD')
      const f = ind.fibonacci(candles)
      const harga = candles[candles.length - 1].close

      const baris = [
` *Fibonacci Retracement ${simbol}*`,
'',
`Swing high : ${formatHarga(f.high)}`,
`Swing low  : ${formatHarga(f.low)}`,
`Harga now  : ${formatHarga(harga)}`,
'',
'*Level retracement (dari high):*',
      ]
      for (const l of f.retracement) {
        baris.push(`  ${(l.rasio * 100).toFixed(1)}% → ${formatHarga(l.harga)}`)
      }
      baris.push('', '*Extension target:*')
      for (const l of f.extension) {
        baris.push(`  ${(l.rasio * 100).toFixed(1)}% → ${formatHarga(l.harga)}`)
      }
      baris.push('', '_Level 38.2–61.8% = zona entry umum. 0% = support terdekat dari high._')
      return m.reply(baris.join('\n'))
    } catch (err) {
      return m.reply(`❌ Gagal hitung fibonacci: ${err?.message || err}`)
    }
  }

  /* ---------- pivot ---------- */
  if (cmd === 'pivot') {
    await m.reply('⏳ Ngitung pivot point...')
    try {
      const { simbol, candles } = await ambilKlines(m, 'XAUUSD')
      const p = ind.pivot(candles[candles.length - 1])
      const harga = candles[candles.length - 1].close

      const posisi = (lvl) => harga > lvl ? 'di atas' : 'di bawah'

      return m.reply(
        [
`🎯 *Pivot Point ${simbol}* (candle terakhir)`,
'',
`Harga : ${formatHarga(harga)}`,
'',
`R3 : ${formatHarga(p.r3)}`,
`R2 : ${formatHarga(p.r2)}`,
`R1 : ${formatHarga(p.r1)}`,
`PP : *${formatHarga(p.pp)}* ← harga ${posisi(p.pp)} pivot`,
`S1 : ${formatHarga(p.s1)}`,
`S2 : ${formatHarga(p.s2)}`,
`S3 : ${formatHarga(p.s3)}`,
'',
'_Pivot = prediksi support/resistance hari ini dari HLC kemarin. Break PP → bias ke R1, gagal → ke S1._',
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal hitung pivot: ${err?.message || err}`)
    }
  }

  /* ---------- candle ---------- */
  if (cmd === 'candle') {
    await m.reply('⏳ Analisis candle terakhir...')
    try {
      const { simbol, candles } = await ambilKlines(m, 'XAUUSD')
      const terakhir = candles[candles.length - 1]
      const sebelum = candles[candles.length - 2]
      const a = ind.analisisCandle(terakhir, sebelum)
      const body = terakhir.close - terakhir.open
      const bodyText = body >= 0 ? `+${formatHarga(body)}` : formatHarga(body)

      return m.reply(
        [
`🕯️ *Candle terakhir ${simbol}* (1H)`,
'',
`Open   : ${formatHarga(terakhir.open)}`,
`High   : ${formatHarga(terakhir.high)}`,
`Low    : ${formatHarga(terakhir.low)}`,
`Close  : ${formatHarga(terakhir.close)}`,
'',
`Arah       : ${a.arah} (${bodyText})`,
`Body/range : ${a.bodyPersen.toFixed(0)}% (${a.bodyPersen < 20 ? 'candle lemah/indecision' : a.bodyPersen > 70 ? 'candle kuat' : 'candle moderat'})`,
`Upper shd  : ${formatHarga(a.upperShadow)}`,
`Lower shd  : ${formatHarga(a.lowerShadow)}`,
'',
`Pola terdeteksi: *${a.pola.join(', ')}*`,
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal analisis candle: ${err?.message || err}`)
    }
  }

  /* ---------- pattern ---------- */
  if (cmd === 'pattern') {
    const jumlah = Math.max(3, Math.min(30, Number(m.args?.[1]) || 10))
    await m.reply(`⏳ Nyari pola di ${jumlah} candle terakhir...`)
    try {
      const { simbol, candles } = await ambilKlines(m, 'XAUUSD')
      const temuan = ind.cariPola(candles, jumlah)

      if (!temuan.length) {
        return m.reply(`🔍 *Pattern ${simbol}*\n\nNggak ada pola candlestick khas (doji/hammer/engulfing) di ${jumlah} candle terakhir.`)
      }

      const isi = temuan.slice(-6).map((t) => {
        const waktu = new Date(candles[t.indeks]?.waktu || Date.now()).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit' })
        return `• ${waktu}: ${t.pola.join(', ')}`
      }).join('\n')

      return m.reply(
        [
`🔍 *Pola candlestick ${simbol}* (${jumlah} candle terakhir)`,
'',
isi,
'',
'_Pola cuma probabilitas, bukan kepastian — konfirmasi sama volume & tren besar._',
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal cari pola: ${err?.message || err}`)
    }
  }

  return m.reply(`Perintah indikator nggak kebaca. Coba: *${usedPrefix}market BTC* / *${usedPrefix}rsi XAUUSD*`)
}

handler.command = /^(market|trendcheck|volatility|atr|rsi|macd|fibonacci|pivot|candle|pattern)$/i
handler.help = ['market [simbol]', 'trendcheck [simbol]', 'volatility [simbol]', 'atr [simbol] [periode]', 'rsi [simbol] [periode]', 'macd [simbol]', 'fibonacci [simbol]', 'pivot [simbol]', 'candle [simbol]', 'pattern [simbol] [n]']
handler.menuHelp = ['market', 'trendcheck', 'rsi', 'macd', 'fibonacci', 'pivot', 'candle', 'pattern', 'atr', 'volatility']
handler.tags = ['market']
handler.category = 'market'
handler.description = 'Indikator teknikal: RSI, MACD, ATR, fibonacci, pivot, pola candle'

export default handler