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
        const isMAdmin = m.isGroup ? await isGroupAdmin(conn, m.chat, m.sender) : false;
        const isMOwner = await isOwner(m.sender, conn);
        
        if (!m.isGroup && !isMOwner) return m.reply('Hanya owner yang bisa menggunakan fitur ini di private chat.');
        if (m.isGroup && !isMAdmin && !isMOwner) return m.reply('Hanya admin/owner yang bisa menggunakan fitur ini.');

        const contextInfo = m.currentMessage?.extendedTextMessage?.contextInfo;
        if (!contextInfo?.quotedMessage) {
            return m.reply('Reply pesan yang ingin dihapus.');
        }

        if (m.isGroup) {
            const botIsAdmin = await isBotAdmin(conn, m.chat);
            if (!botIsAdmin) return m.reply('Bot harus menjadi admin untuk menghapus pesan orang lain.');
        }

        const quotedKey = {
            remoteJid: m.chat,
            fromMe: false,
            id: contextInfo.stanzaId,
            participant: contextInfo.participant
        };

        await conn.sendMessage(m.chat, { delete: quotedKey });
    } catch (e) {
        m.reply(`Error: ${e.message}`);
    }
}

handler.command = /^del(ete)?$/i
handler.help = ['del']
handler.tags = ['owner']
handler.category = 'owner'

export default handler
