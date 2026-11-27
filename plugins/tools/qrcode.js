// QR code: buat (.qr) dan baca (.qrread) — pakai api.qrserver.com (gratis, tanpa key)
import axios from 'axios'

const handler = async (m, { conn, text, command }) => {
  const isi = (text || (m.quoted?.text || '')).trim()

  if (/read/i.test(command)) {
    const q = m.quoted
    if (!q || !(q.mimetype || '').startsWith('image/')) {
      return m.reply('Reply gambar yang ada QR code-nya, lalu kirim *.qrread*')
    }
    try {
      const buf = await q.download()
      const form = new FormData()
      form.append('fileformat', 'image')
      form.append('binary', new Blob([buf], { type: 'image/png' }), 'qr.png')
      const { data } = await axios.post('https://api.qrserver.com/v1/read-qr-code/', form, { timeout: 20000 })
      const hasil = data?.[0]?.symbol?.[0]?.data
      await m.reply(hasil ? `🔎 *Isi QR:*\n\n\`${hasil}\`` : '❌ QR code nggak kebaca, coba foto yang lebih jelas.')
    } catch (err) {
      await m.reply(`❌ Gagal baca QR: ${err.message}`)
    }
    return
  }

  if (!isi) return m.reply('Kirim: *.qr* <teks atau link>\nContoh: *.qr* https://jack-ai.my.id')

  try {
    const imageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=512x512&margin=2&data=${encodeURIComponent(isi)}`
    const { data } = await axios.get(imageUrl, { responseType: 'arraybuffer', timeout: 15000 })
    await conn.sendMessage(
      m.chat,
      { image: Buffer.from(data), caption: `🔳 *QR code* untuk:\n\`${isi.length > 200 ? isi.slice(0, 200) + '...' : isi}\`` },
      { quoted: m.raw }
    )
  } catch (err) {
    await m.reply(`❌ Gagal bikin QR: ${err.message}`)
  }
}

handler.command = /^(qr|qrcode|qrread)$/i
handler.help = ['qr <teks>', 'qrread (reply gambar QR-nya)']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Buat & baca QR code'

export default handler