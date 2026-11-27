/**
 * lib/market/fetcher.js — ambil data pasar.
 * Semua sumber gratis tanpa API key:
 *  • Binance public mirror data-api.binance.vision (harga & klines crypto;
 *    api.binance.com & fapi.binance.com sering diblokir di jaringan Indonesia)
 *  • Gate.io public API (funding rate, open interest futures)
 *  • CoinGecko (dominasi market cap, cadangan derivatives)
 *  • alternative.me (Fear & Greed Index)
 *  • Yahoo Finance chart API (saham, forex, emas GC=F)
 *  • faireconomy.media (kalender ekonomi ForexFactory)
 */

import axios from 'axios'

const http = axios.create({ timeout: 20000 })

/* ============================ BINANCE (crypto spot) ============================ */
// Mirror publik resmi Binance — struktur API sama persis, nggak kena blokir.
const BINANCE_SPOT = 'https://data-api.binance.vision'

function binanceSymbol(pair) {
  const bersih = String(pair || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!bersih) return bersih
  // Udah pakai pair quote? (BTCUSDT, ETHUSDC, ETHBTC, dst.)
  if (/(USDT|USDC|FDUSD|TUSD|BTC|ETH|BNB|EUR)$/.test(bersih) && bersih.length > 4) return bersih
  return `${bersih}USDT`
}

export async function hargaBinance(pair) {
  const symbol = binanceSymbol(pair)
  const { data } = await http.get(`${BINANCE_SPOT}/api/v3/ticker/24hr`, { params: { symbol } })
  return {
    simbol: data.symbol,
    harga: Number(data.lastPrice),
    perubahanPersen: Number(data.priceChangePercent),
    tertinggi: Number(data.highPrice),
    terendah: Number(data.lowPrice),
    volume: Number(data.volume),
    quoteVolume: Number(data.quoteVolume),
    terakhir: new Date(),
  }
}

export async function klinesBinance(pair, interval = '1h', limit = 200) {
  const symbol = binanceSymbol(pair)
  const { data } = await http.get(`${BINANCE_SPOT}/api/v3/klines`, { params: { symbol, interval, limit } })
  return data.map((k) => ({
    waktu: k[0],
    open: Number(k[1]),
    high: Number(k[2]),
    low: Number(k[3]),
    close: Number(k[4]),
    volume: Number(k[5]),
  }))
}

/* ============================ FUTURES (Gate.io) ============================ */
function gateSymbol(pair) {
  const bersih = String(pair || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!bersih) return ''
  if (/_PERP$/.test(bersih)) return bersih
  if (/(USDT|USDC|BTC|ETH|USD)$/.test(bersih) && bersih.length > 4) return `${bersih.replace(/USDT$/, '')}_USDT`
  return `${bersih}_USDT`
}

export async function fundingRate(pair) {
  const symbol = gateSymbol(pair)

  try {
    const { data } = await http.get(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${symbol}`)
    const rate = Number(data.funding_rate)
    if (!Number.isFinite(rate)) throw new Error('data funding kosong')
    return { simbol: symbol, rate, sumber: 'Gate.io', waktu: new Date() }
  } catch {
    // Cadangan: CoinGecko derivatives (funding Binance Futures)
    const { data } = await http.get('https://api.coingecko.com/api/v3/derivatives')
    const simbolBinance = binanceSymbol(pair)
    const item = data.find((d) => d.symbol === simbolBinance && /binance/i.test(d.market || ''))
    if (!item) throw new Error(`funding rate ${pair} nggak tersedia`)
    return { simbol: simbolBinance, rate: Number(item.funding_rate) || 0, sumber: 'CoinGecko', waktu: new Date() }
  }
}

export async function openInterest(pair) {
  const symbol = gateSymbol(pair)
  const { data } = await http.get(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${symbol}`)
  // Gate.io nyimpen OI sebagai position_size (qty kontrak)
  const oi = Number(data.position_size)
  const harga = Number(data.mark_price)
  if (!Number.isFinite(oi) || !Number.isFinite(harga) || !oi) throw new Error(`open interest ${pair} nggak tersedia`)
  return { simbol: symbol, oi, harga, sumber: 'Gate.io', waktu: new Date() }
}

export async function dominasiCrypto() {
  const { data } = await http.get('https://api.coingecko.com/api/v3/global')
  const d = data?.data
  if (!d) throw new Error('data global nggak tersedia')
  return {
    btc: d.market_cap_percentage?.btc ?? null,
    eth: d.market_cap_percentage?.eth ?? null,
    totalMarketCap: d.total_market_cap?.usd ?? null,
    totalVolume: d.total_volume?.usd ?? null,
    perubahanMarketCap24h: d.market_cap_change_percentage_24h_usd ?? null,
  }
}

export async function fearGreed() {
  const { data } = await http.get('https://api.alternative.me/fng/', { params: { limit: 1 } })
  const d = data?.data?.[0]
  if (!d) throw new Error('Fear & Greed nggak tersedia')
  const nilai = Number(d.value)
  const klasifikasi =
    nilai <= 24 ? 'Extreme Fear' :
    nilai <= 44 ? 'Fear' :
    nilai <= 55 ? 'Neutral' :
    nilai <= 75 ? 'Greed' : 'Extreme Greed'
  return { nilai, klasifikasi, waktu: new Date(Number(d.timestamp) * 1000) }
}

/* ============================ YAHOO (saham & forex) ============================ */
const YAHOO_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'

let yahooCookie = ''
let yahooCrumb = ''

async function yahooCrumbBaru() {
  try {
    const res = await http.get('https://fc.yahoo.com', {
      headers: { 'User-Agent': YAHOO_UA },
      validateStatus: () => true,
      maxRedirects: 0,
    })
    const setCookie = res.headers?.['set-cookie']
    yahooCookie = (Array.isArray(setCookie) ? setCookie : [setCookie]).filter(Boolean).map((c) => c.split(';')[0]).join('; ')
  } catch { }

  if (!yahooCookie) return ''

  try {
    const { data } = await http.get('https://query1.finance.yahoo.com/v1/test/getcrumb', {
      headers: { 'User-Agent': YAHOO_UA, Cookie: yahooCookie },
    })
    yahooCrumb = String(data || '').trim()
  } catch {
    yahooCrumb = ''
  }
  return yahooCrumb
}

/**
 * Normalisasi simbol buat Yahoo:
 *  • BBCA / BBCA.JK → saham IDX (.JK otomatis kalau 4 huruf umumnya)
 *  • AAPL → saham US
 *  • XAUUSD / EURUSD → pair forex/emas
 */
export function normalisasiSimbolYahoo(input) {
  let s = String(input || '').toUpperCase().trim().replace(/\s+/g, '')
  if (!s) return ''

  // Emas perak: XAUUSD/XAGUSD udah nggak ada di Yahoo — pake futures GC=F / SI=F
  if (/^XAU(USD|EUR|IDR)$/.test(s)) return 'GC=F'
  if (/^XAG(USD|EUR|IDR)$/.test(s)) return 'SI=F'
  if (/^[A-Z]{6}$/.test(s) && /USD|EUR|GBP|JPY|AUD|NZD|CHF|CAD/.test(s)) return `${s}=X`
  if (/\.(JK|NS|BO|SS|HK|L|PA|F|DE|T|SI)$/.test(s)) return s
  return s
}

export async function hargaYahoo(input) {
  const simbol = normalisasiSimbolYahoo(input)
  const { data } = await http.get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(simbol)}`, {
    params: { interval: '1d', range: '5d' },
    headers: { 'User-Agent': YAHOO_UA },
  })

  const hasil = data?.chart?.result?.[0]
  const error = data?.chart?.error?.description
  if (!hasil) throw new Error(error || `simbol "${input}" nggak ketemu di Yahoo Finance`)

  const meta = hasil.meta || {}
  const quote = hasil.indicators?.quote?.[0] || {}
  const closes = (quote.close || []).filter((v) => v !== null && v !== undefined)
  const harga = meta.regularMarketPrice ?? closes[closes.length - 1]
  const sebelumnya = meta.chartPreviousClose ?? meta.previousClose ?? closes[0]
  const perubahanPersen = sebelumnya ? ((harga - sebelumnya) / sebelumnya) * 100 : null

  return {
    simbol: meta.symbol || simbol,
    harga,
    mataUang: meta.currency || '',
    perubahanPersen,
    sebelumnya,
    bursa: meta.fullExchangeName || meta.exchangeName || '',
    waktu: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000) : new Date(),
  }
}

export async function klinesYahoo(input, interval = '1h', range = '1mo') {
  const simbol = normalisasiSimbolYahoo(input)
  const { data } = await http.get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(simbol)}`, {
    params: { interval, range, includePrePost: 'false' },
    headers: { 'User-Agent': YAHOO_UA },
  })

  const hasil = data?.chart?.result?.[0]
  if (!hasil) throw new Error(data?.chart?.error?.description || `data klines ${input} nggak tersedia`)

  const timestamps = hasil.timestamp || []
  const q = hasil.indicators?.quote?.[0] || {}
  const keluar = []
  for (let i = 0; i < timestamps.length; i++) {
    if (q.close?.[i] == null) continue
    keluar.push({
      waktu: timestamps[i] * 1000,
      open: q.open?.[i] ?? q.close[i],
      high: q.high?.[i] ?? q.close[i],
      low: q.low?.[i] ?? q.close[i],
      close: q.close[i],
      volume: q.volume?.[i] ?? 0,
    })
  }
  return keluar
}

/** Fundamental saham (PE, EPS, dividen, market cap) via Yahoo quoteSummary. */
export async function fundamentalYahoo(input) {
  const simbol = normalisasiSimbolYahoo(input)

  if (!yahooCrumb) await yahooCrumbBaru()

  const params = { modules: 'summaryDetail,defaultKeyStatistics,financialData,price' }
  if (yahooCrumb) params.crumb = yahooCrumb

  try {
    const { data } = await http.get(`https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(simbol)}`, {
      params,
      headers: { 'User-Agent': YAHOO_UA, ...(yahooCookie ? { Cookie: yahooCookie } : {}) },
    })

    const r = data?.quoteSummary?.result?.[0]
    if (!r) throw new Error(data?.quoteSummary?.error?.description || 'data fundamental kosong')

    const stat = r.defaultKeyStatistics || {}
    const detail = r.summaryDetail || {}
    const fin = r.financialData || {}
    const harga = r.price || {}

    return {
      simbol: harga.symbol || simbol,
      nama: harga.longName || harga.shortName || '',
      marketCap: stat.marketCap?.raw ?? harga.marketCap?.raw ?? null,
      trailingPE: stat.trailingPE?.raw ?? detail.trailingPE?.raw ?? null,
      forwardPE: stat.forwardPE?.raw ?? null,
      trailingEps: stat.trailingEps?.raw ?? null,
      dividendYield: detail.dividendYield?.raw ?? stat.dividendYield?.raw ?? null,
      roe: stat.returnOnEquity?.raw ?? null,
      rasioLaba: stat.profitMargins?.raw ?? fin.profitMargins?.raw ?? null,
      rekomendasi: fin.recommendationKey || '',
      targetHarga: fin.targetMeanPrice?.raw ?? null,
    }
  } catch (err) {
    if (String(err?.response?.status || '').startsWith('4') || String(err?.message || '').includes('401')) {
      // Crumb kedaluwarsa — coba sekali lagi dengan crumb baru
      await yahooCrumbBaru()
      if (yahooCrumb) {
        const { data } = await http.get(`https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(simbol)}`, {
          params: { ...params, crumb: yahooCrumb },
          headers: { 'User-Agent': YAHOO_UA, ...(yahooCookie ? { Cookie: yahooCookie } : {}) },
        })
        const r = data?.quoteSummary?.result?.[0]
        if (r) {
          const stat = r.defaultKeyStatistics || {}
          const detail = r.summaryDetail || {}
          const harga = r.price || {}
          return {
            simbol: harga.symbol || simbol,
            nama: harga.longName || harga.shortName || '',
            marketCap: stat.marketCap?.raw ?? null,
            trailingPE: stat.trailingPE?.raw ?? detail.trailingPE?.raw ?? null,
            forwardPE: stat.forwardPE?.raw ?? null,
            trailingEps: stat.trailingEps?.raw ?? null,
            dividendYield: detail.dividendYield?.raw ?? null,
            roe: stat.returnOnEquity?.raw ?? null,
            rasioLaba: stat.profitMargins?.raw ?? null,
            rekomendasi: '',
            targetHarga: null,
          }
        }
      }
    }
    throw err
  }
}

/* ============================ kalender ekonomi ============================ */
export async function kalenderEkonomi() {
  const { data } = await http.get('https://nfs.faireconomy.media/ff_calendar_thisweek.json')
  if (!Array.isArray(data)) throw new Error('kalender ekonomi nggak tersedia')
  return data.map((e) => ({
    judul: e.title,
    negara: e.country,
    waktu: new Date(e.date),
    dampak: e.impact, // High / Medium / Low / Holiday
    peramal: e.forecast || '',
    sebelumnya: e.previous || '',
  }))
}

export default {
  hargaBinance, klinesBinance, fundingRate, openInterest,
  dominasiCrypto, fearGreed,
  hargaYahoo, klinesYahoo, fundamentalYahoo, normalisasiSimbolYahoo,
  kalenderEkonomi,
}