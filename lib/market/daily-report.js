import {
  dominasiCrypto,
  fearGreed,
  fundingRate,
  hargaBinance,
  hargaYahoo,
  kalenderEkonomi,
  openInterest,
} from './fetcher.js'
import { klinesOtomatis } from './quote.js'
import { ringkasanMarket } from './indicators.js'
import { localDateParts } from './daily-report-format.js'

const ASSETS = [
  { group: 'crypto', name: 'Bitcoin', symbol: 'BTC', fetch: () => hargaBinance('BTC') },
  { group: 'crypto', name: 'Ethereum', symbol: 'ETH', fetch: () => hargaBinance('ETH') },
  { group: 'ihsg', name: 'IHSG', symbol: '^JKSE', fetch: () => hargaYahoo('^JKSE') },
  { group: 'gold', name: 'Emas', symbol: 'XAU/USD', technicalSymbol: 'XAUUSD', fetch: () => hargaYahoo('XAUUSD') },
  { group: 'forex', name: 'EUR/USD', symbol: 'EURUSD=X', technicalSymbol: 'EURUSD', fetch: () => hargaYahoo('EURUSD') },
  { group: 'forex', name: 'GBP/USD', symbol: 'GBPUSD=X', technicalSymbol: 'GBPUSD', fetch: () => hargaYahoo('GBPUSD') },
]

const GROUPS = [
  { key: 'crypto', title: 'Crypto', icon: '₿' },
  { key: 'ihsg', title: 'Saham Indonesia', icon: '📈' },
  { key: 'gold', title: 'Emas', icon: '🥇' },
  { key: 'forex', title: 'Forex', icon: '💱' },
]

async function capture(label, task) {
  try {
    return { value: await task(), error: null }
  } catch (error) {
    console.error(`[Market Report] ${label} gagal:`, error)
    return { value: null, error: error?.message || String(error) }
  }
}

async function buildAsset(asset) {
  const quoteResult = await capture(`${asset.symbol} quote`, asset.fetch)
  if (!quoteResult.value) {
    return { ...asset, price: null, currency: '', change: null, technical: null, error: quoteResult.error }
  }

  let technical = null
  let error = null
  const candlesResult = await capture(
    `${asset.symbol} technical`,
    () => klinesOtomatis(asset.technicalSymbol || asset.symbol, '1h', { limit: 100, range: '1mo' })
  )
  if (candlesResult.value?.length >= 50) {
    const summary = ringkasanMarket(candlesResult.value)
    technical = { trend: summary.tren, rsi: summary.rsi }
  } else {
    error = candlesResult.error || 'Data teknikal 1H belum cukup.'
  }

  return {
    ...asset,
    price: quoteResult.value.harga,
    currency: asset.group === 'crypto' ? 'USD' : quoteResult.value.mataUang,
    change: quoteResult.value.perubahanPersen,
    technical,
    error,
    source: asset.group === 'crypto' ? 'Binance' : 'Yahoo Finance',
    updatedAt: quoteResult.value.waktu || quoteResult.value.terakhir || new Date(),
  }
}

function getTodayEvents(events, timezone) {
  const today = localDateParts(new Date(), timezone).dateKey
  return events
    .filter((event) => ['High', 'Medium'].includes(event.dampak))
    .filter((event) => localDateParts(event.waktu, timezone).dateKey === today)
    .sort((a, b) => a.waktu - b.waktu)
    .map((event) => ({
      title: event.judul,
      country: event.negara,
      impact: event.dampak,
      time: new Intl.DateTimeFormat('id-ID', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(event.waktu),
    }))
}

export async function buildDailyMarketReport(timezone = 'Asia/Jakarta') {
  const date = localDateParts(new Date(), timezone)
  const [assetResults, moodResult, eventsResult] = await Promise.all([
    Promise.all(ASSETS.map(buildAsset)),
    Promise.all([
      capture('crypto dominance', dominasiCrypto),
      capture('fear and greed', fearGreed),
      capture('BTC funding rate', () => fundingRate('BTC')),
      capture('BTC open interest', () => openInterest('BTC')),
    ]),
    capture('economic calendar', kalenderEkonomi),
  ])

  const groups = GROUPS.map((group) => ({
    title: group.title,
    icon: group.icon,
    assets: assetResults.filter((asset) => asset.group === group.key),
  }))
  const [dominanceResult, sentimentResult, fundingResult, openInterestResult] = moodResult
  const dominance = dominanceResult.value
  const sentiment = sentimentResult.value
  const events = eventsResult.value ? getTodayEvents(eventsResult.value, timezone) : []

  return {
    date,
    groups,
    cryptoMood: {
      fearGreed: sentiment?.nilai ?? null,
      fearGreedLabel: sentiment?.klasifikasi || '',
      btcDominance: Number.isFinite(dominance?.btc) ? dominance.btc.toFixed(1) : null,
      ethDominance: Number.isFinite(dominance?.eth) ? dominance.eth.toFixed(1) : null,
      marketCapChange: dominance?.perubahanMarketCap24h ?? null,
      btcFunding: fundingResult.value?.rate ?? null,
      btcOpenInterest: openInterestResult.value?.oi ?? null,
      error: [
        dominanceResult.error ? `Dominasi: ${dominanceResult.error}` : '',
        sentimentResult.error ? `Fear & Greed: ${sentimentResult.error}` : '',
        fundingResult.error ? `BTC funding: ${fundingResult.error}` : '',
        openInterestResult.error ? `BTC OI: ${openInterestResult.error}` : '',
      ].filter(Boolean).join(' · '),
    },
    events,
    eventsError: eventsResult.error,
    sources: ['Binance', 'Yahoo Finance', 'CoinGecko', 'Alternative.me', 'Fair Economy'],
  }
}

export default { buildDailyMarketReport }
