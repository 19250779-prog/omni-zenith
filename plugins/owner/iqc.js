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

const formatBytes = (bytes) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

const handler = async (m, { conn }) => {
    try {
        const quotedMsg = m.currentMessage?.extendedTextMessage?.contextInfo?.quotedMessage;
        const imageMsg = quotedMsg?.imageMessage;

        if (!imageMsg) {
            return m.reply('Reply ke gambar yang ingin di cek kualitasnya.');
        }

        const width = imageMsg.width || 0;
        const height = imageMsg.height || 0;
        const size = imageMsg.fileLength ? Number(imageMsg.fileLength) : 0;
        
        const mp = (width * height) / 1000000;
        
        let quality = 'Low';
        if (mp >= 2.0) quality = 'HD';
        else if (mp >= 0.5) quality = 'SD';

        const gcd = (a, b) => b ? gcd(b, a % b) : a;
        const divisor = gcd(width, height);
        const ratio = divisor ? `${width/divisor}:${height/divisor}` : 'N/A';

        const report = `╭─〔 IQC - IMAGE CHECK 〕
│
│ Resolusi  : ${width} x ${height}
│ Megapixel : ${mp.toFixed(2)} MP
│ Ukuran    : ${formatBytes(size)}
│ Rasio     : ${ratio}
│ Kualitas  : ${quality}
│
╰──────────────`;

        m.reply(report);
    } catch (e) {
        m.reply(`Error: ${e.message}`);
    }
}

handler.command = /^iqc$/i
handler.help = ['iqc']
handler.tags = ['owner']
handler.category = 'owner'
handler.ownerOnly = false

export default handler
