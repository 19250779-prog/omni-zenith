// Speech-to-Text — reply voice note / audio, bot transkrip jadi teks
// Chain provider otomatis: Gemini -> OpenAI whisper (lib/ai-multi.js)

import { askAudio } from '../../lib/ai-multi.js'

const handler = async (m, { conn }) => {
  const q = m.quoted
  const mime = q?.mimetype || ''

  if (!q || (!mime.startsWith('audio/') && !mime.includes('ptt') && !mime.includes('opus'))) {
    return m.reply('Reply pesan *voice note / audio* dulu, lalu ketik *.stt*')
  }

  await m.reply('🎧 Mentranskrip suara...')

  try {
    const buf = await q.download()
    if (!buf?.length) throw new Error('audio-nya gak ke-download, coba kirim ulang')

    const { provider, text } = await askAudio({ buffer: buf, mimeType: mime.split(';')[0] || 'audio/ogg' })
    const hasil = (text || '').trim()

    await m.reply(hasil ? `📝 *Hasil transkrip* (_${provider}_):\n\n${hasil}` : '❌ Tidak ada suara yang terdeteksi.')
  } catch (err) {
    await m.reply(`❌ STT gagal: ${err?.message || err}\n\nKet: semua provider (Gemini/OpenAI whisper) dicoba.`)
  }
}

handler.command = /^(stt|totext|transkrip|transcribe)$/i
handler.help = ['stt (reply voice note-nya)']
handler.tags = ['ai']
handler.category = 'ai'
handler.description = 'Ubah voice note menjadi teks (speech-to-text)'

export default handler