// AI Vision — tanya apa saja tentang gambar yang di-reply ke bot
// Chain provider otomatis: Gemini -> OpenRouter -> OpenAI (lib/ai-multi.js)

import { askVision, activeProviders } from '../../lib/ai-multi.js'

const SYSTEM = 'Kamu Omni Zenith. Jawab dalam bahasa Indonesia santai sesuai pertanyaan user tentang gambar yang dikirim. Jawab jujur kalau tidak yakin.'

const handler = async (m, { conn, text }) => {
  if (!activeProviders().length) {
    return m.reply('Belum ada API key AI yang aktif.\nIsi minimal satu di .env: GEMINI_API_KEY / OPENROUTER_API_KEY / OPENAI_API_KEY')
  }

  const q = m.quoted
  const mime = q?.mimetype || ''

  if (!q || (!mime.startsWith('image/') && !mime.startsWith('video/') && !mime.includes('webp'))) {
    return m.reply('Reply foto/sticker-nya dulu, baru ketik:\n\n*.aiimg* <pertanyaan tentang gambar itu>\n\nContoh: *.aiimg* ini gambar apa?')
  }

  if (mime.startsWith('video/')) {
    return m.reply('Untuk video, screenshot dulu bagian yang mau ditanya ya — vision cuma bisa baca gambar. 🙏')
  }

  await m.reply('👀 Sebentar, lagi liat gambarny...')

  try {
    const buf = await q.download()
    if (!buf?.length) throw new Error(' gambarnya gak ke-download, coba kirim ulang')

    const { provider, text: jawaban } = await askVision({
      system: SYSTEM,
      prompt: text || 'Jelaskan isi gambar ini.',
      image: { base64: buf.toString('base64'), mimeType: mime.split(';')[0] || 'image/jpeg' },
      maxTokens: 1024,
    })

    const isi = (jawaban || '').trim()
    if (!isi) throw new Error('semua provider balasannya kosong')

    await m.reply(`${isi}\n\n_${provider} · vision AI_`)
  } catch (err) {
    await m.reply(`❌ Vision AI gagal: ${err?.message || err}\n\nKet: dicoba semua provider (Gemini/OpenRouter/OpenAI) yang key-nya aktif.`)
  }
}

handler.command = /^(aiimg|aivision|cekgambar|tanyaimg)$/i
handler.help = ['aiimg <pertanyaan> (reply gambarnya)']
handler.tags = ['ai']
handler.category = 'ai'
handler.description = 'Tanya AI tentang gambar yang di-reply (vision)'

export default handler