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

import os from 'node:os'
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { downloadContentFromMessage } from '@whiskeysockets/baileys'

const MAX_INPUT_SIZE = 12 * 1024 * 1024
const TIMEOUT_WORKER = Number(process.env.QIRO_REMOVEBG_TIMEOUT_MS) || 180000

const WORKER = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../lib/removebg-worker.js'
)

// Hanya format ini yang diterima modelnya langsung. Format lain (gif/tiff/bmp/heic)
// dikirim sebagai octet-stream biar parser-nya yang nebak sendiri dari bytes.
const MIME_MODEL = new Set(['image/png', 'image/jpeg', 'image/webp'])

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

function sumberGambar(m) {
  for (const item of [m.raw?.message, m.quotedMessage, m.quoted]) {
    const content = unwrapMessage(item)
    if (content?.imageMessage) return content.imageMessage
  }
  return null
}

// Label mimetype dari WhatsApp kadang gak cocok sama isi file aslinya
// (JPG dilabeli image/heic), jadi bytes pertama yang dipakai.
export function deteksiMime(buffer, mimetype = '') {
  const head = buffer.subarray(0, 12)
  if (head[0] === 0xff && head[1] === 0xd8) return 'image/jpeg'
  if (head.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png'
  if (head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'

  const bersih = String(mimetype || '').split(';')[0].trim().toLowerCase()
  return MIME_MODEL.has(bersih) ? bersih : 'application/octet-stream'
}

export async function hapusBackgroundLokal(buffer, mimetype) {
  const base = path.join(os.tmpdir(), `Omni Zenith-rbg-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`)
  const masuk = `${base}.in`
  const keluar = `${base}.out.png`

  await fs.writeFile(masuk, buffer)

  try {
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [WORKER, masuk, keluar, mimetype], { windowsHide: true })

      let stderr = ''
      child.stderr?.on('data', (c) => { stderr += c.toString() })

      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        reject(new Error(`Waktu habis ${Math.round(TIMEOUT_WORKER / 1000)} detik — gambarnya kebesaran atau servernya lambat.`))
      }, TIMEOUT_WORKER)

      child.on('error', (err) => {
        clearTimeout(timer)
        reject(new Error(`Worker gak bisa dijalankan: ${String(err?.message || err)}`))
      })

      child.on('close', (code, signal) => {
        clearTimeout(timer)
        if (code === 0) return resolve()
        if (code === 139 || code === null || signal === 'SIGKILL') {
          return reject(new Error('Proses penghapus background mati — biasanya RAM server kurang.'))
        }
        const baris = stderr.trim().split('\n')
          .map(s => s.trim())
          .filter(s => s && !/^\(process:|GLib-GObject|gobject\/|glib-\d/.test(s))
        reject(new Error((baris.pop() || `Worker berhenti dengan kode ${code}`).slice(0, 300)))
      })
    })

    const hasil = await fs.readFile(keluar)
    if (!hasil.length) throw new Error('Worker menghasilkan gambar kosong.')
    return hasil
  } finally {
    await fs.rm(masuk, { force: true }).catch(() => {})
    await fs.rm(keluar, { force: true }).catch(() => {})
  }
}

const handler = async (m, { conn }) => {
  const gambar = sumberGambar(m)

  if (!gambar) {
    await react(conn, m, '❌')
    return conn.sendMessage(m.chat, {
      text: '❌ Kirim gambar dengan caption .removebg, atau reply pesan bergambar dengan .removebg.'
    }, { quoted: m.raw })
  }

  const dilaporkan = Number(gambar.fileLength)
  if (Number.isFinite(dilaporkan) && dilaporkan > MAX_INPUT_SIZE) {
    await react(conn, m, '❌')
    return conn.sendMessage(m.chat, {
      text: `❌ Gambar terlalu besar (maks ${Math.floor(MAX_INPUT_SIZE / 1024 / 1024)}MB).`
    }, { quoted: m.raw })
  }

  await react(conn, m, '⏳')

  try {
    const buffer = await streamToBuffer(await downloadContentFromMessage(gambar, 'image'))
    if (buffer.length > MAX_INPUT_SIZE) {
      throw new Error(`Gambar terlalu besar (${(buffer.length / 1024 / 1024).toFixed(1)}MB, maks ${Math.floor(MAX_INPUT_SIZE / 1024 / 1024)}MB).`)
    }

    const mimetype = deteksiMime(buffer, gambar.mimetype)
    const hasil = await hapusBackgroundLokal(buffer, mimetype)

    await conn.sendMessage(m.chat, {
      image: hasil,
      caption: `✅ Background udah dihapus. (input: ${mimetype})`
    }, { quoted: m.raw })
    await react(conn, m, '✅')
  } catch (error) {
    await react(conn, m, '❌')
    const pesan = String(error?.message || error || '').trim() || 'library gagal tanpa keterangan'
    const saran = /unsupported format|unsupported image|cannot extract|not a (?:png|jpeg)|corrupt/i.test(pesan)
      ? '\n\nCoba kirim ulang gambarnya sebagai JPG atau PNG.'
      : ''
    await conn.sendMessage(m.chat, {
      text: `❌ Gagal hapus background.\n\n${pesan.slice(0, 400)}${saran}`
    }, { quoted: m.raw })
  }
}

handler.command = /^(removebg|rbg|hapusbg)$/i
handler.help = ['removebg', 'rbg']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Hapus background gambar jadi transparan (jalan lokal, tanpa API key)'

export default handler