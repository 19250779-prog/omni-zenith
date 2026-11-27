/**
 * .colorpick — ambil warna dari gambar atau info warna dari kode hex.
 * • Reply gambar + .colorpick 100 200 → warna pixel di koordinat x y
 * • Reply gambar + .colorpick → warna rata-rata gambar
 * • .colorpick #ff5733 → info warna dari kode hex
 */

import sharp from 'sharp'
import { rgbKeHex, hexKeRgb, rgbKeHsl, namaWarna } from '../../lib/media-tools.js'

function infoWarna(r, g, b, label) {
  const hex = rgbKeHex(r, g, b)
  const hsl = rgbKeHsl(r, g, b)
  const rgbCss = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`
  return [
    `🎨 *${label}*`,
    '',
    `Hex   : *${hex}*`,
    `RGB   : ${rgbCss}`,
    `HSL   : hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`,
    `Nama  : ${namaWarna(hsl)}`,
    '',
    `_Preview dikirim sebagai gambar._`,
  ].join('\n')
}

const handler = async (m, { usedPrefix, command }) => {
  const img = m.quoted?.mimetype?.startsWith('image') ? m.quoted : (m.mimetype?.startsWith('image') ? m : null)
  const arg = String(m.args?.[0] || '').trim()

  // Mode hex langsung
  if (!img) {
    const rgb = hexKeRgb(arg)
    if (!rgb) {
      return m.reply(
`🎨 *Color Pick*
Ambil warna dari gambar atau info warna dari hex.

• Reply gambar + *${usedPrefix}${command}* → warna rata-rata
• Reply gambar + *${usedPrefix}${command} 100 200* → pixel di x=100 y=200
• *${usedPrefix}${command} #ff5733* → info warna hex

Contoh: *${usedPrefix}${command} #22c55e*`
      )
    }

    const strip = Buffer.from([rgb.r, rgb.g, rgb.b])
    const preview = await sharp(strip, { raw: { width: 1, height: 1, channels: 3 } })
      .resize(320, 200, { kernel: 'nearest' })
      .png()
      .toBuffer()

    return m.reply({ image: preview, caption: infoWarna(rgb.r, rgb.g, rgb.b, arg) })
  }

  await m.reply('⏳ Ngecek warna...')

  try {
    const buffer = await img.download()
    const meta = await sharp(buffer).rotate().metadata()

    const x = Number(m.args?.[0])
    const y = Number(m.args?.[1])

    if (Number.isFinite(x) && Number.isFinite(y)) {
      if (x < 0 || y < 0 || x >= meta.width || y >= meta.height) {
        return m.reply(`⚠️ Koordinat di luar gambar (ukuran ${meta.width}x${meta.height}). Contoh: *${usedPrefix}${command} 50 50*`)
      }
      const px = await sharp(buffer).rotate().extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer()
      const strip = Buffer.from([px[0], px[1], px[2]])
      const preview = await sharp(strip, { raw: { width: 1, height: 1, channels: 3 } })
        .resize(320, 200, { kernel: 'nearest' })
        .png()
        .toBuffer()
      return m.reply({ image: preview, caption: infoWarna(px[0], px[1], px[2], `Pixel (${x}, ${y})`) })
    }

    // Rata-rata warna
    const stats = await sharp(buffer).rotate().stats()
    const r = stats.channels[0].mean
    const g = stats.channels[1]?.mean ?? r
    const b = stats.channels[2]?.mean ?? r
    const strip = Buffer.from([Math.round(r), Math.round(g), Math.round(b)])
    const preview = await sharp(strip, { raw: { width: 1, height: 1, channels: 3 } })
      .resize(320, 200, { kernel: 'nearest' })
      .png()
      .toBuffer()
    return m.reply({ image: preview, caption: infoWarna(r, g, b, 'Rata-rata gambar') })
  } catch (err) {
    return m.reply(`❌ Gagal ambil warna: ${err?.message || err}`)
  }
}

handler.command = /^colorpick$/i
handler.help = ['colorpick [x y | #hex]']
handler.menuHelp = ['colorpick']
handler.tags = ['media']
handler.category = 'media'
handler.description = 'Ambil warna pixel/rata-rata dari gambar, atau info warna hex'

export default handler