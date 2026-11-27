// Ubah foto jadi sketsa pensil / hitam putih / vintage / scan dokumen.
// Murni sharp, tanpa AI — jadi tetep jalan walau kredit AI habis.

import sharp from 'sharp'

const GAYA = {
  sketsa: 'sketsa',
  pensil: 'sketsa',
  sketch: 'sketsa',
  bw: 'bw',
  hitamputih: 'bw',
  grayscale: 'bw',
  abu: 'bw',
  vintage: 'vintage',
  jadul: 'vintage',
  scan: 'scan',
  dokumen: 'scan',
  bersih: 'scan',
}

const BATAS_LEBAR = 1280

const handler = async (m, { conn, args, usedPrefix, command }) => {
  const mentah = (args[0] || '').toLowerCase()
  const gaya = GAYA[mentah] || 'sketsa'

  const img =
    m.quoted?.mimetype?.startsWith('image') ? m.quoted
      : m.mimetype?.startsWith('image') ? m
        : null

  if (!img) {
    return m.reply(
      `🖌️ *Foto jadi sketsa/B&W/scan*\n\n` +
      `Kirim atau reply gambarnya, terus pilih gaya:\n` +
      `• *${usedPrefix + command}* → sketsa pensil (default)\n` +
      `• *${usedPrefix + command} bw* → hitam putih\n` +
      `• *${usedPrefix + command} vintage* → foto jadul\n` +
      `• *${usedPrefix + command} scan* → bersih kayak hasil scan dokumen\n\n` +
      `Contoh: *${usedPrefix + command} scan*`
    )
  }

  await m.reply(`⏳ Bikin gaya *${gaya}*...`)

  try {
    const mentahBuf = await img.download()

    const siapkan = () =>
      sharp(mentahBuf, { limitInputPixels: false })
        .rotate()
        .resize({ width: BATAS_LEBAR, withoutEnlargement: true })

    let hasil

    if (gaya === 'vintage') {
      // sharp nggak punya filter sepia — warna dikecilin terus digeser ke kuning/cokelat
      hasil = await siapkan()
        .removeAlpha()
        .modulate({ brightness: 1.06, saturation: 0.42 })
        .linear([1.12, 1, 0.84], [10, 0, -16])
        .sharpen({ sigma: 0.6 })
        .png()
        .toBuffer()
    } else {
      const kelabu = await siapkan().grayscale().png().toBuffer()
      const meta = await sharp(kelabu).metadata()
      const w = meta.width
      const h = meta.height
      const pixel = await sharp(kelabu).raw().toBuffer()

      const dariRaw = (buf) => sharp(buf, { raw: { width: w, height: h, channels: 1 } })

      if (gaya === 'sketsa') {
        const invers = Buffer.from(pixel)
        for (let i = 0; i < invers.length; i++) invers[i] = 255 - pixel[i]

        const kabur = await dariRaw(invers).blur(3).raw().toBuffer()
        const out = Buffer.alloc(pixel.length)

        for (let i = 0; i < pixel.length; i++) {
          const dasar = pixel[i]
          out[i] = dasar >= 255 ? 255 : Math.min(255, Math.floor((kabur[i] * 255) / (256 - dasar)))
        }

        hasil = await dariRaw(out).png().toBuffer()
      } else if (gaya === 'bw') {
        hasil = await dariRaw(pixel).linear(1.25, -14).png().toBuffer()
      } else {
        hasil = await dariRaw(pixel).linear(2.3, -125).sharpen({ sigma: 1.2 }).png().toBuffer()
      }
    }

    const info = await sharp(hasil).metadata()
    const judul = { sketsa: 'sketsa pensil', bw: 'hitam putih', vintage: 'vintage', scan: 'scan dokumen' }

    await conn.sendMessage(
      m.chat,
      { image: hasil, caption: `✅ ${judul[gaya]} • ${info.width}x${info.height}`, mentions: [m.sender] },
      { quoted: m }
    )
  } catch (err) {
    return m.reply(`❌ Gagal: ${err?.message || err}`)
  }
}

handler.command = /^(sketsa|hitamputih|vintage|scanfoto|bw|sketch)$/i
handler.help = ['sketsa', 'sketsa bw', 'sketsa vintage', 'sketsa scan']
handler.menuHelp = handler.help
handler.tags = ['tools', 'image']
handler.category = 'image'
handler.description = 'Foto jadi sketsa pensil, hitam putih, vintage, atau bersih ala scan dokumen'

export default handler