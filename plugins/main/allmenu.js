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

import fs from 'fs'
import { buildFullMenuText, getMenuImagePath } from '../../lib/menu.js'
import { ButtonV2 } from '../../lib/tombol.js'
import { isOwner } from '../../lib/cek-akses.js'

const handler = async (m, { conn, usedPrefix }) => {
  const isOwnerUser = await isOwner(m.sender, conn)
  const menuImagePath = getMenuImagePath()

  if (fs.existsSync(menuImagePath)) {
    await conn.sendMessage(
      m.chat,
      {
        image: fs.readFileSync(menuImagePath),
        caption: '𝐎𝐌𝐍𝐈 𝐙𝐄𝐍𝐈𝐓𝐇\n𝐓𝐇𝐄 𝐅𝐔𝐓𝐔𝐑𝐄 𝐈𝐒 𝐇𝐄𝐑𝐄',
      },
      { quoted: m.raw }
    )
  } else {
    console.log(`  \x1b[31m✗\x1b[0m  Gambar menu tidak ditemukan: ${menuImagePath}`)
  }

  const fullText = buildFullMenuText({
    prefix: usedPrefix,
    pushName: m.pushName,
    isOwnerUser,
  })

  const button = new ButtonV2(conn)
    .setBody(' ') .setFooter(fullText) 

  button.addButton('⌂ 𝐌𝐄𝐍𝐔 𝐔𝐓𝐀𝐌𝐀', `${usedPrefix}menu`)

  await button.send(m.chat, { quoted: m.raw })
}

handler.command = /^allmenu$/i
handler.help = ['allmenu']
handler.tags = ['main']
handler.description = 'Menampilkan seluruh menu dalam satu tampilan lengkap'

export default handler