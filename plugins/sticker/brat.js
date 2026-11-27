import crypto from 'crypto'
import sharp from 'sharp'
import webpmux from 'node-webpmux'
import { settings } from '../../config/settings.js'

const { Image } = webpmux

const MAX_STICKER_SIZE = 1024 * 1024
const STICKER_SIZE = 512
const qualities = [85, 78, 70, 62, 55]

function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function wrapText(text, maxChars = 16) {
  const words = String(text)
    .trim()
    .split(/\s+/)

  const lines = []
  let current = ''

  for (const word of words) {
    const test = current
      ? `${current} ${word}`
      : word

    if (
      test.length > maxChars &&
      current
    ) {
      lines.push(current)
      current = word
    } else {
      current = test
    }
  }

  if (current) {
    lines.push(current)
  }

  return lines.slice(0, 8)
}

function buildSvg(text) {
  const lines = wrapText(text)

  const fontSize =
    lines.length >= 7 ? 38 :
    lines.length >= 5 ? 44 :
    lines.length >= 4 ? 50 :
    lines.length >= 3 ? 58 :
    lines.length >= 2 ? 68 :
    82

  const lineHeight =
    fontSize + 8

  const startY =
    256 -
    ((lines.length - 1) *
      lineHeight) / 2

  const textElements =
    lines
      .map(
        (line, index) => `
          <text
            x="256"
            y="${startY + index * lineHeight}"
            text-anchor="middle"
            dominant-baseline="middle"
            font-family="Arial, Helvetica, sans-serif"
            font-size="${fontSize}px"
            font-weight="900"
            fill="#111111"
          >${escapeXml(line)}</text>
        `
      )
      .join('')

  return `
    <svg
      width="512"
      height="512"
      viewBox="0 0 512 512"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect
        width="512"
        height="512"
        rx="36"
        fill="#ffffff"
      />

      ${textElements}
    </svg>
  `
}

async function createWebp(
  text,
  quality
) {
  const svg =
    buildSvg(text)

  return sharp(
    Buffer.from(svg)
  )
    .png()
    .then(buffer =>
      sharp(buffer)
        .resize(
          STICKER_SIZE,
          STICKER_SIZE
        )
        .webp({
          quality,
          effort: 6
        })
        .toBuffer()
    )
}

function buildStickerExif(
  packName,
  author
) {
  const json = {
    'sticker-pack-id':
      crypto
        .randomBytes(16)
        .toString('hex'),

    'sticker-pack-name':
      packName,

    'sticker-pack-publisher':
      author,

    emojis: ['🗿']
  }

  const jsonBuffer =
    Buffer.from(
      JSON.stringify(json),
      'utf8'
    )

  const exifHeader =
    Buffer.from([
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

  const exif =
    Buffer.concat([
      exifHeader,
      jsonBuffer
    ])

  exif.writeUInt32LE(
    jsonBuffer.length,
    14
  )

  return exif
}

async function addStickerMetadata(
  webp,
  packName,
  author
) {
  const image = new Image()

  await image.load(webp)

  image.exif =
    buildStickerExif(
      packName,
      author
    )

  return await image.save(null)
}

async function createSticker(
  text,
  packName,
  author
) {
  for (const quality of qualities) {
    const webp =
      await createWebp(
        text,
        quality
      )

    const sticker =
      await addStickerMetadata(
        webp,
        packName,
        author
      )

    if (
      sticker.length <=
        MAX_STICKER_SIZE ||
      quality ===
        qualities[qualities.length - 1]
    ) {
      return sticker
    }
  }

  throw new Error(
    'Gagal membuat stiker brat.'
  )
}

const handler = async (
  m,
  { conn, args }
) => {
  const text =
    Array.isArray(args)
      ? args.join(' ').trim()
      : ''

  if (!text) {
    return conn.sendMessage(
      m.chat,
      {
        text:
          '❌ Masukkan teks.\n\nContoh: .brat hai lu'
      },
      {
        quoted: m.raw
      }
    )
  }

  if (text.length > 120) {
    return conn.sendMessage(
      m.chat,
      {
        text:
          '❌ Teks terlalu panjang. Maksimal 120 karakter.'
      },
      {
        quoted: m.raw
      }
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

  try {
    const sticker =
      await createSticker(
        text,
        packName,
        author
      )

    if (
      !Buffer.isBuffer(sticker) ||
      sticker.length < 100 ||
      sticker.length > MAX_STICKER_SIZE
    ) {
      throw new Error(
        'Hasil stiker tidak valid.'
      )
    }

    await conn.sendMessage(
      m.chat,
      {
        sticker
      },
      {
        quoted: m.raw
      }
    )
  } catch (error) {
    await conn.sendMessage(
      m.chat,
      {
        text:
          `❌ Gagal membuat brat.\n\n${error?.message || 'Terjadi kesalahan.'}`
      },
      {
        quoted: m.raw
      }
    )
  }
}

handler.command = /^brat$/i
handler.help = ['brat <teks>']
handler.tags = ['sticker']
handler.category = 'sticker'
handler.description =
  'Membuat stiker teks brat'

export default handler