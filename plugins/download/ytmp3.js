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

import { prosesUnduhan } from '../../lib/media-grab.js'

const handler = async (m, { conn, usedPrefix, command }) => {
  await prosesUnduhan(m, conn, {
    usedPrefix,
    command,
    platform: 'youtube',
    label: 'YouTube Audio',
    audio: true,
  })
}

handler.command = /^(ytmp3|yta|ytmp3dl)$/i
handler.help = ['ytmp3', 'yta']
handler.tags = ['download']
handler.category = 'download'
handler.description = 'Download audio YouTube MP3 (mesin download terpadu)'

export default handler