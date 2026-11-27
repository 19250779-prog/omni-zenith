/**
 * .imgmetadata — lihat info teknis gambar (reply gambar).
 * Ukuran, format, dimensi, density, alpha, dan EXIF dasar kalau ada.
 */

import sharp from 'sharp'

const handler = async (m, { usedPrefix, command }) => {
  const img = m.quoted?.mimetype?.startsWith('image') ? m.quoted : (m.mimetype?.startsWith('image') ? m : null)
  if (!img) {
    return m.reply(`Reply gambarnya dengan *${usedPrefix}${command}* buat lihat info teknis.`)
  }

  try {
    const buffer = await img.download()
    const meta = await sharp(buffer).metadata()
    const exif = meta.exif ? await bacaExif(meta.exif) : null

    const baris = [
'📷 *Metadata Gambar*',
'',
`Format   : ${meta.format || '-'}`,
`Dimensi  : ${meta.width || '?'} x ${meta.height || '?'}`,
`Kualitas : ${meta.channels || '?'} channel, depth ${meta.depth || '-'}`,
`Density  : ${meta.density ? `${meta.density} dpi` : '-'}`,
`Alpha    : ${meta.hasAlpha ? 'ya (transparan)' : 'tidak'}`,
`Ukuran   : ${(buffer.length / 1024).toFixed(1)} KB`,
`Space    : ${meta.space || '-'}`,
    ]

    if (meta.orientation) baris.push(`Orientasi: ${meta.orientation}`)
    if (exif) {
      const pilihan = [
        ['Make', 'Kamera'],
        ['Model', 'Model'],
        ['DateTime', 'Waktu foto'],
        ['ExposureTime', 'Exposure'],
        ['FNumber', 'Bukaan'],
        ['ISOSpeedRatings', 'ISO'],
        ['FocalLength', 'Focal length'],
        ['LensModel', 'Lensa'],
      ]
      const ditemukan = pilihan.filter(([k]) => exif[k])
      if (ditemukan.length) {
        baris.push('', '*EXIF:*')
        for (const [k, label] of ditemukan) baris.push(`${label.padEnd(12)}: ${exif[k]}`)
      }
    } else {
      baris.push('', '_Tidak ada data EXIF (atau udah di-strip WA)._')
    }

    return m.reply(baris.join('\n'))
  } catch (err) {
    return m.reply(`❌ Gagal baca metadata: ${err?.message || err}`)
  }
}

/** Parse EXIF IFD0 tags secukupnya — cukup buat info dasar. */
async function bacaExif(exifBuffer) {
  try {
    const { default: ExifReader } = await import('exifreader')
    const tags = ExifReader.load(exifBuffer)
    const hasil = {}
    const ambil = (key) => {
      const t = tags[key]
      if (!t) return ''
      return typeof t.description === 'string' ? t.description : String(t.value ?? '')
    }
    hasil.Make = ambil('Make')
    hasil.Model = ambil('Model')
    hasil.DateTime = ambil('DateTime')
    hasil.ExposureTime = ambil('ExposureTime')
    hasil.FNumber = ambil('FNumber')
    hasil.ISOSpeedRatings = ambil('ISOSpeedRatings')
    hasil.FocalLength = ambil('FocalLength')
    hasil.LensModel = ambil('LensModel')
    return hasil
  } catch {
    return null
  }
}

handler.command = /^imgmetadata$/i
handler.help = ['imgmetadata']
handler.menuHelp = ['imgmetadata']
handler.tags = ['media']
handler.category = 'media'
handler.description = 'Lihat info teknis & EXIF gambar'

export default handler