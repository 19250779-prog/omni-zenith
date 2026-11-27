// .rangkum — rangkum link artikel, PDF/DOCX, atau YouTube jadi poin-poin.
// Tanpa AI: potong-poin pakai skor frekuensi kata, jadi tetep jalan walau kredit AI nol.

import * as cheerio from 'cheerio'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

import { fetchBuffer } from '../../lib/http.js'
import { extractText } from '../../lib/aicheck/extractor.js'

const BATAS_KARAKTER = 90000
const BATAS_POIN = 9

const STOP = new Set(
  `dan yang di ke dari untuk dengan ini itu saya kamu dia mereka kita pada adalah juga sebagai atau tidak tapi sudah bisa akan sudah dalam luar antara secara tentang ya nya ku mu nya
the a an and or but of to in on at is are was were be been being it its this that these those with from as by for not you your we our they their he she his her i me my mine us
yang mana sehingga karena maka hingga saat ketika ada juga sangat lebih paling masih udah gitu kayak banget dong deh sih lah kok ya oke nah
one two three four five six seven eight nine ten`.split(/\s+/)
)

const kataKunci = (teks) => {
  const freq = new Map()
  for (const w of teks.toLowerCase().match(/[\p{L}\p{N}'-]{3,}/gu) || []) {
    if (STOP.has(w)) continue
    freq.set(w, (freq.get(w) || 0) + 1)
  }
  return freq
}

function pecahKalimat(teks) {
  return String(teks)
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-öø-ÿ0-9"'])/g)
    .map((s) => s.trim())
    .filter((s) => s.length > 40 && s.length < 420)
}

function nilai(kalimat, freq, indeks, total) {
  const kata = kalimat.toLowerCase().match(/[\p{L}\p{N}'-]{3,}/gu) || []
  if (!kata.length) return 0

  let skor = kata.reduce((t, w) => t + (freq.get(w) || 0), 0) / Math.sqrt(kata.length)

  if (indeks < 3) skor *= 1.25
  if (indeks > total - 3) skor *= 1.1
  if (/(\d[\d.,]*)\s*(%|jt|ribu|miliar|triliun|x\b|kali)/i.test(kalimat)) skor *= 1.2
  if (kata.length < 8) skor *= 0.7
  if (/^(halo|okay|oke|nah|jadi singkatnya|in conclusion)/i.test(kalimat)) skor *= 0.6

  return skor
}

function ringkas(teks, jumlah) {
  const bersih = String(teks || '').replace(/\r/g, '').slice(0, BATAS_KARAKTER)
  const kalimat = pecahKalimat(bersih)
  if (kalimat.length <= jumlah) return { poin: kalimat, total: kalimat.length }

  const freq = kataKunci(bersih)
  const ambil = Math.min(jumlah, BATAS_POIN)

  const peringkat = kalimat
    .map((s, i) => ({ s, i, skor: nilai(s, freq, i, kalimat.length) }))
    .sort((a, b) => b.skor - a.skor)
    .slice(0, ambil)
    .sort((a, b) => a.i - b.i)

  return { poin: peringkat.map((r) => r.s), total: kalimat.length }
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

function bersihkanTeks(teks) {
  return String(teks || '')
    .replace(/\s+/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

async function dariHtml(url) {
  const { buffer, contentType } = await fetchBuffer(url, {
    timeout: 25000,
    maxBytes: 6 * 1024 * 1024,
    headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
  })

  if (/pdf/i.test(contentType) || /\.pdf($|\?)/i.test(url)) return dariBuffer(buffer, contentType, path.basename(url.split('?')[0]))

  const $ = cheerio.load(buffer.toString('utf8'))

  $('script,style,noscript,iframe,nav,header,footer,aside,form,svg,figure,.ad,.ads,.related,.comment,.share').remove()

  const judul =
    $('h1').first().text().trim() ||
    $('meta[property="og:title"]').attr('content') ||
    $('title').text().trim() ||
    '-'

  const wadah = $('article').length ? $('article') : $('main').length ? $('main') : $('body')

  const bagian = []
  wadah.find('h2,h3,p,li').each((_, el) => {
    const t = bersihkanTeks($(el).text())
    if (t.length > 60) bagian.push(t)
  })

  const teks = bagian.join('. ').slice(0, BATAS_KARAKTER)
  if (teks.length < 220) throw new Error('halaman ini isinya dikit banget (kemungkinan halaman login/beranda)')

  return { jenis: 'web', judul, teks }
}

async function dariYoutube(url) {
  const id = (url.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{6,20})/) || [])[1] || ''
  if (!id) throw new Error('link YouTube-nya nggak kebaca')

  const halaman = await fetchBuffer(`https://www.youtube.com/watch?v=${id}`, {
    timeout: 25000,
    maxBytes: 8 * 1024 * 1024,
    headers: { 'user-agent': UA },
  })

  const html = halaman.buffer.toString('utf8')
  const judul = (html.match(/<title>([^<]+?)<\/title>/) || [])[1]?.replace(' - YouTube', '').trim() || `video ${id}`

  const tracks = html.match(/"captionTracks":(\[.*?\])/)
  if (!tracks) {
    return { jenis: 'youtube', judul, teks: '', catatan: 'video ini nggak punya subtitle, jadi cuma bisa kasih judul + deskripsi' }
  }

  let daftar
  try {
    daftar = JSON.parse(tracks[1])
  } catch {
    return { jenis: 'youtube', judul, teks: '', catatan: 'subtitle ada tapi formatnya nggak kebaca' }
  }

  const bahasa = daftar.find((t) => /^id/i.test(t?.languageCode || '')) || daftar[0]
  const basis = String(bahasa?.baseUrl || '').replace(/&amp;/g, '&')
  if (!basis) return { jenis: 'youtube', judul, teks: '', catatan: 'subtitle-nya kosong' }

  const sub = await fetchBuffer(`${basis}&fmt=json3`, { timeout: 25000, maxBytes: 12 * 1024 * 1024, headers: { 'user-agent': UA } })

  let json
  try {
    json = JSON.parse(sub.buffer.toString('utf8'))
  } catch {
    return { jenis: 'youtube', judul, teks: '', catatan: 'subtitle gagal dibaca' }
  }

  const teks = (json.events || [])
    .map((e) => (e.segs || []).map((s) => s.utf8 || '').join(''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (teks.length < 200) return { jenis: 'youtube', judul, teks: '', catatan: 'subtitle-nya terlalu pendek' }

  return { jenis: 'youtube', judul, teks: teks.slice(0, BATAS_KARAKTER) }
}

async function dariBuffer(buffer, mimetype, nama) {
  const ext =
    /wordprocessingml|\.docx/i.test(`${mimetype} ${nama}`) ? 'docx'
      : /pdf|\.pdf/i.test(`${mimetype} ${nama}`) ? 'pdf'
        : 'txt'

  const file = path.join(os.tmpdir(), `Omni Zenith-rangkum-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`)

  try {
    fs.writeFileSync(file, buffer)
    const { text, meta } = await extractText(file)
    return { jenis: ext, judul: meta?.author || nama || `dokumen ${ext}`, teks: String(text || '').slice(0, BATAS_KARAKTER) }
  } finally {
    try {
      fs.unlinkSync(file)
    } catch {}
  }
}

async function dariDokumen(url) {
  const { buffer } = await fetchBuffer(url, { timeout: 60000, maxBytes: 25 * 1024 * 1024, headers: { 'user-agent': UA } })
  const nama = path.basename(url.split('?')[0])
  return dariBuffer(buffer, '', nama)
}

async function ambilTeks(input) {
  const url = (input.match(/https?:\/\/\S+/i) || [])[0] || ''
  if (!url) return { jenis: 'teks', judul: 'teks yang lo kirim', teks: input.slice(0, BATAS_KARAKTER) }

  const bersih = url.replace(/[)\],;]$/, '')
  if (/youtube\.com|youtu\.be/i.test(bersih)) return dariYoutube(bersih)
  if (/\.(pdf|docx|txt|md)(\?|#|$)/i.test(bersih)) return dariDokumen(bersih)
  return dariHtml(bersih)
}

const jumlahPoin = (n) => Math.max(3, Math.min(Number(n) || 6, BATAS_POIN))

const MIM_DOK = /pdf|wordprocessingml|plaintext|octet-stream|markdown/i

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const isi = String(text || '').trim()
  const reply = m.quoted ? String(m.quoted.text || m.quoted.caption || '').trim() : ''
  const jumlah = jumlahPoin((isi.match(/(\d+)\s*poin/) || [])[1])

  const input = isi || reply
  const q = m.quoted
  const lampiran = !input && q?.download && MIM_DOK.test(q.mimetype || '')

  if (!input && !lampiran) {
    return m.reply(
      `📖 *Rangkum artikel / PDF / YouTube*\n\n` +
        `Kirim link atau dokumen, atau reply teks panjangnya:\n` +
        `• *${usedPrefix}${command} https://nws.id/...*\n` +
        `• *${usedPrefix}${command} https://youtu.be/xxxxx*\n` +
        `• *${usedPrefix}${command}* (reply PDF/DOCX-nya)\n` +
        `• *${usedPrefix}${command} 8 poin https://...*\n\n` +
        `Catatan: ini rangkuman otomatis tanpa AI, diambil dari kalimat paling padat di teks. YouTube butuh subtitle.`
    )
  }

  if (!lampiran && input.length < 260 && !/https?:\/\//i.test(input)) return m.reply('📄 Teksnya kejau pendek (min 260 karakter) buat dirangkum.')

  await m.reply(lampiran ? '⏳ Dokumennya dibaca dulu...' : '⏳ Dibaca dulu...')

  try {
    const data = lampiran
      ? await dariBuffer(await q.download(), q.mimetype, q.fileName || q.title || '')
      : await ambilTeks(input)

    if (!data.teks || data.teks.length < 200) {
      return m.reply(`❌ ${data.jenis === 'youtube' ? data.catatan || 'subtitle nggak ketemu' : 'Isi yang kebaca terlalu dikit.'}\n\n🔎 ${data.judul || input.slice(0, 60)}`)
    }

    const { poin, total } = ringkas(data.teks, jumlah)
    const kata = (data.teks.match(/[\p{L}\p{N}'-]+/gu) || []).length
    const menit = Math.max(1, Math.round(kata / 200))

    const output = [
      `📖 *${data.judul || 'Rangkuman'}*`,
      `_sumber: ${data.jenis} · ${kata.toLocaleString('id-ID')} kata · ±${menit} menit baca · ${total} kalimat_`,
      '',
      ...poin.map((p, i) => `${i + 1}. ${p.length > 260 ? `${p.slice(0, 257)}...` : p}`),
      '',
      '_Rangkuman otomatis (bukan AI) — kalimat penting diambil dari teks aslinya._',
    ].join('\n')

    await conn.sendMessage(m.chat, { text: output.slice(0, 3900) }, { quoted: m })
  } catch (err) {
    return m.reply(`❌ Gagal dirangkum: ${err?.message || err}\n\nSitus yang butuh login (X, IG, Medium bayar) emang nggak bisa diambil isinya.`)
  }
}

handler.command = /^(rangkum|angkum|tldr|tl-dr|ringkasweb|summarize)$/i
handler.help = ['rangkum <link|teks>', 'rangkum 8 poin <link>']
handler.menuHelp = handler.help
handler.tags = ['tools']
handler.category = 'scrap'
handler.description = 'Rangkum link artikel, PDF/DOCX, atau YouTube jadi poin-poin (tanpa AI)'

export default handler