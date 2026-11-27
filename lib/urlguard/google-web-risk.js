import { request } from './http.js'

/**
 * Google Web Risk - Lookup API (uris.search, GET)
 * Respons: {} kalau URL nggak ada di daftar, atau { threat: { threatTypes: [...] } } kalau ada.
 * Butuh Google Cloud project dengan Web Risk API di-enable.
 */
export async function checkGoogleWebRisk(url) {
  // .env lama pernah ketulis GOOGLE_WEB_RISK_API_KE (tanpa Y) — nama salah itu
  // tetap diterima biar key yang udah dipasang user kepakai tanpa harus edit .env.
  const apiKey = (process.env.GOOGLE_WEB_RISK_API_KEY || process.env.GOOGLE_WEB_RISK_API_KE || '').trim()
  if (!apiKey) return { status: 'NOT_CONFIGURED', matched: false, findings: [] }

  try {
    const params = new URLSearchParams()
    for (const t of ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE']) params.append('threatTypes', t)
    params.set('uri', url)
    params.set('key', apiKey)

    const res = await request(`https://webrisk.googleapis.com/v1/uris:search?${params}`)

    if (!res.ok) {
      const hint =
        res.status === 403 ? ' (Web Risk API belum di-enable / key ditolak)' :
        res.status === 400 ? ' (key atau URL tidak valid)' :
        res.status === 429 ? ' (kuota habis)' : ''
      throw new Error(`Google Web Risk HTTP ${res.status}${hint}`)
    }

    const types = res.data?.threat?.threatTypes || []

    return {
      status: types.length ? 'MATCH' : 'NO_MATCH',
      matched: types.length > 0,
      types,
      findings: types.map((t) => ({ severity: 'HIGH', message: `Google Web Risk mendeteksi ${t}` })),
    }
  } catch (error) {
    return { status: 'ERROR', matched: false, findings: [], error: error.message }
  }
}