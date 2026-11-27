/**
 * Plugin Track Data Indonesia — perintah bot WhatsApp.
 *
 * Commands:
 *   !track / !indonesia / !trackdata — menu bantuan fitur
 *   !provinsi <query>   — cari provinsi
 *   !kabupaten <query>  — cari kabupaten/kota
 *   !wilayah <query>    — cari kecamatan & desa/kelurahan
 *   !kodepos <query>    — cari kode pos (angka 5 digit atau nama wilayah)
 *
 * Data diambil lewat lib/nusantara.js — dataset lokal di data/nusantara/,
 * sama dengan website Track Data Indonesia.
 */

import { cariNusantara, NUSANTARA_KATEGORI } from '../lib/nusantara.js'

const COMMAND = Object.keys(NUSANTARA_KATEGORI)
const ALIAS = ['track', 'indonesia', 'trackdata']

const CONTOH = [
  '.provinsi jawa',
  '.kabupaten bekasi',
  '.wilayah cengkareng',
  '.kodepos 11730',
  '.kodepos cengkareng',
]

function menuBantuan() {
  return (
    `🌏 *TRACK DATA INDONESIA*\n\n` +
    `Explorer data wilayah Indonesia lengkap — ` +
    `38 provinsi, 514 kabupaten/kota, 7.285 kecamatan, ` +
    `83.762 desa/kelurahan & kode pos.\n\n` +
    `*Perintah:*\n` +
    `• .provinsi <nama> — cari provinsi\n` +
    `• .kabupaten <nama> — cari kabupaten/kota\n` +
    `• .wilayah <nama> — cari kecamatan & desa\n` +
    `• .kodepos <nama/angka> — cari kode pos\n\n` +
    `*Contoh:*\n${CONTOH.map(c => `• ${c}`).join('\n')}`
  )
}

function formatData(data) {
  if (!Array.isArray(data) || !data.length) {
    return 'Data tidak ditemukan.'
  }

  return (
    data
      .slice(0, 15)
      .map((item, index) => {
        if (typeof item !== 'object' || item === null) {
          return `${index + 1}. ${item}`
        }
        const isi = Object.entries(item)
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | ')
        return `${index + 1}. ${isi}`
      })
      .join('\n\n') +
    (data.length > 15
      ? `\n\n_+${data.length - 15} hasil lain tidak ditampilkan._`
      : '')
  )
}

const handler = async (m, { command }) => {
  const cmd = String(command || '').toLowerCase()

  if (ALIAS.includes(cmd)) {
    return m.reply(menuBantuan())
  }

  const kategori = cmd
  if (!NUSANTARA_KATEGORI[kategori]) return

  const query = String(m.args?.[0] || '').trim()

  if (!query) {
    return m.reply(
      `🌏 *TRACK DATA INDONESIA*\n\n` +
      `Kategori: ${NUSANTARA_KATEGORI[kategori].label}\n\n` +
      `Contoh:\n${CONTOH.map(c => `• ${c}`).join('\n')}`
    )
  }

  if (query.length > 200) {
    return m.reply('Pencarian terlalu panjang.')
  }

  try {
    await m.reply('🔎 Sedang mencari data...')

    const hasil = await cariNusantara(kategori, query)
    const label = NUSANTARA_KATEGORI[kategori].label

    await m.reply(
      `🌏 *TRACK DATA INDONESIA*\n\n` +
      `📂 Kategori : ${label}\n` +
      `🔍 Pencarian : ${query}\n` +
      `📊 Hasil     : ${hasil.length} data\n\n` +
      formatData(hasil)
    )
  } catch (error) {
    await m.reply(
      `❌ *Gagal mengambil data*\n\n${error.message || 'Terjadi kesalahan'}`
    )
  }
}

handler.command = new RegExp(`^(${[...COMMAND, ...ALIAS].join('|')})$`, 'i')
handler.help = [
  'track — menu Track Data Indonesia',
  'indonesia — menu Track Data Indonesia',
  'provinsi <query>',
  'kabupaten <query>',
  'wilayah <query>',
  'kodepos <query>',
]
handler.menuHelp = [
  'track',
  'provinsi <query>',
  'kabupaten <query>',
  'wilayah <query>',
  'kodepos <query>',
]
handler.tags = ['data']
handler.category = 'track-data-indonesia'
handler.description =
  'Track Data Indonesia — explorer data wilayah: provinsi, kabupaten, kecamatan/desa & kode pos'

export default handler
