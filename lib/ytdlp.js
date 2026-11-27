/**
 * ╔═════════════════════════════════════════════╗
 * ║                 OMNI ZENITH                  ║
 * ║       Beyond Knowledge, Beyond Limits.        ║
 * ╠═════════════════════════════════════════════╣
 * ║  Intelligent Automation Engine               ║
 * ║  WhatsApp AI • Plugins • Commands            ║
 * ╚═════════════════════════════════════════════╝
 *
 * @name       Omni Zenith
 * @version    2.0.0
 * @runtime    Node.js
 * @platform   WhatsApp
 * @modules    AI, Plugins, Commands & Automation
 * @license    See LICENSE file
 */

import fs from 'fs-extra'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = path.resolve(LIB_DIR, '..')
const LOCAL_BIN_DIR = path.join(PROJECT_ROOT, 'bin')
const LOCAL_BIN_NAME = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
const LOCAL_BIN_PATH = path.join(LOCAL_BIN_DIR, LOCAL_BIN_NAME)

const ENV_BIN = (process.env.QIRO_YTDLP_PATH || '').trim()
const YTDLP_TIMEOUT = Number(process.env.QIRO_YTDLP_TIMEOUT_MS) || 120000

const FALLBACK_PATHS = [
  LOCAL_BIN_PATH,
  path.join(os.homedir(), '.local', 'bin', 'yt-dlp'),
  path.join(os.homedir(), 'Library', 'Python', '3.13', 'bin', 'yt-dlp'),
  '/usr/local/bin/yt-dlp',
]

const RELEASE_ASSETS = {
  linux: { x64: 'yt-dlp_linux', arm64: 'yt-dlp_linux_aarch64' },
  darwin: { x64: 'yt-dlp_macos', arm64: 'yt-dlp_macos' },
  win32: { x64: 'yt-dlp.exe' },
}
const RELEASE_ASSET = RELEASE_ASSETS[process.platform]?.[process.arch]

let readyPromise = null

function runCommand(command, args = [], timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    let proc
    try {
      proc = spawn(command, args, { windowsHide: true })
    } catch (err) {
      reject(err)
      return
    }

    let stdout = ''
    let stderr = ''

    const timer = setTimeout(() => {
      proc.kill('SIGKILL')
      reject(new Error(`${command} timeout.`))
    }, timeoutMs)

    proc.stdout?.on('data', chunk => { stdout += chunk.toString() })
    proc.stderr?.on('data', chunk => { stderr += chunk.toString() })

    proc.on('error', err => {
      clearTimeout(timer)
      reject(err)
    })

    proc.on('close', code => {
      clearTimeout(timer)
      if (code === 0) resolve({ stdout, stderr })
      else reject(new Error((stderr || stdout).trim().slice(-500) || `${command} keluar dengan kode ${code}`))
    })
  })
}

async function commandWorks(command, args = ['--version']) {
  try {
    await runCommand(command, args, 15000)
    return true
  } catch {
    return false
  }
}

async function downloadStandaloneBinary() {
  if (!RELEASE_ASSET) {
    throw new Error(`Tidak ada binary standalone yt-dlp untuk platform ${process.platform}/${process.arch}.`)
  }

  const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${RELEASE_ASSET}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 120000)

  let res
  try {
    res = await fetch(url, { redirect: 'follow', signal: controller.signal })
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error('Unduhan yt-dlp timeout.')
    throw e
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) throw new Error(`Gagal mengunduh yt-dlp (HTTP ${res.status}).`)
  const buf = Buffer.from(await res.arrayBuffer())

  const targets = [
    LOCAL_BIN_PATH,
    path.join(os.tmpdir(), `Omni Zenith-${LOCAL_BIN_NAME}`),
  ]

  let lastError = null
  for (const target of targets) {
    try {
      await fs.ensureDir(path.dirname(target))
      await fs.writeFile(target, buf, { mode: 0o755 })
      await fs.chmod(target, 0o755).catch(() => {})
      if (await commandWorks(target)) return target
      lastError = new Error('Binary hasil unduhan tidak bisa dijalankan.')
    } catch (err) {
      lastError = err
    }
  }

  throw lastError || new Error('Gagal menyimpan binary yt-dlp.')
}

async function pipInstall() {
  const attempts = [
    ['pip', ['install', '--break-system-packages', '-U', 'yt-dlp']],
    ['pip', ['install', '--user', '--break-system-packages', '-U', 'yt-dlp']],
    ['pip3', ['install', '--break-system-packages', '-U', 'yt-dlp']],
    ['python3', ['-m', 'pip', 'install', '--break-system-packages', '-U', 'yt-dlp']],
    ['python', ['-m', 'pip', 'install', '--break-system-packages', '-U', 'yt-dlp']],
  ]

  let lastError = null

  for (const [command, args] of attempts) {
    try {
      await runCommand(command, args, 180000)

      if (await commandWorks('yt-dlp')) return 'yt-dlp'
      for (const candidate of FALLBACK_PATHS) {
        if (await commandWorks(candidate)) return candidate
      }
    } catch (err) {
      lastError = err
    }
  }

  throw lastError || new Error('pip/python tidak tersedia di server ini.')
}

export function ensureYtDlp() {
  if (readyPromise) return readyPromise

  readyPromise = (async () => {
    if (ENV_BIN) {
      if (await commandWorks(ENV_BIN)) return ENV_BIN
      throw new Error(`yt-dlp tidak ditemukan di QIRO_YTDLP_PATH: ${ENV_BIN}`)
    }

    if (await commandWorks('yt-dlp')) return 'yt-dlp'

    for (const candidate of FALLBACK_PATHS) {
      if (await commandWorks(candidate)) return candidate
    }

    try {
      return await downloadStandaloneBinary()
    } catch (standaloneError) {
      try {
        return await pipInstall()
      } catch (pipError) {
        throw new Error(
          `yt-dlp tidak tersedia & instalasi otomatis gagal. `
          + `Unduhan langsung: ${standaloneError.message} — `
          + `Lewat pip: ${pipError.message}`
        )
      }
    }
  })().catch(err => {
    readyPromise = null
    throw err
  })

  return readyPromise
}

export async function runYtDlp(args, timeoutMs = YTDLP_TIMEOUT) {
  const bin = await ensureYtDlp()

  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { windowsHide: true })
    let stderr = ''

    const timer = setTimeout(() => {
      proc.kill('SIGKILL')
      reject(new Error('yt-dlp timeout.'))
    }, timeoutMs)

    proc.stderr?.on('data', chunk => { stderr += chunk.toString() })

    proc.on('error', err => {
      clearTimeout(timer)
      reject(err.code === 'ENOENT' ? new Error('yt-dlp tidak terpasang.') : err)
    })

    proc.on('close', code => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else reject(new Error(stderr.trim().slice(-300) || `yt-dlp keluar dengan kode ${code}`))
    })
  })
}

let ffmpegInstallerPath = null

export async function getFfmpegBinPath() {
  if (ffmpegInstallerPath === null) {
    try {
      const { default: installer } = await import('@ffmpeg-installer/ffmpeg')
      ffmpegInstallerPath = installer.path
    } catch {
      ffmpegInstallerPath = ''
    }
  }

  return ffmpegInstallerPath
}

export async function getFfmpegLocationArgs() {
  const bin = await getFfmpegBinPath()
  return bin ? ['--ffmpeg-location', bin] : []
}

export function ytdlpSizeArg(bytes) {
  return `${Math.max(1, Math.floor(bytes / (1024 * 1024)))}M`
}

// timeout diskalakan dengan ukuran file — 100MB butuh >120s di koneksi lambat
function timeoutUnduh(maxBytes) {
  const estimasi = Math.ceil((Number(maxBytes) || 0) / (400 * 1024)) * 1000
  return Math.min(600000, Math.max(YTDLP_TIMEOUT, estimasi))
}

function estimasiBytes(f, durasiDetik) {
  const langsung = Number(f?.filesize ?? f?.filesize_approx ?? 0)
  if (langsung > 0) return langsung
  const tbr = Number(f?.tbr || 0) // kbps -> bytes/detik = tbr * 125
  if (tbr > 0 && durasiDetik > 0) return Math.ceil(tbr * 125 * durasiDetik)
  return 0
}

const isAvc = vcodec => /^(avc1|avc3|h264)/i.test(String(vcodec || ''))
const isMp4Audio = acodec => /mp4a|aac/i.test(String(acodec || ''))

// Pilih format_id terbaik yang muat di maxBytes + maxHeight.
// Prioritaskan avc1+AAC (pasti ke-mux ke mp4 walau ffmpeg lama),
// lalu tinggi tertinggi, lalu ukuran terkecil.
function pilihFormatYoutube(info, maxHeight, maxBytes) {
  const formats = Array.isArray(info?.formats) ? info.formats : []
  if (!formats.length) return null

  const durasi = Number(info?.duration) || 0
  const budget = Math.floor(maxBytes * 0.9)

  const vids = formats.filter(f =>
    f?.vcodec && f.vcodec !== 'none' && f.format_id &&
    !/storyboard/i.test(f.format_note || '')
  )
  const auds = formats.filter(f =>
    f?.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none') && f.format_id
  )
  if (!vids.length) return null

  const audM4a = auds.filter(f => isMp4Audio(f.acodec) || /m4a/i.test(f.ext || ''))
  const poolAudio = audM4a.length ? audM4a : auds
  const audio = [...poolAudio].sort((a, b) =>
    (Number(b.abr || b.tbr || 0) - Number(a.abr || a.tbr || 0)) ||
    (estimasiBytes(b, durasi) - estimasiBytes(a, durasi))
  )[0] || null
  const audioSize = audio ? estimasiBytes(audio, durasi) : 0

  const kandidat = []
  for (const v of vids) {
    if (maxHeight && maxHeight < 9000 && Number(v.height || 0) > maxHeight) continue
    const digabung = v.acodec && v.acodec !== 'none'
    const aman = isAvc(v.vcodec) && (digabung ? isMp4Audio(v.acodec) : true)
    const size = estimasiBytes(v, durasi) + (digabung ? 0 : audioSize)
    if (size <= 0) continue
    kandidat.push({ v, size, digabung, aman })
  }
  if (!kandidat.length) return null

  kandidat.sort((a, b) =>
    (Number(b.aman) - Number(a.aman)) ||
    (Number(b.v.height || 0) - Number(a.v.height || 0)) ||
    (a.size - b.size)
  )

  const muat = kandidat.find(k => k.size <= budget)
  if (!muat) {
    const err = new Error(
      `Video terlalu besar untuk batas ${Math.floor(maxBytes / 1024 / 1024)} MB — coba kualitas lebih rendah.`
    )
    err.kode = 'TERLALU_BESAR'
    throw err
  }

  return muat.digabung ? muat.v.format_id : `${muat.v.format_id}+${audio.format_id}`
}

async function ytDlpInfoJson(url) {
  const bin = await ensureYtDlp()
  const { stdout } = await runCommand(
    bin,
    [url, '-J', '--no-playlist', '--no-warnings', '--quiet'],
    90000
  )
  return JSON.parse(stdout)
}

// yt-dlp kadang hasilkan webm/mkv (format 'b' fallback) — cari file apapun
// dengan prefix base, utamakan ekstensi video
async function cariFileHasil(base) {
  const mp4 = `${base}.mp4`
  if (await fs.pathExists(mp4)) return mp4

  const dir = path.dirname(base)
  const prefixFile = `${path.basename(base)}.`
  const files = await fs.readdir(dir).catch(() => [])
  const video = /\.(mp4|webm|mkv|mov|m4v)$/i

  const cocokVideo = files.filter(f =>
    f.startsWith(prefixFile) && video.test(f) && !/\.(part|ytdl)$/i.test(f)
  )
  if (cocokVideo.length) return path.join(dir, cocokVideo.sort()[0])

  const cocokLain = files.filter(f =>
    f.startsWith(prefixFile) && !/\.(part|ytdl|tmp)$/i.test(f)
  )
  return cocokLain.length ? path.join(dir, cocokLain.sort()[0]) : null
}

async function remuxKeMp4(input) {
  const bin = await getFfmpegBinPath()
  if (!bin) return input

  const out = input.replace(/\.[^.]+$/, '') + '.mp4'
  try {
    await runCommand(bin, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-i', input,
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
      out,
    ], 180000)
    await fs.remove(input).catch(() => {})
    return out
  } catch {
    return input
  }
}

export async function ytDlpInfo() {
  try {
    const bin = await ensureYtDlp()
    const { stdout } = await runCommand(bin, ['--version'], 15000)
    return { bin, versi: stdout.trim().split('\n')[0] }
  } catch (err) {
    return { bin: '', error: err?.message || String(err) }
  }
}

export async function ffmpegInfo() {
  const installer = await getFfmpegBinPath()
  const dariEnv = (process.env.FFMPEG_BIN || '').trim()
  const bin = dariEnv || installer || 'ffmpeg'

  try {
    const { stdout } = await runCommand(bin, ['-hide_banner', '-version'], 15000)
    const baris = stdout.trim().split('\n')[0]
    return {
      bin,
      versi: baris.match(/version\s+(\S+)/)?.[1] || baris.slice(0, 40),
      dari: dariEnv ? 'FFMPEG_BIN' : (installer ? 'installer npm' : 'PATH sistem'),
    }
  } catch (err) {
    return { bin, versi: '', error: err?.message || String(err) }
  }
}

export function ytdlpTempBase(prefix = 'Omni Zenith') {
  return path.join(os.tmpdir(), `${prefix}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}`)
}

export async function ytDlpExtractAudio(url, max, { prefix = 'Omni Zenith' } = {}) {
  const base = ytdlpTempBase(prefix)
  const ffmpegArgs = await getFfmpegLocationArgs()

  await runYtDlp([
    url,
    '-x', '--audio-format', 'mp3', '--audio-quality', '128K',
    '-f', 'bestaudio/best',
    '--max-filesize', ytdlpSizeArg(max),
    '--no-playlist', '--no-warnings', '--quiet',
    ...ffmpegArgs,
    '-o', `${base}.%(ext)s`,
  ], timeoutUnduh(max))

  const file = `${base}.mp3`
  if (!(await fs.pathExists(file))) throw new Error('yt-dlp tidak menghasilkan file audio.')

  const stat = await fs.stat(file)
  if (stat.size > max) {
    await fs.remove(file).catch(() => {})
    throw new Error('Ukuran audio terlalu besar.')
  }

  return file
}

export async function ytDlpDownloadVideo(url, max, { prefix = 'Omni Zenith', maxHeight = 720 } = {}) {
  const base = ytdlpTempBase(prefix)
  const ffmpegArgs = await getFfmpegLocationArgs()

  // Pilih format berdasarkan filesize dulu (yt-dlp -J), fallback ke selector lama
  let format = null
  try {
    const info = await ytDlpInfoJson(url)
    format = pilihFormatYoutube(info, maxHeight, max)
  } catch {
    format = null
  }

  if (!format) {
    // h264/aac lebih dulu: ffmpeg bundel (build 2018) gagal mux AV1/VP9/Opus ke mp4
    format = maxHeight
      ? `bv*[height<=${maxHeight}][vcodec^=avc1]+ba[ext=m4a]/b[height<=${maxHeight}][vcodec^=avc1]/bv*[height<=${maxHeight}]+ba/b[height<=${maxHeight}]/b`
      : 'bv*[vcodec^=avc1]+ba[ext=m4a]/b[vcodec^=avc1]/bv*+ba/b'
  }

  await runYtDlp([
    url,
    '-f', format,
    '--merge-output-format', 'mp4',
    '--remux-video', 'mp4',
    '--max-filesize', ytdlpSizeArg(max),
    '--no-playlist', '--no-warnings', '--quiet',
    ...ffmpegArgs,
    '-o', `${base}.%(ext)s`,
  ], timeoutUnduh(max))

  let file = await cariFileHasil(base)
  if (!file) throw new Error('yt-dlp tidak menghasilkan file video.')
  if (!/\.mp4$/i.test(file)) file = await remuxKeMp4(file)

  const stat = await fs.stat(file)
  if (stat.size > max) {
    await fs.remove(file).catch(() => {})
    throw new Error('Ukuran video terlalu besar.')
  }

  return file
}

export async function ytDlpDownloadBest(url, max, { prefix = 'Omni Zenith' } = {}) {
  const base = ytdlpTempBase(prefix)
  const ffmpegArgs = await getFfmpegLocationArgs()

  let format = null
  try {
    const info = await ytDlpInfoJson(url)
    format = pilihFormatYoutube(info, 0, max)
  } catch {
    format = null
  }

  await runYtDlp([
    url,
    '-f', format || 'best',
    '--merge-output-format', 'mp4',
    '--remux-video', 'mp4',
    '--max-filesize', ytdlpSizeArg(max),
    '--no-playlist', '--no-warnings', '--quiet',
    ...ffmpegArgs,
    '-o', `${base}.%(ext)s`,
  ], timeoutUnduh(max))

  let file = await cariFileHasil(base)
  if (!file) throw new Error('yt-dlp tidak menghasilkan file output.')
  if (!/\.mp4$/i.test(file)) file = await remuxKeMp4(file)

  const stat = await fs.stat(file)
  if (stat.size > max) {
    await fs.remove(file).catch(() => {})
    throw new Error('Ukuran video terlalu besar.')
  }

  return file
}