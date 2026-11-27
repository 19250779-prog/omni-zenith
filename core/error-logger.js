import { format } from 'node:util';

/**
 * ErrorLogger
 * Menangkap crash sistem dan mengirimkan laporan ke owner via WhatsApp.
 */
export function attachErrorLogger(sock) {
  if (!sock) return;

  const sendErrorReport = async (type, error) => {
    try {
      const ownerNumber = process.env.OWNER_NUMBER || '62895404147521'; // Ganti dengan env
      const jid = ownerNumber.includes('@') ? ownerNumber : `${ownerNumber}@s.whatsapp.net`;

      const errorMessage = `⚠️ *SYSTEM CRASH REPORT* ⚠️\n\n` +
                           `*Type:* ${type}\n` +
                           `*Time:* ${new Date().toLocaleString()}\n` +
                           `*Message:* ${error.message}\n\n` +
                           `*Stack Trace:*\n\`\`\`${format(error.stack || 'No stack trace')}\`\`\``;

      await sock.sendMessage(jid, { text: errorMessage });
      console.log('[ErrorLogger] Laporan crash terkirim ke owner.');
    } catch (e) {
      console.error('[ErrorLogger] Gagal mengirim laporan crash:', e);
    }
  };

  process.on('uncaughtException', async (err) => {
    console.error('[FATAL] Uncaught Exception:', err);
    await sendErrorReport('Uncaught Exception', err);
    // Kita tidak panggil process.exit(1) agar panel yang handle restart
  });

  process.on('unhandledRejection', async (reason, promise) => {
    console.error('[FATAL] Unhandled Rejection at:', promise, 'reason:', reason);
    const error = reason instanceof Error ? reason : new Error(String(reason));
    await sendErrorReport('Unhandled Rejection', error);
  });

  console.log('[ErrorLogger] Crash notifier aktif.');
}
