// Daftar anggota yang keluar/dikeluarkan dari group
const handler = async (m, { conn }) => {
  if (!m.isGroup) return m.reply('Pakai di dalam group.')

  try {
    const meta = await conn.groupMetadata(m.chat)
    const keluar = meta.participants.filter((p) => p.reason === 'leave')
    const dikeluarkan = meta.participants.filter((p) => p.reason === 'remove')
    const dihapus = meta.participants.filter((p) => p.delete)

    const fmt = (arr) => (arr.length ? arr.map((p) => '• @' + p.id.split('@')[0]).join('\n') : '_- (nggak ada)_')

    await m.reply(
      `🚪 *Laporan keluar group* — ${meta.subject}\n\n` +
      `👋 *Keluar sendiri* (${keluar.length}):\n${fmt(keluar)}\n\n` +
      `🦶 *Dikeluarin admin* (${dikeluarkan.length}):\n${fmt(dikeluarkan)}\n\n` +
      `❌ *Nomor dihapus/block* (${dihapus.length}):\n${fmt(dihapus)}\n\n` +
      `Total anggota sekarang: *${meta.participants.length}*`,
      { mentions: [...keluar, ...dikeluarkan, ...dihapus].map((p) => p.id) }
    )
  } catch (err) {
    await m.reply(`❌ Gagal ambil data: ${err.message}`)
  }
}

handler.command = /^(leftlist|outlist|yangkeluar)$/i
handler.help = ['leftlist']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Cek siapa yang keluar / dikeluarkan dari group'

export default handler