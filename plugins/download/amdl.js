// Alight Motion Preset Downloader — .amdl <link share alightcreative.com>
// Jalur 1: API sync lama (kalau masih hidup) -> kirim ZIP.
// Jalur 2: halaman share resmi (server-rendered) -> preview + info project + link import.
import axios from 'axios'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
const STORAGE = 'https://firebasestorage.googleapis.com/v0/b/alight-creative.appspot.com/o'

function parseShare(text) {
  const m = text.match(/alightcreative\.com\/am\/share\/u\/([\w-]+)\/p\/([\w-]+)/i)
  if (m) return { userId: m[1], projectId: m[2] }
  const pendek = text.match(/([\w-]{15,40})\/p\/([\w-]+)/)
  if (pendek) return { userId: pendek[1], projectId: pendek[2] }
  return null
}

function shareLink(p) {
  return 'https://alightcreative.com/am/share/u/' + p.userId + '/p/' + p.projectId
}

function meta(html, properti) {
  const m = html.match(new RegExp('<meta property="' + properti + '" content="([^"]*)"', 'i'))
  return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() : ''
}

function daftarProject(html) {
  const blok = html.match(/<ul id="project-list">([\s\S]*?)<\/ul>/i)?.[1] || ''
  return [...blok.matchAll(/<li>([\s\S]*?)<\/li>/gi)]
    .map((x) => x[1].replace(/<[^>]+>/g, '').trim())
    .filter(Boolean)
}

function versiApp(html) {
  const k = html.match(/amVersionString=([\d.]+)/)
  return k ? k[1] : ''
}

function thumbUrl(p, nama) {
  return STORAGE + '/share%2Fu%2F' + p.userId + '%2Fp%2F' + p.projectId + '%2F' + nama + '?alt=media'
}

async function ambilBuffer(url) {
  const r = await axios.get(url, { responseType: 'arraybuffer', headers: { 'User-Agent': UA }, timeout: 20000 })
  return Buffer.from(r.data)
}

/* Jalur 1 — endpoint sync lama (sekarang udah mati, tetap dicoba duluan) */
async function cobaZip(p) {
  const res = await axios.post(
    'https://alight-sync-3976a.firebaseapp.com/v2/projects/' + p.projectId,
    { user_id: p.userId },
    { headers: { 'Content-Type': 'application/json', 'User-Agent': UA }, timeout: 12000 }
  )
  const url = res.data?.download_url || res.data?.downloadUrl || res.data?.url
  if (!url) throw new Error('tidak ada download_url')
  return await ambilBuffer(url)
}

/* Jalur 2 — data resmi dari halaman share */
async function bacaShare(p) {
  const { data: html } = await axios.get(shareLink(p), {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.5' },
    timeout: 20000,
    validateStatus: (s) => s === 200 || s === 404,
  })

  const judul = meta(html, 'og:title')
  const desk = meta(html, 'og:description')
  if (!judul && !desk) return null

  let thumb = null
  for (const nama of ['thumb-large.jpg', 'thumb-med.jpg', 'thumb-small.jpg']) {
    try {
      thumb = await ambilBuffer(thumbUrl(p, nama))
      break
    } catch {
      // coba ukuran berikutnya
    }
  }

  return { link: shareLink(p), judul, desk, project: daftarProject(html), versi: versiApp(html), thumb }
}

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const link = text || m.quoted?.text || ''
  const parsed = parseShare(link)
  if (!parsed) {
    return m.reply(
      `🎬 *Alight Motion Preset Downloader*\n\n` +
      `Kirim: *${usedPrefix + command}* <link preset AM>\n` +
      `Contoh:\n*${usedPrefix + command}* https://alightcreative.com/am/share/u/4OJCvjQoXWa9nCdptuZEr3xmbuY2/p/4WC9tjSBHp-f6301da5b8ebe35a\n\n` +
      `📌 Link dari tombol *Share* di Alight Motion — harus utuh sampai bagian /u/xxx/p/yyy.`
    )
  }

  await m.reply('⏳ Lagi narik project Alight Motion-nya...')

  // 1) coba kirim ZIP kalau server sync-nya hidup
  try {
    const buf = await cobaZip(parsed)
    return await conn.sendMessage(m.chat, {
      document: buf,
      mimetype: 'application/zip',
      fileName: `${parsed.projectId}.zip`,
      caption: `🎬 *ALIGHT MOTION PRESET* (ZIP)\n\nImport: ${shareLink(parsed)}`,
    }, { quoted: m.raw })
  } catch {
    // server sync mati -> pakai jalur 2
  }

  // 2) data resmi dari halaman share
  try {
    const info = await bacaShare(parsed)
    if (!info) {
      return m.reply(
        `❌ Project nggak ketemu di server Alight.\n\n` +
        `Kemungkinan:\n` +
        `1. Link share kurang lengkap (salin yang sampai /u/xxx/p/yyy)\n` +
        `2. Project udah di-unshare / dihapus pembuatnya\n` +
        `3. Cek manual: ${shareLink(parsed)}`
      )
    }

    const daftar = info.project.length
      ? info.project.map((p, i) => `${i + 1}. ${p}`).join('\n')
      : `1. ${info.judul}`
    const isi = info.desk.replace(/^This Alight Motion package contains\s*/i, '') || '1 project'

    const laporan =
      `🎬 *ALIGHT MOTION PRESET*\n\n` +
      `📌 *Judul:* ${info.judul}\n` +
      `📦 *Isi:* ${isi}\n` +
      `🎞️ *Daftar project:*\n${daftar}\n` +
      (info.versi ? `🤖 *Dibuat di AM:* v${info.versi}\n` : '') +
      `\n📲 *Import lewat app Alight Motion:*\n${info.link}\n\n` +
      `ℹ️ _Buka link di HP yang udah pasang Alight Motion versi terbaru — app-nya kebuka sendiri dan preset ke-import otomatis._\n` +
      `_(Server ZIP resmi Alight lagi mati, jadi bot nggak bisa kirim file mentahnya. Link di atas tetap import full preset.)_`

    if (info.thumb) {
      return await conn.sendMessage(m.chat, { image: info.thumb, caption: laporan }, { quoted: m.raw })
    }
    return await conn.sendMessage(m.chat, { text: laporan }, { quoted: m.raw })
  } catch (err) {
    const st = err?.response?.status
    return m.reply(`❌ Gagal: ${st ? 'HTTP ' + st : err.message}\nServer Alight kemungkinan lagi gangguan — coba lagi sebentar.`)
  }
}

handler.command = /^(amdl|alightdl|ampreset|alightmotion)$/i
handler.help = ['amdl <link preset AM>']
handler.tags = ['download']
handler.category = 'download'
handler.description = 'Info + link import preset/project Alight Motion'

export default handler