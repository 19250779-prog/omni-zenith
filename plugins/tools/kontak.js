/* plugins/tools/kontak.js */
/**
 * Omni Zenith — kontak & VCF.
 * Baileys 7 rc di bot ini nggak ekspor generateVCF, jadi vCard dirakit manual
 * (pola yang sama kayak plugins/owner/owner.js).
 *
 * .contact  -> kirim kartu kontak langsung di chat
 * .vcf      -> bikin file .vcf (bisa di-import ke HP) atau baca file .vcf yang di-reply
 */

const BATAS_KONTAK = 50
const BATAS_VCF_KARAKTER = 60000

function normalNomor(mentah) {
  let t = String(mentah ?? '').trim().replace(/[^\d+]/g, '')
  if (!t) return ''
  if (t.startsWith('+')) t = t.slice(1)
  if (/^0{1,2}/.test(t)) t = `62${t.replace(/^0+/, '')}`
  else if (/^62\d{7,}$/.test(t)) t = t // udah format internasional
  else if (/^[2-9]\d{6,}$/.test(t)) t = `62${t}` // 81234567890 -> 6281234567890
  return /^\d{8,15}$/.test(t) ? t : ''
}

// "Nama 0812-3456" -> { nama: 'Nama', nomor: '628123456' }
function pisahNomorDanNama(teks) {
  const cocok = /(\+?\d[\d\s().-]{6,}\d)/.exec(teks)
  if (!cocok) return { nomor: '', nama: teks.trim() }
  const nomor = normalNomor(cocok[1])
  const nama = `${teks.slice(0, cocok.index)} ${teks.slice(cocok.index + cocok[1].length)}`
    .replace(/[|,;]+/g, ' ')
    .replace(/[()\[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return { nomor, nama }
}

// "Nama|0812-3456" | "0812-3456 Nama" | "08123456" | "Nama, +62 812-34"
function bacaEntri(baris) {
  const bagian = baris.split(/[|;]/).map((s) => s.trim()).filter(Boolean)
  let nomor = ''
  let nama = ''
  const pieces = bagian.length >= 2 ? bagian : [baris]
  for (const b of pieces) {
    const p = pisahNomorDanNama(b)
    if (p.nomor && !nomor) nomor = p.nomor
    if (p.nama) nama = nama ? `${nama} ${p.nama}` : p.nama
  }
  if (!nomor) return null
  return { nama: nama || nomor, nomor }
}

function bacaDaftar(teks) {
  const keluar = []
  const dilihat = new Set()
  for (const baris of String(teks || '').split(/\r?\n/)) {
    const t = baris.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/, '').trim()
    if (!t) continue
    const e = bacaEntri(t)
    if (!e || dilihat.has(e.nomor)) continue
    dilihat.add(e.nomor)
    keluar.push(e)
    if (keluar.length >= BATAS_KONTAK) break
  }
  return keluar
}

const luputVcf = (s) => String(s).replace(/([,;\\])/g, '\\$1').replace(/\n/g, ' ')

function bikinVcf(daftar) {
  return daftar.map((k) => [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N;ENCODING=utf-8:${luputVcf(k.nama)};;;/`,
    `FN;ENCODING=utf-8:${luputVcf(k.nama)}`,
    `TEL;type=CELL;type=VOICE;waid=${k.nomor}:+${k.nomor}`,
    'END:VCARD',
  ].join('\r\n')).join('\r\n') + '\r\n'
}

function bacaVcf(teks) {
  const blok = String(teks).split(/BEGIN:VCARD/i).slice(1)
  const keluar = []
  for (const b of blok) {
    const isi = b.split(/END:VCARD/i)[0]
    const ambil = (pola) => pola.exec(isi)?.[1]?.trim()
    const nama = ambil(/^FN[^:]*:(.+)$/im) || ambil(/^N[^:]*:([^;]+)/im) || ''
    const wa = /waid=(\d+)/i.exec(isi)?.[1]
    const tel = normalNomor(ambil(/^TEL[^:]*:(.+)$/im) || '') || wa || ''
    if (!nama && !tel) continue
    keluar.push({
      nama: nama.replace(/\\/g, '') || tel,
      nomor: tel,
      organisasi: ambil(/^ORG[^:]*:(.+)$/im) || '',
      email: ambil(/^EMAIL[^:]*:(.+)$/im) || '',
      alamat: ambil(/^ADR[^:]*:(.+)$/im)?.split(';').filter(Boolean).join(' ') || '',
    })
  }
  return keluar
}

function kartuKontak(daftar) {
  return daftar.map((k) => ({
    vcard: [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${k.nama}`,
      `TEL;type=CELL;type=VOICE;waid=${k.nomor}:+${k.nomor}`,
      'END:VCARD',
    ].join('\n'),
  }))
}

const handler = async (m, { text, command, usedPrefix, rawConn }) => {
  const cmd = (command || '').toLowerCase()
  const kirim = rawConn || m.conn || null

  // mode baca: reply file .vcf / teks vCard
  const q = m.quoted
  if (!text && q && (/vcard/i.test(q.mimetype || '') || /BEGIN:VCARD/i.test(q.text || ''))) {
    let isi = q.text || ''
    if (!isi && q.download) {
      try {
        isi = (await q.download()).toString('utf8')
      } catch (err) {
        return m.reply(`❌ Filenya nggak kebaca: ${err.message}`)
      }
    }
    if (isi.length > BATAS_VCF_KARAKTER) isi = isi.slice(0, BATAS_VCF_KARAKTER)
    const hasil = bacaVcf(isi)
    if (!hasil.length) return m.reply('File .vcf-nya nggak berisi kontak yang kebaca.')
    const ringkas = hasil.slice(0, 25).map((k, i) => `${i + 1}. ${k.nama}${k.nomor ? ` — +${k.nomor}` : ''}${k.email ? `\n   ${k.email}` : ''}${k.alamat ? `\n   ${k.alamat}` : ''}`)
    return m.reply(`📇 *${hasil.length} kontak* dari file vCard\n\n${ringkas.join('\n')}${hasil.length > 25 ? `\n… ${hasil.length - 25} lainnya nggak ditampilkan` : ''}`)
  }

  const daftar = bacaDaftar(text || (q?.text || ''))
  if (!daftar.length) {
    return m.reply(
      `📇 *${cmd === 'vcf' ? 'Bikin/baca file .vcf' : 'Kirim kartu kontak'}*\n\n` +
      `Contoh:\n*${usedPrefix}${cmd}* Budi|081234567890\n` +
      `Beberapa sekaligus (satu baris satu orang):\n*${usedPrefix}${cmd}* Budi|0812-3456-7890\nSari|+62 811 2233 4455\n\n` +
      (cmd === 'vcf'
        ? 'Format nomor bebas: 0812…, +62 812…, 812… — auto jadi 62.\nReply file .vcf lalu ketik *.vcf* buat isinya.'
        : 'Kalau mau file yang bisa di-import ke HP, pakai *.vcf*.')
    )
  }

  if (cmd === 'vcf') {
    const isi = bikinVcf(daftar)
    try {
      await kirim.sendMessage(m.chat, {
        document: Buffer.from(isi, 'utf8'),
        mimetype: 'text/vcard',
        fileName: `kontak-Omni Zenith-${daftar.length}.vcf`,
        caption: `📇 ${daftar.length} kontak — buka di HP lalu Import/Share ke Contacts.`,
      }, { quoted: m.raw })
      return null
    } catch (err) {
      return m.reply(`❌ Gagal kirim file .vcf: ${err.message}\n\nIsinya:\n${isi.slice(0, 900)}`)
    }
  }

  try {
    await kirim.sendMessage(m.chat, {
      contacts: { displayName: `${daftar.length} kontak`, contacts: kartuKontak(daftar) },
    }, { quoted: m.raw })
    return null
  } catch (err) {
    return m.reply(`❌ Gagal kirim kartu kontak: ${err.message}\n\nNomor yang kebaca: ${daftar.map((k) => `+${k.nomor}`).join(', ')}`)
  }
}

handler.command = /^(contact|kontak|vcf|vcard)$/i
handler.help = ['contact Nama|081234567890', 'vcf Nama|081234567890 (atau reply file .vcf)']
handler.menuHelp = handler.help
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Kirim kartu kontak WA & bikin/baca file vCard (.vcf)'

export default handler