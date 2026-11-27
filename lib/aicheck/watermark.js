/**
 * AI Watermark / Provenance
 *
 * Aturan: cuma lapor "ketemu" kalau ada bukti nyata dari tool yang bisa
 * memverifikasi. Kalau nggak bisa diverifikasi, statusnya dibilang apa adanya.
 *
 * Status:
 *   FOUND           ketemu & terbaca oleh tool
 *   NOT_FOUND       tool jalan, tapi nggak ada datanya di file
 *   NOT_VERIFIABLE  secara teknis nggak bisa dicek dari sini
 *   NOT_SUPPORTED   format file ini nggak dicek
 *   UNAVAILABLE     tool-nya belum ter-install di server
 *   ERROR           tool gagal jalan
 */

import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

const AI_SOURCE_TYPES = ['trainedAlgorithmicMedia', 'compositeWithTrainedAlgorithmicMedia', 'algorithmicMedia']

/* ───────── C2PA (Content Credentials) via c2patool ───────── */

function summarizeManifest(data) {
  const manifests = data?.manifests || {}
  const active = manifests[data?.active_manifest] || Object.values(manifests)[0] || {}

  const generator =
    active.claim_generator_info?.[0]?.name ||
    String(active.claim_generator || '').split(' ')[0] ||
    null

  const issuer = active.signature_info?.issuer || null

  let aiSource = false
  for (const a of active.assertions || []) {
    if (!String(a?.label || '').startsWith('c2pa.actions')) continue
    for (const act of a?.data?.actions || []) {
      const dst = String(act?.digitalSourceType || '')
      if (AI_SOURCE_TYPES.some((t) => dst.includes(t))) aiSource = true
    }
  }

  const state =
    data?.validation_state ||
    (Array.isArray(data?.validation_status) && data.validation_status.length ? 'Invalid' : null)

  return { generator, issuer, aiSource, state }
}

async function checkC2pa(filePath) {
  const ext = path.extname(filePath).toLowerCase()

  if (ext !== '.pdf') {
    return {
      name: 'C2PA',
      status: 'NOT_SUPPORTED',
      detail: 'Dicek cuma untuk PDF (format dokumen lain nggak didukung tool-nya).',
    }
  }

  const bin = (process.env.C2PATOOL_PATH || 'c2patool').trim()

  try {
    const { stdout } = await run(bin, [filePath], { timeout: 20000, maxBuffer: 10 * 1024 * 1024 })
    const s = summarizeManifest(JSON.parse(stdout))

    const parts = []
    if (s.generator) parts.push(`dibuat dengan: ${s.generator}`)
    if (s.issuer) parts.push(`penanda tangan: ${s.issuer}`)
    if (s.state) parts.push(`validasi: ${s.state}`)
    if (s.aiSource) parts.push('ditandai sebagai konten AI')

    return {
      name: 'C2PA',
      status: 'FOUND',
      detail: parts.join(' • ') || 'Content Credentials ada di file ini.',
    }
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return {
        name: 'C2PA',
        status: 'UNAVAILABLE',
        detail: 'c2patool belum ter-install di server, jadi C2PA nggak dicek.',
      }
    }

    const msg = `${err?.stderr || ''} ${err?.stdout || ''} ${err?.message || ''}`

    if (/no claim|no jumbf|no c2pa|no manifest|not found/i.test(msg)) {
      return {
        name: 'C2PA',
        status: 'NOT_FOUND',
        detail: 'Nggak ada Content Credentials di file ini (gampang hilang kalau file diedit/di-export ulang).',
      }
    }

    return {
      name: 'C2PA',
      status: 'ERROR',
      detail: `c2patool gagal: ${msg.trim().slice(0, 120) || 'unknown'}`,
    }
  }
}

/* ───────── watermark teks ───────── */

function synthIdText() {
  return {
    name: 'Gemini SynthID',
    status: 'NOT_VERIFIABLE',
    detail:
      'Detektor SynthID Text butuh kunci watermark, dan kunci produksi Gemini nggak dipublikasikan. Verifier resmi Google masih pilot/terbatas.',
  }
}

function claudeText() {
  return {
    name: 'Claude',
    status: 'NOT_VERIFIABLE',
    detail: 'Nggak ada detector watermark publik/resmi yang diketahui.',
  }
}

export async function analyzeWatermark({ filePath }) {
  return {
    checks: [await checkC2pa(filePath), synthIdText(), claudeText()],
    note:
      'Hasil "tidak ketemu" / "tidak bisa diverifikasi" bukan bukti tulisan manusia, dan bukan bukti watermark nggak ada.',
  }
}
