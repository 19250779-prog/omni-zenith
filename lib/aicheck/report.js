function bar(value, size = 10) {
  if (value == null) return '░'.repeat(size)
  const filled = Math.round(value * size)
  return '█'.repeat(filled) + '░'.repeat(size - filled)
}

const percent = (v) => `${Math.round(v * 100)}%`

function signalLabel(score) {
  if (score == null) return '⚪ INSUFFICIENT DATA'
  if (score >= 0.75) return '🔴 HIGH AI-LIKE SIGNAL'
  if (score >= 0.55) return '🟠 MODERATE AI-LIKE SIGNAL'
  if (score >= 0.35) return '🟡 LOW AI-LIKE SIGNAL'
  return '🟢 VERY LOW AI-LIKE SIGNAL'
}

function bytes(size) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(2)} MB`
}

const STATUS_ICON = {
  FOUND: '✅',
  NOT_FOUND: '➖',
  NOT_VERIFIABLE: '⚪',
  NOT_SUPPORTED: '⚪',
  UNAVAILABLE: '⚠️',
  ERROR: '❌',
}

function watermarkLines(watermark) {
  return watermark.checks.flatMap((c) => [
    `${STATUS_ICON[c.status] || '⚪'} *${c.name}:* ${c.status}`,
    `   ${c.detail}`,
  ])
}

function metaLines(meta = {}) {
  const rows = [
    ['Author', meta.author],
    ['Last modified by', meta.lastModifiedBy],
    ['Creator', meta.creator],
    ['Producer', meta.producer],
    ['Application', meta.application],
    ['Pages', meta.pages],
    ['Created', meta.created],
    ['Modified', meta.modified],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '')

  return rows.length
    ? rows.map(([k, v]) => `• ${k}: ${v}`)
    : ['• Tidak ada metadata di dalam file.']
}

export function createReport({ filename, text, forensics, watermark }) {
  const { signal } = text
  const score = signal.score
  const repeated = text.repeatedPhrases
  const hidden = forensics.hiddenUnicode

  const reasons = signal.reasons.map((x) => `• ${x}`).join('\n')

  const repeatedText = repeated.length
    ? repeated
        .slice(0, 5)
        .map((x) => `• "${x.phrase}" ×${x.count}`)
        .join('\n')
    : 'Tidak ada pola mencolok.'

  const hiddenText = hidden.length
    ? hidden.map((x) => `⚠️ ${x.name}: ${x.count}`).join('\n')
    : '✅ Tidak ditemukan.'

  return [
    '🛡️ *Omni Zenith DOCUMENT FORENSICS*',
    '',
    `📄 *${filename}*`,
    '━━━━━━━━━━━━━━━━━━',
    '',
    '🤖 *AI-LIKE TEXT SIGNAL*',
    score == null ? '⚪ Tidak cukup data' : `${bar(score)} ${percent(score)}`,
    score == null ? '' : signalLabel(score),
    '',
    '⚠️ Ini analisis heuristic.',
    'Bukan bukti pasti bahwa teks dibuat AI.',
    '',
    '✍️ *TEXT ANALYSIS*',
    `• Words: ${text.words}`,
    `• Sentences: ${text.sentences}`,
    `• Paragraphs: ${text.paragraphs}`,
    `• Vocabulary diversity: ${percent(text.lexicalDiversity)}`,
    `• Sentence variation: ${percent(text.sentenceVariation)}`,
    '',
    '🔎 *INDICATORS*',
    reasons,
    '',
    '🔁 *REPEATED PHRASES*',
    repeatedText,
    '',
    '👻 *HIDDEN UNICODE*',
    hiddenText,
    '',
    '🧬 *AI WATERMARK / PROVENANCE*',
    ...watermarkLines(watermark),
    '',
    '📦 *FILE INFO*',
    `• Type: ${forensics.extension}`,
    `• Size: ${bytes(forensics.size)}`,
    ...metaLines(forensics.meta),
    '',
    '━━━━━━━━━━━━━━━━━━',
    '💡 *Catatan:*',
    'Tidak terdeteksi ≠ pasti tulisan manusia.',
    watermark.note,
    'Metadata gampang diubah/dihapus, jadi bukan bukti.',
  ].join('\n')
}
