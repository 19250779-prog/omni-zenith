/**
 * lib/media-tools.js — helper bersama buat plugin media
 * (ffmpeg spawn, temp file, decode PCM, util warna).
 */

import { spawn } from 'node:child_process'
import fs from 'fs-extra'
import path from 'path'
import os from 'node:os'
import crypto from 'node:crypto'
import { getFfmpegBinPath } from './ytdlp.js'

const TMP_DIR = path.join(os.tmpdir(), 'Omni Zenith-media')

export async function tulisTemp(buffer, ext = 'bin') {
  await fs.ensureDir(TMP_DIR)
  const nama = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`
  const penuh = path.join(TMP_DIR, nama)
  await fs.writeFile(penuh, buffer)
  return penuh
}

export function tempPath(ext = 'bin') {
  // CATATAN: cuma bikin path; folder dibikin sinkron biar ffmpeg spawn gak gagal
  fs.ensureDirSync(TMP_DIR)
  const nama = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`
  return path.join(TMP_DIR, nama)
}

export async function bersihTemp(...files) {
  for (const f of files) {
    if (f) await fs.remove(f).catch(() => { })
  }
}

export async function jalankanFfmpeg(args, opts = {}) {
  const bin = (await getFfmpegBinPath()) || process.env.FFMPEG_BIN || 'ffmpeg'

  return await new Promise((resolve, reject) => {
    const proc = spawn(bin, ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
      windowsHide: true,
      ...opts,
    })

    let err = ''
    proc.stderr?.on('data', (c) => { err += c.toString() })
    proc.on('error', (e) => reject(new Error(`ffmpeg tidak tersedia: ${e.message}`)))
    proc.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(err.trim().slice(-300) || `ffmpeg keluar dengan kode ${code}`))
    })
  })
}

/**
 * Decode audio/video jadi PCM 16-bit mono 44100Hz (buffer mentah).
 * Berguna buat waveform & analisis audio.
 */
export async function decodePcm(buffer, ext = 'mp3') {
  const bin = (await getFfmpegBinPath()) || process.env.FFMPEG_BIN || 'ffmpeg'
  const masuk = await tulisTemp(buffer, ext)

  try {
    return await new Promise((resolve, reject) => {
      const proc = spawn(
        bin,
        ['-hide_banner', '-loglevel', 'error', '-i', masuk, '-vn', '-f', 's16le', '-ac', '1', '-ar', '44100', 'pipe:1'],
        { windowsHide: true }
      )

      const stdoutChunks = []
      let err = ''
      proc.stdout?.on('data', (c) => stdoutChunks.push(c))
      proc.stderr?.on('data', (c) => { err += c.toString() })
      proc.on('error', (e) => reject(new Error(`ffmpeg tidak tersedia: ${e.message}`)))
      proc.on('close', (code) => {
        if (code === 0) resolve(Buffer.concat(stdoutChunks))
        else reject(new Error(err.trim().slice(-200) || `ffmpeg keluar dengan kode ${code}`))
      })
    })
  } finally {
    await bersihTemp(masuk)
  }
}

/* ============================ util warna ============================ */
export function rgbKeHex(r, g, b) {
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

export function hexKeRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

export function rgbKeHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255
  const maks = Math.max(r, g, b), min = Math.min(r, g, b)
  const l = (maks + min) / 2
  if (maks === min) return { h: 0, s: 0, l: Math.round(l * 100) }
  const d = maks - min
  const s = l > 0.5 ? d / (2 - maks - min) : d / (maks + min)
  let h
  switch (maks) {
    case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break
    case g: h = ((b - r) / d + 2) / 6; break
    default: h = ((r - g) / d + 4) / 6
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) }
}

/** Nama warna kasar berdasarkan hue, buat label palette. */
export function namaWarna({ h, s, l }) {
  if (l < 8) return 'hitam'
  if (l > 93 && s < 12) return 'putih'
  if (s < 12) return l > 70 ? 'abu muda' : l > 40 ? 'abu-abu' : 'abu gelap'
  if (h < 15 || h >= 345) return l > 65 ? 'merah muda' : 'merah'
  if (h < 40) return l > 60 ? 'oranye muda' : 'oranye/cokelat'
  if (h < 70) return 'kuning'
  if (h < 160) return 'hijau'
  if (h < 200) return 'cyan'
  if (h < 250) return 'biru'
  if (h < 290) return 'ungu'
  if (h < 345) return 'merah muda'
  return 'merah'
}

export function formatDetik(detik) {
  const d = Math.max(0, Number(detik) || 0)
  const m = Math.floor(d / 60)
  const s = Math.floor(d % 60)
  return m ? `${m}:${String(s).padStart(2, '0')}` : `0:${String(s).padStart(2, '0')}`
}