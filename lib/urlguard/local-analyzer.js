import { CONFIG } from './config.js'

const hasIpAddress = (host) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[')
const isPunycode = (host) => host.split('.').some((p) => p.startsWith('xn--'))
const tokenize = (t) => String(t).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
const countSubdomains = (host) => Math.max(0, host.split('.').length - 2)

export function analyzeLocal(urlData) {
  const findings = []
  const indicators = []

  const add = (severity, message, indicator) => {
    findings.push({ severity, message })
    indicators.push(indicator)
  }

  const { hostname, protocol, search, username, password, port, href } = urlData
  const lowerUrl = href.toLowerCase()

  if (protocol === 'http') add('MEDIUM', 'Connection menggunakan HTTP, bukan HTTPS.', 'insecure_http')

  if (hasIpAddress(hostname)) add('HIGH', 'URL menggunakan IP address langsung.', 'ip_address_url')

  if (isPunycode(hostname)) add('HIGH', 'Domain menggunakan Punycode.', 'punycode_domain')

  // sekaligus nutup kasus "https://google.com@evil.com" (bagian sebelum @ = username)
  if (username || password) add('HIGH', 'URL mengandung username/password (bisa dipakai menyamarkan domain tujuan).', 'embedded_credentials')

  if (port && !['80', '443'].includes(port)) add('MEDIUM', `URL menggunakan port ${port}.`, 'unusual_port')

  if (countSubdomains(hostname) >= 3) add('MEDIUM', 'Domain memiliki banyak subdomain.', 'many_subdomains')

  const matchedKeywords = CONFIG.suspiciousKeywords.filter((k) => lowerUrl.includes(k))
  if (matchedKeywords.length) {
    add('LOW', `Keyword sensitif ditemukan: ${matchedKeywords.join(', ')}`, 'credential_related_path')
  }

  const matchedTld = CONFIG.suspiciousTlds.find((tld) => hostname.endsWith(tld))
  if (matchedTld) add('LOW', `TLD ${matchedTld} perlu diperhatikan.`, 'suspicious_tld')

  if (CONFIG.shorteners.includes(hostname)) {
    add('LOW', 'Link pendek: tujuan aslinya nggak kelihatan.', 'url_shortener')
  }

  const freeHost = CONFIG.freeHosting.find((d) => hostname === d || hostname.endsWith(`.${d}`))
  if (freeHost) add('LOW', `Situs dihosting di platform gratis (${freeHost}).`, 'free_hosting')

  const lureTokens = new Set([...tokenize(hostname), ...tokenize(urlData.pathname)])
  const lures = CONFIG.lureKeywords.filter((k) => lureTokens.has(k))
  if (lures.length) add('LOW', `URL berisi kata umpan: ${lures.join(', ')}`, 'lure_keywords')

  if (href.length > 200) add('LOW', 'URL memiliki panjang yang tidak biasa.', 'long_url')

  if ([...new URLSearchParams(search).keys()].length >= 8) {
    add('LOW', 'URL memiliki banyak query parameter.', 'many_parameters')
  }

  return { findings, indicators, indicatorCount: indicators.length }
}
