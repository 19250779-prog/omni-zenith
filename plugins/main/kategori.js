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
import { buildCategoryText, getMenuImagePath } from '../../lib/menu.js'
import { getPluginsByCategory } from '../../core/pemuat-plugin.js'
import { ButtonV2 } from '../../lib/tombol.js'
import { isOwner } from '../../lib/cek-akses.js'

const handler = async (m, { conn, usedPrefix }) => {
  const categoryKey = m.args[0]

  if (!categoryKey || !getPluginsByCategory(categoryKey).length) {
    await conn.sendMessage(
      m.chat,
      { text: `Kategori tidak ditemukan. Ketik ${usedPrefix}menu untuk melihat daftar kategori yang tersedia.` },
      { quoted: m.raw }
    )
    return
  }

  const isOwnerUser = await isOwner(m.sender, conn)

  const categoryText = buildCategoryText(categoryKey, {
    prefix: usedPrefix,
    pushName: m.pushName,
    isOwnerUser,
  })

  const button = new ButtonV2(conn)
    .setBody(' ')
    .setFooter(categoryText) 

  const thumbnailPath = getMenuImagePath()
  if (fs.existsSync(thumbnailPath)) {
    button.setThumbnail(fs.readFileSync(thumbnailPath))
  } else {
    console.log(`  \x1b[31m✗\x1b[0m  Thumbnail tidak ditemukan: ${thumbnailPath}`)
  }

  button.addButton('❀ 𝐒𝐄𝐌𝐔𝐀 𝐌𝐄𝐍𝐔', `${usedPrefix}allmenu`)

  await button.send(m.chat, { quoted: m.raw })
}

handler.command = /^kategori$/i
handler.help = ['kategori']
handler.tags = ['main']
handler.description = 'Menampilkan detail fitur dalam satu kategori'

export default handler
