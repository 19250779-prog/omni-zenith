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

import { prosesUnduhan, parseOpsi } from '../../lib/media-grab.js'

const handler = async (m, { conn, usedPrefix, command }) => {
  const { audio, maxHeight } = parseOpsi(m.args || [])

  await prosesUnduhan(m, conn, {
    usedPrefix,
    command,
    platform: 'instagram',
    label: 'Instagram',
    audio,
    maxHeight,
  })
}

handler.command = /^(igdl|instadl|igdownload|reeldl|ig)$/i
handler.help = ['igdl <link> [1080|720|audio]']
handler.tags = ['download']
handler.category = 'download'
handler.description = 'Download foto/video Instagram lewat mesin download terpadu'

export default handler