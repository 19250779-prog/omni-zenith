import { CONFIG } from './config.js'
import { request, sleep } from './http.js'

const BASE = 'https://www.virustotal.com/api/v3'

const encodeUrlId = (url) =>
  Buffer.from(url).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

function fromStats(stats = {}) {
  const malicious = Number(stats.malicious || 0)
  const suspicious = Number(stats.suspicious || 0)
  const total =
    malicious + suspicious + Number(stats.harmless || 0) + Number(stats.undetected || 0)

  const findings = []
  if (malicious > 0) findings.push({ severity: 'HIGH', message: `VirusTotal: ${malicious} engine mendeteksi malicious` })
  if (suspicious > 0) findings.push({ severity: 'MEDIUM', message: `VirusTotal: ${suspicious} engine menandai suspicious` })

  return {
    status: malicious + suspicious > 0 ? 'DETECTED' : 'NO_DETECTION',
    detections: malicious + suspicious,
    malicious,
    suspicious,
    total,
    findings,
  }
}

// URL belum pernah dipindai VT -> kirim untuk dianalisis lalu tunggu hasilnya
async function submitAndWait(url, headers) {
  const submit = await request(`${BASE}/urls`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ url }).toString(),
  })

  if (submit.status === 429) return { status: 'RATE_LIMITED', detections: 0, findings: [] }
  if (!submit.ok) throw new Error(`VirusTotal submit HTTP ${submit.status}`)

  const id = submit.data?.data?.id
  if (!id) throw new Error('VirusTotal tidak mengembalikan id analisis')

  const { vtPollMs, vtMaxMs } = CONFIG.timing
  const deadline = Date.now() + vtMaxMs

  while (Date.now() < deadline) {
    await sleep(vtPollMs)
    const res = await request(`${BASE}/analyses/${encodeURIComponent(id)}`, { headers })
    if (res.status === 429) return { status: 'RATE_LIMITED', detections: 0, findings: [] }
    if (!res.ok) throw new Error(`VirusTotal analysis HTTP ${res.status}`)

    const attr = res.data?.data?.attributes
    if (attr?.status === 'completed') return fromStats(attr.stats)
  }

  return { status: 'PENDING', detections: 0, findings: [] }
}

export async function checkVirusTotal(url, { submit = true } = {}) {
  const apiKey = (process.env.VIRUSTOTAL_API_KEY || '').trim()
  if (!apiKey) return { status: 'NOT_CONFIGURED', detections: 0, findings: [] }

  const headers = { 'x-apikey': apiKey, accept: 'application/json' }

  try {
    const res = await request(`${BASE}/urls/${encodeUrlId(url)}`, { headers })

    if (res.status === 404) {
      if (!submit) return { status: 'NOT_FOUND', detections: 0, findings: [] }
      return await submitAndWait(url, headers)
    }
    if (res.status === 429) return { status: 'RATE_LIMITED', detections: 0, findings: [] }
    if (!res.ok) throw new Error(`VirusTotal HTTP ${res.status}`)

    return fromStats(res.data?.data?.attributes?.last_analysis_stats)
  } catch (error) {
    return { status: 'ERROR', detections: 0, findings: [], error: error.message }
  }
}