/**
 * lib/converter.js — konversi dokumen tanpa apt install apa pun.
 * Semua pure-JS (mammoth, pdf-lib, pdf-parse, docx) + Chromium yang udah
 * disiapin lib/browser.js. Nggak butuh LibreOffice/poppler, cocok buat
 * container/hosting yang nggak punya akses root/apt.
 *
 * Wajib: npm install mammoth pdf-lib pdf-parse docx
 */

import { downloadMediaMessage } from '@whiskeysockets/baileys'
import { withPage } from './browser.js'
import mammoth from 'mammoth'
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createCanvas } from '@napi-rs/canvas'
import pdfParse from 'pdf-parse'
import { Document, Packer, Paragraph, TextRun } from 'docx'
import path from 'path'

const MAX_FILE_SIZE = 20 * 1024 * 1024 // 20 MB
const DOCX_EXT = new Set(['.docx'])
const PDF_EXT = new Set(['.pdf'])

// ============ docx -> html -> pdf (mammoth + puppeteer) ============

async function docxToHtml(buffer) {
  const { value: bodyHtml } = await mammoth.convertToHtml({ buffer })
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 1.6; padding: 24px; color: #111; }
    img { max-width: 100%; }
    table { border-collapse: collapse; }
    td, th { border: 1px solid #999; padding: 4px 8px; }
  </style></head><body>${bodyHtml}</body></html>`
}

async function htmlToPdfBuffer(html) {
  return withPage(async (page) => {
    await page.setContent(html, { waitUntil: 'networkidle0' })
    return page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '15mm', bottom: '15mm', left: '15mm', right: '15mm' },
    })
  })
}

// ============ pdf -> jpg per halaman (pdfjs-dist render langsung ke canvas) ============
// Nggak lewat Chromium/page.goto lagi -- Chrome headless suka nganggep buka PDF
// lewat file:// itu "download" bukan "tampilkan", jadi navigasinya ke-abort
// (net::ERR_ABORTED). Render pakai pdfjs-dist + @napi-rs/canvas jauh lebih pasti,
// dan @napi-rs/canvas udah ada di dependency project (binary prebuilt, no apt).

async function pdfBufferToJpgs(pdfBuffer, dpi = 150) {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBuffer) })
  const doc = await loadingTask.promise
  const scale = dpi / 72
  const images = []

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const viewport = page.getViewport({ scale })
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
    const ctx = canvas.getContext('2d')
    await page.render({ canvasContext: ctx, viewport }).promise
    images.push(canvas.toBuffer('image/jpeg', 0.85))
  }

  await doc.destroy()
  return images
}

// ============ pdf -> docx (extract teks + susun ulang jadi docx) ============

async function pdfBufferToDocxBuffer(pdfBuffer) {
  const { text } = await pdfParse(pdfBuffer)
  const blocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean)

  const paragraphs = blocks.length
    ? blocks.map((block) => new Paragraph({
        children: block.split('\n').flatMap((line, i, arr) => {
          const run = new TextRun(line)
          return i < arr.length - 1 ? [run, new TextRun({ text: '', break: 1 })] : [run]
        }),
        spacing: { after: 200 },
      }))
    : [new Paragraph('(Teks tidak dapat diekstrak dari PDF ini)')]

  const doc = new Document({ sections: [{ children: paragraphs }] })
  return Packer.toBuffer(doc)
}

// ============ Helper: dokumen dari pesan yang direply ============

function getDocumentInfo(messageLike) {
  if (!messageLike) return null
  const container = messageLike?.message || messageLike
  const doc = container?.documentMessage || container?.documentWithCaptionMessage?.message?.documentMessage
  if (!doc) return null
  return {
    fileName: doc.fileName || 'file',
    mimeType: doc.mimetype || 'application/octet-stream',
    fileSize: Number(doc.fileLength || 0),
  }
}

function buildFallbackQuotedMessage(raw, quotedContent, chat) {
  const contextInfo = raw?.message?.extendedTextMessage?.contextInfo || null
  if (!quotedContent || !contextInfo?.stanzaId) return null
  return {
    key: {
      remoteJid: chat,
      fromMe: false,
      id: contextInfo.stanzaId,
      participant: contextInfo.participant || undefined,
    },
    message: quotedContent,
    pushName: raw?.pushName,
    messageTimestamp: raw?.messageTimestamp,
  }
}

async function downloadSource(quotedMessage) {
  if (!quotedMessage?.message) throw new Error('Pesan dokumen yang direply nggak lengkap.')
  let buffer
  try {
    buffer = await downloadMediaMessage(
      quotedMessage, 'buffer', {},
      { logger: { info: () => {}, debug: () => {}, error: () => {}, warn: () => {}, trace: () => {} } }
    )
  } catch (err) {
    throw new Error(err?.message || String(err))
  }
  if (!buffer?.length) throw new Error('File kosong atau media nggak bisa dibaca.')
  if (buffer.length > MAX_FILE_SIZE) throw new Error(`File melewati batas ${Math.floor(MAX_FILE_SIZE / 1024 / 1024)} MB.`)
  return buffer
}

function resolveSource(m) {
  const raw = m.raw
  const chat = m.chat
  const quotedContent = m.quoted || null
  let quotedMessage = m.quotedMessage || buildFallbackQuotedMessage(raw, quotedContent, chat)
  const docInfo = getDocumentInfo(quotedContent || quotedMessage)
  return { quotedMessage, docInfo }
}

// ============ Handler generik ============

export async function runConvert(m, conn, rawConn, mode) {
  const chat = m.chat
  const raw = m.raw
  const { quotedMessage, docInfo } = resolveSource(m)

  if (!docInfo || !quotedMessage) {
    const guide = {
      topdf: 'Reply dokumen *.docx* + *.topdf*',
      todocx: 'Reply dokumen *.pdf* + *.todocx*\n│ (hasil berupa teks yang diekstrak,\n│ format asli/gambar tidak ikut)',
      tojpg: 'Reply dokumen *.docx* atau *.pdf* + *.tojpg*',
    }[mode]
    return conn.sendMessage(chat, {
      text: `╭─〔 CONVERT 〕\n│\n│ ${guide}\n│\n│ 💾 Maks input: ${Math.floor(MAX_FILE_SIZE / 1024 / 1024)} MB\n╰────────────`,
    }, { quoted: raw })
  }

  const ext = path.extname(docInfo.fileName || '').toLowerCase()
  if (docInfo.fileSize > MAX_FILE_SIZE) {
    return conn.sendMessage(chat, { text: `❌ File terlalu besar (maks ${Math.floor(MAX_FILE_SIZE / 1024 / 1024)} MB).` }, { quoted: raw })
  }

  await conn.sendMessage(chat, { react: { text: '⏳', key: raw.key } })

  try {
    const buffer = await downloadSource(quotedMessage)
    const baseName = path.basename(docInfo.fileName || 'file', ext) || 'file'

    if (mode === 'topdf') {
      if (!DOCX_EXT.has(ext)) throw new Error('Format nggak didukung. Reply file .docx (Word 2007 ke atas).')
      const html = await docxToHtml(buffer)
      console.log('[topdf] docxToHtml OK, length:', html?.length)
      const pdfBuf = await htmlToPdfBuffer(html)
      console.log('[topdf] htmlToPdfBuffer OK, size:', pdfBuf?.length)
      await rawConn.sendMessage(chat, {
        document: pdfBuf, fileName: `${baseName}.pdf`, mimetype: 'application/pdf', caption: '✅ Word → PDF',
      }, { quoted: raw })
      console.log('[topdf] sendMessage OK')
    }

    else if (mode === 'todocx') {
      if (!PDF_EXT.has(ext)) throw new Error('Format nggak didukung. Reply file .pdf.')
      const docxBuf = await pdfBufferToDocxBuffer(buffer)
      await rawConn.sendMessage(chat, {
        document: docxBuf, fileName: `${baseName}.docx`,
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        caption: '✅ PDF → Word\n(teks diekstrak & disusun ulang, layout/gambar asli tidak ikut kebawa)',
      }, { quoted: raw })
    }

    else if (mode === 'tojpg') {
      let pdfBuf
      if (DOCX_EXT.has(ext)) {
        const html = await docxToHtml(buffer)
        pdfBuf = await htmlToPdfBuffer(html)
      } else if (PDF_EXT.has(ext)) {
        pdfBuf = buffer
      } else {
        throw new Error('Format nggak didukung. Reply file .docx atau .pdf.')
      }
      const images = await pdfBufferToJpgs(pdfBuf)
      if (!images.length) throw new Error('Gagal menghasilkan gambar dari dokumen.')
      for (let i = 0; i < images.length; i++) {
        await rawConn.sendMessage(chat, {
          image: images[i], caption: images.length > 1 ? `📄 Halaman ${i + 1}/${images.length}` : '✅ Dokumen → JPG',
        }, { quoted: raw })
      }
    }

    await conn.sendMessage(chat, { react: { text: '✅', key: raw.key } })
  } catch (error) {
    console.error(`[convert:${mode}] ERROR:`, error)
    await conn.sendMessage(chat, { react: { text: '❌', key: raw.key } })
    const detail = (error?.stack || error?.message || 'Terjadi kesalahan.').slice(0, 800)
    await conn.sendMessage(chat, { text: `❌ Konversi gagal.\n\n${detail}` }, { quoted: raw })
  }
}

export { MAX_FILE_SIZE }
