import fs from 'node:fs';
import path from 'node:path';

/**
 * AutoCleanService
 * Menjaga storage panel tetap lega dengan menghapus file temporary
 * secara berkala.
 */
export function startAutoClean(intervalHours = 24) {
  const TMP_DIR = path.join(process.cwd(), 'tmp');

  console.log(`[AutoClean] Service dimulai. Interval pembersihan: ${intervalHours} jam.`);

  const clean = () => {
    try {
      if (!fs.existsSync(TMP_DIR)) return;

      const files = fs.readdirSync(TMP_DIR);
      if (files.length === 0) return;

      let deletedCount = 0;
      files.forEach(file => {
        const filePath = path.join(TMP_DIR, file);
        try {
          const stats = fs.statSync(filePath);
          if (stats.isDirectory()) {
            fs.rmSync(filePath, { recursive: true, force: true });
          } else {
            fs.unlinkSync(filePath);
          }
          deletedCount++;
        } catch (e) {
          // Abaikan file yang sedang digunakan
        }
      });

      console.log(`[AutoClean] Berhasil membersihkan ${deletedCount} file/folder dari ${TMP_DIR}`);
    } catch (error) {
      console.error('[AutoClean] Gagal membersihkan folder tmp:', error);
    }
  };

  // Jalankan pertama kali saat start
  clean();

  // Set interval
  const timer = setInterval(clean, intervalHours * 60 * 60 * 1000);
  timer.unref(); // Agar tidak menghalangi proses exit node
}
