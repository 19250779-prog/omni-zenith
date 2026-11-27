/**
 * .palette [jumlah] — ambil warna dominan dari gambar (reply gambar).
 * Ngitung pakai bucketing RGB (tanpa library tambahan). Default 5 warna.
 */

import sharp from 'sharp'
import { rgbKeHex, rgbKeHsl, namaWarna } from '../../lib/media-tools.js'

const handler = async (m, { usedPrefix, command }) => {
  const img = m.quoted?.mimetype?.startsWith('image') ? m.quoted : (m.mimetype?.startsWith('image') ? m : null)
  if (!img) {
    return m.reply(
`🎨 *Palette warna*
Reply gambarnya, terus ketik:
*${usedPrefix}${command}* → 5 warna dominan
*${usedPrefix}${command} 8* → 8 warna dominan`
    )
  }

  const jumlah = Math.max(2, Math.min(10, Number(m.args?.[0]) || 5))

  await m.reply('⏳ Ngecek warna dominan...')

  try {
    const buffer = await img.download()
    const meta = await sharp(buffer).rotate().metadata()

    // Kecilin dulu biar cepat — representasi warna tetap akurat
    const lebar = 120
    const tinggi = Math.max(1, Math.round((meta.height / meta.width) * lebar))
    const pixel = await sharp(buffer).rotate().resize(lebar, tinggi, { fit: 'fill' }).removeAlpha().raw().toBuffer()

    // Bucket 5 bit per kanal (32 x 32 x 32 = 32k kombinasi)
    const hitung = new Map()
    const total = (pixel.length / 3) | 0
    for (let i = 0; i < pixel.length; i += 3) {
      const k = ((pixel[i] >> 3) << 10) | ((pixel[i + 1] >> 3) << 5) | (pixel[i + 2] >> 3)
      const h = hitung.get(k)
      if (h) { h.n++; h.r += pixel[i]; h.g += pixel[i + 1]; h.b += pixel[i + 2] }
      else hitung.set(k, { n: 1, r: pixel[i], g: pixel[i + 1], b: pixel[i + 2] })
    }

    const top = [...hitung.values()]
      .sort((a, b) => b.n - a.n)
      .slice(0, jumlah)
      .map((h) => {
        const r = Math.round(h.r / h.n), g = Math.round(h.g / h.n), b = Math.round(h.b / h.n)
        return { r, g, b, hex: rgbKeHex(r, g, b), persen: ((h.n / total) * 100) }
      })

    // Strip palette: 1 baris pixel per warna, di-nearest-neighbor jadi tebal
    const strip = Buffer.alloc(jumlah * 3)
    top.forEach((w, i) => { strip[i * 3] = w.r; strip[i * 3 + 1] = w.g; strip[i * 3 + 2] = w.b })
    const gambarStrip = await sharp(strip, { raw: { width: jumlah, height: 1, channels: 3 } })
      .resize(80 * jumlah, 160, { kernel: 'nearest' })
      .png()
      .toBuffer()

    const isi = top.map((w, i) => {
      const hsl = rgbKeHsl(w.r, w.g, w.b)
      return `${i + 1}. ${w.hex} — ${namaWarna(hsl)} • ${w.persen.toFixed(1)}% • hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`
    }).join('\n')

    return m.reply(
      { image: gambarStrip, caption: `🎨 *${jumlah} warna dominan:*\n\n${isi}\n\n_Copy hex-nya buat dipakai di desain._` },
    )
  } catch (err) {
    return m.reply(`❌ Gagal ambil palette: ${err?.message || err}`)
  }
}

handler.command = /^palette$/i
handler.help = ['palette [2-10]']
handler.menuHelp = ['palette']
handler.tags = ['media']
handler.category = 'media'
handler.description = 'Ambil warna dominan dari gambar'

export default handler