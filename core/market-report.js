import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import settings from '../config/settings.js'
import { getDb } from './sqlite.js'
import { buildDailyMarketReport } from '../lib/market/daily-report.js'
import {
  buildMarketDashboardHtml,
  buildMarketDashboardSvg,
  formatMarketText,
  localDateParts,
} from '../lib/market/daily-report-format.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const STATE_FILE = path.join(__dirname, '..', 'data', 'market-daily-report.json')
const CHECK_INTERVAL = 15 * 1000
const RETRY_DELAY = 10 * 60 * 1000
const GROUP_REPORT_SETTING = 'market_daily_report'
const REPORT_HOUR = 5

let timer = null
let connAktif = null
let running = false
let lastSentDate = ''
let retryAfter = 0

export function isDailyMarketReportEnabled(groupId) {
  if (!groupId?.endsWith('@g.us')) return false
  return getDb()
    .prepare('SELECT value FROM group_settings WHERE chatId = ? AND key = ?')
    .get(groupId, GROUP_REPORT_SETTING)?.value === '1'
}

export function setDailyMarketReportEnabled(groupId, enabled) {
  if (!groupId?.endsWith('@g.us')) {
    throw new Error('Pengaturan briefing market hanya tersedia untuk grup WhatsApp.')
  }

  getDb()
    .prepare(`
      INSERT INTO group_settings (chatId, key, value)
      VALUES (?, ?, ?)
      ON CONFLICT(chatId, key) DO UPDATE SET value = excluded.value
    `)
    .run(groupId, GROUP_REPORT_SETTING, enabled ? '1' : '0')

  return Boolean(enabled)
}

function dailyMarketReportGroups() {
  return getDb()
    .prepare('SELECT chatId FROM group_settings WHERE key = ? AND value = ?')
    .all(GROUP_REPORT_SETTING, '1')
    .map(({ chatId }) => chatId)
    .filter(chatId => chatId.endsWith('@g.us'))
}

async function loadLastSentDate() {
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8')
    const data = JSON.parse(raw)
    return typeof data?.lastSentDate === 'string' ? data.lastSentDate : ''
  } catch (error) {
    if (error.code === 'ENOENT') return ''
    console.error('[Market Report] Gagal membaca status laporan:', error)
    return ''
  }
}

async function saveLastSentDate(dateKey) {
  await fs.mkdir(path.dirname(STATE_FILE), { recursive: true })
  const tempFile = `${STATE_FILE}.tmp`
  await fs.writeFile(tempFile, JSON.stringify({ lastSentDate: dateKey }), 'utf8')
  await fs.rename(tempFile, STATE_FILE)
}

function ownerJid() {
  const number = String(settings.ownerNumbers?.[0] || '').replace(/\D/g, '')
  return number ? `${number}@s.whatsapp.net` : ''
}

async function renderImage(svg) {
  const sharp = (await import('sharp')).default
  return sharp(Buffer.from(svg)).png().toBuffer()
}

async function sendHtmlDashboard(conn, jid, html) {
  const data = Buffer.from(
    JSON.stringify({
      response_id: `Omni-Zenith-market-${Date.now()}`,
      sections: [{
        view_model: {
          primitive: {
            __typename: 'GenAIaeacdsnwHtmlPrimitive',
            payload: html,
            trusted_sources: [],
          },
          __typename: 'GenAISingleLayoutViewModel',
        },
      }],
    })
  ).toString('base64')

  return conn.relayMessage(jid, {
    messageContextInfo: {
      deviceListMetadata: {},
      deviceListMetadataVersion: 2,
      botMetadata: {},
    },
    botForwardedMessage: {
      message: {
        richResponseMessage: {
          messageType: 1,
          submessages: [{ messageType: 2, messageText: 'Omni Zenith Market Run 🦖📊' }],
          unifiedResponse: { data },
          contextInfo: {
            forwardingScore: 1,
            isForwarded: true,
            forwardedAiBotMessageInfo: { botJid: '867051314767696@bot' },
            forwardOrigin: 4,
          },
        },
      },
    },
  }, {})
}

export async function sendDailyMarketReport(conn, jid, rawConn = conn) {
  if (!conn || !jid) throw new Error('Koneksi WhatsApp dan tujuan laporan wajib tersedia.')

  const prepared = await prepareDailyMarketReport(settings.timezone || 'Asia/Jakarta')
  await sendPreparedDailyMarketReport(rawConn, jid, prepared)
  return prepared.report
}

async function prepareDailyMarketReport(timezone) {
  const report = await buildDailyMarketReport(timezone)
  const svg = buildMarketDashboardSvg(report)
  const image = await renderImage(svg)
  const caption = formatMarketText(report)
  const html = buildMarketDashboardHtml(report)

  return { report, image, caption, html }
}

async function sendPreparedDailyMarketReport(rawConn, jid, prepared) {
  // Cek koneksi sebelum mengirim
  if (!rawConn || rawConn.ws?.readyState !== 1) {
    throw new Error('Koneksi WhatsApp tidak aktif')
  }

  try {
    await rawConn.sendMessage(jid, {
      image: prepared.image,
      caption: prepared.caption
    }, {})

    // Tambahkan delay kecil untuk menghindari connection closed
    await new Promise(resolve => setTimeout(resolve, 500))

    try {
      await sendHtmlDashboard(rawConn, jid, prepared.html)
    } catch (error) {
      console.error('[Market Report] UI HTML gagal dikirim; kirim ringkasan teks:', error)
      await rawConn.sendMessage(jid, { text: prepared.caption }, {})
    }
  } catch (error) {
    // Jika error connection closed, coba ulang dengan delay
    if (error.message?.includes('Connection Closed') || error.output?.statusCode === 428) {
      console.log(`[Market Report] Connection closed, retrying for ${jid}...`)
      await new Promise(resolve => setTimeout(resolve, 2000))

      if (rawConn && rawConn.ws?.readyState === 1) {
        await rawConn.sendMessage(jid, { text: prepared.caption }, {})
      } else {
        throw error
      }
    } else {
      throw error
    }
  }
}

async function checkAndSend() {
  if (running || !connAktif || Date.now() < retryAfter) return

  // Socket lagi reconnect / belum OPEN — skip tick ini, coba lagi 15 detik.
  // Jangan siapkan report dan jangan set retryAfter supaya recovery cepat.
  if (connAktif.ws?.readyState !== 1) return

  running = true

  try {
    const timezone = settings.timezone || 'Asia/Jakarta'
    const local = localDateParts(new Date(), timezone)
    if (local.hour < REPORT_HOUR || local.dateKey === lastSentDate) return

    const destinations = [...new Set([ownerJid(), ...dailyMarketReportGroups()].filter(Boolean))]
    if (!destinations.length) {
      throw new Error('Tidak ada tujuan laporan: konfigurasi owner kosong dan belum ada grup berlangganan.')
    }

    console.log(
      `[Market Report] Menyiapkan briefing harian pukul 05.00 untuk ${destinations.length} tujuan (${local.dateKey}, ${timezone}).`
    )
    const prepared = await prepareDailyMarketReport(timezone)
    const failures = []
    for (const jid of destinations) {
      try {
        await sendPreparedDailyMarketReport(connAktif, jid, prepared)
      } catch (error) {
        failures.push(`${jid}: ${error?.message || error}`)
        console.error(`[Market Report] Gagal mengirim briefing ke ${jid}:`, error)
      }
    }
    if (failures.length === destinations.length) {
      throw new Error('Briefing gagal dikirim ke semua tujuan.')
    }

    await saveLastSentDate(local.dateKey)
    lastSentDate = local.dateKey
    retryAfter = 0
    console.log(
      `[Market Report] Briefing terkirim ke ${destinations.length - failures.length}/${destinations.length} tujuan untuk ${local.dateKey}.`
    )
  } catch (error) {
    retryAfter = Date.now() + RETRY_DELAY
    console.error('[Market Report] Gagal membuat/mengirim briefing harian:', error)
  } finally {
    running = false
  }
}

export function startDailyMarketReport(conn) {
  connAktif = conn

  if (!timer) {
    void loadLastSentDate().then((dateKey) => {
      if (dateKey > lastSentDate) lastSentDate = dateKey
      void checkAndSend()
    })
    timer = setInterval(() => void checkAndSend(), CHECK_INTERVAL)
    timer.unref?.()
    console.log(`  \x1b[32m✓\x1b[0m  [Market] Briefing harian aktif (05.00 ${settings.timezone || 'Asia/Jakarta'}).`)
  }
}

export function stopDailyMarketReport() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  connAktif = null
}

export default {
  startDailyMarketReport,
  stopDailyMarketReport,
  sendDailyMarketReport,
  isDailyMarketReportEnabled,
  setDailyMarketReportEnabled
}
