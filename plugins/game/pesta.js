/* plugins/game/pesta.js */
/**
 * Omni Zenith — game pesta (cocok-cocokan, ramalan, truth or dare, sambung kata).
 * Skor pasangan pakai hash (bukan Math.random), jadi pasangan yang sama selalu
 * dapat angka yang sama — kalau random, klaim "jodoh" nggak bisa dites.
 */

const BATAS_KATA = 500
const UMUR_MAINAN = 30 * 60 * 1000

function hash(str) {
  let h = 2166136261
  for (const c of String(str)) {
    h ^= c.codePointAt(0)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const bar = (persen) => '█'.repeat(Math.round(persen / 10)) + '░'.repeat(10 - Math.round(persen / 10))

// hash bisa > 2^31, jadi geser unsigned + modulo aman
const bit = (h, geser) => (h >>> geser)
const ambil = (arr, n) => arr[((n % arr.length) + arr.length) % arr.length]

/* ============================ ship / cocok ============================ */
const VERDIK = [
  [95, '🔥 *Jodoh dunia-akhirat.* Tinggal nentuin tanggal.'],
  [85, '💚 *Sangat cocok.* Komunikasi nyambung, drama minim.'],
  [70, '✨ *Cocok.* Sama-sama mau usaha sedikit udah jalan.'],
  [55, '🌗 *Condong bisa.* Butuh waktu buat saling ngerti.'],
  [40, '😅 *Butuh kompromi berat.* Beda frekuensi, bukan berarti nggak bisa.'],
  [20, '🧊 *Zona teman permanen.*'],
  [0, '🚨 *Bisa sih, tapi butuh kesabaran ekstra.*'],
]

const CATATAN = [
  'sama-sama keras kepala — yang penting ada yang mau ngalah duluan',
  'cocok kalau satu suka ngomong dan satu suka dengerin',
  'kunci: satu tanggal bareng tanpa HP',
  'kombinasi ribet tapi seru',
  'awet kalau urusan finansial jelas dari awal',
  'jodoh kalau nggak ada yang gengsi minta maaf duluan',
]

function hitungKecocokan(a, b) {
  const kunci = [String(a).toLowerCase(), String(b).toLowerCase()].sort().join('|')
  const h = hash(kunci)
  const persen = h % 101
  return {
    persen,
    verdik: VERDIK.find((v) => persen >= v[0])[1],
    catatan: ambil(CATATAN, bit(h, 7)),
    komunikasi: 55 + (bit(h, 3) % 45),
    percaya: 50 + (bit(h, 5) % 50),
    usaha: 45 + (bit(h, 9) % 55),
  }
}

/* ============================ ramalan ============================ */
const TOPIK = {
  umum: 'Energi hari ini lagi gesit. Mulai hal yang selama ini cuma jadi wacana.',
  jodoh: 'Percakapan kecil hari ini potenzinya lebih besar dari kelihatannya. Jangan diabaikan.',
  rejeki: 'Ada uang masuk dari jalur tak terduga, tapi pengeluaran remeh lagi numpuk. Cek langganan.',
  karier: 'Kerja kerasmu mulai keliatan orang yang tepat. Siap-siap dimintai opini.',
  kesehatan: 'Kurang tidur atau kurang air putih. Badan lagi minta hal-hal basic.',
  studi: 'Materi yang tadinya amburadul bakal "klik" kalau kamu jelasin ulang ke orang lain.',
  perjalanan: 'Rute hari ini butuh rencana cadangan. Berangkat lebih pagi.',
  kreativitas: 'Ide bagus datang pas lagi nyantai. Catet sebelum ilang.',
}

const SARAN = [
  'Pakai baju warna favorit — percaya diri itu aset.',
  'Kirim pesan yang udah kamu tunda 3 hari ini.',
  'Air putih dulu, kopi belakangan.',
  'Beresin satu sudut kecil ruangan, efeknya ke kepala.',
  'Jangan scroll 30 menit pertama setelah bangun.',
  'Ucapin ke orang yang kamu hargai, hari ini pas.',
  'Tulis 3 hal yang kamu syukuri, pendek aja.',
]

const WASPADA = [
  'jangan ambil keputusan besar pas lagi lapar',
  'hindari debat kusir di grup',
  'cek ulang nominal sebelum transfer',
  'janji yang diucapkan sekarang bakal ditagih nanti',
  'waspada klaim "gratis" yang minta data pribadi',
]

const WARNA = ['hijau tosca', 'kuning kunyit', 'biru dongker', 'merah bata', 'ungu tua', 'putih tulang', 'abu karbit']

function ramalkan(siapa, topikMinta, tanggal) {
  const daftar = Object.keys(TOPIK)
  const h = hash(`${String(siapa).toLowerCase()}|${topikMinta}|${tanggal}`)
  const topik = TOPIK[topikMinta] ? topikMinta : daftar[h % daftar.length]
  return {
    topik,
    isi: TOPIK[topik],
    saran: ambil(SARAN, bit(h, 5)),
    waspada: ambil(WASPADA, bit(h, 9)),
    angka: (h % 9) + 1,
    warna: WARNA[h % WARNA.length],
  }
}

/* ============================ truth & dare ============================ */
const TRUTH = [
  'Kebohongan kecil terakhir yang kamu bilang ke orang tua?',
  'Siapa orang di grup ini yang paling sering kamu pikirin, dan kenapa?',
  'Pernah nyesel ngirim chat? Ceritain yang masih kamu inget.',
  'Hal apa yang kamu sok ngerti padahal beneran nggak paham?',
  'Momen paling memalukan dalam 30 hari terakhir?',
  'Rahasia kecil apa yang belum pernah kamu cerita ke siapa pun di sini?',
  'Kalau harus tukar hidup sama satu orang di grup ini, siapa?',
  'Apa yang kamu beli cuma karena gengsi?',
  'Sebut 3 hal yang kamu suka dari orang yang kirim pesan sebelum kamu.',
  'Kapan terakhir kali kamu bohong biar nggak ikut kumpul?',
  'Hal apa yang kamu irikan dari orang lain, dan kamu nggak mau ngaku?',
  'Nomor siapa di HP-mu yang kamu simpen tapi nggak pernah kamu hubungi?',
]

const DARE = [
  'Kirim voice 15 detik nyanyi chorus lagu anak-anak.',
  'Kirim foto paling jelek di galeri ke grup sekarang.',
  'Chat orang terakhir di list-mu pakai kalimat "aku kangen jadwal kita", lalu screenshot jawabannya.',
  'Ketik 5 kalimat tanpa huruf "a" sampai giliranmu berikutnya.',
  'Bikin stiker dari foto random di galeri, kirim ke grup.',
  'Cerita momen paling cringe versi 20 detik via voice note.',
  'Beri julukan baru ke 3 anggota grup, harus dipakai sampai game selesai.',
  'Rekam video 10 detik joget tanpa musik.',
  'Sebut 5 aplikasi yang paling sering kamu buka, jujur.',
  'Tulis pujian tulus buat orang yang paling terakhir main, tag dia.',
  'Ganti nama display-mu jadi "Aku Utang Emak-emak" selama 30 menit.',
  'Kirim satu emoji random ke orang yang kamu tag, tanpa penjelasan.',
]

/* ============================ sambung kata ============================ */
const mainan = new Map() // chatId -> { aktif, kataTerakhir, dipakai:Set, pemain:Map, akhir }

function ambilState(chatId, buatBaru = false) {
  const lama = mainan.get(chatId)
  if (lama && Date.now() - lama.akhir > UMUR_MAINAN) mainan.delete(chatId)
  if (!lama && buatBaru) mainan.set(chatId, { aktif: true, kataTerakhir: null, dipakai: new Set(), pemain: new Map(), akhir: Date.now() })
  return mainan.get(chatId) || null
}

// huruf terakhir yang jadi target; "-h"/"-ah" didrop biar game nggak macet di konsonan mati
function hurufBerikut(kata) {
  let h = kata[kata.length - 1].toLowerCase()
  if ('h'.includes(h) && kata.length > 2) h = kata[kata.length - 2].toLowerCase()
  return h
}

function giliranKata(state, jid, nama, kata) {
  const w = String(kata).toLowerCase().trim()
  if (!/^[a-z]{3,15}$/.test(w)) return { ok: false, pesan: `❌ "*${w || '?'}"* nggak valid: harus 3–15 huruf, tanpa angka/spasi/tanda baca.` }
  if (state.dipakai.has(w)) return { ok: false, pesan: `❌ "*${w}"* udah pernah dipakai. Cari kata lain.` }
  const target = state.kataTerakhir ? hurufBerikut(state.kataTerakhir) : null
  if (target && w[0] !== target) {
    return { ok: false, pesan: `❌ "*${w}"* mulai dengan "${w[0]}", padahal harus nyambung dari *${state.kataTerakhir}* → huruf "${target}".\n\nMentok? Ketik *.wordchain skip*.` }
  }
  state.dipakai.add(w)
  state.kataTerakhir = w
  state.akhir = Date.now()
  const p = state.pemain.get(jid) || { skor: 0, nama: nama || '' }
  p.skor += 1
  if (nama) p.nama = nama
  state.pemain.set(jid, p)
  const bonus = w.length >= 8 ? ' · +1 bonus kata panjang (pajangan)' : ''
  return {
    ok: true,
    pesan: `✅ *${w}* → lanjut ke huruf "${hurufBerikut(w)}"\n${state.pemain.size} pemain · ${state.dipakai.size} kata terpakai${bonus}.\n\nNilai: *.wordchain skor* · keluar: *.wordchain stop*`,
  }
}

function peringkat(state) {
  return [...state.pemain.entries()].sort((a, b) => b[1].skor - a[1].skor)
}

/* ============================ handler ============================ */
const handler = async (m, { text, command, usedPrefix }) => {
  const cmd = (command || '').toLowerCase()
  const arg = (text || '').trim()

  /* ---- cocok-cocokan ---- */
  if (['ship', 'cocok', 'jodoh', 'match'].includes(cmd)) {
    const disebut = (m.mentionedJid || []).slice(0, 2)
    let pieces = arg.split(/\s+dan\s+|\s*\+\s*|[|;,]/).map((s) => s.trim()).filter(Boolean)
    // ".ship budi sari" (spasi doang) dianggap dua nama, bukan satu nama panjang
    if (pieces.length === 1) {
      const kata = pieces[0].split(/\s+/).filter(Boolean)
      if (kata.length === 2) pieces = kata
    }
    const kiri = disebut[0] ? `@${disebut[0].split('@')[0]}` : pieces[0]
    const kanan = disebut[1] ? `@${disebut[1].split('@')[0]}` : pieces[1] || m.pushName
    if (!kiri) {
      return m.reply(
        `💘 *Cocok-cocokan*\n\nTag dua orang:\n*${usedPrefix}ship* @user1 @user2\n\nAtau tulis namanya:\n*${usedPrefix}ship* Budi|Sari\n\n_Angkanya konsisten: pasangan sama → skor sama, nggak diacak tiap kirim._`
      )
    }
    const r = hitungKecocokan(kiri, kanan)
    return m.reply(
      [
        `💘 *${kiri} × ${kanan}*`,
        '',
        `${bar(r.persen)} *${r.persen}% jodoh*`,
        `Komunikasi : ${bar(r.komunikasi)} ${r.komunikasi}%`,
        `Percaya     : ${bar(r.percaya)} ${r.percaya}%`,
        `Usaha bareng: ${bar(r.usaha)} ${r.usaha}%`,
        '',
        r.verdik,
        `_Catatan: ${r.catatan}_`,
        '',
        '_(game seru-seruan, bukan ramalan beneran)_',
      ].join('\n'),
      { mentions: disebut }
    )
  }

  /* ---- ramalan ---- */
  if (['fortune', 'ramalan', 'shio'].includes(cmd)) {
    const minta = (arg.split(/\s+/)[0] || 'umum').toLowerCase()
    const siapa = m.pushName || 'Kamu'
    const tanggal = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
    const r = ramalkan(siapa, minta, tanggal)
    return m.reply(
      `🔮 *Ramalan ${siapa} — ${r.topik}*\n_${tanggal}_\n\n${r.isi}\n\n💡 Saran   : ${r.saran}\n⚠️ Waspada : ${r.waspada}\n🍀 Angka   : ${r.angka} · warna hoki: ${r.warna}\n\nTopik: ${Object.keys(TOPIK).join(', ')}\n_(hiburan, jangan jadiin dasar keputusan)_`
    )
  }

  /* ---- truth or dare ---- */
  if (['truth', 'dare', 'kebenaran', 'berani'].includes(cmd)) {
    const jujur = cmd === 'truth' || cmd === 'kebenaran'
    const pool = jujur ? TRUTH : DARE
    // seed berubah tiap ~1 menit & per orang, biar nggak nyangkut di satu pertanyaan
    const seed = hash(`${m.sender}|${jujur ? 't' : 'd'}|${Math.floor(Date.now() / 60000)}`)
    const target = m.mentionedJid?.[0]
    const siapa = target ? `@${target.split('@')[0]}` : m.pushName || 'Kamu'
    return m.reply(
      `${jujur ? '🤔 *TRUTH*' : '😈 *DARE*'} — ${siapa}\n\n${pool[seed % pool.length]}\n\n_Katalog: ${pool.length} ${jujur ? 'pertanyaan' : 'tantangan'}. Kirim lagi buat dapat yang baru._`,
      { mentions: target ? [target] : [] }
    )
  }

  /* ---- sambung kata ---- */
  if (['wordchain', 'rantai', 'ambung'].includes(cmd)) {
    const bagian = arg.split(/\s+/).filter(Boolean)
    const sub = (bagian[0] || '').toLowerCase()
    const kata = sub === 'kata' ? bagian.slice(1).join('') : bagian[0] || ''

    if (sub === 'mulai' || sub === 'start') {
      mainan.set(m.chat, { aktif: true, kataTerakhir: null, dipakai: new Set(), pemain: new Map(), akhir: Date.now() })
      return m.reply(
        [
          '🔤 *Sambung kata aktif.*',
          '',
          'Aturan:',
          '- Kata baru harus mulai dari huruf terakhir kata sebelumnya',
          '- 3–15 huruf, tanpa angka/spasi/tanda baca',
          '- Nggak boleh mengulang kata yang udah dipakai',
          '',
          `Main: *${usedPrefix}wordchain apel* → *${usedPrefix}wordchain lempeng* → *${usedPrefix}wordchain gading*`,
          `Bantuan: *${usedPrefix}wordchain skor* · lewatin: *${usedPrefix}wordchain skip* · berhenti: *${usedPrefix}wordchain stop*`,
        ].join('\n')
      )
    }

    const state = ambilState(m.chat)
    if (!state) return m.reply(`Belum ada mainan aktif di ${m.isGroup ? 'grup' : 'chat'} ini.\nKetik *${usedPrefix}wordchain mulai* dulu.`)

    if (sub === 'stop' || sub === 'berhenti' || sub === 'keluar') {
      const daftar = peringkat(state)
      mainan.delete(m.chat)
      return m.reply(
        `🏁 *Sambung kata selesai* — ${state.dipakai.size} kata, ${daftar.length} pemain.\n\n${daftar.map(([jid, p], i) => `${i + 1}. ${p.nama || `@${jid.split('@')[0]}`} — ${p.skor} kata`).join('\n') || '(nggak ada yang nyetak kata)'}\n\nMain lagi: *${usedPrefix}wordchain mulai*`,
        { mentions: daftar.map(([jid]) => jid) }
      )
    }

    if (sub === 'skor' || sub === 'score' || sub === 'peringkat') {
      const daftar = peringkat(state)
      return m.reply(
        [
          '🔤 *Skor sambung kata*',
          `Kata terakhir: *${state.kataTerakhir || '-'}* → target huruf "${state.kataTerakhir ? hurufBerikut(state.kataTerakhir) : '?'}"`,
          `Terpakai: ${state.dipakai.size}/${BATAS_KATA} kata`,
          '',
          daftar.map(([jid, p], i) => `${i + 1}. ${p.nama || `@${jid.split('@')[0]}`} — ${p.skor}`).join('\n') || '(belum ada nilai)',
        ].join('\n'),
        { mentions: daftar.map(([jid]) => jid) }
      )
    }

    if (sub === 'skip' || sub === 'lewati') {
      state.kataTerakhir = null
      state.akhir = Date.now()
      return m.reply('⏭️ Rantai direset — bebas lanjut pakai kata apa aja (yang belum pernah dipakai).')
    }

    if (state.dipakai.size >= BATAS_KATA) {
      return m.reply(`🤯 ${BATAS_KATA} kata udah kepake. Ketik *${usedPrefix}wordchain mulai* buat sesi baru.`)
    }

    if (!kata) {
      return m.reply(`Tulis katanya: *${usedPrefix}wordchain ${state.kataTerakhir ? `"${hurufBerikut(state.kataTerakhir)}..."` : 'apel'}*`)
    }
    const hasil = giliranKata(state, m.sender, m.pushName, kata)
    return m.reply(hasil.pesan)
  }

  return m.reply(`Command *${cmd}* belum terdaftar di modul pesta.`)
}

handler.command = /^(ship|cocok|jodoh|match|fortune|ramalan|shio|truth|dare|kebenaran|berani|wordchain|rantai|ambung)$/i
handler.help = ['ship @user1 @user2', 'cocok Budi|Sari', 'fortune jodoh', 'truth', 'dare', 'wordchain mulai']
handler.menuHelp = handler.help
handler.tags = ['game']
handler.category = 'game'
handler.description = 'Game pesta: cocok-cocokan, ramalan, truth or dare, sambung kata'

export default handler