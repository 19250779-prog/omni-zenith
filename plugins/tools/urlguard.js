/**
 * Omni Zenith URL GUARD
 * Command: .urlcheck / .safelink / .urlguard
 * Teks URL langsung, atau reply pesan yang berisi link.
 */

import { CONFIG } from '../../lib/urlguard/config.js'
import { urlGuard } from '../../lib/urlguard/index.js'
import { extractUrl } from '../../lib/urlguard/parser.js'

const lastRun = new Map()
let running = 0

function quotedText(m) {
  const q = m.quoted
  return (
    q?.conversation ||
    q?.extendedTextMessage?.text ||
    q?.imageMessage?.caption ||
    q?.videoMessage?.caption ||
    q?.documentMessage?.caption ||
    ''
  )
}

const handler = async (m, { conn, usedPrefix }) => {
  const send = (text) => conn.sendMessage(m.chat, { text }, { quoted: m.raw })

  const input = m.text || m.args?.join(' ') || quotedText(m)

  if (!input) {
    await send(
      '🔐 *Omni Zenith URL GUARD*\n\n' +
        'Kirim URL yang mau diperiksa.\n\n' +
        'Contoh:\n' +
        `${usedPrefix || '.'}urlcheck https://example.com\n\n` +
        'Atau reply pesan yang ada link-nya.\n\n' +
        '⚠️ Jangan kirim URL yang berisi token rahasia, link reset password, atau data pribadi. ' +
        'URL dikirim ke layanan pihak ketiga (Google, VirusTotal, urlscan).'
    )
    return
  }

  if (!extractUrl(input)) {
    await send('❌ URL tidak ditemukan. Pastikan diawali http:// atau https://')
    return
  }

  const wait = CONFIG.cooldownMs - (Date.now() - (lastRun.get(m.sender) || 0))
  if (wait > 0) {
    await send(`⏳ Tunggu ${Math.ceil(wait / 1000)} detik lagi ya.`)
    return
  }

  if (running >= CONFIG.maxConcurrent) {
    await send('⏳ Lagi rame, coba lagi sebentar ya.')
    return
  }

  lastRun.set(m.sender, Date.now())
  running++

  try {
    await send('🔎 Lagi memeriksa URL... (bisa sampai ~40 detik)')
    await send(await urlGuard(input))
  } catch (error) {
    console.error('[Omni Zenith URL GUARD]', error)
    await send(`❌ Gagal memeriksa URL.\n\n${error.message}`)
  } finally {
    running--
  }
}

handler.command = /^(urlcheck|safelink|urlguard)$/i
handler.help = ['urlcheck', 'safelink', 'urlguard']
handler.menuHelp = ['urlcheck']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Periksa keamanan URL (analisis lokal + threat intelligence + AI)'

export default handler