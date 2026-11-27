import crypto from 'crypto'
import os from 'os'
import path from 'path'
import fs from 'fs/promises'
import { spawn } from 'child_process'
import sharp from 'sharp'
import webpmux from 'node-webpmux'
import { downloadContentFromMessage } from '@whiskeysockets/baileys'
import { settings } from '../../config/settings.js'
import { getFfmpegBinPath } from '../../lib/ytdlp.js'

const { Image } = webpmux

const STICKER_SIZE = 512
const MAX_IMAGE_SIZE = 1024 * 1024
const MAX_VIDEO_SIZE = 500 * 1024
const MAX_VIDEO_SECONDS = 10
const MAX_VIDEO_INPUT = 25 * 1024 * 1024

const imageQualities = [85, 78, 70, 62, 55]
// [kualitas, fps], diturunin pelan-pelan sampai ukurannya muat
const videoQualities = [
  [60, 15],
  [50, 15],
  [40, 12],
  [30, 10],
  [20, 8]
]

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

// return { type: 'image' | 'video', message } atau null
function getMedia(message) {
  const content = unwrapMessage(message)

  if (content?.imageMessage) {
    return { type: 'image', message: content.imageMessage }
  }

  if (content?.videoMessage) {
    return { type: 'video', message: content.videoMessage }
  }

  return null
}

async function react(conn, m, emoji) {
  try {
    await conn.sendMessage(m.chat, {
      react: { text: emoji, key: m.raw.key }
    })
  } catch {}
}

async function streamToBuffer(stream, label) {
  const chunks = []

  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk))
  }

  const buffer = Buffer.concat(chunks)

  if (!buffer.length) {
    throw new Error(`Media ${label} kosong.`)
  }

  return buffer
}

async function downloadMedia({ type, message }) {
  const stream = await downloadContentFromMessage(message, type)
  return streamToBuffer(stream, type)
}

async function imageToWebp(input, quality) {
  return sharp(input, { failOn: 'error' })
    .rotate()
    .resize(STICKER_SIZE, STICKER_SIZE, {
      fit: 'contain',
      position: 'centre',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      withoutEnlargement: false
    })
    .webp({
      quality,
      effort: 6,
      smartSubsample: true
    })
    .toBuffer()
}

function buildStickerExif(packName, author) {
  const json = {
    'sticker-pack-id': crypto.randomBytes(16).toString('hex'),
    'sticker-pack-name': packName,
    'sticker-pack-publisher': author,
    emojis: ['✨']
  }

  const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8')

  const exifHeader = Buffer.from([
    0x49, 0x49, 0x2a, 0x00,
    0x08, 0x00, 0x00, 0x00,
    0x01, 0x00,
    0x41, 0x57,
    0x07, 0x00,
    0x00, 0x00,
    0x00, 0x00,
    0x16, 0x00,
    0x00, 0x00
  ])

  const exif = Buffer.concat([exifHeader, jsonBuffer])
  exif.writeUInt32LE(jsonBuffer.length, 14)

  return exif
}

async function addStickerMetadata(webp, packName, author) {
  const image = new Image()
  await image.load(webp)
  image.exif = buildStickerExif(packName, author)
  return await image.save(null)
}

async function createImageSticker(input, packName, author) {
  for (const quality of imageQualities) {
    const webp = await imageToWebp(input, quality)
    const sticker = await addStickerMetadata(webp, packName, author)

    if (
      sticker.length <= MAX_IMAGE_SIZE ||
      quality === imageQualities[imageQualities.length - 1]
    ) {
      return sticker
    }
  }

  throw new Error('Gagal membuat stiker.')
}

function runFfmpeg(args) {
  return getFfmpegBinPath().then((bin) => new Promise((resolve, reject) => {
    const proc = spawn(bin || 'ffmpeg', args, {
      stdio: ['ignore', 'ignore', 'ignore']
    })

    proc.on('error', (e) => {
      reject(
        e.code === 'ENOENT'
          ? new Error('ffmpeg belum terinstal di server bot.')
          : e
      )
    })

    proc.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error('ffmpeg gagal memproses video.'))
    })
  }))
}

async function createVideoSticker(input, packName, author) {
  if (input.length > MAX_VIDEO_INPUT) {
    throw new Error('Videonya kegedean, maksimal sekitar 25 MB.')
  }

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stk-'))
  const inp = path.join(dir, 'input.mp4')
  const out = path.join(dir, 'output.webp')

  try {
    await fs.writeFile(inp, input)

    for (const [quality, fps] of videoQualities) {
      await runFfmpeg([
        '-y',
        '-i', inp,
        '-t', String(MAX_VIDEO_SECONDS),
        '-vf',
        `fps=${fps},scale=${STICKER_SIZE}:${STICKER_SIZE}:flags=lanczos:force_original_aspect_ratio=decrease,` +
          `pad=${STICKER_SIZE}:${STICKER_SIZE}:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba`,
        '-c:v', 'libwebp',
        '-lossless', '0',
        '-q:v', String(quality),
        '-compression_level', '6',
        '-loop', '0',
        '-an',
        out
      ])

      const webp = await fs.readFile(out)
      const sticker = await addStickerMetadata(webp, packName, author)

      if (sticker.length <= MAX_VIDEO_SIZE) {
        return sticker
      }
    }

    throw new Error(
      'Stiker videonya masih kegedean. Coba video yang lebih pendek atau lebih simpel.'
    )
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

function getStickerSource(m) {
  return getMedia(m.raw?.message) || getMedia(m.quoted)
}

const handler = async (m, { conn, command }) => {
  const modeGif = /^(sg|stikergif|gifstiker)$/i.test(String(command || ''))
  const media = getStickerSource(m)

  if (!media || (modeGif ? media.type !== 'video' : media.type !== 'image')) {
    await react(conn, m, '❌')

    return conn.sendMessage(
      m.chat,
      {
        text: modeGif
          ? '❌ Kirim video/GIF dengan caption .sg / .stikergif atau reply medianya.'
          : '❌ Kirim gambar dengan caption .s / .stiker atau reply gambarnya.\nVideo/GIF? Pakai *.sg*.'
      },
      { quoted: m.raw }
    )
  }

  const packName =
    String(
      settings.sticker?.pack ||
      settings.botName ||
      'Omni Zenith'
    ).trim() || 'Omni Zenith'

  const author =
    String(
      settings.sticker?.author ||
      settings.ownerName ||
      'Awang Official'
    ).trim() || 'Awang Official'

  await react(conn, m, '⏳')

  try {
    const input = await downloadMedia(media)

    const isVideo = modeGif

    const sticker = isVideo
      ? await createVideoSticker(input, packName, author)
      : await createImageSticker(input, packName, author)

    const maxSize = isVideo ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE

    if (
      !Buffer.isBuffer(sticker) ||
      sticker.length < 100 ||
      sticker.length > maxSize
    ) {
      throw new Error(
        'Hasil stiker tidak valid atau melebihi batas ukuran.'
      )
    }

    if (isVideo) {
      const meta = await sharp(sticker, { animated: true }).metadata()
      console.log('[sticker] frames:', meta.pages, '| size:', Math.round(sticker.length / 1024), 'KB')

      if (!meta.pages || meta.pages < 2) {
        throw new Error('Hasil konversi cuma 1 frame, bukan animasi.')
      }
    } else {
      const metadata = await sharp(sticker, { failOn: 'error' }).metadata()

      if (
        metadata.format !== 'webp' ||
        metadata.width !== STICKER_SIZE ||
        metadata.height !== STICKER_SIZE
      ) {
        throw new Error(
          'Hasil stiker kosong atau dimensinya tidak valid.'
        )
      }
    }

    await conn.sendMessage(
      m.chat,
      isVideo ? { sticker, isAnimated: true } : { sticker },
      { quoted: m.raw }
    )

    await react(conn, m, '✅')
  } catch (error) {
    await react(conn, m, '❌')

    await conn.sendMessage(
      m.chat,
      {
        text:
          `❌ Gagal membuat stiker.\n\n${error?.message || 'Terjadi kesalahan saat memproses media.'}`
      },
      { quoted: m.raw }
    )
  }
}

handler.command = /^(s|stiker|sticker|sg|stikergif|gifstiker)$/i
handler.help = ['s (gambar)', 'sg (video/gif)', 'stiker']
handler.menuHelp = ['s', 'sg']
handler.tags = ['sticker']
handler.category = 'sticker'
handler.description = 'Stiker: .s gambar, .sg video/GIF animasi, .sa audio'

export default handler
