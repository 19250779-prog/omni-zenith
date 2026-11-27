/**
 * ╔═════════════════════════════════════════════╗
 * ║                 OMNI ZENITH                  ║
 * ║       Beyond Knowledge, Beyond Limits.        ║
 * ╠═════════════════════════════════════════════╣
 * ║  Intelligent Automation Engine               ║
 * ║  WhatsApp AI • Plugins • Commands            ║
 * ╚═════════════════════════════════════════════╝
 *
 * @name       Omni Zenith
 * @version    2.0.0
 * @runtime    Node.js
 * @platform   WhatsApp
 * @modules    AI, Plugins, Commands & Automation
 * @license    See LICENSE file
 */

const handler = async (m, { conn }) => {
  const metadata = await conn.groupMetadata(m.chat)
  const admins = metadata.participants.filter((p) => p.admin).length

  const text = [
    `*${metadata.subject}*`,
    '',
    `Anggota  : ${metadata.participants.length}`,
    `Admin    : ${admins}`,
    `Dibuat   : ${new Date(metadata.creation * 1000).toLocaleDateString('id-ID')}`,
    metadata.desc ? `\nDeskripsi:\n${metadata.desc}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  await conn.sendMessage(m.chat, { text }, { quoted: m.raw })
}

handler.command = /^groupinfo$/i
handler.help = ['groupinfo']
handler.tags = ['group']
handler.description = 'Menampilkan informasi group'
handler.groupOnly = true

export default handler
