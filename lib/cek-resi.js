import crypto from 'node:crypto'

const BINDERBYTE_URL = 'https://api.binderbyte.com/v1/track'
const REQUEST_TIMEOUT_MS = 15_000
const REQUEST_LIMIT = 30
const REQUEST_WINDOW_MS = 5 * 60 * 1000
const requestCounts = new Map()

const COURIERS = new Map([
  ['jne', 'jne'], ['jnt', 'jnt'], ['j&t', 'jnt'], ['pos', 'pos'],
  ['pos indonesia', 'pos'], ['sicepat', 'sicepat'], ['anteraja', 'anteraja'],
  ['ninja', 'ninja'], ['ninja express', 'ninja'], ['tiki', 'tiki'],
  ['wahana', 'wahana'], ['lion', 'lion'], ['lion parcel', 'lion'],
  ['sap', 'sap'], ['spx', 'spx'], ['shopee express', 'spx'],
  ['idexpress', 'idexpress'], ['ide', 'idexpress'], ['rex', 'rex'],
  ['jet', 'jet'], ['j&t express', 'jnt'],
])

export function normalizeCourier(value) {
  const courier = String(value || '').trim().toLowerCase()
  return COURIERS.get(courier) || null
}

export async function cekResi(courierInput, awbInput) {
  const courier = normalizeCourier(courierInput)
  const awb = String(awbInput || '').trim()

  if (!courier) {
    throw new TypeError('Kurir tidak didukung. Gunakan jne, jnt, pos, sicepat, anteraja, tiki, ninja, spx, atau kode kurir BinderByte lainnya.')
  }
  if (!/^[\da-zA-Z-]{5,40}$/.test(awb)) {
    throw new TypeError('Nomor resi harus berisi 5–40 karakter alfanumerik atau tanda hubung.')
  }

  const apiKey = process.env.BINDERBYTE_API_KEY?.trim()
  if (!apiKey) {
    const error = new Error('BINDERBYTE_API_KEY belum dikonfigurasi.')
    error.code = 'API_NOT_CONFIGURED'
    throw error
  }

  const url = new URL(BINDERBYTE_URL)
  url.search = new URLSearchParams({ api_key: apiKey, courier, awb }).toString()
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error('Respons layanan tracking tidak valid.')
  }

  if (!response.ok || Number(payload?.status) !== 200 || !payload?.data) {
    const error = new Error(payload?.message || `Layanan tracking gagal (HTTP ${response.status}).`)
    error.code = 'UPSTREAM_ERROR'
    throw error
  }

  const data = payload.data
  const summary = data.summary || {}
  const events = Array.isArray(data.history) ? data.history : Array.isArray(data.detail) ? data.detail : []

  return {
    courier: summary.courier || courier,
    awb: summary.waybill_number || summary.awb || awb,
    service: summary.service || null,
    status: summary.status || 'Status tidak tersedia',
    shippedAt: summary.date || null,
    description: summary.desc || null,
    history: events.map(event => ({
      date: event.date || event.datetime || null,
      description: event.desc || event.description || '',
      location: event.location || null,
    })),
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(body)
}

function tokenValid(req) {
  const configured = process.env.TRACKING_API_TOKEN?.trim()
  if (!configured) return true

  const authorization = String(req.headers.authorization || '')
  const supplied = authorization.startsWith('Bearer ')
    ? authorization.slice(7).trim()
    : ''
  const expectedBuffer = Buffer.from(configured)
  const suppliedBuffer = Buffer.from(supplied)
  return suppliedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)
}

function isRateLimited(req) {
  const now = Date.now()
  const key = req.socket?.remoteAddress || 'unknown'
  const entry = requestCounts.get(key)
  if (!entry || now - entry.startedAt >= REQUEST_WINDOW_MS) {
    requestCounts.set(key, { startedAt: now, count: 1 })
    return false
  }
  entry.count += 1
  return entry.count > REQUEST_LIMIT
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 16 * 1024) throw Object.assign(new Error('Body terlalu besar.'), { status: 413 })
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('Body harus berupa JSON yang valid.'), { status: 400 })
  }
}

export async function handleCekResiApi(req, res, url) {
  if (!tokenValid(req)) {
    return sendJson(res, 401, { ok: false, error: 'Bearer token tidak valid.' })
  }
  if (isRateLimited(req)) {
    return sendJson(res, 429, { ok: false, error: 'Batas request tercapai. Coba lagi beberapa menit.' })
  }
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST')
    return sendJson(res, 405, { ok: false, error: 'Gunakan GET atau POST.' })
  }

  try {
    const input = req.method === 'GET'
      ? { courier: url.searchParams.get('courier'), awb: url.searchParams.get('awb') }
      : await readJsonBody(req)
    const result = await cekResi(input?.courier, input?.awb)
    return sendJson(res, 200, { ok: true, data: result })
  } catch (error) {
    const status = error.status || (
      error instanceof TypeError ? 400 :
        error.code === 'API_NOT_CONFIGURED' ? 503 :
          error.code === 'UPSTREAM_ERROR' ? 502 : 504
    )
    return sendJson(res, status, { ok: false, error: error.message || 'Tracking gagal.' })
  }
}