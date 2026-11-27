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
import { settings } from '../../config/settings.js'
import { buildCategoryList, buildMenuText, getMenuImagePath } from '../../lib/menu.js'
import { ButtonV2 } from '../../lib/tombol.js'
import { isOwner } from '../../lib/cek-akses.js'

const handler = async (m, { conn, usedPrefix }) => {
  const menu = buildCategoryList({ prefix: usedPrefix })
  const rawSections = menu.sections
  const sections = rawSections.map((section) => ({
    title: section.title,
    highlight_label: section.highlightLabel || '',
    rows: section.rows.map((row) => ({
      header: row.header || '',
      title: row.title,
      description: row.description || '',
      id: row.command,
    })),
  }))

  const displayName = m.pushName?.trim() || 'Kak'
  const isOwnerUser = await isOwner(m.sender, conn)
  const body = buildMenuText({ prefix: usedPrefix, pushName: displayName, isOwnerUser })

  const button = new ButtonV2(conn)
    .setTitle('𝐎𝐌𝐍𝐈 𝐙𝐄𝐍𝐈𝐓𝐇')
    .setSubtitle('⚡ Your Ultimate WhatsApp Assistant')
    .setBody(body)
    .setFooter(`© ${settings.footerYear} • 𝐎𝐌𝐍𝐈 𝐙𝐄𝐍𝐈𝐓𝐇`)

  const thumbnailPath = getMenuImagePath()
  if (fs.existsSync(thumbnailPath)) {
    button.setThumbnail(fs.readFileSync(thumbnailPath))
  } else {
    console.log(`  \x1b[31m✗\x1b[0m  Thumbnail tidak ditemukan: ${thumbnailPath}`)
  }

  button.addButton('♕ 𝐎𝐖𝐍𝐄𝐑 𝐁𝐎𝐓', `${usedPrefix}owner`)

  button.addRawButton({
    buttonText: { displayText: '☰ 𝐋𝐈𝐒𝐓 𝐌𝐄𝐍𝐔' },
    buttonId: 'menu',
    type: 1,
    nativeFlowInfo: {
      name: 'single_select',
      paramsJson: JSON.stringify({
        title: '𝐎𝐌𝐍𝐈 𝐙𝐄𝐍𝐈𝐓𝐇 𝐌𝐄𝐍𝐔',
        sections: sections,
      }),
    },
  })

  await button.send(m.chat, { quoted: m.raw })
  await conn.sendMessage(
    m.chat,
    {
      audio: fs.readFileSync(new URL('../../assets/audio/omni-zenith.mp3', import.meta.url)),
      mimetype: 'audio/mpeg',
      fileName: 'omni-zenith.mp3',
    },
    { quoted: m.raw }
  )
}

handler.command = /^menu$/i
handler.help = ['menu']
handler.tags = ['main']
handler.description = 'Menampilkan menu utama bot'

export default handler