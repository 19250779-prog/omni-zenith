import { CONFIG } from './config.js'
import { request, sleep } from './http.js'

export async function checkUrlscan(url) {
  const apiKey = (process.env.URLSCAN_API_KEY || '').trim()
  if (!apiKey) return { status: 'NOT_CONFIGURED', findings: [] }

  const visibility = (process.env.URLSCAN_VISIBILITY || 'private').trim()

  try {
    const submit = await request('https://urlscan.io/api/v1/scan/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'API-Key': apiKey },
      body: JSON.stringify({ url, visibility, tags: ['Omni-Zenith', 'urlguard'] }),
    })

    if (submit.status === 429) return { status: 'RATE_LIMITED', findings: [] }

    if (submit.status === 400) {
      // mis. domain nggak bisa di-resolve / diblokir urlscan
      return {
        status: 'SCAN_FAILED',
        findings: [],
        detail: String(submit.data?.description || submit.data?.message || 'ditolak urlscan').slice(0, 100),
      }
    }

    if (!submit.ok) throw new Error(`urlscan submit HTTP ${submit.status}`)

    const uuid = submit.data?.uuid
    if (!uuid) return { status: 'SUBMIT_FAILED', findings: [] }

    const resultUrl = `https://urlscan.io/result/${uuid}/`
    const { urlscanFirstWaitMs, urlscanPollMs, urlscanMaxMs } = CONFIG.timing
    const deadline = Date.now() + urlscanMaxMs

    await sleep(urlscanFirstWaitMs)

    // urlscan balas 404 selama scan belum selesai
    while (true) {
      const res = await request(`https://urlscan.io/api/v1/result/${uuid}/`, {
        headers: { 'API-Key': apiKey },
      })

      if (res.ok && res.data) {
        const overall = res.data.verdicts?.overall || {}
        const findings = []

        if (overall.malicious) {
          findings.push({ severity: 'HIGH', message: 'urlscan menandai halaman sebagai malicious' })
        }

        return {
          status: findings.length ? 'SUSPICIOUS' : 'SCANNED',
          malicious: Boolean(overall.malicious),
          score: typeof overall.score === 'number' ? overall.score : null,
          domain: res.data.page?.domain || null,
          country: res.data.page?.country || null,
          findings,
          resultUrl,
        }
      }

      if (res.status !== 404) throw new Error(`urlscan result HTTP ${res.status}`)
      if (Date.now() + urlscanPollMs > deadline) return { status: 'PENDING', findings: [], resultUrl }

      await sleep(urlscanPollMs)
    }
  } catch (error) {
    return { status: 'ERROR', findings: [], error: error.message }
  }
}
