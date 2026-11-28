<div align="center">

<img src="assets/image/omni-zenith-banner.png" alt="Omni Zenith" width="480"/>

# ✨ OMNI ZENITH ✨

**Beyond Knowledge, Beyond Limits.**

Bot WhatsApp multifungsi berbasis Node.js — AI, downloader, stiker bersuara,
sistem RPG, game, otomasi grup, dan ratusan plugin dalam satu koneksi.

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Baileys](https://img.shields.io/badge/Baileys-WhatsApp-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://github.com/WhiskeySockets/Baileys)
[![Plugins](https://img.shields.io/badge/Plugins-300%2B-7c3aed?style=for-the-badge)](#-tambah-fitur-baru)
[![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge)](#-lisensi)

</div>

---

## 📋 Daftar Isi

- [Fitur Unggulan](#-fitur-unggulan)
- [Contributors](#-contributors)
- [Contoh Perintah](#-contoh-perintah)
- [Cara Pasang](#-cara-pasang)
- [Cara Konek WhatsApp](#-cara-konek-whatsapp)
- [Struktur Folder](#-struktur-folder)
- [Konfigurasi](#-konfigurasi)
- [Tambah Fitur Baru](#-tambah-fitur-baru)
- [FAQ](#-faq)
- [Lisensi & Kredit](#-lisensi--kredit)

---

## 🚀 Fitur Unggulan

| Kategori | Fitur |
|---|---|
| 🤖 **AI** | Chat AI, ringkasan artikel, deteksi AI-written text, TTS |
| ⬇️ **Downloader** | YouTube (MP3/MP4 multi-kualitas), TikTok no-watermark, Instagram, Facebook, X — satu command `.save` untuk semua platform |
| 🎨 **Stiker** | `.s` gambar → stiker statis, `.sg` video/GIF → stiker animasi, `.sa` audio sticker **bersuara** (teknik audioMessage embed) |
| 🗺️ **Track Data Indonesia** | Database wilayah lengkap offline — provinsi, kabupaten, kecamatan, desa (83rb+ data), kode pos, plus website pencarian |
| 🎮 **Game & RPG** | RPG pet/orang, crafting, dungeon, boss, fishing, minigames (slot, dadu, coinflip, lottery), chess online |
| 👥 **Manajemen Grup** | Welcome, antilink, slowmode, hidetag/tagall, peraturan, polling, audit log |
| 📊 **Otomasi** | Market briefing harian 05.00 (crypto, IHSG, emas, forex), cron job `.cron`, pengingat kuliah & hari besar, laporan mingguan |
| 🛠️ **Tools** | PDF merge, image tools (compress/resize/remove-bg), encode/decode, scraper web, speedtest, OSINT |
| 💼 **Ekonomi** | Dompet, jualan, marketplace internal, transfer, donasi QRIS |
| ⚙️ **Teknis** | Plugin auto-load + hot reload, SQLite, pairing code login, multi-prefix per chat, antrian anti-delay |

## 🤝 Contributors

Daftar AI tools yang membantu kontribusi pada proyek ini:

| Logo | AI Tool | Tautan |
| --- | --- | --- |
| <img src="https://www.google.com/s2/favicons?domain=zed.dev&sz=64" width="32" height="32" alt="Zed logo"> | Zed | [zed.dev](https://zed.dev/) |
| <img src="https://www.google.com/s2/favicons?domain=antigravity.google&sz=64" width="32" height="32" alt="Antigravity logo"> | Antigravity | [antigravity.google](https://antigravity.google) |
| <img src="https://www.google.com/s2/favicons?domain=app.devin.ai&sz=64" width="32" height="32" alt="Devin logo"> | Devin | [app.devin.ai](https://app.devin.ai/) |
| <img src="https://www.google.com/s2/favicons?domain=github.com&sz=64" width="32" height="32" alt="GitHub Copilot logo"> | VS Code (GitHub Copilot) | [github.com](https://github.com/) |
| <img src="https://www.google.com/s2/favicons?domain=cursor.com&sz=64" width="32" height="32" alt="Cursor logo"> | Cursor | [cursor.com](https://cursor.com/) |
| <img src="https://www.google.com/s2/favicons?domain=claude.ai&sz=64" width="32" height="32" alt="Claude logo"> | Claude CLI | [ollama.com](https://ollama.com/) |
| <img src="https://www.google.com/s2/favicons?domain=trae.ai&sz=64" width="32" height="32" alt="Trae logo"> | Trae | [trae.ai](https://www.trae.ai/) |

_Catatan: sidebar Contributors GitHub di samping halaman dibuat otomatis dari author commit. Daftar AI tools ini adalah kredit tools dan tidak menambahkan akun GitHub._ Lihat [Ai-Tools.md](Ai-Tools.md) untuk daftar khusus.

---

## ⌨️ Contoh Perintah

```text
# Download
.save https://youtu.be/xxxx 1080        # semua platform, pilih kualitas
.ytmp3 https://youtu.be/xxxx           # YouTube → MP3
.ytmp4 https://youtu.be/xxxx           # YouTube → MP4
.tiktok https://vt.tiktok.com/xxxx     # TikTok no-watermark
.xdl https://x.com/user/status/xxxx    # X/Twitter media

# Stiker
.s              # reply gambar → stiker statis
.sg             # reply video/GIF → stiker animasi
.sa             # reply video → stiker bersuara (audio embed)
.sa Pack|Author # stiker audio dengan nama pack custom

# Track Data Indonesia
.provinsi jawa barat
.kabupaten bekasi
.wilayah cengkareng
.kodepos 11730

# RPG & Game
.pet          # lihat pet
.adventure    # mulai petualangan
.fishing      # mancing
.slot         # mesin slot
.duel         # tantang user lain
.chess        # chess online

# AI & Utilitas
.ai <pertanyaan>
.summarize <link>
.scrweb <url>
.tts <teks>           # text-to-speech
.topmsc id            # chart musik YouTube Indonesia
.marketreport         # preview briefing market
```

Menu lengkap: `.menu` (per kategori) atau `.allmenu` (semua command).

---

## 📦 Cara Pasang

**Kebutuhan:**
- Node.js v20+
- npm
- ffmpeg (untuk stiker video/audio & konversi media)

```bash
# 1. Clone repo
git clone https://github.com/19250779-prog/omni-zenith.git
cd omni-zenith

# 2. Install dependencies
npm install

# 3. Setup environment
cp .env.example .env

# 4. Konfigurasi bot
nano config/settings.js   # nama bot, owner, prefix default

# 5. Jalankan
npm start
```

Bot akan menampilkan QR code di terminal untuk ditautkan ke WhatsApp.

---

## 🔗 Cara Konek WhatsApp

**Di lokal/Termux:**
Scan QR di terminal via **WhatsApp → Perangkat Tertaut → Tautkan Perangkat**.

**Di panel hosting (tanpa akses terminal):**

```env
# .env
LOGIN_METHOD=pairing
PAIRING_NUMBER=628xxxxxxxxxx   # format kode negara, tanpa +
```

Lalu di WA: **Perangkat Tertaut → Tautkan dengan nomor telepon** → masukkan kode pairing dari console.

---

## 📂 Struktur Folder

```
omni-zenith/
├── index.js              → entry point bot
├── config/
│   └── settings.js       → nama bot, owner, prefix, identitas
├── core/                 → mesin utama
│   ├── connection.js     → koneksi Baileys
│   ├── router-pesan.js   → routing pesan → plugin
│   ├── pemuat-plugin.js  → loader + hot reload plugin
│   ├── antrian-pesan.js  → anti delay
│   ├── prefix.js         → prefix per chat (SQLite)
│   ├── database-user.js  → data user
│   ├── sqlite.js         → koneksi database
│   └── market-report.js  → briefing market harian
├── lib/                  → helper & library internal
│   ├── media-grab.js     → mesin download multi-platform
│   ├── ytdlp.js          → wrapper yt-dlp + ffmpeg
│   ├── nusantara.js      → data layer Track Data Indonesia
│   ├── menu.js / tombol.js → UI menu & tombol interaktif
│   └── ...               → converter, scraper, dsb
├── server/               → web server & dashboard
│   ├── gateway.js        → dashboard web + API
│   ├── chess-server.js   → chess online + routing web
│   └── nusantara.js      → website Track Data Indonesia
├── plugins/              → ⭐ semua fitur (300+ file)
│   ├── ai/               → perintah AI
│   ├── download/         → downloader (ytmp3, ytmp4, save, dll)
│   ├── sticker/          → stiker statis/animasi/audio
│   ├── rpg/              → sistem RPG lengkap
│   ├── game/             → minigames
│   ├── group/            → manajemen grup
│   ├── market/           → ekonomi & laporan market
│   ├── tools/            → utilitas
│   ├── trackdata.js      → Track Data Indonesia
│   └── ...               → search, media, owner, info, dll
├── data/                 → dataset & storage
│   ├── nusantara/        → dataset wilayah Indonesia (offline)
│   └── mlbb-profile.json → dataset mockup profil MLBB
├── scripts/              → script utilitas (build dataset, dll)
├── assets/               → gambar, banner, template
├── sessions/             → ⚠️ JANGAN DI-SHARE (session WA)
└── data/database/        → SQLite (auto-migrasi dari JSON lama)
```

---

## ⚙️ Konfigurasi

Edit `config/settings.js` untuk pengaturan utama (nama bot, owner, prefix),
dan `.env` untuk API keys & kredensial. Beberapa env penting:

```env
LOGIN_METHOD=qr           # qr atau pairing
PAIRING_NUMBER=           # wajib jika pairing
YOUTUBE_API_KEY=          # untuk .topmsc & fitur YouTube
BINDERBYTE_API_KEY=       # untuk .ckrs dan /api/cek-resi
TRACKING_API_TOKEN=       # opsional: Bearer token endpoint REST cek resi
COBALT_API_URL=           # opsional, resolver download tambahan
QIRO_COBALT_URL=          # alternatif nama cobalt
QIRO_DOWNLOADER_KEY=      # opsional, auth cobalt
GOOGLE_DRIVE_CLIENT_ID=   # untuk .backupsc (backup ke Drive)
```

Lihat `.env.example` untuk daftar lengkap.

### Cek resi

Isi `BINDERBYTE_API_KEY`, lalu gunakan `.ckrs jne NOMOR_RESI`. REST API menerima
`GET /api/cek-resi?courier=jne&awb=NOMOR_RESI` atau `POST /api/cek-resi` dengan
JSON `{ "courier": "jne", "awb": "NOMOR_RESI" }`. Jika `TRACKING_API_TOKEN`
diatur, sertakan `Authorization: Bearer TOKEN`.

### Kuis

Command kuis: `.tebaklagu`, `.tebakgambar`, `.tebakangka`, `.susunkata`,
`.tekateki`, dan `.jawab <jawaban>`. Lagu dan gambar memakai koleksi lokal
opsional di `assets/audio/tebaklagu/` dan `assets/image/tebakgambar/`; nama file
lagu memakai format `Artis__Judul.mp3`, sedangkan gambar memakai
`jawaban__petunjuk.jpg`.

---

## 🧩 Tambah Fitur Baru

**1.** Buat file `.js` di folder `plugins/` (subfolder = kategori menu)
**2.** Tempel template ini:

```js
const handler = async (m, { conn }) => {
  await conn.sendMessage(m.chat,
    { text: 'Halo Omni Zenith!' },
    { quoted: m.raw }
  )
}

handler.command = /^halo$/i
handler.help = ['halo']
handler.description = 'Sapa simple'
handler.ownerOnly = false   // true = khusus owner
handler.groupOnly = false   // true = khusus grup

export default handler
```

**3.** Simpan — langsung aktif, muncul di `.menu` otomatis.

> Kategori menu diambil dari nama folder. File diubah → auto reload (hot reload),
> tidak perlu restart bot.

---

## ❓ FAQ

<details>
<summary><b>Bot delay atau antri?</b></summary>

> Cek `core/antrian-pesan.js` — ada antrian bawaan biar tidak numpuk.

</details>

<details>
<summary><b>Plugin tidak kebaca?</b></summary>

> Pastikan ada `export default handler` dan `handler.command` berupa regex yang benar.

</details>

<details>
<summary><b><code>npm install</code> error soal better-sqlite3?</b></summary>

> Butuh compiler native (`build-essential` di Linux, Xcode CLT di Mac).

</details>

<details>
<summary><b>Data user lama hilang setelah update?</b></summary>

> Tidak. `users.json` & `prefix.json` otomatis dimigrasi ke SQLite (file lama jadi `.migrated`).

</details>

<details>
<summary><b>Stiker audio (<code>.sa</code>) tidak bunyi?</b></summary>

> Butuh ffmpeg dengan encoder `libopus`. Cek `ffmpeg -encoders | grep libopus`.

</details>

<details>
<summary><b>Download YouTube gagal?</b></summary>

> Bot punya 3 sumber berurutan (yt-dlp → API → cobalt). Kalau semua gagal, cek koneksi ke googlevideo.com — kadang IP hosting dibatasi YouTube.

</details>

<details>
<summary><b>Dashboard web / Track Data tidak muncul?</b></summary>

> Route `/gateway` dan `/kategori/*` butuh `server/gateway.js` & `server/nusantara.js` + environment `CLOUDFLARE_PUBLIC_URL`. File gateway bersifat privat dan tidak ikut di repo publik.

</details>

## 📜 Lisensi & Kredit

Dilisensikan di bawah **GNU General Public License v3.0** — lihat [LICENSE](./LICENSE).

Source code ini menggunakan komponen open-source. Lihat [CREDITS.md](./CREDITS.md)
untuk atribusi lengkap.

### Kontributor

- **Omni Zenith BOT** — pengembang utama & maintainer

© 2026 Omni Zenith — Beyond Knowledge, Beyond Limits.

[![Website](https://img.shields.io/badge/Website-gateway.jack--ai.my.id-0ea5e9?style=flat-square&logo=googlechrome)](https://gateway.jack-ai.my.id)
[![WhatsApp](https://img.shields.io/badge/WhatsApp-62895404147521-25D366?style=flat-square&logo=whatsapp)](https://wa.me/62895404147521)
