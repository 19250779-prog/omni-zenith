import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import settings from '../config/settings.js'
import { localDateParts } from '../lib/market/daily-report-format.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const STATE_FILE = path.join(__dirname, '..', 'data', 'jadwal-kuliah-state.json')
const CHECK_INTERVAL = 15 * 1000
const RETRY_DELAY = 10 * 60 * 1000
const SEND_HOUR = 9

let timer = null
let connAktif = null
let running = false
let retryAfter = 0

export function formatJadwalKuliah(dateLabel = '') {
  return [
    '🎓 *JADWAL MATA KULIAH*',
    dateLabel ? `📅 ${dateLabel}` : '',
    '',
    '*SENIN*',
    '19:30–21:30 · 306-M1 — WEB PROGRAMMING II',
    '',
    '*SELASA*',
    '17:30–19:30 · 402-M1 — KEAMANAN BASIS DATA',
    '19:30–21:30 · 402-M1 — SISTEM INFORMASI MANAJEMEN (SIM)',
    '',
    '*RABU*',
    '17:30–19:30 · 201-M1 — FUNDAMENTAL DATA ANALYST',
    '19:30–21:30 · 201-M1 — STATISTIKA DAN PROBABILITAS',
    '',
    '*KAMIS*',
    '17:30–19:30 · EN3-F1 (Online) — CHARACTER BUILDING',
    '',
    "*JUM'AT*",
    '17:30–18:50 · EL2-F1 (Online) — BAHASA INDONESIA',
    '19:30–21:30 · 302-M1 — METODOLOGI PENELITIAN (METOPEN)',
  ].filter(Boolean).join('\n')
}

async function loadLastSentDate() {
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8')
    const data = JSON.parse(raw)
    return /^\d{4}-\d{2}-\d{2}$/.test(data?.lastSentDate || '')
      ? data.lastSentDate
      : ''
  } catch (error) {
    if (error.code === 'ENOENT') return ''
    throw new Error(`Gagal membaca status jadwal kuliah: ${error.message}`)
  }
}

async function saveLastSentDate(dateKey) {
  await fs.mkdir(path.dirname(STATE_FILE), { recursive: true })
  const tempFile = `${STATE_FILE}.tmp`
  await fs.writeFile(tempFile, JSON.stringify({ lastSentDate: dateKey }), 'utf8')
  await fs.rename(tempFile, STATE_FILE)
}

function ownerJids() {
  const numbers = Array.isArray(settings.ownerNumbers) ? settings.ownerNumbers : []
  return [...new Set(numbers
    .map(number => String(number || '').replace(/\D/g, ''))
    .filter(number => number.length >= 7 && number.length <= 15)
    .map(number => `${number}@s.whatsapp.net`))]
}

export async function checkAndSendJadwalKuliah(now = new Date()) {
  if (running || !connAktif || Date.now() < retryAfter) return
  running = true

  try {
    const date = localDateParts(now, settings.timezone || 'Asia/Jakarta')
    if (date.hour < SEND_HOUR) return

    const sentDate = await loadLastSentDate()
    if (sentDate === date.dateKey) return

    const recipients = ownerJids()
    if (!recipients.length) {
      throw new Error('Nomor owner belum dikonfigurasi di settings.ownerNumbers.')
    }

    const message = formatJadwalKuliah(date.label)
    for (const jid of recipients) {
      await connAktif.sendMessage(jid, { text: message })
    }

    await saveLastSentDate(date.dateKey)
    retryAfter = 0
    console.log(`[Jadwal Kuliah] Jadwal terkirim ke ${recipients.length} owner untuk ${date.dateKey}.`)
  } catch (error) {
    retryAfter = Date.now() + RETRY_DELAY
    console.error('[Jadwal Kuliah] Gagal mengirim jadwal:', error)
  } finally {
    running = false
  }
}

export function startJadwalKuliahScheduler(conn) {
  connAktif = conn
  if (timer) return

  void checkAndSendJadwalKuliah()
  timer = setInterval(() => void checkAndSendJadwalKuliah(), CHECK_INTERVAL)
  timer.unref?.()
  console.log(`  \x1b[32m✓\x1b[0m  [Jadwal Kuliah] Pengingat harian 09.00 ${settings.timezone || 'Asia/Jakarta'} aktif.`)
}

export function stopJadwalKuliahScheduler() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  connAktif = null
}

export default {
  formatJadwalKuliah,
  checkAndSendJadwalKuliah,
  startJadwalKuliahScheduler,
  stopJadwalKuliahScheduler
}
