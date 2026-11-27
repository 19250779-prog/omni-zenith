import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ENV_PATH = path.join(ROOT_DIR, '.env')
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const STATE_TTL_MS = 10 * 60 * 1000
const pendingStates = new Map()

function getConfig() {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET
  const redirectUri = process.env.GOOGLE_DRIVE_REDIRECT_URI

  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error(
      'Isi GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, dan ' +
      'GOOGLE_DRIVE_REDIRECT_URI di .env terlebih dahulu.'
    )
  }

  const redirectUrl = new URL(redirectUri)
  if (redirectUrl.protocol !== 'https:') {
    throw new Error('GOOGLE_DRIVE_REDIRECT_URI harus menggunakan HTTPS.')
  }

  return { clientId, clientSecret, redirectUri }
}

export function createGoogleDriveAuthorizationUrl() {
  const { clientId, redirectUri } = getConfig()
  const now = Date.now()

  for (const [state, expiresAt] of pendingStates) {
    if (expiresAt <= now) pendingStates.delete(state)
  }

  const state = crypto.randomBytes(32).toString('base64url')
  pendingStates.set(state, now + STATE_TTL_MS)

  const authUrl = new URL(GOOGLE_AUTH_URL)
  authUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_DRIVE_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state
  }).toString()

  return authUrl.href
}

function sendHtml(res, statusCode, title, message) {
  const body = `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="font:16px system-ui;max-width:640px;margin:12vh auto;padding:24px;color:#172033"><h1>${title}</h1><p>${message}</p></body></html>`
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  })
  res.end(body)
}

async function saveRefreshToken(refreshToken) {
  let contents = ''
  try {
    contents = await fs.readFile(ENV_PATH, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  const newline = contents.includes('\r\n') ? '\r\n' : '\n'
  const lines = contents ? contents.split(/\r?\n/) : []
  const tokenLine = `GOOGLE_DRIVE_REFRESH_TOKEN=${refreshToken}`
  const tokenIndex = lines.findIndex(line =>
    /^\s*GOOGLE_DRIVE_REFRESH_TOKEN\s*=/.test(line)
  )

  if (tokenIndex >= 0) {
    lines[tokenIndex] = tokenLine
  } else {
    lines.push(tokenLine)
  }

  const updated = `${lines.join(newline).replace(/\n*$/, '')}${newline}`
  const temporaryPath = `${ENV_PATH}.${crypto.randomBytes(8).toString('hex')}.tmp`

  try {
    await fs.writeFile(temporaryPath, updated, { encoding: 'utf8', mode: 0o600 })
    await fs.rename(temporaryPath, ENV_PATH)
  } catch (error) {
    await fs.rm(temporaryPath, { force: true })
    throw error
  }

  process.env.GOOGLE_DRIVE_REFRESH_TOKEN = refreshToken
}

export async function handleGoogleDriveOAuthCallback(req, res, url) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET', 'Cache-Control': 'no-store' })
    res.end('Method Not Allowed')
    return
  }

  const state = url.searchParams.get('state')
  const expiresAt = state ? pendingStates.get(state) : null

  if (!expiresAt || expiresAt <= Date.now()) {
    if (state) pendingStates.delete(state)
    sendHtml(res, 400, 'Otorisasi tidak valid', 'Link tidak valid atau sudah kedaluwarsa. Kirim .driveauth ke bot untuk membuat link baru.')
    return
  }

  pendingStates.delete(state)

  const oauthError = url.searchParams.get('error')
  if (oauthError) {
    sendHtml(res, 400, 'Otorisasi dibatalkan', 'Izin Google Drive tidak diberikan. Kamu bisa mengulanginya dengan mengirim .driveauth ke bot.')
    return
  }

  const code = url.searchParams.get('code')
  if (!code) {
    sendHtml(res, 400, 'Kode Google tidak ditemukan', 'Ulangi proses dengan mengirim .driveauth ke bot.')
    return
  }

  try {
    const { clientId, clientSecret, redirectUri } = getConfig()
    const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      })
    })
    const tokenData = await tokenResponse.json()

    if (!tokenResponse.ok || !tokenData.refresh_token) {
      throw new Error(
        tokenData.error_description ||
        tokenData.error ||
        'Google tidak mengembalikan refresh token. Ulangi otorisasi.'
      )
    }

    await saveRefreshToken(tokenData.refresh_token)
    sendHtml(res, 200, 'Google Drive tersambung', 'Izin tersimpan. Kamu bisa kembali ke WhatsApp dan jalankan .backupsc.')
  } catch (error) {
    console.error('[GOOGLE DRIVE OAUTH]', error)
    sendHtml(res, 500, 'Gagal menyimpan izin', 'Proses otorisasi gagal. Periksa log bot dan coba lagi dengan .driveauth.')
  }
}
