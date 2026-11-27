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

import {
  setFeatureEnabled,
  setCategoryEnabled,
  getDisabledFeatures,
  getDisabledCategories
} from '../../core/feature-toggle.js'

import {
  findPluginByCommand,
  getAllCategories
} from '../../core/pemuat-plugin.js'

const handler = async (m, { conn, usedPrefix, text, args, command }) => {
  const cmd = command.toLowerCase()
  const isListOff = cmd === 'listoff'
  const isOn = cmd === 'on'
  const isOff = cmd === 'of' || cmd === 'off'

  // ─── .listoff ───
  if (isListOff) {
    const disabledFeatures = getDisabledFeatures()
    const disabledCategories = getDisabledCategories()

    if (disabledFeatures.length === 0 && disabledCategories.length === 0) {
      return m.reply('Semua fitur dan kategori aktif.')
    }

    let msg = '╭─〔 FITUR NONAKTIF 〕\n│\n'

    if (disabledFeatures.length > 0) {
      msg += '│ ⊷ FITUR OFF\n'
      for (const f of disabledFeatures) msg += `│ • ${f}\n`
      msg += '│\n'
    }

    if (disabledCategories.length > 0) {
      msg += '│ ⊷ MENU/KATEGORI OFF\n'
      for (const c of disabledCategories) msg += `│ • ${c}\n`
      msg += '│\n'
    }

    msg += '╰──────────────'
    return m.reply(msg)
  }

  // ─── Validasi argumen ───
  if (!text) {
    return m.reply(
      `Contoh penggunaan:\n` +
      `${usedPrefix}of catur → nonaktifkan fitur catur\n` +
      `${usedPrefix}on catur → aktifkan fitur catur\n` +
      `${usedPrefix}of menu game → nonaktifkan seluruh menu game\n` +
      `${usedPrefix}on menu game → aktifkan seluruh menu game\n` +
      `${usedPrefix}listoff → lihat daftar fitur yg off`
    )
  }

  const arg1 = args[0].toLowerCase()

  // ─── .on/.of menu <kategori> ───
  if (arg1 === 'menu') {
    if (args.length < 2) {
      return m.reply(`Masukkan nama kategori.\nContoh: ${usedPrefix}${command} menu game`)
    }

    const categoryName = args[1].toLowerCase()
    const categories = getAllCategories()

    if (!categories.includes(categoryName)) {
      return m.reply(`Kategori "${categoryName}" tidak ditemukan.\n\nKategori tersedia: ${categories.join(', ')}`)
    }

    if (isOn) {
      setCategoryEnabled(categoryName, true)
      return m.reply(`✅ Menu *${categoryName}* berhasil diaktifkan.`)
    } else if (isOff) {
      setCategoryEnabled(categoryName, false)
      return m.reply(`✅ Menu *${categoryName}* berhasil dinonaktifkan. Semua fitur di kategori ini tidak bisa dipakai.`)
    }
  }

  // ─── .on/.of <fitur/kategori> ───
  const name = arg1
  const plugin = findPluginByCommand(name)
  const categories = getAllCategories()

  if (plugin) {
    if (isOn) {
      setFeatureEnabled(name, true)
      return m.reply(`✅ Fitur *${name}* berhasil diaktifkan.`)
    } else if (isOff) {
      setFeatureEnabled(name, false)
      return m.reply(`✅ Fitur *${name}* berhasil dinonaktifkan.`)
    }
  } else if (categories.includes(name)) {
    if (isOn) {
      setCategoryEnabled(name, true)
      return m.reply(`✅ Menu *${name}* berhasil diaktifkan.`)
    } else if (isOff) {
      setCategoryEnabled(name, false)
      return m.reply(`✅ Menu *${name}* berhasil dinonaktifkan. Semua fitur di kategori ini tidak bisa dipakai.`)
    }
  } else {
    return m.reply(`Fitur atau kategori "${name}" tidak ditemukan.\n\nKategori tersedia: ${categories.join(', ')}`)
  }
}

handler.command = /^(on|of|off|listoff)$/i
handler.help = ['on', 'of', 'off', 'listoff']
handler.tags = ['owner']
handler.category = 'owner'
handler.description = 'Aktifkan/nonaktifkan fitur atau menu kategori'
handler.ownerOnly = true

export default handler
