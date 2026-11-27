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

import 'dotenv/config'
import {
  default as makeWASocket,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  makeCacheableSignalKeyStore,
} from '@whiskeysockets/baileys'
import { Boom } from '@hapi/boom'
import pino from 'pino'
import qrcode from 'qrcode-terminal'
import { settings } from '../config/settings.js'
import {
  ensureSessionDir,
  clearSession,
  useSQLiteAuthState,
} from './sesi.js'
import { printStatus } from '../tampilan/banner.js'

// set env DEBUG_WA=1 kalau mau lihat log detail Baileys
const logger = pino({ level: process.env.DEBUG_WA ? 'info' : 'silent' })

// libsignal nyetak isi sesi enkripsi (privKey ikut ke-print) pakai console langsung,
// jadi ga bisa disenyapin lewat level logger — disaring di sini.
const SAMPAH_SESI = /^(closing session|session already closed)/i
for (const metode of ['info', 'warn']) {
  const aslinya = console[metode]
  console[metode] = (...args) => (SAMPAH_SESI.test(String(args[0] || '')) ? undefined : aslinya.apply(console, args))
}

const NAMA_KODE = Object.fromEntries(
  Object.entries(DisconnectReason).map(([nama, kode]) => [kode, nama])
)

// sudah beneran login/paired (bukan cuma minta kode)
const isPaired = (creds) => Boolean(creds?.registered || creds?.account)

function normalizeNumber(raw) {
  let n = String(raw || '').replace(/\D/g, '')
  if (n.startsWith('0')) n = '62' + n.slice(1)
  else if (n.startsWith('8')) n = '62' + n
  return n
}

async function resolvePairingNumber() {
  if (process.env.PAIRING_NUMBER) {
    return normalizeNumber(process.env.PAIRING_NUMBER)
  }

  if (settings.pairingNumber) {
    return normalizeNumber(settings.pairingNumber)
  }

  if (process.stdin.isTTY) {
    const readlineSync = (await import('readline-sync')).default
    const chalk = (await import('chalk')).default
    console.log('')
    console.log(chalk.cyan('╭────────────────────╮'))
    console.log(chalk.cyan('│') + chalk.bold.white('  📱 PAIRING NUMBER  ') + chalk.cyan('│'))
    console.log(chalk.cyan('├────────────────────┤'))
    console.log(chalk.cyan('│') + chalk.gray('  Masukkan nomor bot  ') + chalk.cyan('│'))
    console.log(chalk.cyan('│') + chalk.gray('  Format: ') + chalk.white('6281234567890') + chalk.cyan('  │'))
    console.log(chalk.cyan('╰────────────────────╯'))
    const input = readlineSync.question(chalk.cyan('  › '))
    return normalizeNumber(input)
  }

  return null
}

export async function startConnection({ onReady, onPluginReload } = {}) {
  await ensureSessionDir()

  const loginMethod = String(
    process.env.LOGIN_METHOD || settings.loginMethod || 'qr'
  ).toLowerCase()
  if (!['qr', 'pairing'].includes(loginMethod)) {
    throw new Error('LOGIN_METHOD harus bernilai "qr" atau "pairing".')
  }

  let { state, saveCreds } = await useSQLiteAuthState()

  const incompletePairing =
    state.creds?.registered &&
    state.creds?.pairingCode &&
    !state.creds?.account

  // Sesi pairing setengah jadi -> reset biar proses taut ulang dari awal.
  if ((!isPaired(state.creds) && state.creds?.me) || incompletePairing) {
    printStatus('Sesi pairing setengah jadi ketemu, direset biar dapet kode baru...', 'warn')
    clearSession()
    ;({ state, saveCreds } = await useSQLiteAuthState())
  }

  let version
  try {
    ;({ version } = await fetchLatestBaileysVersion())
  } catch (err) {
    printStatus(`Gagal ambil versi WA terbaru, pakai default (${err.message})`, 'warn')
  }

  const conn = makeWASocket({
    ...(version ? { version } : {}),
    logger,
    printQRInTerminal: false,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    browser: Browsers.ubuntu('Chrome'),
    generateHighQualityLinkPreview: true,
    syncFullHistory: false,
    markOnlineOnConnect: true,
  })

  const needsLogin = !isPaired(state.creds)
  let pairingRequested = false
  let closed = false

  conn.ev.on('creds.update', (update) => {
    Object.assign(state.creds, update)
    saveCreds().catch((err) => printStatus(`Gagal simpan creds: ${err.message}`, 'error'))
  })

  const requestPairingCodeWithRetry = async (number) => {
    let code
    let lastError
    const maxAttempts = 3

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        code = await conn.requestPairingCode(number)
        break
      } catch (attemptErr) {
        lastError = attemptErr
        if (attempt < maxAttempts) {
          printStatus(
            `Percobaan ${attempt} gagal (${attemptErr.message}), mencoba lagi...`,
            'warn'
          )
          await new Promise((resolve) => setTimeout(resolve, 2000))
        }
      }
    }

    if (!code) throw lastError
    return code
  }

  const requestCode = async () => {
    if (pairingRequested || closed || isPaired(state.creds)) return
    pairingRequested = true

    const number = await resolvePairingNumber()

    if (!number || number.length < 10 || number.length > 15) {
      printStatus(
        'Nomor pairing tidak ditemukan. Isi PAIRING_NUMBER (env) atau settings.pairingNumber di config/settings.js',
        'error'
      )
      process.exit(1)
    }

    try {
      printStatus(`Meminta kode untuk nomor tujuan : ${number}`, 'loading')

      const code = await requestPairingCodeWithRetry(number)

      console.log('')
      console.log('  \x1b[36m╭────────────────────╮\x1b[0m')
      console.log('  \x1b[36m│\x1b[0m  \x1b[1m\x1b[37m🔐 PAIRING CODE\x1b[0m  \x1b[36m│\x1b[0m')
      console.log('  \x1b[36m├────────────────────┤\x1b[0m')
      console.log(`  \x1b[36m│\x1b[0m      \x1b[1m\x1b[32m${String(code)}\x1b[0m      \x1b[36m│\x1b[0m`)
      console.log('  \x1b[36m╰────────────────────╯\x1b[0m')
      console.log('')
      printStatus('WhatsApp > Perangkat Tertaut > Tautkan Perangkat', 'info')
      printStatus('Pilih "Tautkan dengan nomor telepon", lalu masukkan 8 karakter kode di atas tanpa tanda hubung.', 'info')
      printStatus('Jangan restart bot sebelum kode dimasukkan.', 'warn')
    } catch (err) {
      pairingRequested = false
      printStatus(`Gagal meminta pairing code: ${err.message}`, 'error')
      printStatus('Pastikan nomor benar dan koneksi internet stabil.', 'warn')
    }
  }

  conn.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update

    if (needsLogin && qr) {
      if (loginMethod === 'pairing') {
        requestCode()
      } else {
        printStatus('Pindai QR ini melalui WhatsApp > Perangkat tertaut > Tautkan perangkat.', 'info')
        qrcode.generate(qr, { small: true })
        printStatus('Jika QR kedaluwarsa, pindai QR terbaru yang ditampilkan terminal.', 'warn')
      }
    }

    if (connection === 'open') {
      printStatus('Berhasil terhubung ke WhatsApp!', 'success')
      onReady?.(conn)
    }

    if (connection === 'close') {
      closed = true

      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode
      const disconnectMessage = lastDisconnect?.error?.message
      const loggedOut = statusCode === DisconnectReason.loggedOut

      printStatus(
        `Koneksi tertutup (kode: ${statusCode ?? 'unknown'}${NAMA_KODE[statusCode] ? ` / ${NAMA_KODE[statusCode]}` : ''})`,
        'warn'
      )
      if (disconnectMessage) {
        printStatus(`Alasan koneksi ditutup: ${disconnectMessage}`, 'error')
      }

      // matiin socket lama total biar ga numpuk listener / socket ganda
      try {
        conn.ev.removeAllListeners('connection.update')
        conn.ev.removeAllListeners('creds.update')
        conn.end(undefined)
      } catch {}

      // logout, atau pairing gagal di tengah jalan -> bersihin biar socket baru mulai dari nol
      // 515 = WA minta restart habis pairing sukses, JANGAN hapus sesi
      const restartRequired = statusCode === DisconnectReason.restartRequired
      if (!restartRequired && (loggedOut || (!isPaired(state.creds) && state.creds?.me))) {
        printStatus('Sesi nggak valid, menghapus sesi lama...', 'warn')
        try {
          clearSession()
        } catch (err) {
          printStatus(`Gagal menghapus sesi lama: ${err.message}`, 'error')
        }
      }

      printStatus('Menyambung ulang...', 'warn')
      setTimeout(
        () => startConnection({ onReady, onPluginReload }),
        restartRequired ? 500 : 3000
      )
    }
  })

  return conn
}

export default { startConnection }