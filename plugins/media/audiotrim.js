/**
 * .audiotrim <mulai> <selesai> — potong audio/video jadi mp3.
 * Reply audio/video. Waktu dalam detik atau mm:ss.
 * Contoh: .audiotrim 10 45 → ambil detik ke-10 sampai ke-45
 *         .audiotrim 1:20 → dari menit 1:20 sampai habis
 */

import { jalankanFfmpeg, tulisTemp, tempPath, bersihTemp, formatDetik } from '../../lib/media-tools.js'

function parseWaktu(teks) {
  const m = /^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?$/.exec(String(teks || '').trim())
  if (m) {
    const jam = Number(m[1]), menit = Number(m[2]), detik = Number(m[3] || 0)
    return jam * 3600 + menit * 60 + detik
  }
  const n = Number(String(teks || '').replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? n : NaN
}

const handler = async (m, { usedPrefix, command }) => {
  const audio = m.quoted?.mimetype?.startsWith('audio') ? m.quoted
    : m.quoted?.mimetype?.startsWith('video') ? m.quoted
      : m.mimetype?.startsWith('audio') ? m
        : m.mimetype?.startsWith('video') ? m
          : null

  if (!audio) {
    return m.reply(
`✂️ *Audio Trim*
Reply audio/videonya, terus ketik waktu mulai & selesai.

*${usedPrefix}${command} 10 45* → detik 10–45
*${usedPrefix}${command} 1:20 2:00* → menit 1:20–2:00
*${usedPrefix}${command} 30* → dari detik 30 sampai habis`
    )
  }

  const awal = parseWaktu(m.args?.[0])
  const akhirRaw = m.args?.[1] !== undefined ? parseWaktu(m.args[1]) : null

  if (!Number.isFinite(awal)) {
    return m.reply(`⚠️ Waktu mulai nggak kebaca. Contoh: *${usedPrefix}${command} 10 45* (detik) atau *1:20 2:00* (menit:detik)`)
  }
  if (akhirRaw !== null && (!Number.isFinite(akhirRaw) || akhirRaw <= awal)) {
    return m.reply(`⚠️ Waktu selesai harus lebih besar dari waktu mulai.`)
  }

  await m.reply(`⏳ Motong audio (${formatDetik(awal)} → ${akhirRaw !== null ? formatDetik(akhirRaw) : 'habis'})...`)

  let masuk = ''
  let keluar = ''
  try {
    const buffer = await audio.download()
    masuk = await tulisTemp(buffer, 'bin')
    keluar = tempPath('mp3')

    const args = ['-i', masuk, '-ss', String(awal)]
    if (akhirRaw !== null) args.push('-to', String(akhirRaw))
    args.push('-vn', '-c:a', 'libmp3lame', '-b:a', '192k', keluar)

    await jalankanFfmpeg(args)

    const fs = await import('fs-extra')
    const hasil = await fs.readFile(keluar)
    const nama = (audio.filename || 'audio').replace(/\.[a-z0-9]+$/i, '')

    return m.reply(
      { document: hasil, mimetype: 'audio/mpeg', fileName: `${nama}-trim.mp3`, caption: `✅ Trim ${formatDetik(awal)} → ${akhirRaw !== null ? formatDetik(akhirRaw) : 'habis'} • ${(hasil.length / 1024).toFixed(0)} KB` },
    )
  } catch (err) {
    return m.reply(`❌ Gagal trim: ${err?.message || err}`)
  } finally {
    await bersihTemp(masuk, keluar)
  }
}

handler.command = /^audiotrim$/i
handler.help = ['audiotrim <mulai> <selesai>']
handler.menuHelp = ['audiotrim']
handler.tags = ['media']
handler.category = 'media'
handler.description = 'Potong audio/video jadi mp3'

export default handler