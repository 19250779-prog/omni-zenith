// Poll/vote native WhatsApp — .vote "Pertanyaan" | Opsi1 | Opsi2
const handler = async (m, { conn, text, usedPrefix, command }) => {
  if (!text) {
    return m.reply(
      `📊 *Polling group*\n\nFormat:\n*.${command}* Pertanyaan | Opsi1 | Opsi2 | Opsi3\n\n` +
      `Contoh:\n*.${command}* Makan siang dimana? | Warteg | Padthai | Sate`
    )
  }

  const bagian = text.split('|').map((s) => s.trim()).filter(Boolean)
  const [pertanyaan, ...opsi] = bagian

  if (opsi.length < 2) return m.reply('Opsi minimal 2, pisahkan pakai tanda |\nContoh: .' + usedPrefix + command + ' Setuju gak? | Setuju | Tolak')
  if (opsi.length > 12) return m.reply('Max 12 opsi (limit WhatsApp).')
  if (pertanyaan.length > 250) return m.reply('Pertanyaanya kepanjangan, max 250 karakter.')

  try {
    await m.react('📊')
    await conn.sendMessage(m.chat, {
      poll: { name: pertanyaan, values: opsi, selectableCount: 1 },
    })
  } catch {
    await m.reply('❌ Gagal bikin poll di group ini.')
  }
}

handler.command = /^(vote|poll|polling)$/i
handler.help = ['vote <pertanyaan> | <opsi1> | <opsi2>']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Bikin poll WhatsApp di group'

export default handler