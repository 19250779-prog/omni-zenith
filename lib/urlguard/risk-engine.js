const POINTS = { HIGH: 20, MEDIUM: 10, LOW: 5 }
const AI_POINTS = { CRITICAL: 20, HIGH: 15, MEDIUM: 8 }

const CHECKED = ['MATCH', 'NO_MATCH', 'DETECTED', 'NO_DETECTION', 'SCANNED', 'SUSPICIOUS']

export function levelOf(score) {
  if (score >= 80) return 'CRITICAL'
  if (score >= 60) return 'HIGH RISK'
  if (score >= 40) return 'MEDIUM RISK'
  if (score >= 20) return 'LOW RISK'
  return 'NO STRONG INDICATORS'
}

/**
 * Skor = penjumlahan bukti. Tambahan:
 *  - hit dari threat intel (Google / VT >=3 / urlscan malicious) nggak boleh "tenggelam"
 *    oleh bukti lain, jadi ada batas bawah skor. Sama untuk pola pencatutan brand yang jelas
 *    (mis. domain "daget-id.vercel.app"), karena phishing baru biasanya belum masuk daftar ancaman.
 *  - AI cuma bisa NAMBAH skor, nggak pernah menurunkan.
 *  - "nggak ada temuan" nggak pernah dilabeli SAFE.
 */
export function calculateRisk({ local, google, virustotal, urlscan, spoof, ai }) {
  let score = 0
  let floor = 0
  const findings = []

  for (const f of local.findings || []) {
    score += POINTS[f.severity] || 0
    findings.push(f)
  }

  if (google?.matched) {
    score += 45
    floor = Math.max(floor, 70)
    findings.push(...(google.findings.length ? google.findings : [{ severity: 'HIGH', message: 'Google Web Risk mendeteksi URL ini' }]))
  }

  if (virustotal?.malicious > 0) {
    score += Math.min(virustotal.malicious * 5, 30)
    if (virustotal.malicious >= 3) floor = Math.max(floor, 60)
  }
  if (virustotal?.suspicious > 0) score += Math.min(virustotal.suspicious * 2, 15)
  findings.push(...(virustotal?.findings || []))

  if (urlscan?.malicious) {
    score += 25
    floor = Math.max(floor, 60)
  }
  findings.push(...(urlscan?.findings || []))

  if (spoof) {
    const high = spoof.strength === 'HIGH'
    score += high ? 30 : 10
    if (spoof.floor) floor = Math.max(floor, 60)
    findings.push({
      severity: high ? 'HIGH' : 'MEDIUM',
      message: high
        ? `Mengatasnamakan ${spoof.brand}, tapi domain nggak ada di daftar domain resmi`
        : `Nama ${spoof.brand} muncul di URL, tapi domain bukan domain resminya (bisa jadi kebetulan)`,
    })
  }

  if (ai?.status === 'OK') score += AI_POINTS[ai.concern] || 0

  score = Math.min(100, Math.max(score, floor))

  const checkedSources = [google, virustotal, urlscan].filter((s) => CHECKED.includes(s?.status)).length

  return { score, level: levelOf(score), findings, checkedSources }
}
