// Pengaman gosip grup: ngingetin pas obrolan mulai nyangkut agama, suku/ras,
// fisik, atau aib orang. Dimanggil dari core/router-pesan.js tiap ada pesan masuk.
// Makian biasa BUKAN urusan file ini (itu .badword). Aktif per grup via .spill on

import { getDb } from './sqlite.js'

const KUNCI = 'spill'
const BATAS_BISU = 3
const JEDA_BERSIH = 3600000
const LAMA_BISU = 21600000

// [pola, poin, label, saran yang masih boleh diomongin]
export const GARIS = [
  [/(\b(noda|kotor|rusak|bobot)\b.{0,14}\b(agama|iman|keyakinan|tuhan|nabi|kitab)\b)|\b(murtad|kafir|sesat|suren(ah)?|agama( ?lo| ?lu| ?kamu)?)\b/i, 30, 'nyeret agama', 'Boleh cerita pengalaman agama sendiri, asal nggak jadi ukuran buat ngejelekin orang lain.'],
  [/\b(debat|nerakain|kafir(ing)?|sesatin)\b.{0,14}\b(sunni|syiah|khilafiah|madzhab|iman|agama|keyen?|tuhan)\b/i, 26, 'perang denominasi', 'Kalau mau bahas agama, bahas ajarannya — bukan iman orang yang di sini.'],
  [/\b(cebong|kampret|bangjo|cingme(i)?|cimeng|komedo|lanang|kunyit|monopoli|china( ?dot ?com)?)\b/i, 28, 'stempel suku/ras', 'Boleh: "gue orang Batak ya teriak-teriak gitu" soal diri sendiri.'],
  [/\b(orang|asal|suku|marga|katuranggan|wong|ciai?nya?)\b.{0,18}\b(emang|memang|bawaan|rata-?rata|dari (kecil|nenek|bapak|kakek|luhur))\b/i, 26, 'generalisasi suku', 'Boleh: "budaya daerah X terkenal macem-macem" sebagai budaya, bukan sebagai watak individunya.'],
  [/\b(hitam|item|kriting|moncong|bule|ndut|gendut|pendek|jari( ?ng)?)\b.{0,18}\b(muka|wajah|badan|napas|bau|jutek|pelit|bisa|kelihatan)\b|\b(muka|wajah|badan)\b.{0,18}\b(hitam|item|kriting|moncong|ndut|gendut|belepotan)\b/i, 34, 'ras + fisik digabung', 'Ngeledek bentuk badan orang = selalu merah. Ngeledek badan sendiri, masih hijau.'],
  // catatan: makian biasa (bego, tolol, anjir, dsb) SENGAJA nggak dideteksi di sini
  // — itu urusan .badword. Yang dijaga cuma serangan ke bentuk badan/kondisi/identitas.
  [/\b(jelek(nya)?|buruk ?muka|macem ?babi|monyet|kodok|babi|cacat|kelainan|autis|down ?sindrom|lgbt( ?bi)?|banci|homo( ?sih)?|lesbian|war( ?piga)?)\b/i, 30, 'hina fisik/orientasi/kondisi', 'Marah biasa ("sabar dong!") nggak masalah. Yang nggak boleh: nyerang badan, kondisi, atau identitas orangnya.'],
  [/\b(kamu|lo|lu|dia|si \w+|emak|bokap)\b.{0,12}\b(gemuk|gendut|ndut|item|hitam|pendek|kriting|lebar|bulek)\b|\b(gemuk|gendut|item|hitam|pendek)\b.{0,12}\banak ?mu|bapak ?mu/i, 18, 'body shaming', 'Kalau mau komentar, komentar ke pilihan (potongan rambut baru, kaos itu) — bukan ke badannya.'],
  [/\b(bisa|bodoh|gagal|salah)\b.{0,14}\b(bapak|emak|ortu|elu|keluarga|silsilah|gen)\b|\bbapak ?(nggak|bukan|ndak) ?ada\b/i, 30, 'bawa orang tua', 'Kalau kesel, tembak ke kegiatannya: "itu salah hitung" — jangan ke keturunannya.'],
  [/\b(miskin|kurang ?ajar|gak ?beres|no ?hp|kumuh|kampungan)\b|\bhidup ?gak ?lama\b/i, 24, 'hina keadaan ekonomi', 'Boleh: "lagi sempit nih bulan ini" sebagai fakta sendiri.'],
  [/screen ?shot ?(chat|w[a@]|dm|pv|pri( ?vat)?)|kirimin ?(gue|a|gw) ?(foto|vp|voice|tranksi|resi) ?(dia|cewek|cowok|mantan)? ?(dong|gih|nih)|foto ?(dia|gebetan|mantan|ktp)|data ?(pribadi|ktp|nomor)|nama ?(asli|beneran|sebenernya|lengkap) ?(dia|si)?|sebar(in)? ?(nomor|no ?hp|kontak|alamat)/i, 32, 'sebar isi privat orang', 'Boleh: "dia lagi ada masalah" tanpa nama, foto, atau isi chat yang di-screenshot.'],
]

const GOSIP = /\b(si (dia|cebe?k?|cewek|cowok|gebetan|mantan|anak)|curhat|rahasia ?nih|jangan ?bilang ?siapa|denger ?kabarnya|katanya ?sih)\b/i

export const level = (skor) => (skor >= 28 ? 'PECAH' : skor >= 16 ? 'HOT' : skor >= 1 ? 'TIPIS' : 'AMAN')

export function bedah(teks) {
  const kena = []
  let skor = 0
  for (const [re, poin, label, aman] of GARIS) {
    if (!re.test(teks)) continue
    skor += poin
    kena.push({ poin, label, aman })
  }
  return { skor, kena, gosip: GOSIP.test(teks) }
}

export function kotak(judul, baris = []) {
  return ['╭─〔 ' + judul + ' 〕', '│', ...baris.map((b) => `│ ${b}`), '╰──────────────'].join('\n')
}

export function spillAktif(chatId) {
  try {
    return getDb().prepare(`SELECT value FROM group_settings WHERE chatId = ? AND key = '${KUNCI}'`).get(chatId)?.value === '1'
  } catch {
    return false
  }
}

export function setSpill(chatId, nilai) {
  getDb()
    .prepare(`INSERT INTO group_settings (chatId, key, value) VALUES (?, '${KUNCI}', ?) ON CONFLICT(chatId, key) DO UPDATE SET value = excluded.value`)
    .run(chatId, String(nilai))
}

const tabungan = new Map()
const bisuLama = new Map()

function catat(key) {
  const sekarang = Date.now()
  const lama = (tabungan.get(key) || []).filter((t) => sekarang - t < JEDA_BERSIH)
  lama.push(sekarang)
  tabungan.set(key, lama)
  return lama.length
}

async function adminGroup(conn, chatId, jid) {
  try {
    const meta = await conn.groupMetadata(chatId)
    const p = meta.participants.find((x) => x.id === jid)
    return p?.admin != null
  } catch {
    return false
  }
}

function teksMentah(raw) {
  const isi = raw?.message
  if (!isi) return ''
  const m = isi.extendedTextMessage || isi.imageMessage || isi.videoMessage || isi.conversation || null
  if (!m) return ''
  return String(m.text || m.caption || '').trim()
}

export async function handleSpillMessage(conn, raw) {
  try {
    const chat = raw?.key?.remoteJid
    if (!chat || !chat.endsWith('@g.us')) return false
    if (raw?.key?.fromMe) return false
    if (!spillAktif(chat)) return false

    const pengirim = raw?.key?.participant || raw?.key?.remoteJid
    if (!pengirim) return false

    const teks = teksMentah(raw)
    if (teks.length < 12) return false

    if (await adminGroup(conn, chat, pengirim)) return false

    const { skor, kena, gosip } = bedah(teks)

    // gosip yang belum melanggar: 1 peringatan santai per 30 menit per orang
    if (!skor) {
      if (!gosip) return false
      const k = `${chat}|${pengirim}|g`
      if (Date.now() - (bisuLama.get(k) || 0) < 1800000) return false
      bisuLama.set(k, Date.now())
      await conn.sendMessage(chat, {
        text: kotak('SPILL SAMPAI MANA', ['Gosip boleh, tapi nama, foto, dan isi chat orang jangan disebar ya.', 'Bot bakal nyeletuk lagi kalau mulai bawa suku, agama, atau fisik.']),
      })
      return false
    }

    const label = [...new Set(kena.map((k) => k.label))].slice(0, 2).join(' + ')
    const saran = kena[0]?.aman || 'Tahan dikit, obrolan tetep jalan tanpa nyangkut hal itu.'
    const jumlah = catat(`${chat}|${pengirim}`)

    const baris = [
      `@${pengirim.split('@')[0]} ini udah kena *${label}* — bukan candaan lagi.`,
      'Berhenti di sini, nggak usah dilanjutkan.',
      '',
      `✍️ ${saran}`,
    ]
    if (jumlah < BATAS_BISU) baris.push('', `⏱️ Peringatan ${jumlah}/${BATAS_BISU} dalam sejam → abis itu dibisuin.`)

    await conn.sendMessage(chat, { text: kotak('SPILL SAMPAI MANA', baris), mentions: [pengirim] })

    if (jumlah >= BATAS_BISU) {
      tabungan.set(`${chat}|${pengirim}`, [])
      try {
        await conn.groupParticipantsUpdate(chat, [pengirim], 'restrict')
        await conn.sendMessage(chat, { text: `🤫 Admin: @${pengirim.split('@')[0]} dibisuin 6 jam karena 3 peringatan beruntun.`, mentions: [pengirim] })
        setTimeout(() => {
          conn.groupParticipantsUpdate(chat, [pengirim], 'unrestrict').catch(() => {})
        }, LAMA_BISU)
      } catch {
        await conn.sendMessage(chat, { text: '🔇 Aku nggak punya izin bisuin di sini. Admin yang handle ya.' })
      }
    }

    return false
  } catch {
    return false
  }
}

export default { handleSpillMessage, bedah, spillAktif, setSpill, level, GARIS, kotak }