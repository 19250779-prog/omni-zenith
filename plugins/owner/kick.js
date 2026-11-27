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

import { isOwner } from '../../lib/cek-akses.js'
import { isGroupAdmin, isBotAdmin } from '../../lib/akses-grup.js'

const handler = async (m, { conn }) => {
    try {
        const isMAdmin = await isGroupAdmin(conn, m.chat, m.sender);
        const isMOwner = await isOwner(m.sender, conn);
        
        if (!isMAdmin && !isMOwner) return m.reply('Hanya admin/owner yang bisa menggunakan fitur ini.');

        const botIsAdmin = await isBotAdmin(conn, m.chat);
        if (!botIsAdmin) return m.reply('Bot harus menjadi admin untuk mengeluarkan member.');

        const contextInfo = m.currentMessage?.extendedTextMessage?.contextInfo;
        let targetJid = contextInfo?.mentionedJid?.[0] || contextInfo?.participant;

        if (!targetJid) {
            return m.reply('Mention atau reply target yang ingin dikeluarkan.');
        }

        const isTargetAdmin = await isGroupAdmin(conn, m.chat, targetJid);
        const isTargetOwner = await isOwner(targetJid, conn);

        if (isTargetAdmin || isTargetOwner) {
            return m.reply('Tidak bisa mengeluarkan admin/owner.');
        }

        await conn.groupParticipantsUpdate(m.chat, [targetJid], 'remove');
        m.reply('Target berhasil dikeluarkan dari grup.');
    } catch (e) {
        m.reply(`Error: ${e.message}`);
    }
}

handler.command = /^kick$/i
handler.help = ['kick']
handler.tags = ['group']
handler.category = 'group'
handler.groupOnly = true

export default handler
