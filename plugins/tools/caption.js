// .caption — caption + hashtag siap tempel buat IG/TikTok/WA/FB.
// Pakai template + bank kata, bukan AI, jadi nggak nyentuh kredit.

const NADA = {
  lucu: {
    emoji: ['😂', '🤌', '💀', '🫠', '😭'],
    hook: [
      (t) => `POV: ${t} tapi tetap sok santai`,
      (t) => `Nggak ada yang nanya, tapi gue cerita: ${t}`,
      (t) => `Ekspektasi: ${t}. Realita: ya gitu deh`,
      (t) => `Konten bermutu hari ini: ${t}`,
    ],
    isi: [
      'Nggak seberapa penting, tapi lucu. Cukup buat bikin orang berhenti scroll.',
      'Gue juga nggak tahu ini buat apa, yang penting upload.',
      'Kalau kamu relate, berarti kita satu geng.',
    ],
    cta: 'Tag temen yang bakal ngelakuin ini 😂',
  },
  jualan: {
    emoji: ['🔥', '✅', '💯', '🛍️', '⚡'],
    hook: [
      (t) => `${t} — problem paling umum, solved dalam 1 langkah`,
      (t) => `Kenapa ${t} kamu selalu gagal? Ini penyebabnya`,
      (t) => `Udah coba macem-macem? ${t} versi ini yang paling awet`,
      (t) => `Stok ${t} tinggal beberapa, jangan nyesel nanti`,
    ],
    isi: [
      'Bahan premium, harga masuk akal, garansi jelas. Dipakai harian juga kuat.',
      'Hasilnya konsisten, nggak cuma bagus di awal. Banyak yang repeat order.',
      'Free konsultasi sebelum beli. Tanya aja di komentar, dibalas satu-satu.',
    ],
    cta: 'Chat sekarang, tulis “MAU” di komentar 💬',
  },
  bucin: {
    emoji: ['🥺', '❤️', '🫶', '🌙', '✨'],
    hook: [
      (t) => `Definisi tenang: ${t}`,
      (t) => `Sejak ada ${t}, hal kecil jadi terasa cukup`,
      (t) => `Kamu, ${t}, dan kopi pagi. Itu aja udah banyak`,
      (t) => `${t} yang nggak pernah bikin bosan`,
    ],
    isi: [
      'Nggak perlu ramai, yang ada aja.',
      'Terima kasih sudah bertahan sampai titik ini.',
      'Semoga yang kamu tunggu lagi jalan ke kamu.',
    ],
    cta: 'Kirim ini ke orangnya langsung 🫶',
  },
  bijak: {
    emoji: ['🌿', '🕊️', '☀️', '📚', '💡'],
    hook: [
      (t) => `Belajar dari ${t}: proses nggak pernah khianat`,
      (t) => `${t} mengajarkan satu hal sederhana`,
      (t) => `Catatan pendek tentang ${t}`,
      (t) => `Kalau lagi capek soal ${t}, baca ini sebentar`,
    ],
    isi: [
      'Kamu nggak telat, kamu cuma lagi di jalur yang nggak ramai.',
      'Yang kecil tapi konsisten, nanti kelihatan sendiri hasilnya.',
      'Istirahat bukan berarti berhenti. Nggak apa-apa.',
    ],
    cta: 'Simpan buat dibaca lagi nanti 📌',
  },
  review: {
    emoji: ['⭐', '🎬', '📝', '🍿', '🔍'],
    hook: [
      (t) => `Review jujur: ${t}`,
      (t) => `Abis nyoba ${t}, ini yang gue dapet`,
      (t) => `${t} — worth it atau cuma hype?`,
      (t) => `3 hal yang nggak ada di review ${t}`,
    ],
    isi: [
      'Plus: gampang dipakai, hasilnya kelihatan. Minus: ada kurva belajar di awal.',
      'Buat harga segini, kualitasnya di atas ekspektasi. Buat yang perfeksionis, mungkin kurang.',
      'Rekomendasi buat pemula. Kalau udah advanced, mending varian yang lebih tinggi.',
    ],
    cta: 'Kasih nilai 1-10 di komentar 👇',
  },
  galau: {
    emoji: ['🌧️', '🥀', '🌙', '💔', '🎧'],
    hook: [
      (t) => `${t}, dan aku tetap pura-pura baik-baik aja`,
      (t) => `Ada yang nggak selesai soal ${t}`,
      (t) => `Lama-lama, ${t} jadi cuma cerita`,
      (t) => `Notifikasi kosong, ${t} penuh`,
    ],
    isi: [
      'Nggak semua hal perlu diomongin. Sebagian cuma perlu dilalui.',
      'Aku nggak marah, cuma capek berharap.',
      'Beberapa bab emang ditutup sendirian.',
    ],
    cta: 'Lagi di fase yang sama? Kamu nggak sendiri 🤍',
  },
}

const PLATFORM = {
  ig: { tag: 12, gaya: 'Spasi antar paragraf pendek, hashtag ditaruh di komentar juga boleh.' },
  tiktok: { tag: 6, gaya: 'Baris pertama harus jadi hook; video 15-30 detik lebih nempel.' },
  wa: { tag: 3, gaya: 'Status WA: 2 baris aja, tanpa hashtag banyak.' },
  fb: { tag: 5, gaya: 'Postingan FB boleh 3-4 paragraf, akhiri dengan pertanyaan.' },
}

const UMUM = ['fyp', 'viral', 'explore', 'reels', 'contentcreator', 'daily', 'indonesia', 'foryoupage', 'trending', 'karyalokal', 'ngonten', 'rekomendasi']

const bersih = (s) => String(s || '').trim()
const kataDari = (topik) =>
  [...new Set(
    bersih(topik)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !['dan', 'yang', 'buat', 'sama', 'dari', 'untuk', 'ini', 'itu', 'gue', 'aku'].includes(w))
  )]

function hashtag(topik, nada, jumlah) {
  const inti = kataDari(topik)
  const set = new Set()
  for (const w of inti) set.add(w)
  if (inti.length > 1) set.add(inti.join(''))
  set.add(nada)
  for (const w of UMUM) set.add(w)
  return [...set]
    .filter(Boolean)
    .slice(0, jumlah)
    .map((t) => `#${t.replace(/[^a-z0-9_]/g, '')}`)
    .filter((t) => t.length > 2)
    .join(' ')
}

const handler = async (m, { args, command, text, usedPrefix }) => {
  const mentah = String(text || args.join(' ')).trim()

  if (!mentah) {
    return m.reply(
      `✍️ *Caption + hashtag otomatis*\n\n` +
        `Format: *${usedPrefix}${command} <nada> <platform> <topik>*\n` +
        `Nada: ${Object.keys(NADA).join(', ')}\n` +
        `Platform: ${Object.keys(PLATFORM).join(', ')}\n\n` +
        `Contoh:\n` +
        `• *${usedPrefix}caption jualan ig kopi susu gula aren*\n` +
        `• *${usedPrefix}caption lucu tiktok kucing oren muke maroh*\n` +
        `• *${usedPrefix}caption bijak wa perjalanan malam*\n\n` +
        `Aturan:\n` +
        `• *${usedPrefix}caption 20 hashtag <topik>* → atur jumlah hashtag\n` +
        `• *${usedPrefix}hashtag kopi susu* → hashtag doang`
    )
  }

  let jumlahTag = 0
  let badan = mentah
  const banyak = mentah.match(/(\d{1,2})\s*hashtag/i)
  if (banyak) {
    jumlahTag = Math.max(3, Math.min(Number(banyak[1]), 25))
    badan = mentah.replace(/(\d{1,2})\s*hashtag/i, ' ').trim()
  }

  let nada = null
  let platform = null
  const topikBagian = []

  for (const w of badan.split(/\s+/).filter(Boolean)) {
    const k = w.toLowerCase()
    if (!nada && NADA[k]) {
      nada = k
      continue
    }
    if (!platform && PLATFORM[k]) {
      platform = k
      continue
    }
    topikBagian.push(w)
  }

  nada = nada || 'lucu'
  platform = platform || 'ig'
  const topik = topikBagian.join(' ')

  if (!topik) return m.reply(`Topiknya mana? Contoh: *${usedPrefix}caption ${nada} ${platform} keripik kaca pedas*`)

  const batas = jumlahTag || PLATFORM[platform].tag

  if (command === 'hashtag') return m.reply(`🏷️ *Hashtag untuk "${topik}"*\n\n${hashtag(topik, nada, batas)}\n\n_${batas} hashtag, tinggal copy._`)

  const cfg = NADA[nada]
  const seed = topik.length + kataDari(topik).length

  const opsi = [0, 1, 2].map((i) => {
    const hook = cfg.hook[(seed + i) % cfg.hook.length](topik)
    const isi = cfg.isi[(seed + i) % cfg.isi.length]
    const emo = cfg.emoji[(seed + i) % cfg.emoji.length]
    return `${hook} ${emo}\n\n${isi}\n\n${cfg.cta}`
  })

  return m.reply(
    [
      `✍️ *Caption • ${nada} • ${platform}*`,
      `_topik: ${topik} · versi mentah, tinggal diedikit dikit biar nyambung sama gaya kamu_`,
      '',
      ...opsi.flatMap((o, i) => [`——— OPSI ${i + 1} ———`, o, '']),
      `🏷️ *Hashtag (${batas}):*`,
      hashtag(topik, nada, batas),
      '',
      `💡 ${PLATFORM[platform].gaya}`,
    ].join('\n').slice(0, 3800)
  )
}

handler.command = /^(caption|capsyun|hashtag|catcuan)$/i
handler.help = ['caption <nada> <platform> <topik>', 'caption 20 hashtag <topik>', 'hashtag <topik>']
handler.menuHelp = handler.help
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Bikin caption (lucu/jualan/bucin/bijak/review/galau) + hashtag buat IG, TikTok, WA, FB'

export default handler