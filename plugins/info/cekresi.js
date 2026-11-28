import { cekResi } from '../../lib/cek-resi.js'

const handler = async (m, { text, usedPrefix, command }) => {
  const [courier, ...awbParts] = String(text || '').trim().split(/\s+/)
  const awb = awbParts.join(' ')
  if (!courier || !awb) {
    return m.reply(`Format: *${usedPrefix}${command} <kurir> <nomor-resi>*\nContoh: *${usedPrefix}${command} jne 1234567890*`)
  }

  try {
    const result = await cekResi(courier, awb)
    const history = result.history.slice(0, 8).map(event =>
      `• ${event.date || '-'}${event.location ? ` · ${event.location}` : ''}\n  ${event.description || '-'}`
    )
    return m.reply([
      '📦 *STATUS PENGIRIMAN*',
      '',
      `Kurir: *${result.courier.toUpperCase()}*${result.service ? ` (${result.service})` : ''}`,
      `Resi: *${result.awb}*`,
      `Status: *${result.status}*`,
      result.shippedAt ? `Tanggal: ${result.shippedAt}` : '',
      result.description ? `Info: ${result.description}` : '',
      '',
      history.length ? `*Riwayat terbaru*\n${history.join('\n')}` : 'Riwayat pengiriman belum tersedia.',
    ].filter(Boolean).join('\n'))
  } catch (error) {
    return m.reply(`❌ ${error.message}`)
  }
}

handler.help = ['ckrs <kurir> <resi>']
handler.tags = ['tools']
handler.command = /^(ckrs|cekresi|cekresii|trackingresi)$/i
handler.category = 'info'
handler.limit = true
handler.description = 'Cek status dan riwayat pengiriman paket'

export default handler