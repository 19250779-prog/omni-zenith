// Penyingkat URL — fallback chain is.gd → v.gd → tinyurl (bebas API key)
// Beberapa layanan kadang nge-block IP server, makanya dicoba bergantian.
import axios from 'axios'

const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36' }

const SERVICE = [
  {
    nama: 'is.gd',
    async eksek(url) {
      const { data } = await axios.get('https://is.gd/create.php', {
        params: { format: 'simple', url },
        headers: UA, timeout: 15000,
      })
      const hasil = (data || '').trim()
      if (!hasil.startsWith('http')) throw new Error(hasil.slice(0, 80) || 'respon kosong')
      return hasil
    },
  },
  {
    nama: 'v.gd',
    async eksek(url) {
      const { data } = await axios.get('https://v.gd/create.php', {
        params: { format: 'simple', url },
        headers: UA, timeout: 15000,
      })
      const hasil = (data || '').trim()
      if (!hasil.startsWith('http')) throw new Error(hasil.slice(0, 80) || 'respon kosong')
      return hasil
    },
  },
  {
    nama: 'tinyurl',
    async eksek(url) {
      const { data } = await axios.get('https://tinyurl.com/api-create.php', {
        params: { url },
        headers: UA, timeout: 15000,
      })
      const hasil = (typeof data === 'string' ? data : '').trim()
      if (!hasil.startsWith('http')) throw new Error('respon kosong')
      return hasil
    },
  },
]

const handler = async (m, { text }) => {
  const url = (text || (m.quoted?.text || '')).match(/https?:\/\/\S+/i)?.[0]
  if (!url) return m.reply('Kirim: *.short* <link panjang>\nContoh: *.short* https://example.com/halaman/yang/sangat/panjang')

  const errs = []
  for (const s of SERVICE) {
    try {
      const hasil = await s.eksek(url)
      await m.reply(`🔗 *Link dipendek* (${s.nama}):\n${hasil}`)
      return
    } catch (e) {
      errs.push(`${s.nama}: ${e.response?.status || e.message}`)
    }
  }

  await m.reply(`❌ Semua shortener lagi nolak dari IP server:\n${errs.join(' | ')}\nCoba lagi beberapa menit ya.`)
}

handler.command = /^(short|shorturl|pendek|smallurl)$/i
handler.help = ['short <link>']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Penyingkat URL'

export default handler