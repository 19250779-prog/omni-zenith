/**
 * .pdfmerge — gabungkan beberapa PDF jadi satu.
 * Kirim PDF-nya dulu (sebagai dokumen) ke chat, bot nyimpen antrian
 * (maks 8 file, 30 menit). Terus ketik .pdfmerge — semua digabung
 * urut kirim. .pdfmerge 3 → gabung 3 file terakhir. .pdfmerge clear → kosongin.
 */

import fs from 'fs-extra'
import os from 'node:os'
import path from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { ambilAntrianPdf, kosongkanPdf } from '../../lib/pdf-queue.js'

const handler = async (m, { usedPrefix, command }) => {
  const arg = String(m.args?.[0] || '').toLowerCase()

  if (arg === 'clear' || arg === 'kosongkan' || arg === 'reset') {
    const jumlah = ambilAntrianPdf(m.chat).length
    kosongkanPdf(m.chat)
    return m.reply(jumlah ? `🗑️ Antrian PDF dikosongkan (${jumlah} file dibuang).` : 'ℹ️ Antrian PDF emang kosong.')
  }

  if (arg === 'list' || arg === 'antrian') {
    const files = ambilAntrianPdf(m.chat)
    if (!files.length) return m.reply(`Antrian PDF kosong.\n\nKirim PDF-nya dulu ke chat ini (sebagai dokumen), baru ketik *${usedPrefix}${command}*.`)
    const isi = files.map((f, i) => `${i + 1}. ${f.nama} — @${f.nomor}`).join('\n')
    return m.reply(`📄 *Antrian PDF (${files.length}):*\n\n${isi}\n\nGabung: *${usedPrefix}${command}*\nKosongkan: *${usedPrefix}${command} clear*`)
  }

  let files = ambilAntrianPdf(m.chat)

  // Kalau lagi reply dokumen PDF, file itu ikut digabung paling belakang
  const replyDoc = m.quoted?.mimetype === 'application/pdf' ? m.quoted : null
  if (replyDoc) {
    try {
      const buffer = await replyDoc.download()
      const tmp = path.join(os.tmpdir(), 'Omni Zenith-pdf', `reply-${Date.now()}.pdf`)
      await fs.ensureDir(path.dirname(tmp))
      await fs.writeFile(tmp, buffer)
      files = [...files, { senderJid: m.sender, nomor: '', path: tmp, nama: replyDoc.filename || 'replied.pdf', waktu: Date.now() }]
    } catch {
      return m.reply('❌ Gagal unduh PDF yang direply.')
    }
  }

  if (files.length < 2) {
    return m.reply(
      `📄 *PDF Merge*\n\n` +
      `Butuh minimal 2 PDF.\n\n` +
      `Cara pakai:\n` +
      `1. Kirim PDF-nya satu-satu ke chat ini (lampiran dokumen)\n` +
      `2. Kalau udah, ketik *${usedPrefix}${command}*\n\n` +
      `Antrian disimpen 30 menit (maks 8 file).\n` +
      `Cek antrian: *${usedPrefix}${command} list*\n` +
      `Gabung 3 terakhir doang: *${usedPrefix}${command} 3*`
    )
  }

  let batas = 0
  if (arg && /^\d+$/.test(arg)) {
    batas = Math.max(2, Math.min(files.length, Number(arg)))
    files = files.slice(-batas)
  }

  await m.reply(`⏳ Ngabungin ${files.length} PDF...`)

  try {
    const hasil = await PDFDocument.create()
    let totalHalaman = 0

    for (const f of files) {
      const bytes = await fs.readFile(f.path)
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
      const halaman = await hasil.copyPages(doc, doc.getPageIndices())
      for (const hal of halaman) hasil.addPage(hal)
      totalHalaman += halaman.length
    }

    const bytesOut = await hasil.save()
    kosongkanPdf(m.chat)

    const daftarNama = files.map((f) => `• ${f.nama}`).join('\n')
    return m.reply(
      {
        document: Buffer.from(bytesOut),
        mimetype: 'application/pdf',
        fileName: `merged-${Date.now()}.pdf`,
        caption: `✅ *PDF berhasil digabung!*\n\n${daftarNama}\n\nTotal: ${totalHalaman} halaman`,
      },
    )
  } catch (err) {
    return m.reply(`❌ Gagal merge: ${err?.message || err}\n\nKemungkinan salah satu file bukan PDF valid atau terkunci (encrypted).`)
  }
}

handler.command = /^pdfmerge$/i
handler.help = ['pdfmerge [jumlah|list|clear]']
handler.menuHelp = ['pdfmerge']
handler.tags = ['media']
handler.category = 'media'
handler.description = 'Gabungkan beberapa PDF jadi satu'

export default handler