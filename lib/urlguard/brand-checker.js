import { BRANDS } from './brands.js'

const tokenize = (text) => String(text).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

// "dana-kaget" -> dana, kaget, danakaget (kata bersebelahan digabung juga)
function withPairs(tokens) {
  const out = [...tokens]
  for (let i = 0; i < tokens.length - 1; i++) out.push(tokens[i] + tokens[i + 1])
  return out
}

// "g00gle" / "d4na" / "paypa1" -> bentuk huruf-nya
function variants(token) {
  if (!/\d/.test(token)) return [token]
  const base = token.replace(/0/g, 'o').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't')
  return [token, base.replace(/1/g, 'l'), base.replace(/1/g, 'i')]
}

// keyword brand yang cocok; kata spesifik didahulukan dibanding kata ambigu
function matchKeyword(tokens, brand) {
  const found = new Set()
  for (const t of tokens) for (const v of variants(t)) if (brand.keywords.includes(v)) found.add(v)
  if (!found.size) return null
  const ambiguous = brand.ambiguous || []
  const strong = [...found].find((k) => !ambiguous.includes(k))
  return { keyword: strong || [...found][0], strong: Boolean(strong) }
}

function isOfficialHost(hostname, officialDomains) {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  return officialDomains.some((d) => host === d || host.endsWith(`.${d}`))
}

/**
 * Brand yang disebut di hostname (where: 'host') atau di path saja (where: 'path').
 * strong = yang cocok kata spesifik (mis. "danakaget"), bukan kata biasa ("dana").
 * Cuma mencatat; keputusan "mencurigakan atau nggak" ada di findSpoof().
 */
export function checkBrand(parsed) {
  const hostTokens = withPairs(tokenize(parsed.hostname))
  const pathTokens = withPairs(tokenize(parsed.pathname))
  const results = []

  for (const brand of BRANDS) {
    const host = matchKeyword(hostTokens, brand)
    const path = host ? null : matchKeyword(pathTokens, brand)
    const hit = host || path
    if (!hit) continue

    results.push({
      brand: brand.name,
      where: host ? 'host' : 'path',
      strong: hit.strong,
      isOfficial: isOfficialHost(parsed.hostname, brand.official),
      officialDomains: brand.official,
    })
  }

  return results
}

const pickBest = (list) => list.find((r) => r.strong) || list[0]

/**
 * Nama brand muncul != phishing ("dana" juga kata biasa: dana desa, dana pensiun;
 * artikel berita juga sering memuat "dana kaget" di judulnya).
 *
 *  - di hostname + domain bukan resmi:
 *      ada sinyal pendukung (kata login, kata umpan, hosting gratis, temuan lain) → HIGH
 *      (kata spesifik seperti "danakaget"/"daget" + pendukung → floor skor, lihat risk-engine)
 *      tanpa pendukung → MEDIUM
 *  - cuma di path:
 *      kata spesifik + dihosting di platform gratis (vercel.app dst) → HIGH + floor
 *      kata login dkk di URL → MEDIUM
 *      selain itu diabaikan (mis. artikel kompas.com/…/dana-kaget-hari-ini)
 */
export function findSpoof(brandResults, local) {
  const indicators = local?.indicators || []
  const freeHosting = indicators.includes('free_hosting')
  const hasCredentialWords = indicators.includes('credential_related_path')
  const hasLure = indicators.includes('lure_keywords')
  const hasOtherSignal = (local?.findings || []).some((f) => f.severity !== 'LOW')
  const corroborated = hasCredentialWords || hasLure || freeHosting || hasOtherSignal

  const hostHit = pickBest(brandResults.filter((r) => r.where === 'host' && !r.isOfficial))
  if (hostHit) {
    return corroborated
      ? { ...hostHit, strength: 'HIGH', floor: hostHit.strong }
      : { ...hostHit, strength: 'MEDIUM', floor: false }
  }

  const pathHit = pickBest(brandResults.filter((r) => r.where === 'path' && !r.isOfficial))
  if (pathHit) {
    if (pathHit.strong && freeHosting) return { ...pathHit, strength: 'HIGH', floor: true }
    if (hasCredentialWords) return { ...pathHit, strength: 'MEDIUM', floor: false }
  }

  return null
}

