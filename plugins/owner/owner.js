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

import { getAllOwnerEntries } from '../../lib/cek-akses.js'

function escapeVCard(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, ' ')
}

const handler = async (m, { conn }) => {
  const owners = getAllOwnerEntries()
  const contacts = owners.map(({ number, name }) => ({
    vcard: [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${escapeVCard(name)}`,
      `TEL;type=CELL;type=VOICE;waid=${number}:+${number}`,
      'END:VCARD',
    ].join('\n'),
  }))

  if (!contacts.length) {
    await conn.sendMessage(m.chat, { text: 'Belum ada owner yang terdaftar.' }, { quoted: m.raw })
    return
  }

  await conn.sendMessage(
    m.chat,
    {
      contacts: {
        displayName: `Owner (${contacts.length})`,
        contacts,
      },
    },
    { quoted: m.raw }
  )
}

handler.command = /^owner$/i
handler.help = ['owner']
handler.tags = ['owner']
handler.description = 'Menampilkan seluruh kontak owner bot'

export default handler
