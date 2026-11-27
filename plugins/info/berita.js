/**
 * Omni Zenith - Berita
 * Command: .berita
 *
 * .berita                → headline terkini (dalam negeri)
 * .berita terkini        → sama dgn .berita
 * .berita tren           → pencarian yang lagi tren (Google Trends ID)
 * .berita luar | dunia | internasional → berita internasional
 * .berita teknologi | olahraga | hiburan | ekonomi | politik
 * .berita <kata kunci>   → cari berita, mis: .berita pemilu
 * .berita 2              → halaman berikutnya
 */

const MAX_HASIL = 10

const RUBRIK = {
  '': { label: '📰 Terkini', feed: 'https://news.google.com/rss?hl=id&gl=ID&ceid=ID:id' },
  terkini: { label: '📰 Terkini', feed: 'https://news.google.com/rss?hl=id&gl=ID&ceid=ID:id' },
  dalam: { label: '🇮🇩 Dalam Negeri', feed: 'https://news.google.com/rss/news/section?hl=id&gl=ID&ceid=ID:id&topic=NATION' },
  negeri: { label: '🇮🇩 Dalam Negeri', feed: 'https://news.google.com/rss/news/section?hl=id&gl=ID&ceid=ID:id&topic=NATION' },
  luar: { label: '🌍 Internasional', feed: 'https://news.google.com/rss/news/section?hl=id&gl=ID&ceid=ID:id&topic=WORLD' },
  internasional: { label: '🌍 Internasional', feed: 'https://news.google.com/rss/news/section?hl=id&gl=ID&ceid=ID:id&topic=WORLD' },
  dunia: { label: '🌍 Internasional', feed: 'https://news.google.com/rss/news/section?hl=id&gl=ID&ceid=ID:id&topic=WORLD' },
  tekno: { label: '💻 Teknologi', feed: 'https://news.google.com/rss/news/section?hl=id&gl=ID&ceid=ID:id&topic=TECH' },
  teknologi: { label: '💻 Teknologi', feed: 'https://news.google.com/rss/news/section?hl=id&gl=ID&ceid=ID:id&topic=TECH' },
  sport: { label: '⚽ Olahraga', feed: 'https://news.google.com/rss/news/section?hl=id&gl=ID&ceid=ID:id&topic=SPORT' },
  olahraga: { label: '⚽ Olahraga', feed: 'https://news.google.com/rss/news/section?hl=id&gl=ID&ceid=ID:id&topic=SPORT' },
  hiburan: { label: '🎬 Hiburan', feed: 'https://news.google.com/rss/news/section?hl=id&gl=ID&ceid=ID:id&topic=ENTERTAINMENT' },
  ekonomi: { label: '💰 Ekonomi', feed: 'https://news.google.com/rss/search?q=ekonomi+Indonesia&hl=id&gl=ID&ceid=ID:id' },
  politik: { label: '🏛️ Politik', feed: 'https://news.google.com/rss/search?q=politik+Indonesia&hl=id&gl=ID&ceid=ID:id' },
}

const cache = new Map() // key → { ts, items }
const TTL = 5 * 60 * 1000
const kunciTerakhir = new Map() // sender → key berita terakhir (utk ".berita 2")

async function ambilXml(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}

function parseRss(xml) {
  const items = []
  const re = /<item>([\s\S]*?)<\/item>/g
  let m
  while ((m = re.exec(xml)) && items.length < 30) {
    const blok = m[1]
    const ambil = (tag) => {
      const t = blok.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
      return t ? t[1].trim() : ''
    }
    const judul = ambil('title').replace(/<!\[CDATA\[|\]\]>/g, '')
    const link = ambil('link')
    const tanggal = ambil('pubDate')
    const sumber = ambil('source')
    if (judul) items.push({ judul, link, tanggal, sumber })
  }
  return items
}

function waktuRelatif(dateStr) {
  const t = Date.parse(dateStr)
  if (!Number.isFinite(t)) return ''
  const selisih = Math.max(0, Date.now() - t)
  const mnt = Math.floor(selisih / 60000)
  if (mnt < 1) return 'baru saja'
  if (mnt < 60) return `${mnt} menit lalu`
  const jam = Math.floor(mnt / 60)
  if (jam < 24) return `${jam} jam lalu`
  const hari = Math.floor(jam / 24)
  if (hari < 7) return `${hari} hari lalu`
  return new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

function pisahkanSumber(judul) {
  // Google News: "Judul - Nama Media"
  const i = judul.lastIndexOf(' - ')
  if (i > 10) return { judul: judul.slice(0, i), sumber: judul.slice(i + 3) }
  return { judul, sumber: '' }
}

async function beritaTren() {
  const xml = await ambilXml('https://trends.google.com/trending/rss?geo=ID')
  const items = []
  const re = /<item>([\s\S]*?)<\/item>/g
  let m
  while ((m = re.exec(xml)) && items.length < MAX_HASIL) {
    const blok = m[1]
    const title = (blok.match(/<title>([\s\S]*?)<\/title>/) || [])[1]?.replace(/<!\[CDATA\[|\]\]>/g, '').trim()
    const traffic = (blok.match(/ht:approx_traffic">([\s\S]*?)<\//) || [])[1]?.trim()
    if (title) items.push({ judul: title, link: `https://www.google.com/search?q=${encodeURIComponent(title)}`, sumber: traffic ? `± ${traffic} pencarian` : '' })
  }
  return items
}

async function ambilBerita(key) {
  if (cache.has(key) && Date.now() - cache.get(key).ts < TTL) return cache.get(key).items

  let items
  if (key === 'tren') {
    items = await beritaTren()
  } else {
    const rubrik = RUBRIK[key]
    const url = rubrik
      ? rubrik.feed
      : `https://news.google.com/rss/search?q=${encodeURIComponent(key)}&hl=id&gl=ID&ceid=ID:id`
    items = parseRss(await ambilXml(url))
    if (!rubrik) items.forEach(it => { it.sumber = '' })
  }

  if (items.length) cache.set(key, { ts: Date.now(), items })
  return items
}

const handler = async (m, { conn, usedPrefix }) => {
  const tokens = m.args.map(a => a.trim()).filter(Boolean)

  let halaman = 0
  let key = tokens.join(' ').toLowerCase()

  // token angka di akhir = nomor halaman: ".berita tekno 2"
  const tail = tokens.at(-1)
  if (/^\d+$/.test(tail) && tokens.length >= 2) {
    halaman = Number(tail) - 1
    key = tokens.slice(0, -1).join(' ').toLowerCase()
  } else if (/^\d+$/.test(tail)) {
    // ".berita 2" → halaman 2 dari pencarian terakhir user ini
    halaman = Number(tail) - 1
    key = kunciTerakhir.get(m.sender) ?? ''
  }
  kunciTerakhir.set(m.sender, key)

  const label = key === 'tren'
    ? '🔥 Sedang Tren di Indonesia'
    : RUBRIK[key]?.label ?? `🔍 Hasil pencarian: ${key}`

  await m.react('📰')

  let items
  try {
    items = await ambilBerita(key)
  } catch (e) {
    return conn.sendMessage(m.chat, {
      text: `❌ Gagal ambil berita: ${e.message}\nCoba lagi sebentar ya.`
    }, { quoted: m.raw })
  }

  if (!items.length) {
    return conn.sendMessage(m.chat, {
      text: `📭 Berita nggak ketemu untuk *${key || 'terkini'}*.\nContoh: *${usedPrefix}berita terkini*, *${usedPrefix}berita tren*, *${usedPrefix}berita luar*, *${usedPrefix}berita teknologi*`
    }, { quoted: m.raw })
  }

  const mulai = halaman * MAX_HASIL
  const halamanItems = items.slice(mulai, mulai + MAX_HASIL)
  if (!halamanItems.length) {
    return conn.sendMessage(m.chat, { text: `Halaman ${halaman + 1} nggak ada. Cuma ${Math.ceil(items.length / MAX_HASIL)} halaman.` }, { quoted: m.raw })
  }

  const baris = halamanItems.map((it, i) => {
    const { judul, sumber } = it.sumber ? { judul: it.judul, sumber: it.sumber } : pisahkanSumber(it.judul)
    const waktu = it.tanggal ? waktuRelatif(it.tanggal) : ''
    return [
      `*${mulai + i + 1}. ${judul}*`,
      [sumber, waktu].filter(Boolean).join(' • '),
      it.link,
    ].filter(Boolean).join('\n')
  })

  const totalHal = Math.ceil(Math.min(items.length, 30) / MAX_HASIL)
  const footer = key === 'tren'
    ? '📊 Sumber: Google Trends'
    : '📡 Sumber: Google News'

  const pageHint = totalHal > 1
    ? `\n\n${footer} · Hal ${halaman + 1}/${totalHal}${key ? ` — halaman berikutnya: *${usedPrefix}berita ${key} ${Math.min(halaman + 2, totalHal)}*` : ''}`
    : `\n\n${footer}`

  await conn.sendMessage(m.chat, {
    text:
      `*${label}*\n` +
      '━━━━━━━━━━━━━━━━\n\n' +
      baris.join('\n\n') +
      pageHint
  }, { quoted: m.raw })
}

handler.command = /^(berita|news|gaptek|kabar)$/i
handler.help = ['berita [terkini|tren|luar|dalam|teknologi|olahraga|hiburan|<kata kunci>]']
handler.tags = ['info']
handler.category = 'info'
handler.description = 'Berita terkini, tren, dalam & luar negeri'

export default handler