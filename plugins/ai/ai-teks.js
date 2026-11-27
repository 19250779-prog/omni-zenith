/**
 * Omni Zenith — mode teks AI (terjemah, ringkas, analogi, flashcard, dll).
 * Satu file table-driven: nambah mode baru cukup tambah satu entri di MODE,
 * nggak perlu bikin plugin baru tiap fitur.
 *
 * Butuh API key AI yang aktif (GEMINI_API_KEY / OPENROUTER_API_KEY / OPENAI_API_KEY).
 * Chain provider & fallback-nya udah diurus lib/ai-multi.js.
 */

import { askAI, activeProviders } from '../../lib/ai-multi.js'

const MAKS_INPUT = 6000
const MAKS_TOKEN = 1400

const DASAR = `Kamu Omni Zenith, asisten di WhatsApp.

- Jawab pakai Bahasa Indonesia, kecuali tugasnya memang minta bahasa lain.
- Format WhatsApp: *bold*, _miring_, "-" untuk list. JANGAN pakai markdown heading (#) atau tabel markdown.
- Jawaban siap kirim: ringkas, konkret, tanpa basa-basi pembuka kayak "Tentu, ini dia!".
- Kalau inputnya kurang jelas, tanya balik satu pertanyaan pendek aja.
- Jangan ngarang fakta. Kalau nggak yakin, bilang nggak yakin.`

function potongInput(s) {
  const t = (s || '').trim()
  return t.length > MAKS_INPUT ? `${t.slice(0, MAKS_INPUT)}\n\n… _(teks dipotong ${t.length - MAKS_INPUT} karakter)_` : t
}

// bahasa: kalau kata pertama bukan bahasa yang dikenal, seluruh teks dianggap
// isi dan bahasa target-nya Inggris
const BAHASA = {
  inggris: 'Inggris', english: 'Inggris', indo: 'Indonesia', indonesia: 'Indonesia',
  arab: 'Arab', arabic: 'Arab', jepang: 'Jepang', japanese: 'Jepang', korea: 'Korea', korean: 'Korea',
  china: 'Mandarin', mandarin: 'Mandarin', thai: 'Thailand', thailand: 'Thailand',
  vietnam: 'Vietnam', vietnamese: 'Vietnam', belanda: 'Belanda', dutch: 'Belanda',
  jerman: 'Jerman', german: 'Jerman', perancis: 'Perancis', prancis: 'Perancis', french: 'Perancis',
  spanyol: 'Spanyol', spanish: 'Spanyol', portugal: 'Portugis', portuguese: 'Portugis',
  rusia: 'Rusia', russian: 'Rusia', turki: 'Turki', turkish: 'Turki', india: 'Hindi', hindi: 'Hindi',
  malaysia: 'Melayu', melayu: 'Melayu', filipino: 'Filipino', tagalog: 'Filipino',
  italia: 'Italia', italian: 'Italia', swedia: 'Swedia', norwegia: 'Norwegia',
  sunda: 'Sunda', jawa: 'Jawa', bali: 'Bali', aceh: 'Aceh', bugis: 'Bugis',
}

const LEVEL = ['anak-sd', 'anak-smp', 'anak-smk', 'umum', 'awam', 'kuliah', 'ahli']

// ambil kata pertama kalau emang parameter, bukan bagian dari isi
function parameter(text, daftar, defaultNilai) {
  const bagian = (text || '').trim().split(/\s+/)
  const kandidat = (bagian[0] || '').toLowerCase()
  if (bagian.length > 1 && daftar.includes(kandidat)) {
    return { opsi: kandidat, isi: bagian.slice(1).join(' ') }
  }
  return { opsi: defaultNilai, isi: (text || '').trim() }
}

const MODE = {
  translate: {
    nama: 'AI Translator',
    contoh: 'translate inggris Halo apa kabar',
    sistem: 'Menerjemahkan teks ke bahasa target.',
    jalan: (text) => {
      const { opsi, isi } = parameter(text, Object.keys(BAHASA), 'inggris')
      return { target: BAHASA[opsi] || 'Inggris', badan: isi || text }
    },
    prompt: ({ target, badan }) => `Terjemahkan teks berikut ke bahasa *${target}*.

Teks:
"""
${badan}
"""

Aturan: keluarannya HANYA hasil terjemahan, tanpa penjelasan. Kalau ada idiom, cari padanan yang natural di bahasa target (boleh kasih catatan pendek di baris kedua dalam kurung kalau maknanya bergeser).`,
  },

  ringkas: {
    nama: 'AI Summarizer',
    contoh: 'ringkas (reply teks/artikel panjang)',
    // 'rangkum' & 'summarize' sengaja dilepas: sekarang milik plugins/tools/rangkum.js
    // yang jalan tanpa AI (link/PDF/DOCX/YouTube). 'ringkas' tetap di sini.
    alias: ['tl;dr'],
    prompt: (badan) => `Ringkas teks berikut.

"""
${badan}
"""

Format keluaran:
*Inti:* 1-2 kalimat.
*Poin penting:* 3-6 bullet, tiap bullet max 12 kata.
*Kesimpulan:* 1 kalimat.
Pertahankan angka, nama, dan tanggal penting.`,
  },

  proscons: {
    nama: 'Pros & Cons',
    contoh: 'proscons pindah kerja ke luar kota',
    alias: ['prokontra', 'poin'],
    prompt: (badan) => `Bandingkan kelebihan dan kekurangan dari: *${badan}*

Format:
*👍 Kelebihan*
- ... (4 butir, konkret, bukan generalitas)
*👎 Kekurangan*
- ... (4 butir)
*⚖️ Kesimpulan:* 2 kalimat, sebutkan kondisi apa yang bikin pilihan ini masuk akal.
Kalau keputusan ini tergantung data yang belum ada, tulis data apa yang perlu diisi.`,
  },

  counterargument: {
    nama: 'Sanggahan',
    contoh: 'sanggahan remote kerja lebih produktif dari kantor',
    alias: ['sanggahan', 'kontra'],
    prompt: (badan) => `Cari kelemahan dan sanggahan untuk argumen ini:

"${badan}"

Format:
*Celah logika:* ... (2-3 butir)
*Sanggahan terkuat:* ... (dengan alasan/bukti umum)
*Versi argumen yang lebih kuat:* tulis ulang argumennya supaya tahan banting.
Serang idenya, bukan orangnya.`,
  },

  debate: {
    nama: 'AI Debate',
    contoh: 'debate AI should masuk sekolah',
    alias: ['debat'],
    prompt: (badan) => `Debatkan topik: *${badan}*

Format:
*🟢 PRO* — 3 argumen terkuat + 1 contoh konkret
*🔴 KONTRA* — 3 argumen terkuat + 1 contoh konkret
*🤝 Titik temu:* 1-2 kalimat
*❓ Pertanyaan tersisa:* 2 pertanyaan yang butuh data buat mutusin
Seimbang beneran, jangan netral pura-pura.`,
  },

  analogy: {
    nama: 'Analogi',
    contoh: 'analogi blockchain kayak buku kas bersama',
    alias: ['analogi'],
    prompt: (badan) => {
      const [konsep, bidang] = badan.split('|').map((s) => s?.trim())
      return `Jelaskan konsep *${konsep || badan}* pakai analogi${bidang ? ` dari dunia "${bidang}"` : ' yang sehari-hari'}.

Format:
*Analogi:* 2-3 kalimat.
*Padanannya:* 3-5 baris "A = B" yang memetakan analogi ke konsep aslinya.
*Batasan analogi:* 1 kalimat, bagian mana yang bikin analogi ini boleh nyasar.
Bahasa aman buat yang belum punya latar teknis.`
    },
  },

  simplify: {
    nama: 'Simplify',
    contoh: 'simplify anak-smk <teks rumit>',
    alias: ['gampangkan', 'sederhanakan'],
    jalan: (text) => {
      const { opsi, isi } = parameter(text, LEVEL, 'umum')
      return { level: opsi, badan: isi || text }
    },
    prompt: ({ level, badan }) => `Sederhanakan penjelasan ini untuk pembaca level *${level}* (pilihan: anak-sd, anak-smp, anak-smk, umum, kuliah).

"""
${badan}
"""

Keluaran: 3-6 kalimat pendek, istilah teknis diganti kata biasa atau diberi arti dalam kurung, tanpa kehilangan inti.`,
  },

  define: {
    nama: 'Kamus Istilah',
    contoh: 'define API',
    alias: ['istilah'],
    prompt: (badan) => `Jelaskan istilah *${badan}*.

Format:
*Definisi:* 1-2 kalimat.
*Analogi singkat:* 1 kalimat.
*Konteks pemakaian:* 2-3 butir di dunia nyata.
*Keliru paham:* 1 hal yang sering salah dikira sama dengan istilah ini.
Kalau istilah ini punya arti berbeda di bidang lain, sebutkan bidang-bidangnya singkat.`,
  },

  fixchat: {
    nama: 'Rapikan Chat',
    contoh: 'fixchat (reply pesan typo/berantakan)',
    alias: ['rapihchat'],
    prompt: (badan) => `Perbaiki pesan berikut: betulkan typo, tanda baca, dan susunan kalimat TANPA mengubah maksud, nada, atau informasi.

"""
${badan}
"""

Keluaran: versi bersih aja. Kalau ada bagian yang maksudnya beneran nggak kebaca, tulis 1 baris "*Catatan:* ..." di bawah.`,
  },

  chatdecode: {
    nama: 'Bedah Pesan',
    contoh: 'chatdecode (reply pesan yang ambigu)',
    alias: ['tafsir'],
    prompt: (badan) => `Bantu menafsirkan maksud pesan ini:

"""
${badan}
"""

Format:
*Membaca harfiah:* ...
*Maksud yang paling mungkin:* ...
*Alternatif lain:* 1-2 kemungkinan (sebut kalau nada nggak bisa dipastikan dari teks)
*Saran balasan:* 2 opsi singkat.
Tegaskan bahwa ini interpretasi, bukan kepastian.`,
  },

  boundary: {
    nama: 'Pasang Batasan',
    contoh: 'boundary minta tolong lembur tiap minggu tanpa imbalan',
    alias: ['batasan'],
    prompt: (badan) => `Susun pesan untuk menetapkan batasan (*${badan}*) secara sopan dan tegas, tanpa nada agresif atau minta maaf berlebihan.

Format:
*Versi sopan (buat atasan/klien):* ...
*Versi santai (buat teman/keluarga):* ...
*Versi tegas (kalau diulang):* ...
Tiap versi 1-3 kalimat, bisa langsung dikirim.`,
  },

  humanize: {
    nama: 'Bikin Natural',
    contoh: 'humanize (reply teks kaku/ala AI)',
    alias: ['natural'],
    prompt: (badan) => `Tulis ulang teks berikut supaya kedengeran kayak tulisan manusia biasa: variasi panjang kalimat, hapus frasa template, hindari repetisi "di era modern ini" dan sejenisnya.

"""
${badan}
"""

Keluaran: versi barunya aja. Jangan janjiin hasil ini lolos detektor AI — fokusnya emang bikin enak dibaca.`,
  },

  plotwist: {
    nama: 'Plot Twist',
    contoh: 'plotwist detektif yang memburu pembunuh berantai di kotanya',
    alias: ['twist'],
    prompt: (badan) => `Buat ide plot twist untuk premis: *${badan}*

Kasih 3 opsi twist, masing-masing:
*Twist:* 1-2 kalimat (tanpa spoiler berlebihan)
*Foreshadowing:* 1 hal yang bisa ditanam di awal biar twist-nya terasa adil
Setelah 3 opsi, tulis 1 kalimat "rekomendasi" opsi mana paling nendang dan kenapa.`,
  },

  flashcard: {
    nama: 'Flashcard',
    contoh: 'flashcard (reply materi/catatan kuliah)',
    alias: ['kartu', 'hafalin'],
    prompt: (badan) => `Buat kartu hafalan dari materi ini, maksimal 10 kartu.

"""
${badan}
"""

Format tiap kartu:
*1. Q:* pertanyaan singkat
*J:* jawaban singkat (max 25 kata)
Pastikan jawabannya beneran ada di materi, jangan nambah fakta di luar materi.`,
  },

  mindmap: {
    nama: 'Mind Map',
    contoh: 'mindmap (reply materi panjang)',
    alias: ['peta-konsep'],
    prompt: (badan) => `Ubah materi ini jadi peta konsep bercabang dalam bentuk teks pohon, pakai karakter ├─ └─ dan indentasi.

"""
${badan}
"""

Aturan: 1 topik inti di paling atas, 3-6 cabang utama, tiap cabang max 3 sub-cabang, tiap node max 4 kata. Jangan keluar dari isi materi.`,
  },

  teachback: {
    nama: 'Uji Pemahaman',
    contoh: 'teachback fotosintesis',
    prompt: (badan) => `Pengguna mau belajar: *${badan}*. Buat latihan teach-back.

Format:
*RINGKASAN 30 DETIK:* 3 kalimat inti
*KERJAIN:* 3 tugas pengguna: (1) jelaskan ulang pakai kata sendiri dalam 5 kalimat, (2) jawab 1 pertanyaan sebab-akibat, (3) sebutkan 1 contoh pemakaian nyata
*KUNCI JAWABAN:* jawaban ideal singkat, taruh paling bawah biar nggak contekan.`,
  },

  namepronounce: {
    nama: 'Pelafalan Nama',
    contoh: 'namepronounce Ni Wayan Sutari',
    alias: ['lafal'],
    prompt: (badan) => {
      const [nama, asal] = badan.split('|').map((s) => s?.trim())
      return `Perkirakan cara melafalkan nama: *${nama || badan}${asal ? ` (kemungkinan dari latar ${asal})` : ''}*

Format:
*Ejaan bunyi:* mis. "SAH-yah" (suku kata ditebalkan)
*Penekanan:* suku kata mana yang ditekan
*Cara salah yang sering terjadi:* 1-2
*Catatan:* ini perkiraan dari pola bahasa; kalau ada pemilik namanya, tanya langsung tetap paling akurat.`
    },
  },

  conversationstarter: {
    nama: 'Buka Obrolan',
    contoh: 'conversationstarter kenal anak magang baru',
    alias: ['starter', 'buka-obrolan'],
    prompt: (badan) => `Buat pembuka obrolan untuk situasi: *${badan}*

Kasih 6 kalimat pendek yang bisa langsung dikirim, campur: 2 santai, 2 hangat/tulus, 2 lucu ringan. Hindari pertanyaan ya/tidak dan hindari topik berat (politik, agama, mantan).`,
  },

  complimentgen: {
    nama: 'Pujian',
    contoh: 'complimentgen teman yang baru lulus sambil kerja',
    alias: ['puji'],
    prompt: (badan) => `Buat pujian relevan untuk: *${badan}*

Kasih 4 opsi: spesifik (nyebut usaha/proses, bukan cuma "keren"), singkat (max 12 kata), tulus tanpa berlebihan, dan 1 versi humor ringan. Jangan lebay, jangan basa-basi kosong.`,
  },
}

// daftar pencarian cepat: alias -> kunci mode
const ALIAS = {}
for (const [kunci, mode] of Object.entries(MODE)) {
  ALIAS[kunci] = kunci
  for (const a of mode.alias || []) ALIAS[a] = kunci
}

const handler = async (m, { text, command, usedPrefix }) => {
  const cmd = (command || '').toLowerCase()

  if (cmd === 'aimenu') {
    const daftar = Object.entries(MODE).map(([k, v]) => `*${usedPrefix}${k}* — ${v.nama}`)
    return m.reply(
      `🤖 *Mode AI Teks* (${daftar.length} mode)\n\n${daftar.join('\n')}\n\n` +
      `Semua mode jalan di semua provider AI yang aktif. Kuncinya: *reply* pesan yang mau diolah, jadi nggak perlu copy-paste.`
    )
  }

  const kunci = ALIAS[cmd]
  const mode = MODE[kunci]
  if (!mode) return m.reply(`Mode *${cmd}* belum terdaftar.`)

  if (!activeProviders().length) {
    return m.reply('❌ Belum ada API key AI yang aktif.\nIsi minimal satu di .env: GEMINI_API_KEY / OPENROUTER_API_KEY / OPENAI_API_KEY')
  }

  const mentah = potongInput((text || '').trim() || (m.quoted?.text || '').trim())
  if (!mentah) {
    return m.reply(`🤖 *${mode.nama}*\n\nContoh:\n*${usedPrefix}${mode.contoh}*\n\nKirim *${usedPrefix}aimenu* buat lihat semua mode.`)
  }

  const diolah = mode.jalan ? mode.jalan(mentah) : { badan: mentah }
  const badan = diolah.badan || mentah
  if (!badan) return m.reply('Isinya belum kebaca. Kirim teksnya atau reply pesannya.')

  try {
    const { provider, text: jawaban } = await askAI({
      system: `${DASAR}\n\nTugas: ${mode.nama} — ${mode.sistem || ''}`.replace(/\s+—\s*$/m, ''),
      prompt: mode.prompt(diolah),
      maxTokens: MAKS_TOKEN,
    })

    const bersih = String(jawaban || '').trim()
    if (!bersih) return m.reply('❌ Model balasan kosong, coba lagi ya.')
    return m.reply(`${bersih}\n\n_<${provider}>_`)
  } catch (err) {
      return m.reply(`❌ ${mode.nama} gagal: ${err?.message || err}\n\nSemua provider dicoba tapi nggak ada yang berhasil. Cek kredit/API key di .env.`)
  }
}

// Flags 'i' harus jadi argumen KEDUA new RegExp, bukan ditulis di dalam string —
// kalau nyasar ke dalam string, '$/i' ikut jadi bagian pattern dan nggak ada
// satu command pun yang kebaca router.
const NAMA_MODE = [...new Set(Object.keys(MODE).concat(Object.values(MODE).flatMap((x) => x.alias || []), 'aimenu'))]
handler.command = new RegExp(`^(${NAMA_MODE.join('|')})$`, 'i')
// help pakai contoh pakai (bukan nama doang) biar menu-nya informatif;
// alias tetap kedaftar lewat regex di atas.
handler.help = ['aimenu', ...Object.values(MODE).map((x) => x.contoh)]
handler.menuHelp = handler.help
handler.tags = ['ai']
handler.category = 'ai'
handler.description = 'Mode teks AI: terjemah, ringkas, analogi, flashcard, mind map, dll'
handler.listModes = MODE

export default handler