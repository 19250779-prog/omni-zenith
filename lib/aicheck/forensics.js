/**
 * File Forensics
 * - ukuran & ekstensi
 * - metadata asli dari dalam dokumen (PDF info / DOCX docProps)
 * - hidden Unicode
 *
 * Catatan: fs.stat() sengaja nggak dipakai buat tanggal, karena file
 * sudah di-download ulang ke folder tmp (tanggalnya = waktu download).
 */

import fs from 'node:fs'
import path from 'node:path'

export function analyzeFile(filePath, meta = {}) {
  return {
    extension: path.extname(filePath).toLowerCase(),
    size: fs.statSync(filePath).size,
    meta,
  }
}

const HIDDEN = [
  ['Zero Width Space', /\u200B/g],
  ['Zero Width Non-Joiner', /\u200C/g],
  ['Zero Width Joiner', /\u200D/g],
  ['Word Joiner', /\u2060/g],
  ['BOM / Zero Width No-Break', /\uFEFF/g],
  ['Left-to-Right Mark', /\u200E/g],
  ['Right-to-Left Mark', /\u200F/g],
  ['Left-to-Right Embedding', /\u202A/g],
  ['Right-to-Left Embedding', /\u202B/g],
  ['Pop Directional Formatting', /\u202C/g],
]

export function detectHiddenUnicode(text) {
  return HIDDEN.map(([name, regex]) => ({
    name,
    count: text.match(regex)?.length || 0,
  })).filter((x) => x.count > 0)
}
