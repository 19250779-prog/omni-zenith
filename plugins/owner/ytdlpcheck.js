/**
 * ╔══════════════
 * ║  ------ Omni Zenith --------
 * ║ WA Bot • cek kesiapan mesin download
 * ╚══════════════
 *
 * Panel tanpa terminal: command ini nanya langsung ke server tempat bot lari,
 * jadi bisa dipastikan mana yt-dlp / ffmpeg yang beneran kepakai di sana.
 */

import fs from 'fs-extra'
import { ytDlpInfo, ffmpegInfo } from '../../lib/ytdlp.js'
import { unduh, kotak } from '../../lib/media-grab.js'

const CONTOH_TES = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'

const tanda = (r) => (r.error ? `❌ ${r.error}` : `✅ ${r.versi}`)

const handler = async (m, { conn, args }) => {
  const mauTes = ['tes', 'download', 'coba'].includes(String(args?.[0] || '').toLowerCase())
  const linkTes = args?.slice(1).find(a => /https?:\/\//i.test(a)) || CONTOH_TES

  await m.react?.('⏳')

  const [yt, ff] = await Promise.all([ytDlpInfo(), ffmpegInfo()])

  const baris = [
    `server : ${process.platform}/${process.arch} • node ${process.versions.node}`,
    `yt-dlp : ${yt.bin || '(tidak ketemu)'}`,
    `         ${tanda(yt)}`,
    `ffmpeg : ${ff.bin}`,
    `         ${tanda(ff)} — dari ${ff.dari || '?'}`,
    `cobalt : ${process.env.QIRO_COBALT_URL || process.env.COBALT_API_URL ? 'disetup, ikut dicoba' : 'kosong (sumber dilewati, aman)'}`,
  ]

  if (ff.error) {
    baris.push(
      'saran ffmpeg:',
      '1) npm install @ffmpeg-installer/ffmpeg di panel',
      '2) atau isi FFMPEG_BIN=/usr/bin/ffmpeg di .env',
      '3) atau minta panel install ffmpeg',
      'Tanpa ffmpeg: .ytmp3 dan ".save <link> audio" gagal, .ytmp4 tetap jalan.'
    )
  } else if (ff.bin === 'ffmpeg') {
    baris.push('catatan: ffmpeg dipakai dari PATH, installer npm tidak kebaca')
  }

  if (mauTes) {
    baris.push('', `Lagi unduh beneran (144p, ±1 menit)...`)
    const mulai = Date.now()
    try {
      const hasil = await unduh(linkTes, { maxHeight: 144, prefix: 'Omni Zenith-cek' })
      const item = hasil.media[0]
      const ukuran = (item.ukuran / 1024 / 1024).toFixed(2)
      baris.push(
        `Tes : ✅ ${hasil.sumber} → ${item.type}.${item.ext} ${ukuran} MB`,
        `         ${((Date.now() - mulai) / 1000).toFixed(1)} detik`,
      )
      await fs.remove(item.file).catch(() => {})
    } catch (error) {
      baris.push(`Tes : ❌ ${String(error?.message || error).slice(0, 300)}`)
    }
  }

  return conn.sendMessage(
    m.chat,
    { text: kotak('CEK DOWNLOADER (server bot)', baris) },
    { quoted: m.raw }
  )
}

handler.command = /^(ytdlpcheck|cekdownloader|cekdl|dlcheck)$/i
handler.help = ['ytdlpcheck [tes <link>]']
handler.tags = ['owner']
handler.category = 'owner'
handler.ownerOnly = true
handler.description = 'Cek yt-dlp, ffmpeg, dan cobalt langsung dari server bot'

export default handler