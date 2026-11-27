/**
 * SS Web — screenshot halaman web pakai headless Chromium (Puppeteer) lokal.
 * Nggak manggil API/portal screenshot pihak ketiga, render beneran di server sendiri.
 *
 * Wajib: npm install puppeteer-core @sparticuz/chromium
 */

import { withPage } from '../../lib/browser.js'

async function screenshot(target, { fullPage = true, width = 1280, height = 800, timeout = 25000 } = {}) {
  const url = target.match(/^https?:\/\//i) ? target : `https://${target}`
  return withPage(async (page) => {
    await page.setViewport({ width, height })
    console.log('[ssweb] setViewport OK')
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
    )
    console.log('[ssweb] setUserAgent OK')
    await page.goto(url, { waitUntil: 'networkidle2', timeout })
    console.log('[ssweb] goto OK')
    const buf = await page.screenshot({ fullPage, type: 'jpeg', quality: 85 })
    console.log('[ssweb] screenshot OK, size:', buf?.length)
    return buf
  })
}

const handler = async (m, { conn, rawConn }) => {
  const args = m.args || []
  const target = args.join(' ').trim()

  if (!target) {
    return m.reply(`╭─〔 SS WEB 〕
│
│ Screenshot halaman web (render lokal,
│ tanpa API/portal screenshot pihak ketiga)
│
│ Contoh:
│ .ssweb example.com
│ .ssweb https://example.com full
│   (tambahin "full" buat full-page)
│
╰────────────`)
  }

  const full = /\bfull\b/i.test(target)
  const cleanTarget = target.replace(/\bfull\b/gi, '').trim()

  await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.raw.key } })

  try {
    const buffer = await screenshot(cleanTarget, { fullPage: full })
    console.log('[ssweb] mau kirim, buffer size:', buffer?.length)
    // Pakai rawConn (bukan conn yang di-wrap reply-style) khusus buat kirim
    // media biner -- wrapper styling di conn nggak kompatibel sama Buffer.
    await rawConn.sendMessage(
      m.chat,
      { image: buffer, caption: `📸 ${cleanTarget}${full ? ' (full page)' : ''}` },
      { quoted: m.raw }
    )
    console.log('[ssweb] sendMessage OK')
    await conn.sendMessage(m.chat, { react: { text: '✅', key: m.raw.key } })
  } catch (error) {
    console.error('[ssweb] ERROR:', error)
    await conn.sendMessage(m.chat, { react: { text: '❌', key: m.raw.key } })
    const detail = (error?.stack || error?.message || 'Terjadi kesalahan.').slice(0, 800)
    await conn.sendMessage(
      m.chat,
      { text: `❌ Gagal screenshot.\n\n${detail}` },
      { quoted: m.raw }
    )
  }
}

handler.command = /^ss(?:web|s)?$/i

export default handler
