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

import sharp from 'sharp'
import { downloadContentFromMessage } from '@whiskeysockets/baileys'

const MAX_INPUT_SIZE = 15 * 1024 * 1024
const MAX_UPSCALE_DIMENSION = 2400

function unwrapMessage(message) {
  let current = message
  for (let i = 0; i < 8; i++) {
    const next =
      current?.ephemeralMessage?.message ||
      current?.viewOnceMessage?.message ||
      current?.viewOnceMessageV2?.message ||
      current?.viewOnceMessageV2Extension?.message ||
      current?.documentWithCaptionMessage?.message
    if (!next || next === current) break
    current = next
  }
  return current || {}
}

function getImageMessage(message) {
  const content = unwrapMessage(message)
  return content?.imageMessage || null
}

async function react(conn, m, emoji) {
  try {
    await conn.sendMessage(m.chat, { react: { text: emoji, key: m.raw.key } })
  } catch {}
}

async function streamToBuffer(stream) {
  const chunks = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  const buffer = Buffer.concat(chunks)
  if (!buffer.length) throw new Error('Media gambar kosong.')
  return buffer
}

async function downloadImage(imageMessage) {
  const stream = await downloadContentFromMessage(imageMessage, 'image')
  return streamToBuffer(stream)
}

function getImageSource(m) {
  return getImageMessage(m.raw?.message) || getImageMessage(m.quoted)
}

/*
 * Catatan jujur: ini BUKAN AI super-resolution beneran (kayak Remini asli),
 * cuma upscale kualitas tinggi (Lanczos3) + sharpen + sedikit saturasi biar
 * hasilnya kliatan lebih "HD". Kalau mau hasil AI upscale yang lebih niat,
 * bisa disambungin ke API pihak ketiga (butuh API key) — bilang aja kalau mau.
 */
async function enhanceImage(buffer) {
  const img = sharp(buffer, { failOn: 'error' }).rotate()
  const metadata = await img.metadata()

  const currentWidth = metadata.width || 512
  const targetWidth = Math.min(currentWidth * 2, MAX_UPSCALE_DIMENSION)

  return img
    .resize({
      width: Math.round(targetWidth),
      kernel: sharp.kernel.lanczos3,
      withoutEnlargement: false,
    })
    .sharpen({ sigma: 1.3, m1: 1, m2: 2.2 })
    .modulate({ saturation: 1.06 })
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer()
}

const handler = async (m, { conn }) => {
  const imageMessage = getImageSource(m)

  if (!imageMessage) {
    await react(conn, m, '❌')
    return conn.sendMessage(m.chat, {
      text: '❌ Kirim gambar dengan caption .hd / .remini, atau reply pesan bergambar dengan .hd / .remini.'
    }, { quoted: m.raw })
  }

  if (Number(imageMessage.fileLength) > MAX_INPUT_SIZE) {
    await react(conn, m, '❌')
    return conn.sendMessage(m.chat, {
      text: `❌ Gambar terlalu besar (maks ${Math.floor(MAX_INPUT_SIZE / 1024 / 1024)}MB).`
    }, { quoted: m.raw })
  }

  await react(conn, m, '⏳')

  try {
    const input = await downloadImage(imageMessage)
    const output = await enhanceImage(input)

    await conn.sendMessage(m.chat, {
      image: output,
      caption: '✨ Udah dipertajam.',
    }, { quoted: m.raw })
    await react(conn, m, '✅')
  } catch (error) {
    await react(conn, m, '❌')
    await conn.sendMessage(m.chat, {
      text: `❌ Gagal proses gambar.\n\n${error?.message || 'Terjadi kesalahan.'}`
    }, { quoted: m.raw })
  }
}

handler.command = /^(hd|remini)$/i
handler.help = ['hd', 'remini']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Pertajam kualitas foto (upscale + sharpen)'

export default handler
