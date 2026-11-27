/**
 * lib/market/indicators.js — indikator teknikal murni (tanpa library).
 * Input: array candle { open, high, low, close } (urut lama → baru).
 */

export function sma(nilai, periode) {
  if (!nilai.length || periode <= 0) return []
  const keluar = []
  let jumlah = 0
  for (let i = 0; i < nilai.length; i++) {
    jumlah += nilai[i]
    if (i >= periode) jumlah -= nilai[i - periode]
    keluar.push(i >= periode - 1 ? jumlah / periode : null)
  }
  return keluar
}

export function ema(nilai, periode) {
  if (!nilai.length || periode <= 0) return []
  const k = 2 / (periode + 1)
  const keluar = []
  let sebelumnya = nilai[0]
  for (let i = 0; i < nilai.length; i++) {
    sebelumnya = i === 0 ? nilai[0] : nilai[i] * k + sebelumnya * (1 - k)
    keluar.push(sebelumnya)
  }
  return keluar
}

export function rsi(closes, periode = 14) {
  if (closes.length <= periode) return []
  const keluar = []
  let naik = 0, turun = 0

  for (let i = 1; i < closes.length; i++) {
    const ubah = closes[i] - closes[i - 1]
    const naikIni = Math.max(0, ubah)
    const turunIni = Math.max(0, -ubah)

    if (i <= periode) {
      naik += naikIni / periode
      turun += turunIni / periode
      keluar.push(i === periode ? 100 - 100 / (1 + (turun === 0 ? Infinity : naik / turun)) : null)
    } else {
      naik = (naik * (periode - 1) + naikIni) / periode
      turun = (turun * (periode - 1) + turunIni) / periode
      keluar.push(100 - 100 / (1 + (turun === 0 ? Infinity : naik / turun)))
    }
  }
  return keluar
}

export function macd(closes, cepat = 12, lambat = 26, sinyal = 9) {
  const emaCepat = ema(closes, cepat)
  const emaLambat = ema(closes, lambat)
  const garis = closes.map((_, i) => emaCepat[i] - emaLambat[i])
  const garisSinyal = ema(garis, sinyal)
  const histogram = garis.map((v, i) => v - garisSinyal[i])
  return { garis, sinyal: garisSinyal, histogram }
}

export function atr(candles, periode = 14) {
  if (candles.length <= periode) return []
  const nilaiTrueRange = []
  for (let i = 1; i < candles.length; i++) {
    const { high, low, close } = candles[i]
    const closeSebelum = candles[i - 1].close
    nilaiTrueRange.push(
      Math.max(
        high - low,
        Math.abs(high - closeSebelum),
        Math.abs(low - closeSebelum)
      )
    )
  }
  const keluar = []
  let rata = 0
  for (let i = 0; i < nilaiTrueRange.length; i++) {
    if (i < periode) {
      rata += nilaiTrueRange[i] / periode
      keluar.push(i === periode - 1 ? rata : null)
    } else {
      rata = (rata * (periode - 1) + nilaiTrueRange[i]) / periode
      keluar.push(rata)
    }
  }
  return keluar
}

export function deviasiStandar(nilai, periode = 20) {
  if (nilai.length < periode) return null
  const potong = nilai.slice(-periode)
  const rata = potong.reduce((a, b) => a + b, 0) / potong.length
  const varian = potong.reduce((a, b) => a + (b - rata) ** 2, 0) / potong.length
  return Math.sqrt(varian)
}

/** Kemiringan garis regresi linear sederhana (arah tren). */
export function kemiringan(nilai, periode = 20) {
  if (nilai.length < periode) return null
  const y = nilai.slice(-periode)
  const n = periode
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0
  for (let i = 0; i < n; i++) {
    sumX += i
    sumY += y[i]
    sumXY += i * y[i]
    sumX2 += i * i
  }
  return (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX)
}

/** Level Fibonacci retracement dari swing high/low terakhir. */
export function fibonacci(candles) {
  const highs = candles.map((c) => c.high)
  const lows = candles.map((c) => c.low)
  const high = Math.max(...highs.slice(-100))
  const low = Math.min(...lows.slice(-100))
  const rentang = high - low
  const level = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]
  const retracement = level.map((l) => ({ rasio: l, harga: high - rentang * l }))
  const extension = [1.272, 1.618, 2].map((l) => ({ rasio: l, harga: high + rentang * (l - 1) }))
  return { high, low, retracement, extension }
}

/** Pivot point klasik dari candle terakhir. */
export function pivot(candle) {
  const { high, low, close } = candle
  const pp = (high + low + close) / 3
  return {
    pp,
    r1: 2 * pp - low,
    s1: 2 * pp - high,
    r2: pp + (high - low),
    s2: pp - (high - low),
    r3: high + 2 * (pp - low),
    s3: low - 2 * (high - pp),
  }
}

export function persen(a, b) {
  return b ? ((a - b) / b) * 100 : null
}

/**
 * Ringkasan kondisi market dari data candle terakhir:
 * posisi harga vs SMA20/50, kemiringan tren, volatilitas, RSI.
 */
export function ringkasanMarket(candles) {
  const closes = candles.map((c) => c.close)
  const terakhir = closes[closes.length - 1]
  const sma20 = sma(closes, 20)
  const sma50 = sma(closes, 50)
  const nilaiSma20 = sma20[sma20.length - 1]
  const nilaiSma50 = sma50[sma50.length - 1]
  const nilaiRsi = rsi(closes).filter((v) => v !== null).pop()
  const nilaiAtr = atr(candles).filter((v) => v !== null).pop()
  const miring = kemiringan(closes, 20)
  const deviasi = deviasiStandar(closes, 20)
  const volatilitasPersen = deviasi && terakhir ? (deviasi / terakhir) * 100 : null
  const atrPersen = nilaiAtr && terakhir ? (nilaiAtr / terakhir) * 100 : null

  const tren =
    terakhir > nilaiSma20 && nilaiSma20 > nilaiSma50 ? 'NAIK (bullish)' :
    terakhir < nilaiSma20 && nilaiSma20 < nilaiSma50 ? 'TURUN (bearish)' : 'SIDEWAY'

  return {
    harga: terakhir,
    sma20: nilaiSma20,
    sma50: nilaiSma50,
    rsi: nilaiRsi,
    atr: nilaiAtr,
    atrPersen,
    volatilitasPersen,
    kemiringan: miring,
    tren,
  }
}

/** Analisis candlestick tunggal (body, range, posisi). */
export function analisisCandle(candle, candleSebelum = null) {
  const { open, high, low, close } = candle
  const body = Math.abs(close - open)
  const range = high - low || 1e-12
  const bodyPersen = (body / range) * 100
  const arah = close >= open ? 'bullish' : 'bearish'
  const upperShadow = high - Math.max(open, close)
  const lowerShadow = Math.min(open, close) - low

  const pola = []
  if (bodyPersen < 10) pola.push('doji (indah — open≈close, kebingungan pasar)')
  if (lowerShadow > body * 2 && upperShadow < body) pola.push('hammer (potensi balik naik)')
  if (upperShadow > body * 2 && lowerShadow < body) pola.push('shooting star (potensi balik turun)')
  if (candleSebelum) {
    const bodySebelum = Math.abs(candleSebelum.close - candleSebelum.open)
    if (close > open && candleSebelum.close < candleSebelum.open && body > bodySebelum * 1.1 && close > candleSebelum.open && open < candleSebelum.close) {
      pola.push('bullish engulfing (sinyal naik kuat)')
    }
    if (close < open && candleSebelum.close > candleSebelum.open && body > bodySebelum * 1.1 && close < candleSebelum.open && open > candleSebelum.close) {
      pola.push('bearish engulfing (sinyal turun kuat)')
    }
  }
  if (!pola.length) pola.push('tidak ada pola spesifik')

  return {
    arah,
    body,
    range,
    bodyPersen,
    upperShadow,
    lowerShadow,
    pola,
  }
}

/** Cari pola sederhana di N candle terakhir. */
export function cariPola(candles, jumlah = 10) {
  const potong = candles.slice(-jumlah)
  const temuan = []
  for (let i = 1; i < potong.length; i++) {
    const a = analisisCandle(potong[i], potong[i - 1])
    if (a.pola[0] !== 'tidak ada pola spesifik') {
      temuan.push({ indeks: candles.length - potong.length + i, ...a })
    }
  }
  return temuan
}

/** Ringkasan arah tren dari beberapa indikator sekaligus. */
export function trendcheck(candles) {
  const closes = candles.map((c) => c.close)
  const m = ringkasanMarket(candles)
  const { garis, sinyal, histogram } = macd(closes)
  const macdTerakhir = garis[garis.length - 1]
  const sinyalTerakhir = sinyal[sinyal.length - 1]
  const histogramSebelum = histogram[histogram.length - 2]
  const histogramTerakhir = histogram[histogram.length - 1]

  const suara = []
  suara.push(m.harga > m.sma20 ? 1 : -1)
  suara.push(m.sma20 > m.sma50 ? 1 : -1)
  suara.push(m.kemiringan > 0 ? 1 : -1)
  suara.push(macdTerakhir > sinyalTerakhir ? 1 : -1)
  suara.push(histogramTerakhir > histogramSebelum ? 1 : -1)
  if (m.rsi != null) suara.push(m.rsi < 30 ? 1 : m.rsi > 70 ? -1 : 0)

  const skor = suara.reduce((a, b) => a + b, 0)
  const arah = skor >= 3 ? 'KUAT NAIK' : skor >= 1 ? 'CENDERUNG NAIK' : skor <= -3 ? 'KUAT TURUN' : skor <= -1 ? 'CENDERUNG TURUN' : 'SIDeway / ragu'

  return {
    skor,
    arah,
    rincian: {
      hargaVsSma20: m.harga > m.sma20 ? 'di atas SMA20' : 'di bawah SMA20',
      sma20VsSma50: m.sma20 > m.sma50 ? 'SMA20 > SMA50' : 'SMA20 < SMA50',
      kemiringan: m.kemiringan,
      macd: macdTerakhir > sinyalTerakhir ? 'MACD di atas sinyal' : 'MACD di bawah sinyal',
      histogram: histogramTerakhir > histogramSebelum ? 'histogram membesar' : 'histogram mengecil',
      rsi: m.rsi != null ? Math.round(m.rsi * 10) / 10 : null,
    },
    sma20: m.sma20,
    sma50: m.sma50,
  }
}

export default {
  sma, ema, rsi, macd, atr, deviasiStandar, kemiringan,
  fibonacci, pivot, ringkasanMarket, analisisCandle, cariPola, trendcheck,
}