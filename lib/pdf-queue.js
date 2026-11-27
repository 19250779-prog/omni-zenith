/**
 * lib/pdf-queue.js — antrian PDF per chat buat .pdfmerge.
 * Bot nyimpen PDF (dokumen) yang dikirim member ke disk temp,
 * maksimal 8 file per chat, kedaluwarsa 30 menit.
 */

import { downloadContentFromMessage } from '@whiskeysockets/baileys'
import fs from 'fs-extra'
import path from 'path'
import os from 'node:os'
import crypto from 'node:crypto'
import { normalizeNumber } from './cek-akses.js'

const TMP_DIR = path.join(os.tmpdir(), 'Omni Zenith-pdf')
const MAKS_FILE = 8
const UMUR = 30 * 60 * 1000

/** @type {Map<string, Array<{senderJid: string, nomor: string, path: string, nama: string, waktu: number}>>} */
const antrian = new Map()

function unwrap(message) {
  let current = message || {}
  for (let i = 0; i < 8; i++) {
    const next =
      current?.ephemeralMessage?.message ||
      current?.viewOnceMessage?.message ||
      current?.viewOnceMessageV2?.message ||
      current?.documentWithCaptionMessage?.message
    if (!next || next === current) break
    current = next
  }
  return current || {}
}

function bersihExpired() {
  const sekarang = Date.now()
  for (const [chatId, files] of antrian) {
    const hidup = files.filter((f) => sekarang - f.waktu < UMUR)
    for (const f of files) {
      if (!hidup.includes(f)) fs.remove(f.path).catch(() => { })
    }
    if (hidup.length) antrian.set(chatId, hidup)
    else antrian.delete(chatId)
  }
}

export function ambilAntrianPdf(chatId) {
  bersihExpired()
  return antrian.get(chatId) || []
}

export function kosongkanPdf(chatId) {
  const files = antrian.get(chatId) || []
  for (const f of files) fs.remove(f.path).catch(() => { })
  antrian.delete(chatId)
}

export function attachPdfQueueHandler(conn) {
  if (!conn?.ev?.on) return conn

  conn.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return

    for (const raw of messages) {
      try {
        const chatId = raw.key?.remoteJid
        if (!chatId || chatId === 'status@broadcast' || raw.key?.fromMe || !raw.message) continue

        const content = unwrap(raw.message)
        const doc = content?.documentMessage
        if (!doc || doc.mimetype !== 'application/pdf') continue

        const sender = raw.key.participant || raw.key.remoteJid
        const stream = await downloadContentFromMessage(doc, 'document', { client: conn })
        const chunks = []
        for await (const chunk of stream) chunks.push(chunk)
        const buffer = Buffer.concat(chunks)
        if (!buffer.length) continue

        await fs.ensureDir(TMP_DIR)
        const nama = doc.fileName || `dokumen-${Date.now()}.pdf`
        const penuh = path.join(TMP_DIR, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.pdf`)
        await fs.writeFile(penuh, buffer)

        bersihExpired()
        const list = antrian.get(chatId) || []
        list.push({ senderJid: sender, nomor: normalizeNumber(sender), path: penuh, nama, waktu: Date.now() })
        while (list.length > MAKS_FILE) {
          const buang = list.shift()
          fs.remove(buang.path).catch(() => { })
        }
        antrian.set(chatId, list)
      } catch (err) {
        console.log(`  \x1b[33m⚠\x1b[0m  PDF queue: ${err?.message || err}`)
      }
    }
  })

  return conn
}

export default { attachPdfQueueHandler, ambilAntrianPdf, kosongkanPdf }