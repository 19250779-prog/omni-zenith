import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import settings from '../config/settings.js'
import { holidaysForYear, holidaysOnDate, greetingForHoliday } from '../lib/haribesar-calendar.js'
import { localDateParts } from '../lib/market/daily-report-format.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const STATE_FILE = path.join(__dirname, '..', 'data', 'haribesar-settings.json')
const CHECK_INTERVAL = 15 * 1000
const RETRY_DELAY = 10 * 60 * 1000
const CATEGORIES = ['nasional', 'agama', 'internasional']

let timer = null
let connAktif = null
let running = false
let retryAfter = 0
let currentState = null

function defaultState() {
  return {
    enabled: false,
    categories: { nasional: false, agama: false, internasional: false },
    lastSentDate: '',
  }
}

async function readState() {
  if (currentState) return currentState
  try {
    const parsed = JSON.parse(await fs.readFile(STATE_FILE, 'utf8'))
    currentState = {
      enabled: Boolean(parsed?.enabled),
      categories: Object.fromEntries(
        CATEGORIES.map((category) => [category, Boolean(parsed?.categories?.[category])])
      ),
      lastSentDate: /^\d{4}-\d{2}-\d{2}$/.test(parsed?.lastSentDate || '')
        ? parsed.lastSentDate
        : '',
    }
    return currentState
  } catch (error) {
    if (error.code === 'ENOENT') {
      currentState = defaultState()
      return currentState
    }
    throw new Error(`Gagal membaca pengaturan hari besar: ${error.message}`)
  }
}

async function persistState(state) {
  await fs.mkdir(path.dirname(STATE_FILE), { recursive: true })
  const tempFile = `${STATE_FILE}.tmp`
  await fs.writeFile(tempFile, JSON.stringify(state, null, 2), 'utf8')
  await fs.rename(tempFile, STATE_FILE)
  currentState = state
}

export async function getHariBesarSettings() {
  const state = await readState()
  return {
    enabled: state.enabled,
    categories: { ...state.categories },
  }
}

export async function setHariBesarOption(category, enabled) {
  const current = await readState()
  const state = { ...current, categories: { ...current.categories } }

  if (category === 'semua') {
    state.enabled = enabled
    for (const item of CATEGORIES) state.categories[item] = enabled
  } else {
    if (!CATEGORIES.includes(category)) throw new Error(`Kategori hari besar tidak dikenal: ${category}`)
    state.categories[category] = enabled
    state.enabled = enabled || CATEGORIES.some((item) => state.categories[item])
  }

  await persistState(state)
  return { enabled: state.enabled, categories: { ...state.categories } }
}

function ownerJids() {
  const numbers = Array.isArray(settings.ownerNumbers) ? settings.ownerNumbers : []
  return [...new Set(numbers
    .map((number) => String(number || '').replace(/\D/g, ''))
    .filter((number) => number.length >= 7 && number.length <= 15)
    .map((number) => `${number}@s.whatsapp.net`))]
}

function formatHolidayMessage(date, events) {
  const greetings = events.map(greetingForHoliday)
  return [
    `🌅 *PAGI, BOS!* — ${date.label}`,
    '',
    'Hari besar hari ini:',
    ...greetings.map((greeting) => `• ${greeting}`),
    '',
    '_Pengingat dari bot. Kalau tanggal perayaan keagamaan bergeser mengikuti penetapan resmi, cek pengumuman pemerintah/otoritas agama setempat._',
  ].join('\n')
}

export async function checkAndSendHariBesar(now = new Date()) {
  if (running || !connAktif || Date.now() < retryAfter) return
  running = true

  try {
    const timezone = settings.timezone || 'Asia/Jakarta'
    const date = localDateParts(now, timezone)
    if (date.hour < 5) return

    const state = await readState()
    if (!state.enabled || state.lastSentDate === date.dateKey) return
    const enabledCategories = state.categories
    if (!CATEGORIES.some((category) => enabledCategories[category])) return

    const events = holidaysOnDate(await holidaysForYear(Number(date.dateKey.slice(0, 4))), date.dateKey, enabledCategories)
    if (!events.length) return

    const recipients = ownerJids()
    if (!recipients.length) throw new Error('Nomor owner belum dikonfigurasi di settings.ownerNumbers.')

    const message = formatHolidayMessage(date, events)
    for (const jid of recipients) {
      await connAktif.sendMessage(jid, { text: message })
    }

    state.lastSentDate = date.dateKey
    await persistState(state)
    retryAfter = 0
    console.log(`[Hari Besar] Ucapan terkirim ke ${recipients.length} owner untuk ${date.dateKey}.`)
  } catch (error) {
    retryAfter = Date.now() + RETRY_DELAY
    console.error('[Hari Besar] Gagal mengirim ucapan terjadwal:', error)
  } finally {
    running = false
  }
}

export function startHariBesarScheduler(conn) {
  connAktif = conn
  if (timer) return
  timer = setInterval(() => void checkAndSendHariBesar(), CHECK_INTERVAL)
  timer.unref?.()
  console.log(`  \x1b[32m✓\x1b[0m  [Hari Besar] Pengingat harian 05.00 ${settings.timezone || 'Asia/Jakarta'} aktif.`)
}

export function stopHariBesarScheduler() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  connAktif = null
}

export default {
  getHariBesarSettings,
  setHariBesarOption,
  checkAndSendHariBesar,
  startHariBesarScheduler,
  stopHariBesarScheduler,
}
