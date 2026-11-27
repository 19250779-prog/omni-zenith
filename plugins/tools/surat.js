// .surat — bikin surat izin/sakit/pernyataan/kuasa jadi teks rapi + file DOCX.
// Sistem template (bukan AI), jadi jalan tanpa kredit apa pun.

import { Document, Packer, Paragraph, TextRun, AlignmentType } from 'docx'

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

const KOTA = ['jakarta', 'bandung', 'surabaya', 'medan', 'semarang', 'palembang', 'makassar', 'depok', 'tangerang', 'bekasi', 'bogor', 'yogyakarta', 'jogja', 'denpasar', 'balikpapan', 'batam', 'pekanbaru', 'malang', 'serang', 'cimahi']

const JENIS = {
  izin: {
    label: 'Surat Izin Tidak Masuk Kerja',
    wajib: ['nama', 'untuk', 'tanggal'],
    opsional: ['kota', 'tempat', 'jabatan', 'alasan', 'lama', 'hp'],
  },
  sakit: {
    label: 'Surat Keterangan Sakit',
    wajib: ['nama', 'untuk', 'tanggal'],
    opsional: ['kota', 'dokter', 'lama', 'alasan', 'tempat', 'hp'],
  },
  pernyataan: {
    label: 'Surat Pernyataan',
    wajib: ['nama', 'isi', 'untuk'],
    opsional: ['kota', 'nik', 'alamat', 'jabatan', 'tempat', 'hp'],
  },
  kuasa: {
    label: 'Surat Kuasa',
    wajib: ['nama', 'kepada', 'isi', 'untuk'],
    opsional: ['kota', 'nik', 'alamat', 'tempat', 'jabatan'],
  },
}

const tanggalIndo = (d = new Date()) => `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`

function bacaTanggal(nilai) {
  if (!nilai) return null
  const t = String(nilai).trim().toLowerCase()
  if (t === 'sekarang' || t === 'hari ini') return tanggalIndo()

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t)
  if (iso) return tanggalIndo(new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])))

  const id = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t)
  if (id) {
    const tahun = Number(id[3]) < 100 ? 2000 + Number(id[3]) : Number(id[3])
    return tanggalIndo(new Date(tahun, Number(id[2]) - 1, Number(id[1])))
  }

  const namaBulan = BULAN.find((b) => t.includes(b.toLowerCase()))
  const angka = t.match(/(\d{1,2})/)
  if (namaBulan && angka) {
    const bulan = BULAN.indexOf(namaBulan)
    const tahun = (t.match(/(20\d{2})/) || [])[1] || String(new Date().getFullYear())
    return `${angka[1]} ${namaBulan} ${tahun}`
  }

  return String(nilai).slice(0, 40)
}

// "nama: Budi" / "Nama - Budi" -> { nama: 'Budi' }
// Pemisah antar isian: baris baru atau tanda | (karena router pemisah args pakai spasi)
const ALIAS = { nohp: 'hp', nomer: 'hp', nomorhp: 'hp', nm: 'nama', tgl: 'tanggal', tanggalsurat: 'tanggal', tujuan: 'untuk', perihal: 'isi', sbg: 'jabatan', nim: 'nik', alamatrumah: 'alamat' }

function bacaIsi(teks) {
  const hasil = {}
  for (const baris of String(teks || '').split(/\r?\n|\||;/)) {
    const m = baris.match(/^\s*([A-Za-z ]{2,18})\s*[:=\-]\s*(.+?)\s*$/)
    if (!m) continue
    const mentah = m[1].toLowerCase().replace(/[^a-z]/g, '')
    if (mentah.length < 2) continue
    hasil[ALIAS[mentah] || mentah] = m[2].trim()
  }
  return hasil
}

const tempatTanggal = (data) => {
  const k = String(data.kota || data.tempat || '').trim()
  const cocok = KOTA.find((c) => k.toLowerCase().includes(c))
  return `${cocok ? cocok.charAt(0).toUpperCase() + cocok.slice(1) : k || '............................'}, ${tanggalIndo()}`
}

const sapaan = (data) => {
  const u = String(data.untuk || data.tujuan || '').trim()
  if (!u) return 'Yth. ....................................,\ndi tempat,'
  return `Yth. ${u},\ndi tempat,`
}

const identitas = (data) =>
  [['Nama', data.nama], ['Tempat, tanggal lahir', data.lhr], ['Jabatan', data.jabatan], ['NIK / No. induk', data.nik || data.nim], ['Alamat', data.alamat], ['No. HP', data.hp]]
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n')

// satu sumber kebenaran: array paragraf, dipakai buat teks chat maupun DOCX
function susun(jenis, data) {
  const cfg = JENIS[jenis]
  const lama = data.lama ? ` selama ${data.lama}` : ''
  const badan = []

  if (jenis === 'izin') {
    badan.push(
      'Dengan hormat,',
      'Yang bertanda tangan di bawah ini:',
      identitas(data),
      `dengan ini menyampaikan bahwa saya tidak dapat masuk bekerja seperti biasanya${lama} pada tanggal ${bacaTanggal(data.tanggal)} dikarenakan ${data.alasan || 'keperluan keluarga yang tidak dapat ditinggalkan'}.`,
      'Demikian pemberitahuan ini saya sampaikan. Atas perhatian dan pengertian Bapak/Ibu, saya ucapkan terima kasih.'
    )
  } else if (jenis === 'sakit') {
    badan.push(
      'Dengan hormat,',
      'Yang bertanda tangan di bawah ini:',
      identitas(data),
      `dengan ini menyatakan bahwa saya sedang sakit${lama} sejak tanggal ${bacaTanggal(data.tanggal)}${data.alasan ? ` dengan keluhan ${data.alasan}` : ''}${data.dokter ? ` dan telah diperiksa oleh ${data.dokter}` : ''}.`,
      'Selama masa pemulihan tersebut saya mohon dibebaskan sementara dari kewajiban bekerja atau kuliah. Demikian surat keterangan ini saya buat dengan sebenar-benarnya untuk dapat dipergunakan semestinya.'
    )
  } else if (jenis === 'pernyataan') {
    badan.push(
      'Yang bertanda tangan di bawah ini:',
      identitas(data),
      'dengan ini menyatakan bahwa:',
      data.isi,
      'Demikian surat pernyataan ini saya buat dalam keadaan sadar, tanpa paksaan dari pihak mana pun, dan saya sanggup bertanggung jawab penuh atas pernyataan tersebut.'
    )
  } else {
    badan.push(
      'Yang bertanda tangan di bawah ini sebagai PIHAK PERTAMA:',
      identitas(data),
      `memberikan kuasa kepada ${data.kepada} sebagai PIHAK KEDUA untuk:`,
      data.isi,
      'Surat kuasa ini berlaku sejak tanggal ditandatangani dan dapat dipergunakan sebagaimana mestinya.'
    )
  }

  return [
    { t: cfg.label.toUpperCase(), b: true, u: true, c: true },
    { t: '' },
    { t: tempatTanggal(data), c: true },
    { t: '' },
    ...(jenis === 'pernyataan' || jenis === 'kuasa' ? [] : [{ t: sapaan(data) }, { t: '' }]),
    ...badan.flatMap((t, i) => (i === 2 ? [{ t }, { t: '' }] : [{ t }])),
    { t: '' },
    { t: 'Hormat saya,', c: true },
    { t: '' },
    { t: data.nama || '(____________________)', c: true, b: true },
  ]
}

const jadiTeks = (paragraf) => paragraf.map((p) => (p.t ? (p.b || p.u ? `*${p.t}*` : p.t) : '')).join('\n')

async function jadiDocx(paragraf, judul) {
  const doc = new Document({
    creator: 'Omni Zenith',
    title: judul,
    sections: [
      {
        properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
        children: paragraf.map((p) => new Paragraph({
          alignment: p.c ? AlignmentType.CENTER : AlignmentType.LEFT,
          spacing: { after: 140 },
          children: [new TextRun({ text: p.t || '', bold: !!p.b, italics: !!p.i, underline: p.u ? {} : undefined, size: 22 })],
        })),
      },
    ],
  })

  return Packer.toBuffer(doc)
}

const handler = async (m, { conn, args, text, usedPrefix, command }) => {
  const jenis = String(args[0] || '').toLowerCase().replace(/[^a-z]/g, '')
  const cfg = JENIS[jenis]

  if (args[1] === 'daftar' || (!cfg && jenis === 'daftar')) {
    return m.reply(
      Object.entries(JENIS)
        .map(([k, v]) => `*${k}* — ${v.label}\nwajib: ${v.wajib.join(', ')}\nbisa tambah: ${v.opsional.join(', ')}`)
        .join('\n\n')
    )
  }

  if (!cfg) {
    return m.reply(
      `📄 *Generator surat*\n\n` +
        `Pilih salah satu, terus isi datanya baris per baris:\n` +
        `• *${usedPrefix + command} izin*\n` +
        `• *${usedPrefix + command} sakit*\n` +
        `• *${usedPrefix + command} pernyataan*\n` +
        `• *${usedPrefix + command} kuasa*\n\n` +
        `Contoh:\n*${usedPrefix + command} sakit*\n` +
        `nama: Budi Santoso\nuntuk: HRD PT Maju Jaya\ntanggal: 15/10/2026\n` +
        `lama: 2 hari\nalasan: demam dan flu\nkota: Bekasi\n\n` +
        `Hasilnya: teks siap salin + file DOCX.\nCek isian yang tersedia: *${usedPrefix + command} daftar*`
    )
  }

  // router misahin args pakai spasi (enter-nya ilang), jadi isi surat dibaca dari pesan asli
  const pesanAsli = String(m.raw?.message?.extendedTextMessage?.text || m.raw?.message?.conversation || text || '')
  const mulai = pesanAsli.toLowerCase().indexOf(jenis)
  const tubuh = mulai >= 0 ? pesanAsli.slice(mulai + jenis.length) : args.slice(1).join(' ')
  const data = bacaIsi(tubuh)
  const kurang = cfg.wajib.filter((k) => !data[k])

  if (kurang.length) {
    return m.reply(
      `✍️ *${cfg.label}*\n\nYang belum diisi:\n` +
        kurang.map((k) => `• ${k}: ...`).join('\n') +
        `\n\nContoh pemakaian:\n${usedPrefix + command} ${jenis}\n` +
        [...cfg.wajib, ...cfg.opsional.slice(0, 2)].map((k) => `${k}: ...`).join('\n')
    )
  }

  const paragraf = susun(jenis, data)

  try {
    const buf = await jadiDocx(paragraf, cfg.label)
    const nama = `surat-${jenis}-${String(data.nama).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}.docx`
    await conn.sendMessage(m.chat, {
      document: buf,
      fileName: nama,
      mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      caption: `✅ ${cfg.label}`,
    }, { quoted: m })
  } catch (err) {
    await m.reply(`⚠️ File DOCX gagal dibuat (${String(err?.message || err).slice(0, 120)}). Ini teksnya ya.`)
  }

  return m.reply(`${jadiTeks(paragraf)}\n\n_Tinggal salin, ganti titik-titik kalau ada yang kosong._`)
}

handler.command = /^(surat|suratkan)$/i
handler.help = ['surat <izin|sakit|pernyataan|kuasa> + nama: ...', 'surat daftar']
handler.menuHelp = handler.help
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Bikin surat izin, sakit, pernyataan, atau kuasa (teks + file DOCX)'

export default handler