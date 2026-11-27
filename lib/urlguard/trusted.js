import { BRANDS } from './brands.js'

/**
 * Domain yang dilewati mode otomatis (hemat kuota API, link YouTube dll di grup itu sering).
 * Daftar bisa diedit. Subdomain ikut dipercaya, KECUALI host yang sering disalahgunakan
 * buat phishing (form, hosting gratisan, dst), itu tetap diperiksa.
 */

const EXTRA_TRUSTED = [
  'youtube.com', 'youtu.be', 'wikipedia.org', 'github.com', 'microsoft.com',
  'apple.com', 'spotify.com', 'linkedin.com', 'x.com', 'twitter.com',
]

const ABUSABLE_SUFFIXES = [
  'docs.google.com', 'drive.google.com', 'sites.google.com', 'forms.google.com', 'script.google.com',
  'forms.gle', 'storage.googleapis.com', 'googleusercontent.com', 'appspot.com', 'firebaseapp.com',
  'web.app', 'github.io', 'githubusercontent.com', 'blogspot.com', 'netlify.app', 'vercel.app',
  'pages.dev', 'workers.dev', 'wixsite.com', 'weebly.com',
]

const TRUSTED = [...new Set([...EXTRA_TRUSTED, ...BRANDS.flatMap((b) => b.official)])]

const matches = (host, domain) => host === domain || host.endsWith(`.${domain}`)

export function isTrustedHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '')
  if (ABUSABLE_SUFFIXES.some((d) => matches(host, d))) return false
  return TRUSTED.some((d) => matches(host, d))
}