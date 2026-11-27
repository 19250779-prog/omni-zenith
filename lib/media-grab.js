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
import { fetchBuffer } from './http.js'
import { ytDlpExtractAudio, ytDlpDownloadVideo, getFfmpegBinPath } from './ytdlp.js'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36'

export const BATAS = {
  video: 200 * 1024 * 1024,
  audio: 100 * 1024 * 1024,
  gambar: 30 * 1024 * 1024,
}

// Peta kualitas -> batas tinggi video (teknik Haruna-Bot)
export const KUALITAS = {
  best: 99999,
  max: 99999,
  2160: 2160,
  1440: 1440,
  1080: 1080,
  720: 720,
  480: 480,
  360: 360,
}

const API_FAA = 'https://api-faa.my.id/faa'

function instanceCobalt() {
  const raw = (process.env.QIRO_COBALT_URL || process.env.COBALT_API_URL || '').trim()
  return raw ? raw.replace(/\/+$/, '') : ''
}

const PLATFORM = [
  { id: 'youtube', label: 'YouTube', hosts: ['youtube.com', 'youtu.be', 'youtubetracker.com'], referer: 'https://www.youtube.com/' },
  { id: 'tiktok', label: 'TikTok', hosts: ['tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com', 'douyin.com'], referer: 'https://www.tiktok.com/' },
  { id: 'instagram', label: 'Instagram', hosts: ['instagram.com', 'instagr.am'], referer: 'https://www.instagram.com/' },
  { id: 'facebook', label: 'Facebook', hosts: ['facebook.com', 'fb.watch', 'fb.com', 'm.me'], referer: 'https://www.facebook.com/' },
  { id: 'twitter', label: 'X / Twitter', hosts: ['twitter.com', 'x.com', 'vxtwitter.com', 'fxtwitter.com'], referer: 'https://twitter.com/' },
]

export function deteksiPlatform(input) {
  let url
  try {
    url = new URL(String(input).trim())
  } catch {
    return null
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const found = PLATFORM.find(p => p.hosts.some(h => host === h || host.endsWith(`.${h}`)))
  if (!found) return null

  return { ...found, url }
}

export function rapikanUrl(input) {
  const info = deteksiPlatform(input)
  if (!info) return String(input || '').trim()

  const u = info.url

  if (info.id === 'youtube') {
    const id = u.hostname.includes('youtu.be')
      ? u.pathname.slice(1).split('/')[0]
      : u.searchParams.get('v')
    if (id) return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`
  }

  if (info.id === 'twitter') {
    const id = u.pathname.match(/status(?:es)?\/(\d+)/)?.[1]
    if (id) return `https://twitter.com/i/status/${id}`
  }

  return u.toString()
}

export function ambilTautan(teks) {
  const cocok = String(teks || '').match(/https?:\/\/\S+/i)
  return cocok ? cocok[0].replace(/[),.;'"]+$/, '') : ''
}

function tempPath(ext) {
  return path.join(os.tmpdir(), `Omni Zenith-mg-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`)
}

async function tulisTemp(buffer, ext) {
  const file = tempPath(ext)
  await fs.writeFile(file, buffer)
  return file
}

function ekstensiDari(url, contentType = '') {
  const dariHeader = String(contentType).split(';')[0].trim().toLowerCase()
  const peta = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/ogg': 'ogg',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  }
  if (peta[dariHeader]) return peta[dariHeader]

  const dariUrl = String(url).split('?')[0].match(/\.(mp4|webm|mov|m4v|mp3|m4a|ogg|jpg|jpeg|png|webp|gif)$/i)
  const ext = dariUrl ? dariUrl[1].toLowerCase() : 'mp4'
  return ext === 'jpeg' ? 'jpg' : ext
}

export function namaFile(judul, ext, fallback = 'Omni Zenith') {
  const bersih = String(judul || '')
    .replace(/[<>:"/\\|?*\x00-\x1F@#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .replace(/\.+$/, '')

  return `${bersih || fallback}.${ext}`
}

async function requestJson(url, { headers = {}, timeoutMs = 25000, method = 'GET', body } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const r = await fetch(url, {
      method,
      body,
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': UA, Accept: 'application/json', 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8', ...headers },
    })

    const text = await r.text()
    if (!r.ok) throw new Error(`HTTP ${r.status} ${text.slice(0, 120).replace(/\s+/g, ' ').trim()}`)

    try {
      return JSON.parse(text)
    } catch {
      throw new Error(`respons bukan JSON (${text.slice(0, 80).replace(/\s+/g, ' ')})`)
    }
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error('timeout')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

// Ambil URL media dari bentuk JSON API yang beda-beda (tembok FB/IG/TT response)
function cariMediaUrl(data, { utamakan = [] } = {}) {
  const video = []
  const gambar = []
  const skor = new Map()
  const seen = new Set()

  const jalan = (node, key = '', dalam = 0) => {
    if (!node || dalam > 9) return

    if (typeof node === 'string') {
      const s = node.replace(/\\\//g, '/')
      if (!/^https?:\/\//i.test(s) || seen.has(s)) return

      const isVideo = /\.(mp4|m4v|webm|mov)(\?|$)/i.test(s) || /video|play|nowm|hdplay/i.test(key)
      const isImage = /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(s) || /thumb|cover|image|photo/i.test(key)

      if (!isVideo && !isImage) return
      seen.add(s)

      let poin = 0
      if (utamakan.some(u => String(key).toLowerCase().includes(u))) poin += 40
      if (/hd|nowm|nowatermark|best/i.test(key)) poin += 20
      if (/wm_watermark|watermark|preview|thumb|cover|icon/i.test(key)) poin -= 25
      if (/\.mp4(\?|$)/i.test(s)) poin += 10

      const keranjang = isVideo ? video : gambar
      keranjang.push(s)
      skor.set(s, poin)
      return
    }

    if (Array.isArray(node)) {
      for (const item of node) jalan(item, key, dalam + 1)
      return
    }

    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) jalan(v, k, dalam + 1)
    }
  }

  jalan(data)

  const urut = arr => [...arr].sort((a, b) => (skor.get(b) || 0) - (skor.get(a) || 0))

  return {
    video: urut(video),
    gambar: urut(gambar),
  }
}

async function unduhKeFile(url, { referer, max, tipe = 'video' }) {
  const { buffer, contentType } = await fetchBuffer(url, {
    timeout: 180000,
    maxBytes: max,
    headers: {
      'User-Agent': UA,
      Accept: tipe === 'image' ? 'image/*,*/*' : 'video/mp4,video/*,audio/*,*/*',
      Referer: referer,
    },
  })

  if (!buffer?.length) throw new Error('file kosong')

  const ext = ekstensiDari(url, contentType)
  const file = await tulisTemp(buffer, ext)
  return { file, ext, ukuran: buffer.length }
}

async function keMp3(file) {
  const installerPath = await getFfmpegBinPath()
  const bin = installerPath || 'ffmpeg'
  const out = tempPath('mp3')

  await new Promise((resolve, reject) => {
    const proc = spawn(bin, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-i', file,
      '-vn', '-c:a', 'libmp3lame', '-b:a', '128k',
      out,
    ], { windowsHide: true })

    let err = ''
    proc.stderr?.on('data', c => { err += c.toString() })
    proc.on('error', e => reject(new Error(`ffmpeg tidak tersedia: ${e.message}`)))
    proc.on('close', code => {
      if (code === 0) resolve()
      else reject(new Error(err.trim().slice(-200) || `ffmpeg keluar dengan kode ${code}`))
    })
  })

  await fs.remove(file).catch(() => {})
  return out
}

/* ============ SUMBER PER PLATFORM ============ */

const sumberYtDlp = {
  nama: 'yt-dlp',
  async jalan(ctx) {
    if (ctx.audio) {
      const file = await ytDlpExtractAudio(ctx.url, ctx.max, { prefix: ctx.prefix })
      return { media: [{ type: 'audio', file }] }
    }

    const file = await ytDlpDownloadVideo(ctx.url, ctx.max, { prefix: ctx.prefix, maxHeight: ctx.maxHeight })
    return { media: [{ type: 'video', file }] }
  },
}

const sumberTikwm = {
  nama: 'tikwm',
  async jalan(ctx) {
    const d = await requestJson(`https://www.tikwm.com/api/?url=${encodeURIComponent(ctx.asli)}&hd=1`)
    if (d?.code !== 0 || !d?.data) throw new Error(d?.msg || 'tidak ada data')

    const absolut = u => (u ? (String(u).startsWith('http') ? u : `https://www.tikwm.com${u}`) : '')
    const hasil = []

    if (ctx.audio) {
      const musik = absolut(
        typeof d.data.music === 'string'
          ? d.data.music
          : (d.data.music?.play || d.data.music_info?.play)
      )
      if (musik) return { judul: d.data.title, media: [{ type: 'audio', url: musik }] }
    }

    const video = absolut(d.data.hdplay || d.data.play)
    if (video) hasil.push({ type: 'video', url: video })

    if (!hasil.length && Array.isArray(d.data.images) && d.data.images.length) {
      for (const img of d.data.images.slice(0, 10)) hasil.push({ type: 'image', url: absolut(img) })
    }

    if (!hasil.length) throw new Error('URL media tidak ada')
    return { judul: d.data.title, penulis: d.data.author?.nickname, media: hasil }
  },
}

const sumberApiFaaTiktok = {
  nama: 'api-faa tiktok',
  async jalan(ctx) {
    const d = await requestJson(`${API_FAA}/tiktok?url=${encodeURIComponent(ctx.url)}`)
    if (d?.status !== true) throw new Error(d?.message || 'API gagal')

    const media = cariMediaUrl(d.result, { utamakan: ['nowm', 'hd', 'play', 'video'] })
    const gambar = Array.isArray(d.result?.images) ? d.result.images : []

    if (ctx.audio) {
      const musik = media.video.find(u => /music|audio/i.test(u))
      if (musik) return { judul: d.result?.title, media: [{ type: 'audio', url: musik }] }
    }

    if (media.video.length) return { judul: d.result?.title, media: media.video.slice(0, 3).map(url => ({ type: 'video', url })) }
    if (gambar.length) return { judul: d.result?.title, media: gambar.slice(0, 10).map(url => ({ type: 'image', url })) }

    throw new Error('URL media tidak ada')
  },
}

const sumberApiFaaYoutube = {
  nama: 'api-faa youtube',
  async jalan(ctx) {
    const endpoint = ctx.audio ? `${API_FAA}/ytmp3` : `${API_FAA}/ytmp4`
    const d = await requestJson(`${endpoint}?url=${encodeURIComponent(ctx.url)}`)
    if (d?.status !== true) throw new Error(d?.message || d?.result?.msg || 'API gagal')

    const langsung = d.result?.download_url
      || d.result?.audios?.[0]?.url
      || d.result?.audios?.[0]
      || (Array.isArray(d.result?.quality) ? d.result.quality[0]?.url : '')

    const media = langsung
      ? { video: [langsung], gambar: [] }
      : cariMediaUrl(d.result, { utamakan: ['download', 'url', 'quality', 'audio'] })

    const url = media.video[0]
    if (!url) throw new Error('URL media tidak ada')

    return { judul: d.result?.title || d.result?.info?.title, media: [{ type: ctx.audio ? 'audio' : 'video', url }] }
  },
}

// Instagram: halaman embed resmi (sering kena login-wall, tetap dicoba)
const sumberInstagramEmbed = {
  nama: 'instagram embed',
  async jalan(ctx) {
    const kode = ctx.url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i)?.[1]
      || ctx.asli.match(/instagram\.com\/p\/([A-Za-z0-9_-]+)/i)?.[1]
    if (!kode) throw new Error('shortcode tidak ditemukan')

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 25000)
    let html = ''

    try {
      const r = await fetch(`https://www.instagram.com/p/${kode}/embed/captioned/`, {
        signal: controller.signal,
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.5', Referer: 'https://www.instagram.com/' },
      })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      html = await r.text()
    } finally {
      clearTimeout(timer)
    }

    const kandidat = [...html.matchAll(/https:\/\/[^\s"'<>]+?\.(?:jpg|jpeg|png|webp|mp4)(?:[^\s"'<>]*)/gi)]
      .map(x => x[0].replace(/\\\//g, ''))
      .filter(u => /scontent|fbcdn/i.test(u) && !/rsrc\.php|\/static\//i.test(u))

    const unik = [...new Set(kandidat)]
    const video = unik.filter(u => /\.mp4/i.test(u))
    const gambar = unik.filter(u => !/\.mp4/i.test(u))

    const keterangan = html.match(/<div class="Caption"[^>]*>[\s\S]{0,40}?<span>([\s\S]*?)<\/span>/)?.[1]
      ?.replace(/<[^>]+>/g, '').trim()

    const hasil = []
    if (ctx.audio && video.length) hasil.push({ type: 'audio', url: video[0] })
    else if (video.length) hasil.push({ type: 'video', url: video[0] })
    else hasil.push(...gambar.slice(0, 10).map(url => ({ type: 'image', url })))

    if (!hasil.length) {
      throw new Error(/login|checkpoint/i.test(html) ? 'kena login-wall Instagram' : 'media tidak ditemukan')
    }

    return { judul: keterangan || null, media: hasil }
  },
}

// Instagram: foto publik lewat endpoint /media/ (tanpa login, resolusi kecil)
const sumberInstagramMedia = {
  nama: 'instagram media',
  async jalan(ctx) {
    const kode = ctx.url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i)?.[1]
      || ctx.asli.match(/instagram\.com\/(?:p|reel)\/([A-Za-z0-9_-]+)/i)?.[1]
        if (!kode) throw new Error('shortcode tidak ditemukan')

    const meta = await metadataInstagram(ctx.url)
    const hasil = []

    for (const url of [
      `https://www.instagram.com/p/${kode}/media/?size=l`,
      `https://i.instagram.com/p/${kode}/media/`,
    ]) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 25000)

      try {
        const r = await fetch(url, {
          signal: controller.signal,
          headers: { 'User-Agent': UA, Referer: 'https://www.instagram.com/' },
        })
        const tipe = String(r.headers.get('content-type') || '').toLowerCase()

        if (r.ok && tipe.startsWith('image/')) {
          const buffer = Buffer.from(await r.arrayBuffer())
          if (buffer.length > 1024) {
            hasil.push({ type: 'image', buffer, ext: ekstensiDari('', tipe) })
            break
          }
        }

        if (r.ok && tipe.startsWith('video/')) {
          const buffer = Buffer.from(await r.arrayBuffer())
          hasil.push({ type: 'video', buffer, ext: 'mp4' })
          break
        }
      } finally {
        clearTimeout(timer)
      }
    }

    if (!hasil.length) throw new Error('hanya bisa diambil sebagai preview foto (post video kena login-wall)')

    return { judul: meta.judul, penulis: meta.penulis, media: hasil }
  },
}

const OEMBED = {
  youtube: url => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`,
  tiktok: url => `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
  twitter: url => `https://publish.twitter.com/oembed?url=${encodeURIComponent(url)}`,
}

// Metadata ringan (judul + penulis) untuk sumber lokal seperti yt-dlp yang tidak memberi judul
export async function metadataOembed(platform, url) {
  const buat = OEMBED[platform]
  if (!buat) return { judul: null, penulis: null }

  try {
    const d = await requestJson(buat(url), { timeoutMs: 12000 })
    return {
      judul: d?.title ? String(d.title).slice(0, 200) : null,
      penulis: d?.author_name ? String(d.author_name).slice(0, 60) : null,
    }
  } catch {
    return { judul: null, penulis: null }
  }
}

// Instagram: metadata publik lewat oembed (judul + penulis untuk pesan error)
export async function metadataInstagram(url) {
  try {
    const d = await requestJson(`https://www.instagram.com/api/v1/oembed/?url=${encodeURIComponent(url)}&format=json`, { timeoutMs: 15000 })
    return { judul: d?.title ? String(d.title).slice(0, 200) : null, penulis: d?.author_name || null }
  } catch {
    return { judul: null, penulis: null }
  }
}

const sumberX = {
  nama: 'fxtwitter',
  async jalan(ctx) {
    const id = ctx.url.match(/status(?:es)?\/(\d+)/)?.[1] || ctx.asli.match(/status(?:es)?\/(\d+)/)?.[1]
    if (!id) throw new Error('ID tweet tidak ditemukan')

    const d = await requestJson(`https://api.fxtwitter.com/status/${id}`, { timeoutMs: 25000 })
    const t = d?.tweet
    if (!t) throw new Error(d?.message || 'tweet tidak ditemukan')

    const video = (t.media?.videos || []).map(v => ({ type: 'video', url: v.url }))
    const photo = (t.media?.photos || []).map(p => ({ type: 'image', url: p.url }))

    const hasil = ctx.audio && video.length ? [{ type: 'audio', url: video[0].url }] : [...video, ...photo]
    if (!hasil.length) throw new Error('tweet tidak punya media')

    return {
      judul: (t.text || '').slice(0, 200) || null,
      penulis: t.author?.screen_name ? `@${t.author.screen_name}` : null,
      media: hasil.slice(0, 6),
    }
  },
}

const sumberCobalt = {
  nama: 'cobalt',
  async jalan(ctx) {
    const base = instanceCobalt()
    if (!base) throw new Error('QIRO_COBALT_URL belum diset')

    const key = (process.env.QIRO_DOWNLOADER_KEY || '').trim()
    const endpoint = base.endsWith('/api/json') ? base : `${base}/`

    const payload = ctx.audio
      ? { url: ctx.url, downloadMode: 'audio', audioFormat: 'mp3', audioBitrate: '128', filenameStyle: 'basic' }
      : { url: ctx.url, downloadMode: 'auto', videoQuality: String(ctx.maxHeight > 2000 ? 'best' : ctx.maxHeight), youtubeVideoCodec: 'h264', filenameStyle: 'basic' }

    const d = await requestJson(endpoint, {
      method: 'POST',
      timeoutMs: 45000,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(key ? { Authorization: `Api-Key ${key}` } : {}),
      },
      body: JSON.stringify(payload),
    })

    const url = d?.status === 'picker' ? d?.picker?.[0]?.url : d?.url
    if (!url) throw new Error(`status ${d?.status || 'kosong'}`)

    return { media: [{ type: ctx.audio ? 'audio' : 'video', url }] }
  },
}

const RANTAI = {
  youtube: [sumberYtDlp, sumberApiFaaYoutube, sumberCobalt],
  tiktok: [sumberTikwm, sumberYtDlp, sumberApiFaaTiktok, sumberCobalt],
  instagram: [sumberYtDlp, sumberInstagramMedia, sumberInstagramEmbed, sumberCobalt],
  facebook: [sumberYtDlp, sumberCobalt],
  twitter: [sumberX, sumberYtDlp, sumberCobalt],
}

function tentukanKualitas(input) {
  const kata = String(input || '').toLowerCase().trim()
  if (['audio', 'mp3', 'sound', 'suara'].includes(kata)) return { audio: true, maxHeight: KUALITAS[720] }
  if (KUALITAS[kata]) return { audio: false, maxHeight: KUALITAS[kata] }
  return { audio: false, maxHeight: KUALITAS[720] }
}

export function parseOpsi(args = []) {
  const link = args.map(a => ambilTautan(a)).find(Boolean) || ''
  const lain = args.filter(a => !/https?:\/\//i.test(a))
  const opsi = tentukanKualitas(lain.find(a => KUALITAS[String(a).toLowerCase()] || ['audio', 'mp3', 'suara'].includes(String(a).toLowerCase())))
  return { link, ...opsi }
}

/**
 * Unduh media dari link apa pun yang didukung.
 * @returns {Promise<{platform, label, judul, penulis, sumber, media: Array<{type,file,ukuran,ext}>}>}
 */
export async function unduh(input, { kualitas = '720', audio = false, max, prefix = 'Omni Zenith-save', maxHeight } = {}) {
  const info = deteksiPlatform(input)
  if (!info) {
    throw new Error(`Link tidak dikenal. Yang didukung: ${PLATFORM.map(p => p.label).join(', ')}.`)
  }

  const ops = maxHeight != null ? { audio, maxHeight } : tentukanKualitas(kualitas)
  const wantAudio = audio || ops.audio
  const batas = max || (wantAudio ? BATAS.audio : BATAS.video)

  const ctx = {
    asli: String(input).trim(),
    url: rapikanUrl(input),
    platform: info.id,
    audio: wantAudio,
    maxHeight: ops.maxHeight,
    max: batas,
    prefix,
  }

  // cobalt baru ikut dicoba kalau instance-nya beneran disetup — kalau tidak,
  // daftar error cuma jadi penuh tulisan "belum diset"
  const rantai = (RANTAI[info.id] || []).filter(s => s !== sumberCobalt || instanceCobalt())
  const gagal = []

  for (const sumber of rantai) {
    try {
      const hasil = await sumber.jalan(ctx)
      if (!hasil?.media?.length) continue

      const media = []
      for (const item of hasil.media) {
        let file = item.file
        let ext = file ? path.extname(file).slice(1) : 'mp4'
        let ukuran = 0

        if (!file && item.buffer) {
          ext = item.ext || ekstensiDari('', item.mime || '')
          file = await tulisTemp(item.buffer, ext)
          ukuran = item.buffer.length
        }

        if (!file && item.url) {
          const unduhHasil = await unduhKeFile(item.url, { referer: info.referer, max: item.type === 'image' ? BATAS.gambar : batas, tipe: item.type })
                    file = unduhHasil.file
          ext = unduhHasil.ext
          ukuran = unduhHasil.ukuran
        }

        if (!file) continue

        if (file) {
          const stat = await fs.stat(file).catch(() => null)
          ukuran = stat?.size || ukuran
          if (ukuran > batas) {
            await fs.remove(file).catch(() => {})
            throw new Error(`Ukuran media terlalu besar (${Math.ceil(ukuran / 1024 / 1024)} MB).`)
          }
        }

        let tipe = item.type === 'image' ? 'image' : (item.type === 'audio' || wantAudio ? 'audio' : 'video')

        if (wantAudio && tipe !== 'image' && !/mp3|m4a|ogg|opus|aac|wav/i.test(ext)) {
          file = await keMp3(file)
          ext = 'mp3'
          tipe = 'audio'
          ukuran = (await fs.stat(file).catch(() => null))?.size || ukuran
        }

        media.push({ type: tipe, file, ext, ukuran })
      }

      if (!media.length) continue

      let judul = hasil.judul || null
      let penulis = hasil.penulis || null

      if (!judul) {
        const meta = await metadataOembed(info.id, ctx.url)
        judul = meta.judul
        penulis = penulis || meta.penulis
      }

      return {
        platform: info.id,
        label: info.label,
        judul,
        penulis,
        sumber: sumber.nama,
        url: ctx.url,
        media,
      }
    } catch (e) {
      gagal.push(`${sumber.nama}: ${e.message}`.slice(0, 180))
    }
  }

  const meta = info.id === 'instagram' ? await metadataInstagram(ctx.url) : {}
  const error = new Error(`Semua sumber gagal.\n${gagal.slice(0, 5).map(g => `• ${g}`).join('\n')}`)
  error.platform = info.id
  error.label = info.label
  error.detail = gagal
  error.judul = meta.judul || null
  error.penulis = meta.penulis || null
  throw error
}

export async function bersihkan(hasil) {
  if (!hasil?.media) return
  await Promise.all(hasil.media.map(item => fs.remove(item.file).catch(() => {})))
}

export function kotak(judul, baris = []) {
  return ['╭──────────', `│ ${judul}`, '├──────────', ...baris.map(b => `│ ${b}`), '╰──────────'].join('\n')
}

export async function reaksi(conn, m, emoji) {
  try {
    await conn.sendMessage(m.chat, { react: { text: emoji, key: m.raw.key } })
  } catch {}
}

const MIME = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg',
  opus: 'audio/ogg', wav: 'audio/wav', webm: 'audio/webm',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm',
  mov: 'video/quicktime', mkv: 'video/x-matroska', '3gp': 'video/3gpp',
}

export async function kirimMedia(m, conn, hasil) {
  const caption = hasil.judul
    ? `${String(hasil.judul).slice(0, 300)}${hasil.penulis ? `\n👤 ${hasil.penulis}` : ''}`
    : `${hasil.label}`

  for (const item of hasil.media) {
    const nama = namaFile(hasil.judul || hasil.label, item.ext, hasil.platform)
    const mime = MIME[item.ext] || (item.type === 'audio' ? 'audio/mpeg' : 'video/mp4')

    if (item.type === 'image') {
      await conn.sendMessage(m.chat, { image: { url: item.file }, caption }, { quoted: m.raw })
    } else if (item.type === 'audio') {
      await conn.sendMessage(m.chat, {
        audio: { url: item.file },
        mimetype: mime.startsWith('audio/') ? mime : 'audio/mpeg',
        fileName: nama,
        ptt: false,
      }, { quoted: m.raw })
    } else {
      await conn.sendMessage(m.chat, {
        video: { url: item.file },
        mimetype: mime.startsWith('video/') ? mime : 'video/mp4',
        fileName: nama,
        caption,
      }, { quoted: m.raw })
    }
  }
}

/**
 * Satu alur untuk semua command downloader: validasi link, unduh, kirim, bersihin.
 * @returns {Promise<true|string>} true kalau sukses, string pesan kalau gagal
 */
export async function prosesUnduhan(m, conn, {
  usedPrefix = '.',
  command = 'save',
  platform = null,
  label,
  audio = false,
  maxHeight = 720,
  maxVideo = 100 * 1024 * 1024,
  maxAudio = 60 * 1024 * 1024,
} = {}) {
  const nama = label || platform || 'Downloader'
  const input = ambilTautan(m.text || m.quoted?.text || '')

  if (!input) {
    const pesan = m.reply(kotak(nama.toUpperCase(), [
      `Kirim ${usedPrefix}${command} <link>`,
      '',
      audio ? 'Output: MP3.' : `Kualitas: ${usedPrefix}save <link> [1080|720|480|360|audio]`,
    ]))
    return pesan
  }

  const info = deteksiPlatform(input)
  if (!info) return m.reply(kotak(nama, ['Link tidak valid / tidak dikenali.']))

  if (platform && info.id !== platform) {
    return m.reply(kotak(nama, [
      `Itu link ${info.label}, bukan ${nama}.`,
      `Semua platform lewat: ${usedPrefix}save <link> [kualitas]`,
    ]))
  }

  await reaksi(conn, m, '⏳')

  let hasil = null
  try {
    hasil = await unduh(input, {
      audio,
      maxHeight,
      max: audio ? maxAudio : maxVideo,
      prefix: `Omni Zenith-${info.id}`,
    })

    await kirimMedia(m, conn, hasil)
    await bersihkan(hasil)
    hasil = null

    await reaksi(conn, m, '✅')
    return true
  } catch (error) {
    await reaksi(conn, m, '❌')
    return m.reply(kotak(`${nama} GAGAL`, [
      String(error?.message || 'Semua sumber gagal.').slice(0, 600),
      `Coba juga: ${usedPrefix}save <link> [1080|720|480|360|audio]`,
    ]))
  } finally {
    if (hasil) await bersihkan(hasil)
  }
}

export default { unduh, bersihkan, deteksiPlatform, parseOpsi, prosesUnduhan, kirimMedia, reaksi, kotak, namaFile, BATAS, KUALITAS }