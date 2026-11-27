/**
 * .hashfile [md5|sha1|sha256|sha512] — hash file yang di-reply/dilampirkan.
 * Default sha256. Hash berguna buat verifikasi file asli/tidak diubah.
 */

import crypto from 'node:crypto'

const ALGO = ['md5', 'sha1', 'sha256', 'sha512']

const handler = async (m, { usedPrefix, command }) => {
  const arg = String(m.args?.[0] || '').toLowerCase()
  const algo = ALGO.includes(arg) ? arg : 'sha256'

  const file = m.quoted?.isMedia && m.quoted?.mimetype ? m.quoted : (m.isMedia ? m : null)
  if (!file) {
    return m.reply(
      `🔐 *Hash file*\n\n` +
      `Reply file-nya atau kirim file dengan caption:\n` +
      `*${usedPrefix + command}* (default sha256)\n` +
      `*${usedPrefix + command} md5*\n*${usedPrefix + command} sha1*\n*${usedPrefix + command} sha512*`
    )
  }

  await m.reply(`⏳ Ngitung hash *${algo}*...`)

  try {
    const buffer = await file.download()
    const hash = crypto.createHash(algo).update(buffer).digest('hex')
    const nama = file.filename || file.mimetype || 'file'
    const ukuran = buffer.length

    const ukuranText = ukuran >= 1048576
      ? `${(ukuran / 1048576).toFixed(2)} MB`
      : `${(ukuran / 1024).toFixed(1)} KB`

    return m.reply(
      [
        '🔐 *Hash File*',
        '',
        `Nama   : ${nama}`,
        `Ukuran : ${ukuranText}`,
        `Algo   : ${algo.toUpperCase()}`,
        '',
        `*${hash}*`,
      ].join('\n')
    )
  } catch (err) {
    return m.reply(`❌ Gagal hash file: ${err?.message || err}`)
  }
}

handler.command = /^hashfile$/i
handler.help = ['hashfile [algo]']
handler.menuHelp = ['hashfile']
handler.tags = ['tools']
handler.description = 'Hash file (md5/sha1/sha256/sha512) buat verifikasi integritas'

export default handler