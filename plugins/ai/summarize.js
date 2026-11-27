/**
 * AI Group Summary — Merangkum percakapan grup agar user tidak perlu baca semua chat.
 * Mengambil pesan terakhir, menyusunnya, dan mengirimkannya ke AI untuk diringkas.
 */

import { askAI } from '../../lib/ai-multi.js'
import { getRecentGroupMessages } from '../../core/group-message-history.js'

const MAX_MESSAGES = 50 // Jumlah chat yang diambil untuk dirangkum

const SYSTEM_PROMPT = `Kamu adalah Omni Zenith, asisten pintar yang ahli merangkum percakapan grup WhatsApp.
Tugasmu adalah meringkas riwayat chat yang diberikan menjadi laporan singkat yang mudah dipahami.

Aturan Format:
1. *Inti Pembicaraan:* 1 kalimat yang menjelaskan topik utama.
2. *Poin Penting:* 3-5 bullet points berisi detail krusial, keputusan yang diambil, atau argumen utama. Sebutkan nama orang yang terlibat jika relevan.
3. *Kesimpulan/Status:* 1 kalimat tentang hasil akhir atau kondisi terakhir pembicaraan.

Gunakan Bahasa Indonesia yang santai tapi jelas. Jangan gunakan markdown heading (#), gunakan *bold* untuk penekanan. Jika chat isinya hanya spam atau tidak ada topik jelas, katakan dengan sopan bahwa tidak ada pembicaraan penting yang bisa dirangkum.`

const handler = async (m, { command }) => {
  // Cek apakah bot berada di grup
  if (!m.isGroup) {
    return m.reply(`❌ Fitur *${command}* hanya bisa digunakan di dalam grup.`)
  }

  try {
    const messages = getRecentGroupMessages(m.chat, MAX_MESSAGES, m.key?.id)
    if (!messages.length) {
      return m.reply('❌ Tidak ada riwayat chat yang bisa dirangkum.')
    }

    const lastMessages = messages
      .map(({ sender, text }) => `[${sender}]: ${text}`)
      .join('\n')

    await m.reply('_Sedang membaca riwayat chat dan merangkum... Mohon tunggu..._')

    const { provider, text: summary } = await askAI({
      system: SYSTEM_PROMPT,
      prompt: `Berikut adalah riwayat chat terakhir di grup:\n\n${lastMessages}`,
      maxTokens: 1000,
    })

    return m.reply(`${summary}\n\n_<Dirangkum oleh ${provider}>_`)

  } catch (err) {
    console.error('[Summarize Error]:', err)
    return m.reply(`❌ Gagal merangkum chat: ${err?.message || 'Terjadi kesalahan internal.'}`)
  }
}

handler.command = ['summarize', 'rangkumgrup', 'ringkasing']
handler.help = ['summarize']
handler.tags = ['ai']
handler.category = 'ai'
handler.description = 'Merangkum percakapan terakhir di dalam grup'

export default handler
