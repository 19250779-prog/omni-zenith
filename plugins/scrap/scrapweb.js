import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024
const MAX_CRAWL_BYTES = 20 * 1024 * 1024
const MAX_TEXT_CHARS = 300_000
const MAX_REDIRECTS = 3
const REQUEST_TIMEOUT = 20_000
const MAX_CRAWL_DURATION = 120_000
const MAX_CRAWL_PAGES = 50
const MAX_QUEUED_LINKS = 500
const DISPLAY_LIMIT = 3_500
const USER_AGENT = 'Mozilla/5.0 (compatible; OmniZenithScraper/1.0)'
const TRACKING_PARAM = /^(utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i
const NON_PAGE_EXTENSION = /\.(?:7z|avi|css|docx?|gif|ico|jpe?g|js|m4a|m4v|mov|mp[34]|pdf|png|pptx?|rar|svg|tar|tgz|webm|webp|woff2?|xlsx?|zip)$/i

function inRange(ip, network, prefix) {
  const parts = ip.split('.').map(Number)
  const base = network.split('.').map(Number)
  const value = parts.reduce((result, part) => (result << 8) | part, 0) >>> 0
  const start = base.reduce((result, part) => (result << 8) | part, 0) >>> 0
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0
  return (value & mask) === (start & mask)
}

export function isPublicAddress(address) {
  const family = net.isIP(address)
  if (family === 4) {
    const blocked = [
      ['0.0.0.0', 8],
      ['10.0.0.0', 8],
      ['100.64.0.0', 10],
      ['127.0.0.0', 8],
      ['169.254.0.0', 16],
      ['172.16.0.0', 12],
      ['192.0.0.0', 24],
      ['192.0.2.0', 24],
      ['192.88.99.0', 24],
      ['192.168.0.0', 16],
      ['198.18.0.0', 15],
      ['198.51.100.0', 24],
      ['203.0.113.0', 24],
      ['224.0.0.0', 4],
      ['240.0.0.0', 4],
    ]
    return !blocked.some(([network, prefix]) => inRange(address, network, prefix))
  }

  if (family !== 6) return false

  const normalized = address.toLowerCase()
  if (normalized.startsWith('::ffff:')) return false
  const firstSegment = Number.parseInt(normalized.split(':')[0] || '0', 16)
  const secondSegment = Number.parseInt(normalized.split(':')[1] || '0', 16)
  return (
    (firstSegment & 0xe000) === 0x2000 &&
    !(firstSegment === 0x2001 && secondSegment <= 0x01ff) &&
    firstSegment !== 0x2002
  )
}

export function parseTarget(input) {
  let url
  try {
    url = new URL(input)
  } catch {
    throw new Error('URL tidak valid. Gunakan format https://contoh.com.')
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Hanya URL HTTP/HTTPS yang didukung.')
  }
  if (url.username || url.password) {
    throw new Error('URL yang memuat username/password tidak diizinkan.')
  }
  const expectedPort = url.protocol === 'https:' ? '443' : '80'
  if (url.port && url.port !== expectedPort) {
    throw new Error(`Port tidak standar untuk protokol ${url.protocol.slice(0, -1)}.`)
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (!hostname || net.isIP(hostname)) {
    throw new Error('Gunakan nama domain publik, bukan alamat IP.')
  }
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Alamat lokal atau jaringan internal tidak diizinkan.')
  }

  return url
}

export function normalizeCrawlUrl(input, baseUrl, rootHostname) {
  try {
    const url = new URL(input, baseUrl)
    if (!['http:', 'https:'].includes(url.protocol) || url.hostname !== rootHostname) return null
    if (url.username || url.password || (url.port && url.port !== (url.protocol === 'https:' ? '443' : '80'))) return null
    if (url.href.length > 2048 || NON_PAGE_EXTENSION.test(url.pathname)) return null
    url.hash = ''
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAM.test(key)) url.searchParams.delete(key)
    }
    return url.href
  } catch {
    return null
  }
}

export function parseScrapeOptions(options) {
  return String(options || '')
    .replace(/\bsemua\b/gi, '')
    .trim()
}

async function resolvePublicAddress(hostname) {
  const addresses = await dns.lookup(hostname, { all: true, verbatim: true })
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error('Domain tidak mengarah hanya ke alamat IP publik.')
  }
  return addresses[0]
}

function fetchOnce(url, address, timeout = REQUEST_TIMEOUT) {
  const transport = url.protocol === 'https:' ? https : http

  return new Promise((resolve, reject) => {
    const request = transport.request(
      url,
      {
        method: 'GET',
        headers: {
          'user-agent': USER_AGENT,
          accept: 'text/html,application/xhtml+xml,text/plain,application/json,application/xml;q=0.9',
          'accept-encoding': 'identity',
        },
        lookup: (_hostname, options, callback) => {
          if (typeof options === 'function') {
            callback = options
            options = {}
          }
          if (options?.all) {
            callback(null, [address])
          } else {
            callback(null, address.address, address.family)
          }
        },
      },
      (response) => {
        const status = response.statusCode || 0
        const location = response.headers.location
        if ([301, 302, 303, 307, 308].includes(status)) {
          response.resume()
          resolve({ status, location })
          return
        }

        const declaredLength = Number(response.headers['content-length'] || 0)
        if (declaredLength > MAX_RESPONSE_BYTES) {
          response.destroy()
          reject(new Error('Ukuran halaman melewati batas 5 MB.'))
          return
        }

        const chunks = []
        let total = 0
        response.on('data', (chunk) => {
          total += chunk.length
          if (total > MAX_RESPONSE_BYTES) {
            response.destroy(new Error('Ukuran halaman melewati batas 5 MB.'))
            return
          }
          chunks.push(chunk)
        })
        response.on('end', () => {
          resolve({
            status,
            contentType: String(response.headers['content-type'] || ''),
            buffer: Buffer.concat(chunks, total),
          })
        })
        response.on('error', reject)
      }
    )

    request.setTimeout(timeout, () =>
      request.destroy(new Error('Request halaman web melewati batas waktu.'))
    )
    request.on('error', reject)
    request.end()
  })
}

async function fetchPage(
  input,
  redirects = 0,
  deadline = Date.now() + MAX_CRAWL_DURATION,
  allowedHostname = null
) {
  if (Date.now() >= deadline) throw new Error('Batas waktu crawl halaman web tercapai.')
  const url = parseTarget(input)
  if (allowedHostname && url.hostname !== allowedHostname) {
    throw new Error('Pengalihan ke luar host awal tidak diizinkan.')
  }
  const address = await resolvePublicAddress(url.hostname)
  const timeout = Math.min(REQUEST_TIMEOUT, deadline - Date.now())
  const response = await fetchOnce(url, address, timeout)

  if (response.location) {
    if (redirects >= MAX_REDIRECTS) {
      throw new Error('Terlalu banyak pengalihan URL.')
    }
    return fetchPage(new URL(response.location, url).href, redirects + 1, deadline, allowedHostname)
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`Situs membalas HTTP ${response.status}.`)
  }

  return { ...response, url: url.href }
}

export async function extractPageContent(buffer, contentType, pageUrl = '') {
  const source = buffer.toString('utf8')
  const titleFromMarkup = async (html) => {
    const cheerio = await import('cheerio')
    const $ = cheerio.load(html)
    const title = $('h1').first().text().trim() || $('title').first().text().trim()
    $('script,style,noscript,template,svg,iframe,nav,header,footer,aside,form').remove()
    const links = []
    if (pageUrl) {
      $('a[href]').each((_, element) => {
        const href = $(element).attr('href')
        if (href) links.push(href)
      })
    }

    const blocks = []
    $('body').find('h1,h2,h3,h4,h5,h6,p,li,dt,dd,blockquote,pre,td,th').each((_, element) => {
      const text = $(element).text().replace(/\s+/g, ' ').trim()
      if (text && blocks[blocks.length - 1] !== text) blocks.push(text)
    })
    const text = blocks.length > 0
      ? blocks.join('\n')
      : $('body').text().replace(/\s+/g, ' ').trim()
    return { title: title || '-', text, links }
  }

  if (/html|xhtml/i.test(contentType) || /^\s*<!doctype html|^\s*<html/i.test(source)) {
    return titleFromMarkup(source)
  }
  if (!/text\/plain|application\/json|application\/xml/i.test(contentType)) {
    throw new Error('Jenis halaman tidak didukung; yang bisa dibaca adalah HTML, teks, atau JSON.')
  }
  return { title: '-', text: source.replace(/\s+/g, ' ').trim(), links: [] }
}

async function crawlWebsite(input) {
  const initialUrl = parseTarget(input)
  const deadline = Date.now() + MAX_CRAWL_DURATION
  const queue = [initialUrl.href]
  const visited = new Set()
  const pages = []
  const failures = []
  let rootHostname = null
  let totalBytes = 0
  let stoppedByTime = false
  let stoppedBySize = false

  while (queue.length && pages.length < MAX_CRAWL_PAGES) {
    if (Date.now() >= deadline) {
      stoppedByTime = true
      break
    }

    const target = queue.shift()
    const canonical = normalizeCrawlUrl(target, target, rootHostname || initialUrl.hostname)
    if (!canonical || visited.has(canonical)) continue
    visited.add(canonical)

    let response
    try {
      response = await fetchPage(target, 0, deadline, rootHostname)
    } catch (error) {
      if (!pages.length) throw error
      failures.push({ url: target, message: error.message })
      continue
    }

    const pageHostname = new URL(response.url).hostname
    if (!rootHostname) rootHostname = pageHostname
    if (pageHostname !== rootHostname) {
      failures.push({ url: target, message: 'Halaman dialihkan ke host lain.' })
      continue
    }
    if (totalBytes + response.buffer.length > MAX_CRAWL_BYTES) {
      stoppedBySize = true
      break
    }
    totalBytes += response.buffer.length

    let page
    try {
      page = await extractPageContent(response.buffer, response.contentType, response.url)
    } catch (error) {
      if (!pages.length) throw error
      failures.push({ url: response.url, message: error.message })
      continue
    }
    if (!page.text) {
      failures.push({ url: response.url, message: 'Tidak ada teks yang bisa diekstrak.' })
      continue
    }

    pages.push({ url: response.url, title: page.title, text: page.text })
    for (const link of page.links) {
      if (queue.length >= MAX_QUEUED_LINKS) break
      const next = normalizeCrawlUrl(link, response.url, rootHostname)
      if (next && !visited.has(next) && !queue.includes(next)) queue.push(next)
    }
  }

  return {
    pages,
    failures,
    totalBytes,
    stoppedByTime,
    stoppedBySize,
    stoppedByPageLimit: pages.length >= MAX_CRAWL_PAGES && queue.length > 0,
  }
}

export function filterByKeyword(text, keyword) {
  if (!keyword) return text
  return text
    .split(/\r?\n/)
    .filter((line) => line.toLocaleLowerCase('id-ID').includes(keyword.toLocaleLowerCase('id-ID')))
    .join('\n')
}

function sanitizeFilename(hostname) {
  return hostname.replace(/[^a-z0-9.-]/gi, '_').slice(0, 80) || 'halaman'
}

const handler = async (m, { conn, rawConn, text, usedPrefix, command }) => {
  const input = String(text || '').trim()
  const match = input.match(/https?:\/\/[^\s]+/i)
  if (!match) {
    return m.reply(
      `🌐 *Scrap isi halaman web*\n\n` +
        `• *${usedPrefix}${command} https://contoh.com sppg* — cari bagian yang memuat kata "sppg"\n` +
        `• *${usedPrefix}${command} https://contoh.com semua* — ambil teks dari tautan satu host\n` +
        `• Maksimal ${MAX_CRAWL_PAGES} halaman, batas data 20 MB dan waktu 2 menit.\n\n` +
        `Hanya halaman publik yang bisa diakses tanpa login.`
    )
  }

  const rawUrl = match[0].replace(/[),.;!?]+$/, '')
  const options = input.slice(match.index + match[0].length).trim()
  const keyword = parseScrapeOptions(options)

  await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.raw.key } })

  try {
    const crawl = await crawlWebsite(rawUrl)
    if (!crawl.pages.length) throw new Error('Tidak ada halaman yang teksnya bisa dibaca.')

    const selectedPages = crawl.pages
      .map((page) => ({ ...page, text: filterByKeyword(page.text, keyword) }))
      .filter((page) => page.text)
    if (!selectedPages.length) {
      await conn.sendMessage(m.chat, { react: { text: '❌', key: m.raw.key } })
      return m.reply(`Tidak ada teks yang cocok dengan kata kunci "*${keyword}*" di halaman itu.`)
    }

    const selected = selectedPages
      .map((page) => `## ${page.title}\n${page.url}\n${page.text}`)
      .join('\n\n')
    const failureDetails = crawl.failures
      .slice(0, 5)
      .map(({ url, message }) => `- ${url}: ${message}`)
    const fullText = [
      selected,
      ...(failureDetails.length ? ['', '## Halaman yang gagal dibaca', ...failureDetails] : []),
    ].join('\n')
    const truncated = fullText.length > MAX_TEXT_CHARS
    const resultText = fullText.slice(0, MAX_TEXT_CHARS)
    const stopReasons = [
      crawl.stoppedByPageLimit ? `maksimal ${MAX_CRAWL_PAGES} halaman` : '',
      crawl.stoppedBySize ? 'batas data 20 MB' : '',
      crawl.stoppedByTime ? 'batas waktu 2 menit' : '',
    ].filter(Boolean)
    const heading =
      `🌐 *Hasil scrap situs*\nHost: ${new URL(crawl.pages[0].url).hostname}\n` +
      `Halaman terbaca: ${crawl.pages.length} · cocok: ${selectedPages.length}\n` +
      (keyword ? `Filter: ${keyword}\n` : '') +
      (crawl.failures.length ? `Halaman dilewati/gagal: ${crawl.failures.length}\n` : '') +
      (stopReasons.length ? `Berhenti karena: ${stopReasons.join(', ')}\n` : '') +
      `Teks terbaca: ${fullText.length.toLocaleString('id-ID')} karakter` +
      (truncated ? ` (file dibatasi ${MAX_TEXT_CHARS.toLocaleString('id-ID')} karakter)` : '') +
      '\n\n'

    if (resultText.length <= DISPLAY_LIMIT) {
      await conn.sendMessage(
        m.chat,
        { text: `${heading}${resultText}` },
        { quoted: m.raw }
      )
    } else {
      const sender = rawConn || conn
      await sender.sendMessage(
        m.chat,
        {
          document: Buffer.from(resultText, 'utf8'),
          mimetype: 'text/plain',
          fileName: `scrap_${sanitizeFilename(new URL(response.url).hostname)}.txt`,
          caption: `${heading}Hasil lengkap dikirim sebagai file teks.`,
        },
        { quoted: m.raw }
      )
    }

    await conn.sendMessage(m.chat, { react: { text: '✅', key: m.raw.key } })
  } catch (error) {
    console.error('[SCRWEB] gagal mengambil halaman:', error)
    await conn.sendMessage(m.chat, { react: { text: '❌', key: m.raw.key } })
    await m.reply(`❌ Gagal mengambil halaman: ${error.message}`)
  }
}

handler.command = /^(scrweb|scrape)$/i
handler.help = ['scrweb <url> [kata kunci|semua]']
handler.menuHelp = handler.help
handler.category = 'scrap'
handler.description = 'Ekstrak teks halaman web publik atau cari berdasarkan kata kunci'

export default handler