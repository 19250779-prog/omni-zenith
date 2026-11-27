// Instagram Stalker — 2 jalur: og-meta langsung dari IG, fallback snippet DuckDuckGo
// (IG sering nge-block IP server/datacenter dengan login-wall, makanya perlu fallback)
import axios from 'axios'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

function ambilMeta(html, properti) {
  const m = html.match(new RegExp(`<meta (?:property|name)="${properti}" content="([^"]*)"`, 'i'))
  return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() : null
}

const entitas = (s) => String(s || '')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')

function num(s) {
  const v = (s || '').replace(/[.,]/g, '').replace(/([KkMm])$/, (_, x) => x.toLowerCase() === 'k' ? '000' : '000000')
  return /^\d+$/.test(v) ? Number(v).toLocaleString('id-ID') : (s || '?')
}

/* Jalur 1: halaman profil IG langsung */
async function dariInstagram(username) {
  const { data: html } = await axios.get(`https://www.instagram.com/${username}/`, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.5' },
    timeout: 15000,
    maxRedirects: 5,
    validateStatus: (s) => s === 200,
  })

  const title = ambilMeta(html, 'og:title') || ''
  const desc = ambilMeta(html, 'og:description') || ''
  const avatar = ambilMeta(html, 'og:image') || ''
  if (!desc && !title) return null // kena login-wall, gak ada data

  const namaTampilan = title.replace(/\s*\(@[^)]+\)\s*-\s*Instagram.*$/i, '').trim() || username
  return {
    sumber: 'langsung',
    nama: namaTampilan,
    followers: desc.match(/([\d.,]+[KkMm]?)\s*Followers/i)?.[1],
    following: desc.match(/([\d.,]+[KkMm]?)\s*Following/i)?.[1],
    posts: desc.match(/([\d.,]+[KkMm]?)\s*Posts?/i)?.[1],
    avatar,
  }
}

/* Jalur 2: mesin pencari (deskripsi profil IG yang ke-cache) — DDG lite → DDG html → Bing
   `g` wajib: satu halaman hasil bisa memuat banyak profil IG, jadi semua kandidat
   diambil lalu yang dipilih yang nama akunnya cocok sama yang dicari. */
const POLA_STATS = /([\d.,]+[KkMm]?)\s*Followers,\s*([\d.,]+[KkMm]?)\s*Following,\s*([\d.,]+[KkMm]?)\s*Posts\s*[-–—]\s*(.*?)\s*\(@([A-Za-z0-9._]+)\)\s*on Instagram/gi

async function cariMesinPencari(username) {
  const urls = [
    `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(`instagram.com/${username}`)}`,
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`instagram.com/${username}`)}`,
    `https://www.bing.com/search?q=${encodeURIComponent(`instagram.com/${username}`)}`,
  ]
  for (const u of urls) {
    try {
      const res = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) })
      if (!res.ok) continue
      const teks = entitas((await res.text()).replace(/<[^>]+>/g, ' '))
      const kandidat = [...teks.matchAll(POLA_STATS)].find(m => m[5].toLowerCase() === username)
      if (kandidat) {
        return {
          sumber: 'cache',
          nama: kandidat[4].trim() || username,
          followers: kandidat[1],
          following: kandidat[2],
          posts: kandidat[3],
          avatar: '',
        }
      }
    } catch {
      // coba sumber berikutnya
    }
  }
  return null
}

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const username = (text || '').replace(/https?:\/\/(?:www\.)?instagram\.com\//i, '').replace(/[@/\s]/g, '').toLowerCase()
  if (!username) {
    return m.reply(`🔎 *Instagram Stalker*\n\nKetik: *${usedPrefix + command}* <username>\nContoh: *${usedPrefix + command}* instagram`)
  }

  await m.reply(`⏳ Lagi ngecek profil @${username}...`)

  let data = null
  try {
    data = await dariInstagram(username)
  } catch (err) {
    if (err?.response?.status === 404) {
      return m.reply(`🙈 Akun *@${username}* nggak ditemukan di Instagram.`)
    }
    // 429 / timeout / login-wall → fallback
  }

  if (!data) {
    data = await cariMesinPencari(username)
  }

  if (!data) {
    return m.reply(
      `🚫 Data *@${username}* nggak bisa diambil.\n\n` +
      `Instagram lagi nge-block akses dari server bot (login-wall), dan pencarian juga lagi gak nampilin.\n` +
      `Coba lagi beberapa menit ya, atau cek manual: https://www.instagram.com/${username}/`
    )
  }

  const laporan =
    `📸 *HASIL STALK INSTAGRAM*\n\n` +
    `👤 *Nama*          : ${data.nama || username}\n` +
    `🏷️ *Username*      : @${username}\n` +
    `👥 *Followers*     : ${num(data.followers)}\n` +
    `➡️  *Mengikuti*     : ${num(data.following)}\n` +
    `📝 *Total Post*    : ${num(data.posts)}\n` +
    `🔗 *Profil*        : https://www.instagram.com/${username}/` +
    (data.sumber === 'cache' ? '\n\n⏱️ _Data dari cache pencarian, bisa sedikit beda sama angka sekarang._' : '')

  try {
    if (data.avatar) {
      const img = await axios.get(data.avatar, { responseType: 'arraybuffer', headers: { 'User-Agent': UA }, timeout: 15000 })
      await conn.sendMessage(m.chat, { image: Buffer.from(img.data), caption: laporan }, { quoted: m.raw })
      return
    }
  } catch {
  }

  await m.reply(laporan)
}

handler.command = /^(igstalk|ig|instalookup|stalkig)$/i
handler.help = ['igstalk <username>']
handler.tags = ['stalker']
handler.category = 'stalker'
handler.description = 'Lihat data profil Instagram publik'

export default handler