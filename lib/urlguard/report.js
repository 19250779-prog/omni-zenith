import { levelOf } from './risk-engine.js'

export const defang = (text) => String(text).replace(/\./g, '[.]')

const bar = (score) => {
  const filled = Math.round((score / 100) * 10)
  return '█'.repeat(filled) + '░'.repeat(10 - filled)
}

const LABEL = {
  CRITICAL: '🚨 CRITICAL RISK',
  'HIGH RISK': '🔴 HIGH RISK',
  'MEDIUM RISK': '🟠 MEDIUM RISK',
  'LOW RISK': '🟡 LOW RISK',
  'NO STRONG INDICATORS': '🟢 NO STRONG INDICATORS',
}

const SEV_ICON = { HIGH: '🔴', MEDIUM: '🟠', LOW: '🟡' }

function icon(status) {
  if (['MATCH', 'DETECTED', 'SUSPICIOUS'].includes(status)) return '🔴'
  if (['NO_MATCH', 'NO_DETECTION', 'SCANNED'].includes(status)) return '🟢'
  return '⚪'
}

const pad = (s, n = 22) => String(s).padEnd(n, ' ')

function aiLine(ai) {
  if (ai.status === 'OK') {
    const i = { CRITICAL: '🔴', HIGH: '🔴', MEDIUM: '🟠', LOW: '🟢' }[ai.concern] || '⚪'
    return `${pad('AI Analysis')}${i} ${ai.concern}`
  }
  return `${pad('AI Analysis')}⚪ ${ai.status}`
}

export function generateReport({ parsed, risk, google, virustotal, urlscan, official, ai }) {
  const level = levelOf(risk.score)

  const seen = new Set()
  const findings = risk.findings.filter((f) => !seen.has(f.message) && seen.add(f.message))

  const vtExtra =
    virustotal.total ? ` (${virustotal.detections}/${virustotal.total})` : ''

  const lines = [
    '🔐 *Omni Zenith URL GUARD*',
    '',
    `Domain: ${defang(parsed.hostname)}`,
    `Protokol: ${parsed.protocol.toUpperCase()}`,
    '',
    '━━━━━━━━━━━━━━━━━━',
    '',
    '📊 *RISK SCORE*',
    '',
    `${bar(risk.score)} ${risk.score}/100`,
    '',
    LABEL[level],
    '',
    '━━━━━━━━━━━━━━━━━━',
    '',
    '🔎 *FINDINGS*',
    '',
    ...(findings.length
      ? findings.map((f) => `${SEV_ICON[f.severity] || '🟡'} ${f.message}`)
      : ['🟢 Tidak ada indikator mencurigakan dari pemeriksaan yang tersedia.']),
    '',
    '━━━━━━━━━━━━━━━━━━',
    '',
    '🌐 *SOURCES*',
    '',
    `${pad('Google Web Risk')}${icon(google.status)} ${google.status}`,
    `${pad('VirusTotal')}${icon(virustotal.status)} ${virustotal.status}${vtExtra}`,
    `${pad('urlscan')}${icon(urlscan.status)} ${urlscan.status}`,
    aiLine(ai),
  ]

  if (urlscan.status === 'SCAN_FAILED' && urlscan.detail) lines.push(`urlscan: ${urlscan.detail}`)
  // alasan AI yang bilang "aman" padahal bukti lain berat -> jangan ditampilkan (bisa hasil manipulasi isi URL)
  const aiContradicts = risk.score >= 60 && ['LOW', 'UNKNOWN'].includes(ai.concern)
  if (ai.status === 'OK' && ai.reason && !aiContradicts) lines.push('', `🤖 _${ai.reason}_`)

  if (risk.checkedSources === 0) {
    lines.push('', '⚠️ Belum ada pengecekan reputasi yang berhasil jalan, hasil ini cuma dari analisis lokal.')
  }

  if (official?.brand) {
    lines.push(
      '',
      '━━━━━━━━━━━━━━━━━━',
      '',
      '🏷️ *BRAND CHECK*',
      '',
      official.strength === 'HIGH'
        ? `Brand yang dicatut: ${official.brand}`
        : `Nama brand muncul: ${official.brand} (belum tentu dicatut)`,
      `Website resmi: ${official.official}`
    )
  }

  lines.push('', '━━━━━━━━━━━━━━━━━━', '', '🛑 *RECOMMENDATION*', '')

  if (risk.score >= 60) {
    lines.push(
      'Jangan masukkan:',
      '• Password',
      '• OTP',
      '• PIN',
      '• Data kartu',
      '• Data pribadi',
      '',
      '⚠️ Jangan login lewat link ini.'
    )
  } else {
    lines.push('Tetap hati-hati sebelum memasukkan data sensitif.')
  }

  lines.push(
    '',
    'ℹ️ Analisis otomatis. 🟢 artinya "nggak terdaftar/terdeteksi", bukan jaminan URL aman.'
  )

  return lines.join('\n')
}