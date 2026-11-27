/**
 * ╔═════════════════════════════════════════════╗
 * ║                 OMNI ZENITH                  ║
 * ║       Beyond Knowledge, Beyond Limits.        ║
 * ╠═════════════════════════════════════════════╣
 * ║  Intelligent Automation Engine               ║
 * ║  WhatsApp AI • Plugins • Commands            ║
 * ╚═════════════════════════════════════════════╝
 *
 * @name       Omni Zenith
 * @version    2.0.0
 * @runtime    Node.js
 * @platform   WhatsApp
 * @modules    AI, Plugins, Commands & Automation
 * @license    See LICENSE file
 */

import fs from 'fs-extra'
import path from 'path'
import { fileURLToPath } from 'url'
import { settings } from '../../config/settings.js'
import { ButtonV2 } from '../../lib/tombol.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const QRIS_PATH = path.join(__dirname, '..', '..', 'assets', 'image', settings.donation.qrisImage || 'qris.jpg')

const donationMenuText = [
  '╭───〔 💝 DONASI Omni Zenith 〕',
  '│',
  '│ Terima kasih sudah mendukung',
  '│ perkembangan dan pemeliharaan',
  '│ Omni Zenith.',
  '│',
  '│ Dukungan Anda membantu biaya',
  '│ server, pengembangan fitur,',
  '│ serta menjaga bot tetap aktif.',
  '│',
  '╰──────────────',
  '',
  'Silakan pilih metode pembayaran di bawah ini.',
].join('\n')

const formatDanaNumber = (number) => {
  if (!number) return 'Belum dikonfigurasi'
  return String(number).replace(/\s+/g, '')
}

const handler = async (m, { conn, usedPrefix }) => {
  const action = String(m.args?.[0] || '').toLowerCase()

  if (action === 'dana') {
    const number = formatDanaNumber(settings.donation?.danaNumber)
    const name = settings.donation?.danaName || settings.ownerName

    const text = [
      '╭───〔 💳 DANA 〕',
      '│',
      `│ Nama   : ${name}`,
      `│ Nomor  : ${number}`,
      '│',
      '│ Silakan kirim donasi sesuai',
      '│ kemampuan Anda. Terima kasih',
      '│ atas dukungannya! 🙏',
      '╰──────────────',
    ].join('\n')

    await conn.sendMessage(m.chat, { text }, { quoted: m.raw })
    return
  }

  if (action === 'qris') {
    if (!(await fs.pathExists(QRIS_PATH))) {
      await conn.sendMessage(
        m.chat,
        { text: `❌ Gambar QRIS tidak ditemukan. Pastikan file tersedia di assets/image/${settings.donation?.qrisImage || 'qris.jpg'}.` },
        { quoted: m.raw }
      )
      return
    }

    const image = await fs.readFile(QRIS_PATH)
    const caption = [
      '╭───〔 📱 QRIS 〕',
      '│',
      '│ Scan QRIS di atas menggunakan',
      '│ aplikasi pembayaran yang',
      '│ mendukung QRIS.',
      '│',
      '│ Terima kasih atas dukungan',
      '│ Anda untuk Omni Zenith. 🙏',
      '╰──────────────',
    ].join('\n')

    await conn.sendMessage(
      m.chat,
      { image, caption },
      { quoted: m.raw }
    )
    return
  }

  const button = new ButtonV2(conn)
    .setBody(' ')
    .setFooter(donationMenuText)

  const thumbnailPath = './assets/image/donasi.jpg'
  if (await fs.pathExists(thumbnailPath)) {
    button.setThumbnail(await fs.readFile(thumbnailPath))
  }

  button.addButton('𝚿 DANA', `${usedPrefix}donasi dana`)
  button.addButton('▣ QRIS', `${usedPrefix}donasi qris`)

  await button.send(m.chat, { quoted: m.raw })
}

handler.command = /^donasi$/i
handler.help = ['donasi']
handler.tags = ['main']
handler.description = 'Menampilkan pilihan metode donasi'
handler.category = 'main'
handler.hiddenFromCategory = false

export default handler
