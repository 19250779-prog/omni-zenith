import {
  formatMusicDetails,
  formatTopMusic,
  getTopMusic,
  searchMusic,
  supportedMusicCountries
} from '../../lib/youtube-music.js'

const handler = async (m, { command, args, text, usedPrefix }) => {
  const action = String(command).toLowerCase()

  if (action === 'msc') {
    const query = String(text || args.join(' ') || '').trim()
    if (!query) {
      return m.reply(`Contoh: ${usedPrefix}msc tehhijau`)
    }

    await m.reply('🔎 Mencari musik di YouTube...')
    try {
      const results = await searchMusic(query)
      if (!results.length) return m.reply('❌ Musik tidak ditemukan.')
      return m.reply(formatMusicDetails(results[0]))
    } catch (error) {
      console.error('[MUSIC SEARCH ERROR]', error)
      return m.reply(`❌ Gagal mencari musik: ${error.message}`)
    }
  }

  const country = String(args[0] || 'id').toLowerCase()
  if (!supportedMusicCountries().includes(country)) {
    return m.reply(
      `Kode negara yang didukung: ${supportedMusicCountries().join(', ')}\n` +
      `Contoh: ${usedPrefix}topmsc id atau ${usedPrefix}topmsc eng`
    )
  }

  await m.reply('📊 Mengambil chart musik populer...')
  try {
    const chart = await getTopMusic(country)
    return m.reply(formatTopMusic(chart.country, chart.videos))
  } catch (error) {
    console.error('[TOP MUSIC ERROR]', error)
    return m.reply(`❌ Gagal mengambil chart musik: ${error.message}`)
  }
}

handler.command = /^(msc|topmsc)$/i
handler.help = ['msc <judul/artis>', 'topmsc <id|eng>']
handler.tags = ['music']
handler.category = 'music'
handler.description = 'Cari info musik dan chart populer berdasarkan negara'

export default handler
