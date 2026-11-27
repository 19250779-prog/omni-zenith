import { CONFIG } from './config.js'
import { parseUrl } from './parser.js'
import { analyzeLocal } from './local-analyzer.js'
import { checkGoogleWebRisk } from './google-web-risk.js'
import { checkVirusTotal } from './virustotal.js'
import { checkUrlscan } from './urlscan.js'
import { checkBrand, findSpoof } from './brand-checker.js'
import { getOfficialDomain } from './official-domain.js'
import { analyzeWithAI } from './ai-analyzer.js'
import { calculateRisk } from './risk-engine.js'
import { generateReport } from './report.js'

const cache = new Map()

// URL yang dikirim ke layanan pihak ketiga: tanpa user:pass dan #fragment
function externalUrl(parsed) {
  const u = new URL(parsed.href)
  u.username = ''
  u.password = ''
  u.hash = ''
  return u.href
}

/**
 * mode 'manual' (.urlcheck): semua sumber dijalankan.
 * mode 'auto' (pemantauan grup): cek ringan dulu (Web Risk + lookup VT).
 *   Cek mendalam (urlscan, kirim URL ke VT, AI) cuma kalau hasil ringan sudah mencurigakan.
 */
export async function analyzeUrl(input, { mode = 'manual' } = {}) {
  const parsed = parseUrl(input)
  const href = externalUrl(parsed)
  const key = `${mode}|${href}`

  const hit = cache.get(key)
  if (hit && Date.now() - hit.ts < CONFIG.cacheMs) return hit.result

  const local = analyzeLocal(parsed)
  const brand = checkBrand(parsed)
  const spoof = findSpoof(brand, local)
  const official = getOfficialDomain(spoof)

  let google, virustotal, urlscan
  let deep = true

  // Bot tidak pernah membuka URL target sendiri; semua pengecekan lewat layanan pihak ketiga
  if (mode === 'manual') {
    ;[google, virustotal, urlscan] = await Promise.all([
      checkGoogleWebRisk(href),
      checkVirusTotal(href),
      checkUrlscan(href),
    ])
  } else {
    ;[google, virustotal] = await Promise.all([
      checkGoogleWebRisk(href),
      checkVirusTotal(href, { submit: false }),
    ])
    urlscan = { status: 'SKIPPED', findings: [] }

    const light = calculateRisk({ local, google, virustotal, urlscan, spoof })
    deep = light.score >= CONFIG.auto.deepScore

    if (deep) {
      ;[virustotal, urlscan] = await Promise.all([
        virustotal.status === 'NOT_FOUND' ? checkVirusTotal(href) : virustotal,
        checkUrlscan(href),
      ])
    }
  }

  const base = { local, google, virustotal, urlscan, spoof }

  // AI cuma kalau ada sesuatu yang perlu ditafsirkan (hemat kuota, kurangi salah tuduh)
  const preRisk = calculateRisk(base)
  const runAi = mode === 'manual' ? preRisk.score > 0 : deep && preRisk.score > 0
  const ai = runAi
    ? await analyzeWithAI({ parsed, local, google, virustotal, urlscan, brand })
    : { status: 'SKIPPED', concern: 'UNKNOWN' }

  const risk = calculateRisk({ ...base, ai })

  const result = { parsed, local, google, virustotal, urlscan, brand, spoof, official, ai, risk }

  cache.set(key, { ts: Date.now(), result })
  if (cache.size > 300) cache.delete(cache.keys().next().value)

  return result
}

/** Dipakai .urlcheck: hasil lengkap sebagai teks laporan */
export async function urlGuard(input) {
  return generateReport(await analyzeUrl(input, { mode: 'manual' }))
}