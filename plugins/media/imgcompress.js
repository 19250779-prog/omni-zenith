/**
 * .imgcompress [kualitas 1-100] — perkecil ukuran file gambar.
 * Reply gambar. Default kualitas 70. Output JPG (atau WebP kalau ada transparansi).
 */

import sharp from 'sharp'

const handler = async (m, { usedPrefix, command }) => {
  const img = m.quoted?.mimetype?.startsWith('image') ? m.quoted : (m.mimetype?.startsWith('image') ? m : null)
  if (!img) {
    return m.reply(
`🗜️ *Compress gambar*
Reply gambarnya, terus ketik:
*${usedPrefix}${command}* (kualitas 70, default)
*${usedPrefix}${command} 50* (maksa lebih kecil)`
    )
  }

  const kualitas = Math.max(1, Math.min(100, Number(m.args?.[0]) || 70))

  await m.reply(`⏳ Ngecompress (kualitas ${kualitas})...`)

  try {
    const buffer = await img.download()
    const awal = buffer.length

    const meta = await sharp(buffer).metadata()
    let pipe = sharp(buffer, { limitInputPixels: false }).rotate()
    if (meta.width > 2000) pipe = pipe.resize({ width: 2000 })

    let hasil, mime, ext
    if (meta.hasAlpha) {
      hasil = await pipe.webp({ quality: kualitas }).toBuffer()
      mime = 'image/webp'
      ext = 'webp'
    } else {
      hasil = await pipe.flatten({ background: '#ffffff' }).jpeg({ quality: kualitas, mozjpeg: true }).toBuffer()
      mime = 'image/jpeg'
      ext = 'jpg'
    }

    if (hasil.length >= awal && kualitas >= 70) {
      return m.reply(
`ℹ️ Gambar ini udah kecil/efisien (${(awal / 1024).toFixed(1)} KB).
Coba kualitas lebih rendah: *${usedPrefix}${command} 40*`
      )
    }

    const hemat = ((1 - hasil.length / awal) * 100).toFixed(0)
    return m.reply(
      { document: hasil, mimetype: mime, fileName: `compress-${kualitas}.${ext}`, caption: `✅ ${(awal / 1024).toFixed(1)} KB → ${(hasil.length / 1024).toFixed(1)} KB (hemat ${hemat}%)` },
    )
  } catch (err) {
    return m.reply(`❌ Gagal compress: ${err?.message || err}`)
  }
}

handler.command = /^imgcompress$/i
handler.help = ['imgcompress [1-100]']
handler.menuHelp = ['imgcompress']
handler.tags = ['media']
handler.category = 'media'
handler.description = 'Perkecil ukuran file gambar'

export default handler