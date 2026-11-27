// .gif — foto/stiker/video jadi GIF bergerak.
// ffmpeg diambil dari @ffmpeg-installer (sudah ada di dependencies panel).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import sharp from 'sharp'
import ff from 'fluent-ffmpeg'

import { getFfmpegBinPath } from '../../lib/ytdlp.js'

const LEBAR_MAX = 320
const DURASI_MAX = 8

function jalankan(awal, output, opsiInput, opsiOutput) {
  return getFfmpegBinPath().then((bin) => new Promise((resolve, reject) => {
    const req = ff(awal)
    if (bin) req.setFfmpegPath(bin)
    if (opsiInput.length) req.inputOptions(opsiInput)
    req
      .addOutputOptions(opsiOutput)
      .on('error', (e) => reject(e))
      .on('end', () => resolve())
      .save(output)
  }))
}

const rantai = (awal) => `${awal},split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`

// foto diam -> 14 bingkai zoom pelan, terus maju-lalu-mundur biar loop-nya halus
async function bingkaiFoto(buf, dir, kode, lebar) {
  const meta = await sharp(buf, { limitInputPixels: false }).rotate().metadata()
  const bw = Math.max(16, Math.min(meta.width, lebar * 2))
  const bh = Math.max(16, Math.round((meta.height / meta.width) * bw))

  // resize sekali di awal, extract per bingkai dari hasil resize-nya
  const dasar = await sharp(buf, { limitInputPixels: false }).rotate().resize({ width: bw, height: bh, fit: 'cover' }).png().toBuffer()

  const maju = []
  for (let i = 0; i < 14; i++) {
    const p = i / 13
    const zoom = 1 + 0.35 * p
    const cw = Math.max(16, Math.min(bw, Math.round(bw / zoom)))
    const ch = Math.max(16, Math.min(bh, Math.round(bh / zoom)))
    // geser dikit ke kanan-bawah biar tiap bingkai beneran beda
    const kiri = Math.max(0, Math.min(bw - cw, Math.round(((bw - cw) / 2) + (p - 0.5) * cw * 0.12)))
    const atas = Math.max(0, Math.min(bh - ch, Math.round(((bh - ch) / 2) + (p - 0.5) * ch * 0.12)))
    maju.push(
      await sharp(dasar)
        .extract({ left: kiri, top: atas, width: cw, height: ch })
        .resize({ width: lebar })
        .png()
        .toBuffer()
    )
  }

  // maju lalu mundur, ditulis berurutan biar kebaca demuxer image2
  const urutan = [...maju, ...maju.slice(1, -1).reverse()]
  const pola = path.join(dir, `Omni Zenith-gif-${kode}-%02d.png`)
  for (let i = 0; i < urutan.length; i++) fs.writeFileSync(path.join(dir, `Omni Zenith-gif-${kode}-${String(i).padStart(2, '0')}.png`), urutan[i])

  return { awal: pola, opsiInput: ['-framerate', '9'] }
}

const handler = async (m, { conn, args, usedPrefix, command }) => {
  const sumber = m.quoted?.download ? m.quoted : m.download ? m : null
  const tipe = String(sumber?.mimetype || '')

  if (!sumber || !/image|video|gif|webp|sticker/i.test(tipe)) {
    return m.reply(
      `🎞️ *Foto / stiker / video jadi GIF*\n\n` +
        `Kirim atau *reply* media-nya, terus ketik:\n` +
        `• *${usedPrefix + command}* → GIF otomatis (maks ${DURASI_MAX} detik)\n` +
        `• *${usedPrefix + command} 3* → 3 detik pertama aja\n` +
        `• *${usedPrefix + command} bolak* → efek boomerang\n` +
        `• *${usedPrefix + command} lebar 200* → ukuran lebih kecil\n\n` +
        `Foto diam juga jadi GIF: dikasih efek zoom pelan.`
    )
  }

  const teks = args.join(' ').toLowerCase()
  const durasi = Math.max(0.5, Math.min(Number((teks.match(/(\d+(?:[.,]\d+)?)/) || [])[1]) || DURASI_MAX, DURASI_MAX))
  const boomerang = /bola?k|boomerang|bomerang|maju.?mundur/.test(teks)
  const lebar = Math.max(144, Math.min(Number((teks.match(/lebar\s*(\d{2,4})/) || [])[1]) || LEBAR_MAX, 480))

  await m.reply(`⏳ Bikin GIF (${durasi}s${boomerang ? ' · boomerang' : ''})...`)

  const kode = crypto.randomBytes(6).toString('hex')
  const dir = os.tmpdir()
  const masuk = path.join(dir, `Omni Zenith-gif-${kode}.in`)
  const keluar = path.join(dir, `Omni Zenith-gif-${kode}.gif`)
  const sisa = [masuk, keluar]

  try {
    const buf = await sumber.download()
    fs.writeFileSync(masuk, buf)

    const foto = /image/i.test(tipe) && !/gif/i.test(tipe)
    let awal = masuk
    let opsiInput = ['-t', String(durasi), '-vsync', '0']
    let skala = `fps=14,scale=${lebar}:-2:flags=lanczos`

    if (foto) {
      const hasil = await bingkaiFoto(buf, dir, kode, lebar)
      awal = hasil.awal
      opsiInput = hasil.opsiInput
      skala = 'fps=9'
      for (const f of fs.readdirSync(dir).filter((n) => n.startsWith(`Omni Zenith-gif-${kode}-`))) sisa.push(path.join(dir, f))
    } else if (boomerang) {
      skala += ',split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0'
    }

    await jalankan(awal, keluar, opsiInput, ['-an', '-vf', rantai(skala), '-loop', '0', '-f', 'gif'])

    const hasil = fs.readFileSync(keluar)
    if (hasil.length > 6 * 1024 * 1024) {
      return m.reply(`❌ GIF-nya kegedean (${(hasil.length / 1048576).toFixed(1)} MB).\nCoba *${usedPrefix}${command} ${Math.max(1, Math.round(durasi / 2))}* atau *lebar 200*.`)
    }

    const caption = `🎞️ GIF · ${lebar}px${foto ? ' · zoom' : ` · ${durasi}s`}${boomerang && !foto ? ' · boomerang' : ''}`

    try {
      await conn.sendMessage(m.chat, { video: hasil, mimetype: 'image/gif', gifPlayback: true, caption }, { quoted: m })
    } catch {
      await conn.sendMessage(m.chat, { document: hasil, fileName: 'Omni Zenith.gif', mimetype: 'image/gif', caption }, { quoted: m })
    }
  } catch (err) {
    const pesan = String(err?.message || err)
    return m.reply(
      /ffmpeg|spawn|ENOENT/i.test(pesan)
        ? `❌ ffmpeg belum kebaca di server:\n${pesan.slice(0, 180)}\n\nRestart bot dari panel dulu ya.`
        : `❌ Gagal bikin GIF: ${pesan.slice(0, 250)}`
    )
  } finally {
    for (const f of sisa) {
      try {
        fs.unlinkSync(f)
      } catch {}
    }
  }
}

handler.command = /^(gif|togif|boomerang)$/i
handler.help = ['gif (reply media)', 'gif 3', 'gif bolak', 'gif lebar 200']
handler.menuHelp = handler.help
handler.tags = ['sticker', 'image']
handler.category = 'sticker'
handler.description = 'Ubah foto, stiker, atau video jadi GIF bergerak (bisa boomerang)'

export default handler