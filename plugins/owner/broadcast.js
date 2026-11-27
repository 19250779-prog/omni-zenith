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

const handler = async (m, { conn, usedPrefix }) => {
  if (!m.text) {
    await conn.sendMessage(
      m.chat,
      { text: `Cara pakai:\n${usedPrefix}broadcast <pesan>` },
      { quoted: m.raw }
    )
    return
  }

  const chats = Object.keys(conn.chats || {}).filter((jid) => jid.endsWith('@s.whatsapp.net'))

  let success = 0
  for (const jid of chats) {
    try {
      await conn.sendMessage(jid, { text: `📢 *Broadcast*\n\n${m.text}` })
      success++
    } catch {
    }
  }

  await conn.sendMessage(
    m.chat,
    { text: `Broadcast selesai.\nTerkirim ke ${success} dari ${chats.length} chat.` },
    { quoted: m.raw }
  )
}

handler.command = /^broadcast$/i
handler.help = ['broadcast']
handler.tags = ['owner']
handler.description = 'Mengirim pesan ke seluruh chat (owner only)'
handler.ownerOnly = true

export default handler
