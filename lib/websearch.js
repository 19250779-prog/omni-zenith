/**
 * Pencarian web nyata (tanpa API key) untuk .ai
 *
 * Kenapa ada file ini: model AI gak punya akses internet, jadi tanpa hasil
 * pencarian dia bakal nolak ("gw nggak bisa nyariin jurnal") dan nyuruh user
 * buka Google sendiri. Di sini kita cari duluan, hasilnya disuapin ke prompt.
 *
 * Sumber yang dipakai (semuanya gratis, tanpa key):
 *  - DuckDuckGo html/lite  -> hasil web umum (fallback kalau html diblokir)
 *  - Crossref + DOAJ       -> jurnal/artikel ilmiah (DOI, penulis, tahun)
 *  - Google News RSS       -> berita & hal terbaru
 *  - Wikipedia API         -> definisi/fakta dasar
 */

const UA_HTML = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
}

const TIMEOUT_MS = 15000
const TTL_CACHE = 5 * 60 * 1000
const MAX_BLOK_KARAKTER = 4200

const cache = new Map()

const teks = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v))

const potong = (s, n) => {
  const t = teks(s).trim()
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t
}

function bersihkan(input) {
  let t = teks(input)
  // entity bisa dobel-escape (&amp;lt;), jadi decode sampai stabil
  for (let i = 0; i < 2; i++) {
    const sebelum = t
    t = t
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;|&apos;|&#8217;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&')
    if (sebelum === t) break
  }
  return t.replace(/\s+/g, ' ').trim()
}

function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

async function ambil(url, opsi = {}) {
  const res = await fetch(url, { ...opsi, signal: opsi.signal ?? AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res
}

function bacaCache(kunci) {
  const isi = cache.get(kunci)
  if (!isi) return null
  if (Date.now() - isi.ts > TTL_CACHE) {
    cache.delete(kunci)
    return null
  }
  return isi.hasil
}

function simpanCache(kunci, hasil) {
  if (!hasil?.length) return
  cache.set(kunci, { ts: Date.now(), hasil })
  if (cache.size > 120) {
    const tertua = cache.keys().next().value
    cache.delete(tertua)
  }
}

/* ───────────── DuckDuckGo (web umum) ───────────── */

// URL hasil DDG dibungkus redirect: //duckduckgo.com/l/?uddg=<terencode>&rut=...
function bukaTarget(href) {
  const t = teks(href).replace(/^\/\//, 'https://')
  const cocok = t.match(/[?&]uddg=([^&]+)/)
  if (!cocok) return t
  try {
    return decodeURIComponent(cocok[1])
  } catch {
    return t
  }
}

function ambilAnchor(html) {
  const hasil = []
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi
  let m
  while ((m = re.exec(html))) {
    const attrs = m[1]
    if (!/class\s*=\s*['"][^'"]*(result__a|result-link)/i.test(attrs)) continue
    const href = attrs.match(/href\s*=\s*['"]([^'"]+)['"]/i)?.[1]
    const judul = bersihkan(m[2])
    if (href && judul) hasil.push({ url: bukaTarget(href), judul })
  }
  return hasil
}

function ambilSnippet(html) {
  const re = /<(?:a|td|div)\b[^>]*class\s*=\s*['"][^'"]*(result__snippet|result-snippet)[^'"]*['"][^>]*>([\s\S]*?)<\/(?:a|td|div)>/gi
  return [...html.matchAll(re)].map((m) => bersihkan(m[2]))
}

async function dariDuckDuckGo(kueri, jumlah, jarakWaktu = '') {
  const tambahan = jarakWaktu ? { df: jarakWaktu } : {}
  for (const base of ['https://html.duckduckgo.com/html/', 'https://lite.duckduckgo.com/lite/']) {
    try {
      const res = await ambil(`${base}?${new URLSearchParams({ q: kueri, kl: 'id-id', ...tambahan })}`, {
        headers: UA_HTML,
      })
      const html = await res.text()
      const anchors = ambilAnchor(html)
      if (!anchors.length) continue
      const snippets = ambilSnippet(html)
      return anchors.slice(0, jumlah).map((a, i) => ({
        judul: a.judul,
        url: a.url,
        ringkas: snippets[i] || '',
        sumber: hostname(a.url) || 'duckduckgo',
        tipe: 'web',
      }))
    } catch {
      // coba endpoint berikutnya
    }
  }
  return []
}

/* ───────────── Jurnal: Crossref + DOAJ ───────────── */

async function dariCrossref(kueri, jumlah) {
  try {
    const q = new URLSearchParams({
      'query.bibliographic': kueri,
      rows: String(jumlah),
      select: 'DOI,title,author,issued,container-title,type,URL',
    })
    const res = await ambil(`https://api.crossref.org/works?${q}`, {
      headers: { 'User-Agent': 'Omni-Zenith-bot/1.1 (mailto:Omni Zenith.bot@example.com)', Accept: 'application/json' },
    })
    const items = (await res.json())?.message?.items || []
    return items
      .map((it) => ({
        judul: (it.title || []).filter(Boolean)[0] || '',
        url: it.DOI ? `https://doi.org/${it.DOI}` : it.URL || '',
        penulis: (it.author || [])
          .map((a) => [a.given, a.family].filter(Boolean).join(' ') || a.name || '')
          .filter(Boolean)
          .slice(0, 4)
          .join(', '),
        tahun: it.issued?.['date-parts']?.[0]?.[0] || '',
        ringkas: [it['container-title']?.[0], it.type].filter(Boolean).join(' · '),
        sumber: it['container-title']?.[0] || 'Crossref',
        tipe: 'jurnal',
      }))
      .filter((x) => x.judul)
  } catch {
    return []
  }
}

async function dariDoaj(kueri, jumlah) {
  try {
    const res = await ambil(
      `https://doaj.org/api/search/articles/${encodeURIComponent(kueri)}?pageSize=${jumlah}`,
      { headers: { ...UA_HTML, Accept: 'application/json' } }
    )
    const results = (await res.json())?.results || []
    return results
      .map((r) => {
        const b = r.bibjson || {}
        const tautan = (b.link || []).find((l) => l?.url)?.url || ''
        return {
          judul: teks(b.title),
          url: tautan || `https://doaj.org/article/${r.id}`,
          penulis: (b.author || []).map((a) => a.name).filter(Boolean).slice(0, 4).join(', '),
          tahun: b.year || '',
          ringkas: [b.journal?.title, potong(b.abstract, 200)].filter(Boolean).join(' — '),
          sumber: b.journal?.title || 'DOAJ',
          tipe: 'jurnal',
        }
      })
      .filter((x) => x.judul)
  } catch {
    return []
  }
}

/* ───────────── Berita: Google News RSS ───────────── */

async function dariGoogleNews(kueri, jumlah) {
  try {
    const res = await ambil(`https://news.google.com/rss/search?q=${encodeURIComponent(kueri)}&hl=id&gl=ID&ceid=ID:id`, {
      headers: UA_HTML,
    })
    const xml = await res.text()
    const hasil = []
    const re = /<item>([\s\S]*?)<\/item>/g
    let m
    while ((m = re.exec(xml)) && hasil.length < jumlah) {
      const blok = m[1]
      const isi = (tag) => bersihkan(blok.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))?.[1] || '')
      const judul = isi('title').replace(/\s*-\s*[^-]+$/, '')
      if (!judul) continue
      hasil.push({
        judul,
        // link Google News cuma redirect panjang, gak berguna buat dikutip
        url: '',
        penulis: '',
        tahun: (isi('pubDate').match(/\d{4}/) || [])[0] || '',
        ringkas: [isi('source'), isi('pubDate')].filter(Boolean).join(' · '),
        sumber: isi('source') || 'Google News',
        tipe: 'berita',
      })
    }
    return hasil
  } catch {
    return []
  }
}

/* ───────────── Fakta: Wikipedia ───────────── */

async function dariWikipedia(kueri, jumlah) {
  for (const lang of ['id', 'en']) {
    try {
      const q = new URLSearchParams({
        action: 'query',
        list: 'search',
        srsearch: kueri,
        srlimit: String(jumlah),
        format: 'json',
        origin: '*',
      })
      const res = await ambil(`https://${lang}.wikipedia.org/w/api.php?${q}`, { headers: UA_HTML })
      const hasil = ((await res.json())?.query?.search || []).map((s) => ({
        judul: s.title,
        url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(s.title.replace(/ /g, '_'))}`,
        ringkas: potong(bersihkan(s.snippet), 220),
        sumber: `Wikipedia ${lang}`,
        tipe: 'fakta',
      }))
      if (hasil.length) return hasil
    } catch {
      // coba bahasa lain
    }
  }
  return []
}

/* ───────────── Deteksi maksud pesan ───────────── */

const POLA_JURNAL = /jurnal|paper|artikel\s+ilmiah|skripsi|tesis|disertasi|daftar\s+pustaka|referensi|penelitian|kajian\s+teori|doi|e[-\s]?journal|proceeding|journals?\b/i
const POLA_BERITA = /berita|headline|kabar|terbaru|terkini|update\b|harga\s+(?:terbaru|hari\s?ini|sekarang)|cuaca|hasil\s+(?:bola|pertandingan|laga)/i
const POLA_TANPA_CARI =
  /^(?:hi|hai|halo|hello|yo|yoo|wsp|assalam(?:u)?alaikum|pagi|siang|sore|malam|gm|gn|test|tes|otw|ok|oke|sip|anjir|wkwk|haha|makasih|thanks|thank\s?you|bye|daag|siapa\s?(?:kamu|lo|elu|anda)|kamu\s?siapa|kabar(?:nya)?(?:baik|aja)?)\b/i
const POLA_KODING =
  /(?:```|<html|<!doctype|function\s|def\s|class\s|=>|import\s|\bkoding?\b|buat(?:kan|in)?\s+(?:kode|code|program|script|website|web|halaman(?:\s+web)?|app|apk|bot|html|css|js|javascript|python|php|sql|query|fungsi|class|login|form|api)|source\s?code|error(?:nya)?\b|bug\b)/i

// Kata pembuka ("carikan gw", "tolong cari di google") dibuang biar kueri search-nya bersih.
const AWAL_KUER =
  /^(?:coba\s+|tolong\s+|tlong\s+|tlg\s+|bisakah\s+|bisa\s+(?:ga|gak|ngga|tidak)\s+|mau\s+|pengen\s+|pingin\s+|bantu(?:ng|kan)?\s+|cari(?:in|kan)?\s+|sebutkan\s+|rekomendasikan\s+|rekomendasi(?:in)?\s+|list\s+|buat(?:kan|in)?\s+|jelaskan\s+|apa\s+siapa\s+)/i
const SISA_SOPAN =
  /^(?:di\s+(?:google|internet|web|situs)\s+(?:tentang\s+)?|sumber(?:nya)?\s+(?:dari\s+)?|tentang\s+|terkait\s+|mengenai\s+|related\s+|yg\s+|yang\s+|gw\s+|gue\s+|gua\s+|gu\s+|aku\s+|saya\s+|kami\s+|ane\s+|admin\s+|lu\s+|kamu\s+|anda\s+|sis\s+|gan\s+|bang\s+|kak\s+|bro\s+|juga\s+|dong\s+|sih\s+|deh\s+|nih\s+|saja\s+|min\s+)/i

function rapikanKueri(t) {
  let k = t
  for (let i = 0; i < 4; i++) {
    const sebelum = k
    k = k.replace(AWAL_KUER, '').replace(SISA_SOPAN, '').trim()
    if (!k || k === sebelum) break
  }
  return (k.replace(/[?!.,\s]+$/g, '').trim()) || t
}

/**
 * Putuskan apakah pesan perlu dicari dulu ke internet.
 * @returns {{ cari: boolean, jenis: 'jurnal'|'berita'|'web', kueri: string, asli: string }}
 */
export function perluCari(prompt) {
  const t = teks(prompt).replace(/[.,!?;]+$/, '').trim()
  if (t.length < 3) return { cari: false, jenis: 'web', kueri: '', asli: t }

  const batal = { cari: false, jenis: 'web', kueri: '', asli: t }
  if (POLA_TANPA_CARI.test(t) && t.length < 45) return batal
  if (POLA_KODING.test(t)) return batal

  const kueri = rapikanKueri(t)
  if (POLA_JURNAL.test(t)) return { cari: true, jenis: 'jurnal', kueri, asli: t }
  if (POLA_BERITA.test(t)) return { cari: true, jenis: 'berita', kueri, asli: t }
  return { cari: true, jenis: 'web', kueri, asli: t }
}

/* ───────────── Orkestrasi ───────────── */

function gabung(...daftar) {
  const out = []
  const terlihat = new Set()
  for (const list of daftar) {
    for (const h of list || []) {
      const kunci = (h.judul || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60)
      if (!kunci || terlihat.has(kunci)) continue
      terlihat.add(kunci)
      out.push(h)
    }
  }
  return out
}

/**
 * Cari beneran ke internet, paralel, yang gagal tinggal dilewati.
 */
export async function cari(kueri, jenis = 'web', jumlah = 8) {
  const t = teks(kueri).trim()
  if (!t) return []

  const kunciCache = `${jenis}|${t.toLowerCase()}`
  const tersimpan = bacaCache(kunciCache)
  if (tersimpan) return tersimpan

  const jalur =
    jenis === 'jurnal'
      ? [dariCrossref(t, jumlah), dariDoaj(t, jumlah), dariDuckDuckGo(`${t} jurnal pdf`, jumlah)]
      : jenis === 'berita'
        ? [dariGoogleNews(t, jumlah), dariDuckDuckGo(t, jumlah, 'w')]
        : [dariDuckDuckGo(t, jumlah), dariWikipedia(t, 3)]

  const hasilParalel = await Promise.all(jalur.map((p) => p.catch(() => [])))
  const hasil = gabung(...hasilParalel).slice(0, jumlah)

  simpanCache(kunciCache, hasil)
  return hasil
}

/**
 * Susun hasil pencarian jadi blok teks buat prompt AI.
 */
export function untukPrompt(daftarHasil, { jumlah = 8 } = {}) {
  const isi = (daftarHasil || []).slice(0, jumlah)
  if (!isi.length) return ''

  const baris = isi.map((h, i) => {
    const meta = [h.sumber && `sumber: ${h.sumber}`, h.penulis && `penulis: ${potong(h.penulis, 90)}`, h.tahun && `tahun: ${h.tahun}`]
      .filter(Boolean)
      .join(' | ')
    const barisMeta = meta ? `   ${meta}\n` : ''
    const barisUrl = h.url ? `   URL: ${potong(h.url, 180)}\n` : ''
    const ringkas = h.ringkas ? `   Ringkasan: ${potong(h.ringkas, 230)}\n` : ''
    return `${i + 1}. ${potong(h.judul, 160)}\n${barisMeta}${barisUrl}${ringkas}`.trimEnd()
  })

  const blok = baris.join('\n\n')
  return `=== HASIL PENCARIAN WEB NYATA (ditarik barusan dari internet, bukan ingatanmu) ===\n${blok}\n=== SELESAI HASIL PENCARIAN ===`
}

/**
 * Satu pintu masuk: deteksi maksud -> cari -> format.
 * @returns {Promise<{ dicari: boolean, jenis: string, jumlah: number, blok: string, hasil: Array }>}
 */
export async function siapkanKonteks(prompt, opsi = {}) {
  const maksud = perluCari(prompt)
  if (!maksud.cari) return { dicari: false, jenis: maksud.jenis, jumlah: 0, blok: '', hasil: [] }

  const jumlah = opsi.jumlah ?? 8
  let hasil = await cari(maksud.kueri, maksud.jenis, jumlah)

  // kueri hasil bersih kadang kelewat spesifik, coba kalimat aslinya
  if (!hasil.length && maksud.asli !== maksud.kueri) {
    hasil = await cari(maksud.asli, maksud.jenis, jumlah)
  }

  const blok = untukPrompt(hasil, { jumlah })
  return {
    dicari: true,
    jenis: maksud.jenis,
    jumlah: hasil.length,
    hasil,
    blok: blok.length > MAX_BLOK_KARAKTER ? `${blok.slice(0, MAX_BLOK_KARAKTER)}\n…` : blok,
  }
}

export default { perluCari, cari, untukPrompt, siapkanKonteks }