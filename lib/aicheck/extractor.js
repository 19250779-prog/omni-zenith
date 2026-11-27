/**
 * Extract dokumen -> { text, meta }
 * pdf-parse & mammoth di-import lazy supaya plugin lain nggak ikut error
 * kalau salah satunya belum ter-install.
 */

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import { CONFIG } from './config.js'

/* ───────── PDF ───────── */

function parsePdfDate(value) {
  const m = String(value || '').match(/D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/)
  if (!m) return null
  const [, y, mo = '01', d = '01', h = '00', mi = '00', s = '00'] = m
  return `${y}-${mo}-${d} ${h}:${mi}:${s}`
}

async function readPdf(filePath) {
  // pakai path lib langsung: index.js pdf-parse v1 punya kode debug yang
  // error kalau di-import dari ESM
  const { default: pdfParse } = await import('pdf-parse/lib/pdf-parse.js')
  const result = await pdfParse(fs.readFileSync(filePath))
  const info = result.info || {}

  return {
    text: result.text || '',
    meta: {
      author: info.Author || null,
      creator: info.Creator || null,
      producer: info.Producer || null,
      created: parsePdfDate(info.CreationDate),
      modified: parsePdfDate(info.ModDate),
      pages: result.numpages || null,
    },
  }
}

/* ───────── DOCX (baca docProps langsung dari zip, tanpa dependency) ───────── */

function readZipEntry(buf, wanted) {
  try {
    let eocd = -1
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) {
        eocd = i
        break
      }
    }
    if (eocd === -1) return null

    const count = buf.readUInt16LE(eocd + 10)
    let pos = buf.readUInt32LE(eocd + 16)

    for (let n = 0; n < count; n++) {
      if (buf.readUInt32LE(pos) !== 0x02014b50) return null

      const method = buf.readUInt16LE(pos + 10)
      const compSize = buf.readUInt32LE(pos + 20)
      const nameLen = buf.readUInt16LE(pos + 28)
      const extraLen = buf.readUInt16LE(pos + 30)
      const commentLen = buf.readUInt16LE(pos + 32)
      const localOffset = buf.readUInt32LE(pos + 42)
      const name = buf.toString('utf8', pos + 46, pos + 46 + nameLen)

      if (name === wanted) {
        const localName = buf.readUInt16LE(localOffset + 26)
        const localExtra = buf.readUInt16LE(localOffset + 28)
        const start = localOffset + 30 + localName + localExtra
        const data = buf.subarray(start, start + compSize)
        return (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8')
      }

      pos += 46 + nameLen + extraLen + commentLen
    }
  } catch {}

  return null
}

function xmlTag(xml, tag) {
  const m = xml?.match(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`))
  if (!m || !m[1].trim()) return null
  return m[1]
    .trim()
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

const isoToLocal = (v) => (v ? v.replace('T', ' ').replace(/Z$/, ' UTC') : null)

async function readDocx(filePath) {
  const mammoth = (await import('mammoth')).default
  const result = await mammoth.extractRawText({ path: filePath })

  const buf = fs.readFileSync(filePath)
  const core = readZipEntry(buf, 'docProps/core.xml')
  const app = readZipEntry(buf, 'docProps/app.xml')

  return {
    text: result.value || '',
    meta: {
      author: xmlTag(core, 'dc:creator'),
      lastModifiedBy: xmlTag(core, 'cp:lastModifiedBy'),
      created: isoToLocal(xmlTag(core, 'dcterms:created')),
      modified: isoToLocal(xmlTag(core, 'dcterms:modified')),
      application: xmlTag(app, 'Application'),
    },
  }
}

/* ───────── public ───────── */

export async function extractText(filePath) {
  const ext = path.extname(filePath).toLowerCase()

  if (!CONFIG.supportedExtensions[ext]) {
    throw new Error('Format tidak didukung. Gunakan PDF, DOCX, TXT, atau MD.')
  }

  if (ext === '.pdf') return readPdf(filePath)
  if (ext === '.docx') return readDocx(filePath)

  return { text: fs.readFileSync(filePath, 'utf8'), meta: {} }
}

export function normalizeText(text) {
  return String(text || '').replace(/\r/g, '').slice(0, CONFIG.maxTextLength).trim()
}
