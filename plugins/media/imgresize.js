/**
 * .imgresize — ubah ukuran gambar (reply gambar).
 * Format: .imgresize 640 (lebar), .imgresize 640x480, .imgresize 50% (persen)
 */

import sharp from 'sharp'

const handler = async (m, { usedPrefix, command }) => {
  const img = m.quoted?.mimetype?.startsWith('image') ? m.quoted : (m.mimetype?.startsWith('image') ? m : null)
  if (!img) {
    return m.reply(
`📐 *Resize gambar*
Reply gambarnya, terus ketik:
*${usedPrefix}${command} 640* → lebar 640, tinggi otomatis
*${usedPrefix}${command} 640x480* → pas 640x480
*${usedPrefix}${command} 50%* → diperkecil setengah`
    )
  }

  const arg = String(m.args?.[0] || '').trim()
  const persen = /^(\d+(?:\.\d+)?)%$/.exec(arg)
  const pasangan = /^(\d{1,5})x(\d{1,5})$/.exec(arg)
  const lebar = /^\d{1,5}$/.exec(arg)

  if (!persen && !pasangan && !lebar) {
    return m.reply(`⚠️ Format nggak kebaca. Contoh: *${usedPrefix}${command} 640* / *640x480* / *50%*`)
  }

  await m.reply('⏳ Ngresize...')

  try {
    const buffer = await img.download()
    const meta = await sharp(buffer).metadata()

    let pipe = sharp(buffer, { limitInputPixels: false }).rotate()

    if (persen) {
      const f = Math.max(0.01, Math.min(5, Number(persen[1]) / 100))
      pipe = pipe.resize({
        width: Math.max(1, Math.round(meta.width * f)),
        height: Math.max(1, Math.round(meta.height * f)),
      })
    } else if (pasangan) {
      pipe = pipe.resize({ width: Number(pasangan[1]), height: Number(pasangan[2]), fit: 'fill' })
    } else {
      pipe = pipe.resize({ width: Number(lebar[0]) })
    }

    const hasil = await pipe.png().toBuffer()
    const info = await sharp(hasil).metadata()

    return m.reply(
      { image: hasil, caption: `✅ ${meta.width}x${meta.height} → ${info.width}x${info.height}` },
    )
  } catch (err) {
    return m.reply(`❌ Gagal resize: ${err?.message || err}`)
  }
}

handler.command = /^imgresize$/i
handler.help = ['imgresize <lebar|lebarxtinggi|persen%>']
handler.menuHelp = ['imgresize']
handler.tags = ['media']
handler.category = 'media'
handler.description = 'Ubah ukuran gambar'

export default handler