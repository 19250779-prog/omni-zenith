## Update: lib yang sempat hilang udah dibikin (2026-10-07)
`lib/core/converter.js`, `lib/core/uploadFile.js`, `lib/core/uploadImage.js`, `lib/ui/MessageBuilder.js` ditulis manual (gak ada di repo sumber aslinya, memang rusak sejak awal). Efeknya:
- `sticker/telestick.js`, `game/gameall.js`, `stalker/igstalk.js`, `tools/alert.js` sekarang ke-load.
- `MessageBuilder.js` versi simpel: render teks/gambar biasa, BUKAN rich-card asli. Sengaja gak implementasi "embedded HTML primitive" (dipakai `alert.js` buat card animasi & `ytplay.js` buat player) karena itu nyalahgunain tipe pesan internal WA yang undocumented — resiko akun bot kena ban. Efeknya: `alert.js` tetep jalan tapi cuma kirim teks reminder biasa (gak ada animasi).
- Catatan lama menyebut `tools/cdnwa.js` error karena `Button is not defined`. Implementasi saat ini sudah memakai helper `sendInteractive` dan tidak lagi mereferensikan `Button`; keberhasilan upload tetap bergantung pada layanan uploader eksternal.

## Plugin yang TETAP ke-skip (sengaja dibiarin)
- `search/ytplay.js` — butuh teknik embedded-HTML-ke-WA yang sama kayak di atas buat nampilin player video. Gak diimplementasi, alasan sama (resiko ban).
- `core/quotedstatus.js`, `core/quotednewsletter.js` — fungsinya bikin pesan bot keliatan "terverifikasi"/dari akun Newsletter resmi WA padahal bukan (spoofing). Sengaja gak diaktifin.