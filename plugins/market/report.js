import { sendDailyMarketReport } from '../../core/market-report.js'

const handler = async (m, { conn, rawConn }) => {
  await m.reply('⏳ Lagi nyiapin market briefing lengkap dan dashboard Dino...')
  try {
    await sendDailyMarketReport(conn, m.chat, rawConn || conn)
  } catch (error) {
    console.error('[Market Report] Preview manual gagal:', error)
    await m.reply(`❌ Gagal membuat market briefing: ${error?.message || error}`)
  }
}

handler.command = /^(marketreport|marketbrief)$/i
handler.help = ['marketreport']
handler.menuHelp = handler.help
handler.tags = ['market']
handler.category = 'market'
handler.description = 'Kirim market briefing lengkap dengan dashboard bertema Dino'

export default handler
