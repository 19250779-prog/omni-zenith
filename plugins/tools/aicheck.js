/**
 * Omni Zenith - Document Forensics
 *
 * Commands: .aicheck / .cekai
 * Kirim PDF/DOCX/TXT/MD dengan caption .aicheck,
 * atau reply dokumennya pakai .aicheck
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { downloadContentFromMessage } from '@whiskeysockets/baileys'

import { CONFIG } from '../../lib/aicheck/config.js'
import { extractText, normalizeText } from '../../lib/aicheck/extractor.js'
import { analyzeText } from '../../lib/aicheck/analyzer.js'
import { analyzeFile, detectHiddenUnicode } from '../../lib/aicheck/forensics.js'
import { analyzeWatermark } from '../../lib/aicheck/watermark.js'
import { createReport } from '../../lib/aicheck/report.js'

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

// dokumen bisa ada di pesan sendiri (caption) atau di pesan yang di-reply
function findDocument(m) {
  return (
    unwrapMessage(m.raw?.message)?.documentMessage ||
    unwrapMessage(m.quoted)?.documentMessage ||
    null
  )
}

function resolveName(doc) {
  const name = path.basename(String(doc.fileName || 'document'))
  if (CONFIG.supportedExtensions[path.extname(name).toLowerCase()]) return name

  const ext = CONFIG.mimeToExtension[doc.mimetype]
  if (!ext) throw new Error('Format harus PDF, DOCX, TXT, atau MD.')
  return `${name}${ext}`
}

// fileLength dari Baileys bisa berupa objek Long, bukan number biasa
function docSize(doc) {
  const v = doc.fileLength
  return Number(v?.toNumber?.() ?? v ?? 0)
}

async function saveDocument(doc) {
  const filename = resolveName(doc)

  if (docSize(doc) > CONFIG.maxFileSize) throw new Error('File terlalu besar (maks 15 MB).')

  const chunks = []
  let total = 0

  for await (const chunk of await downloadContentFromMessage(doc, 'document')) {
    total += chunk.length
    if (total > CONFIG.maxFileSize) throw new Error('File terlalu besar (maks 15 MB).')
    chunks.push(chunk)
  }

  if (!total) throw new Error('File kosong atau gagal di-download.')

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'Omni-Zenithcheck-'))
  const filePath = path.join(dir, filename)
  fs.writeFileSync(filePath, Buffer.concat(chunks))

  return {
    filePath,
    filename,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  }
}

const handler = async (m, { conn }) => {
  let file = null
  const send = (text) => conn.sendMessage(m.chat, { text }, { quoted: m.raw })

  try {
    const doc = findDocument(m)

    if (!doc) {
      await send(
        '🛡️ *Omni Zenith DOCUMENT FORENSICS*\n\n' +
          'Kirim PDF/DOCX/TXT/MD dengan caption *.aicheck*,\n' +
          'atau reply dokumennya pakai *.aicheck*'
      )
      return
    }

    file = await saveDocument(doc)
    await send('⏳ Menganalisis dokumen...')

    const { text: raw, meta } = await extractText(file.filePath)
    const text = normalizeText(raw)

    if (!text) {
      throw new Error('Teks nggak ketemu. Kalau PDF-nya hasil scan/gambar, teksnya nggak bisa dibaca.')
    }

    const report = createReport({
      filename: file.filename,
      text: analyzeText(text),
      forensics: {
        ...analyzeFile(file.filePath, meta),
        hiddenUnicode: detectHiddenUnicode(text),
      },
      watermark: await analyzeWatermark({ filePath: file.filePath }),
    })

    await send(report)
  } catch (err) {
    console.error('[AICHECK]', err)
    await send(`❌ *Gagal menganalisis file*\n\n${err?.message || 'Unknown error'}`)
  } finally {
    file?.cleanup()
  }
}

handler.command = /^(aicheck|cekai|cek-ai|aidetect)$/i
handler.help = ['aicheck', 'cekai']
handler.menuHelp = ['aicheck']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Cek dokumen: indikasi teks AI, hidden Unicode, metadata'

export default handler
