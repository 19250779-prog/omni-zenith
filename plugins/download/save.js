/**
 * ╔═════════════════════════════════════════════╗
 * ║                 OMNI ZENITH                  ║
 * ║       Beyond Knowledge, Beyond Limits.        ║
 * ╠═════════════════════════════════════════════╣
 * ║  Intelligent Automation Engine               ║
 * ║  WhatsApp AI • Plugins • Commands            ║
 * ╚═════════════════════════════════════════════╝
 *
 * @name       Omni Zenith
 * @version    2.0.0
 * @runtime    Node.js
 * @platform   WhatsApp
 * @modules    AI, Plugins, Commands & Automation
 * @license    See LICENSE file
 */

import {
  unduh,
  bersihkan,
  kirimMedia,
  reaksi,
  kotak,
  parseOpsi,
  deteksiPlatform,
} from '../../lib/media-grab.js'

const MAX_VIDEO = 100 * 1024 * 1024
const MAX_AUDIO = 60 * 1024 * 1024

function ukuranMB(byte) {
  const mb = (Number(byte) || 0) / 1024 / 1024
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
}

const handler = async (m, { conn, usedPrefix, command }) => {
  const argumen = m.args?.length
    ? m.args
    : String(m.quoted?.text || '').split(/\s+/).filter(Boolean)

  const { link, audio, maxHeight } = parseOpsi(argumen)

  if (!link) {
    return m.reply(kotak('SAVE DOWNLOADER', [
      `Kirim ${usedPrefix}${command} <link> [kualitas]`,
      '',
      'Kualitas : 1080 / 720 / 480 / 360 / best / audio',
      'Didukung : YouTube, TikTok, Instagram, Facebook, X',
      '',
      `Contoh: ${usedPrefix}${command} https://vt.tiktok.com/xxxxx 1080`,
      `Contoh: ${usedPrefix}${command} https://youtu.be/xxxxx audio`,
    ]))
  }

  if (!deteksiPlatform(link)) {
    return m.reply(kotak('SAVE DOWNLOADER', [
      'Link tidak dikenali.',
      'Yang didukung: YouTube, TikTok, Instagram, Facebook, X.',
    ]))
  }

  await reaksi(conn, m, '⏳')

  const status = await conn.sendMessage(m.chat, {
    text: kotak('SAVE DOWNLOADER', [
      'Lagi narik media...',
      `Kualitas: ${audio ? 'AUDIO (mp3)' : `maks ${maxHeight >= 99999 ? 'best' : `${maxHeight}p`}`}`,
    ]),
  }, { quoted: m.raw })

  let hasil = null
  try {
    hasil = await unduh(link, {
      audio,
      maxHeight,
      max: audio ? MAX_AUDIO : MAX_VIDEO,
      prefix: 'Omni Zenith-save',
    })

    const ringkas = kotak('SUCCESS', [
      `Platform : ${hasil.label}`,
      `Sumber   : ${hasil.sumber}`,
      `Media    : ${hasil.media.length} file (${ukuranMB(hasil.media.reduce((a, b) => a + (b.ukuran || 0), 0))})`,
      hasil.judul ? `Judul    : ${String(hasil.judul).slice(0, 60)}` : null,
    ].filter(Boolean))

    await kirimMedia(m, conn, hasil)
    await bersihkan(hasil)
    hasil = null

    await reaksi(conn, m, '✅')
    await conn.sendMessage(m.chat, { text: ringkas }, { quoted: status })
  } catch (error) {
    await reaksi(conn, m, '❌')
    return m.reply(kotak('SAVE GAGAL', [
      String(error?.message || 'Semua sumber gagal.').slice(0, 600),
      error?.penulis ? `Post: @${error.penulis}` : null,
    ].filter(Boolean)))
  } finally {
    if (hasil) await bersihkan(hasil)
  }
}

handler.command = /^(save|dl|unduh|saves|mediasave)$/i
handler.help = ['save <link> [kualitas]']
handler.tags = ['download']
handler.category = 'download'
handler.description = 'Download YouTube/TikTok/Instagram/Facebook/X sekali jalan, bisa pilih kualitas'

export default handler