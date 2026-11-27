// X / Twitter Downloader — via api.fxtwitter.com (gratis, tanpa key)
import axios from 'axios'

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const source = text || m.quoted?.text || ''
  const idMatch = source.match(/(?:twitter|x)\.com\/[^/]+\/status(?:es)?\/(\d+)/i)
  if (!idMatch) {
    return m.reply(`🐦 *X / Twitter Downloader*\n\nKirim: *${usedPrefix + command}* <link tweet>\nContoh:\n*${usedPrefix + command}* https://x.com/user/status/1234567890`)
  }

  await m.reply('⏳ Narik media dari X...')

  try {
    const { data: res } = await axios.get(`https://api.fxtwitter.com/status/${idMatch[1]}`, { timeout: 20000 })
    const t = res?.tweet
    if (!t) throw new Error(res?.message || 'Tweet nggak ditemukan')

    const mediaAll = [...(t.media?.videos || []), ...(t.media?.photos || [])]
    if (!mediaAll.length) {
      return m.reply(`📝 *Tweet tanpa media:*\n\n@${t.author?.screen_name}: ${t.text}\n\n❤️ ${t.likes || 0} • 🔁 ${t.retweets || 0}`)
    }

    const capBase = `🐦 @${t.author?.screen_name} — ${(t.text || '').slice(0, 600)}\n❤️ ${t.likes || 0} • 🔁 ${t.retweets || 0} • 👁 ${t.views?.toLocaleString?.('id-ID') || '?'}`

    for (const md of mediaAll.slice(0, 6)) {
      const url = md.url
      const buf = await axios.get(url, { responseType: 'arraybuffer', timeout: 45000, maxRedirects: 5 }).then((r) => Buffer.from(r.data))
      const payload = md.type === 'video' || url.includes('/video')
        ? { video: buf, caption: capBase, mimetype: 'video/mp4' }
        : { image: buf, caption: capBase }
      await conn.sendMessage(m.chat, payload, { quoted: m.raw })
    }
  } catch (err) {
    await m.reply(`❌ Gagal: ${err.response?.status === 404 ? 'tweet nggak ditemukan / private / dihapus.' : err.message}`)
  }
}

handler.command = /^(xdl|twitdl|twitterdl|xdfdl)$/i
handler.help = ['xdl <link tweet>']
handler.tags = ['download']
handler.category = 'download'
handler.description = 'Download video/foto dari X (Twitter)'

export default handler