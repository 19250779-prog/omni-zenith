/**
 * .waveform — gambar gelombang suara (waveform) dari audio/video.
 * Reply audio/videonya. Decode PCM via ffmpeg, render SVG → PNG via sharp.
 */

import sharp from 'sharp'
import { decodePcm, formatDetik } from '../../lib/media-tools.js'

const LEBAR = 1000
const TINGGI = 260
const BATANG = 140

const handler = async (m, { usedPrefix, command }) => {
  const audio = m.quoted?.mimetype?.startsWith('audio') ? m.quoted
    : m.quoted?.mimetype?.startsWith('video') ? m.quoted
      : m.mimetype?.startsWith('audio') ? m
        : m.mimetype?.startsWith('video') ? m
          : null

  if (!audio) {
    return m.reply(`📈 *Waveform*\nReply audio/videonya dengan *${usedPrefix}${command}* buat bikin gambar gelombang suara.`)
  }

  await m.reply('⏳ Ngegambar waveform...')

  try {
    const buffer = await audio.download()
    const pcm = await decodePcm(buffer)
    const totalSample = (pcm.length / 2) | 0
    if (!totalSample) throw new Error('audio kosong')

    const durasi = totalSample / 44100
    const perBarang = Math.max(1, Math.floor(totalSample / BATANG))

    // min/max tiap bar
    const bars = []
    for (let i = 0; i < BATANG; i++) {
      let min = 32767, maks = -32768
      const mulai = i * perBarang
      for (let j = mulai; j < Math.min(mulai + perBarang, totalSample); j++) {
        const v = pcm.readInt16LE(j * 2)
        if (v < min) min = v
        if (v > maks) maks = v
      }
      bars.push([min, maks])
    }

    // Path SVG: tiap bar jadi garis vertikal
    const gap = LEBAR / BATANG
    const tengah = TINGGI / 2
    const skala = (TINGGI / 2 - 8) / 32768
    let path = ''
    for (let i = 0; i < BATANG; i++) {
      const x = Math.round(i * gap + gap / 2)
      const y1 = Math.round(tengah - bars[i][1] * skala)
      const y2 = Math.round(tengah - bars[i][0] * skala)
      path += `M${x} ${y1} L${x} ${y2} `
    }

    const svg = `
<svg width="${LEBAR}" height="${TINGGI}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${LEBAR}" height="${TINGGI}" fill="#0b1220"/>
  <line x1="0" y1="${tengah}" x2="${LEBAR}" y2="${tengah}" stroke="#1e293b" stroke-width="1"/>
  <path d="${path}" stroke="#22d3ee" stroke-width="${Math.max(2, Math.round(gap * 0.55))}" stroke-linecap="round" fill="none"/>
  <text x="16" y="${TINGGI - 16}" fill="#64748b" font-family="monospace" font-size="20">Omni Zenith • waveform</text>
</svg>`

    const png = await sharp(Buffer.from(svg)).png().toBuffer()
    const nama = (audio.filename || 'audio').replace(/\.[a-z0-9]+$/i, '')

    return m.reply(
      { image: png, caption: `📈 Waveform *${nama}*\nDurasi: ${formatDetik(durasi)}` },
    )
  } catch (err) {
    return m.reply(`❌ Gagal bikin waveform: ${err?.message || err}`)
  }
}

handler.command = /^waveform$/i
handler.help = ['waveform']
handler.menuHelp = ['waveform']
handler.tags = ['media']
handler.category = 'media'
handler.description = 'Bikin gambar gelombang suara dari audio/video'

export default handler