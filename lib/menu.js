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

import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { settings } from '../config/settings.js'
import { findPluginByCommand, getAllCategories, getCommandEntries, getPluginsByCategory } from '../core/pemuat-plugin.js'

export function getMenuImagePath() {
  return path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'assets',
    'image',
    settings.menuImage,
  )
}

function stylizeText(value) {
  return Array.from(String(value), (character) => {
    const code = character.codePointAt(0)

    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1d468 + code - 65)
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1d482 + code - 97)
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1d7ce + code - 48)

    return character
  }).join('')
}

function buildBrandHeader() {
  return [
    '       ┌─── ◈ ───┐',
    '       𝐎𝐌𝐍𝐈 𝐙𝐄𝐍𝐈𝐓𝐇',
    '       └─── ◈ ───┘',
    '   𝐓𝐇𝐄 𝐅𝐔𝐓𝐔𝐑𝐄 𝐈𝐒 𝐇𝐄𝐑𝐄',
  ].join('\n')
}

function getCurrentTime() {
  return new Date().toLocaleTimeString('id-ID', {
    timeZone: settings.timezone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function formatCategoryName(categoryKey) {
  return categoryKey
    .split(/[-_]/)
    .map((word) => {
      const isAllUpper = word === word.toUpperCase() && word.length > 1
      return isAllUpper ? word : word.charAt(0).toUpperCase() + word.slice(1)
    })
    .join(' ')
}

function resolveCategoryMeta(categoryKey) {
  const name = formatCategoryName(categoryKey)

  return {
    title: `Menu ${name}`,
    description: `Kumpulan fitur ${name.toLowerCase()}`,
  }
}

export function getGreeting() {
  const hour = new Date().toLocaleString('en-US', { timeZone: settings.timezone, hour: 'numeric', hour12: false })
  const h = parseInt(hour, 10)

  if (h >= 4 && h < 11) return 'Selamat Pagi'
  if (h >= 11 && h < 15) return 'Selamat Siang'
  if (h >= 15 && h < 19) return 'Selamat Sore'
  return 'Selamat Malam'
}

function formatUptime(seconds) {
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  const parts = []
  if (d) parts.push(`${d}h`)
  parts.push(`${h}j ${m}m ${s}d`)
  return parts.join(' ')
}

function getSystemInfo() {
  const memUsage = process.memoryUsage()
  const memPercent = ((memUsage.rss / os.totalmem()) * 100).toFixed(1)

  return {
    uptime: formatUptime(process.uptime()),
    memory: memPercent,
    platform: os.platform(),
    nodeVersion: process.version,
  }
}

function buildInfoBlock({ pushName, isOwnerUser }) {
  return [
    '┏━━━〔 ✧ 𝐈𝐍𝐅𝐎 𝐁𝐎𝐓 ✧ 〕━━━┓',
    '┃',
    '┃ 𓆩 𝑶𝒎𝒏𝒊 𝒁𝒆𝒏𝒊𝒕𝒉 𓆪',
    '┃',
    `┃ ◈ 𝐎𝐰𝐧𝐞𝐫   : ${stylizeText(settings.ownerName)}`,
    '┃ ◈ 𝐒𝐭𝐚𝐭𝐮𝐬  : 𝑶𝒏𝒍𝒊𝒏𝒆',
    `┃ ◈ 𝐕𝐞𝐫𝐬𝐢   : ${stylizeText(settings.botVersion)}`,
    `┃ ◈ 𝐌𝐨𝐝𝐞    : ${stylizeText(settings.botMode)}`,
    '┗━━━━━━━━━━━━━━━━━━━━━━━━━━┛',
    '',
    '╭───〔 👤 𝐔𝐒𝐄𝐑 𝐈𝐍𝐅𝐎 〕───╮',
    '┆',
    `┆ ✦ 𝐍𝐚𝐦𝐚   : ${pushName}`,
    `┆ ✦ 𝐀𝐤𝐬𝐞𝐬  : ${isOwnerUser ? '𝐎𝐰𝐧𝐞𝐫' : '𝗨𝘀𝗲𝗿'}`,
    `┆ ✦ 𝐖𝐚𝐤𝐭𝐮  : ${getCurrentTime()}`,
    '┆',
    '╰───────────────────╯',
  ].join('\n')
}

function getPluginName(plugin) {
  return stylizeText(path.basename(plugin.filePath || '', '.js') || plugin.name || 'Plugin')
}

function buildPluginBlock(pluginName, commandList) {
  return [
    '༺━━━━━━━━━━━ ✧ ━━━━━━━━━━━━༻',
    `┆       〔 ✦${pluginName}✦ 〕`,
    '༺━━━━━━━━━━━ ✧ ━━━━━━━━━━━━༻',
    ...commandList.map((command) => `┆ ◈ ${command}`),
    '༺━━━━━━━━━━━ ✧ ━━━━━━━━━━━━༻',
  ].join('\n')
}

function getPluginBlocks(categoryKey, prefix = '') {
  const plugins = new Map()

  for (const { command, plugin, category } of getCommandEntries()) {
    if (category !== categoryKey || findPluginByCommand(command) !== plugin) continue

    if (!plugins.has(plugin)) plugins.set(plugin, new Set())
    plugins.get(plugin).add(`${prefix}${hiasCommand(command, plugin)}`)
  }

  const blocks = [...plugins.entries()]
    .sort(([pluginA], [pluginB]) => getPluginName(pluginA).localeCompare(getPluginName(pluginB)))
    .map(([plugin, commands]) =>
      buildPluginBlock(getPluginName(plugin), [...commands].sort())
    )

  const hooks = getPluginsByCategory(categoryKey)
    .filter((plugin) => plugin.description && !plugins.has(plugin))
    .map((plugin) => buildPluginBlock(getPluginName(plugin), [plugin.description]))

  return [...blocks, ...hooks]
}

export function buildMenuFooter({ prefix = settings.defaultPrefix, pushName = 'Kak', isOwnerUser = false } = {}) {
  return buildMenuText({ prefix, pushName, isOwnerUser })
}

// Satu kategori dihitung dari COMMAND (.cmd), bukan dari jumlah file plugin.
// Satu file bisa punya banyak command (mis. handler.command = /^(a|b|c)$/i),
// dan satu command bisa punya banyak nama — jadi daftar plugin nggak pernah
// sama dengan jumlah fitur yang beneran bisa diketik pengguna.
function commandsByCategory() {
  const peta = new Map()

  for (const { command, plugin, category } of getCommandEntries()) {
    if (findPluginByCommand(command) !== plugin) continue
    if (!peta.has(category)) peta.set(category, new Map())
    const daftar = peta.get(category)
    if (daftar.has(command)) continue
    daftar.set(command, plugin)
  }

  return peta
}

// Hasil per kategori: `entri` baris yang ditampilkan, `total` jumlah command
// (.cmd) yang bisa diketik. Plugin hook otomatis (mis. quoted status di core)
// nggak punya command, jadi ditampilkan sebagai baris "• <description>".
function getCommandList(categoryKey, prefix = '') {
  const peta = commandsByCategory()
  const daftarCommand = [...(peta.get(categoryKey)?.keys() || [])]

  if (daftarCommand.length) {
    const plugin = peta.get(categoryKey)
    return {
      entri: daftarCommand.map((c) => `${prefix}${hiasCommand(c, plugin.get(c))}`).sort(),
      total: daftarCommand.length,
    }
  }

  const hook = getPluginsByCategory(categoryKey)
    .filter((p) => p.description)
    .map((p) => `• ${p.description}`)
  return { entri: hook, total: hook.length }
}

function hiasCommand(command, plugin) {
  // Kalau help nyantumin cara pakai (mis. "notes add <judul> | <isi>"),
  // pakai itu biar menu tetap ngasih contoh argumen, bukan nama doang.
  const bantuan = (Array.isArray(plugin.help) ? plugin.help : [plugin.help])
    .find((h) => typeof h === 'string' && h.trim().toLowerCase().startsWith(command))
  return (bantuan || command).trim()
}

export function buildCategoryList({ prefix = settings.defaultPrefix } = {}) {
  const activeCategories = getAllCategories()
    .map((key) => ({ key, meta: resolveCategoryMeta(key), jumlah: getCommandList(key).total }))
    .filter(({ jumlah }) => jumlah > 0)
    .sort((a, b) => a.key.localeCompare(b.key))

  const categoryRows = activeCategories.map(({ key, meta, jumlah }) => ({
    title: `${stylizeText(meta.title)} • ${stylizeText(jumlah)} fitur`,
    description: meta.description || `Kumpulan fitur ${meta.title.toLowerCase()}`,
    command: `${prefix}kategori ${key}`,
  }))

  return {
    listTitle: '𝐏𝐢𝐥𝐢𝐡 𝐊𝐚𝐭𝐞𝐠𝐨𝐫𝐢',
    sections: [
      {
        title: '𝐌𝐄𝐍𝐔 𝐔𝐓𝐀𝐌𝐀',
        highlightLabel: '𝐑𝐄𝐊𝐎𝐌𝐄𝐍𝐃𝐀𝐒𝐈',
        rows: [
          {
            header: '📖',
            title: '𝐒𝐞𝐦𝐮𝐚 𝐅𝐢𝐭𝐮𝐫',
            description: 'Daftar lengkap seluruh perintah bot',
            command: `${prefix}allmenu`,
          },
          {
            header: '⚙️',
            title: '𝐌𝐞𝐧𝐮 𝐂𝐨𝐫𝐞',
            description: 'Fitur inti bot: quoted, status, dsb',
            command: `${prefix}kategori core`,
          },
          {
            header: '🫅',
            title: '𝐎𝐰𝐧𝐞𝐫 𝐁𝐨𝐭',
            description: 'Kirim kontak owner bot',
            command: `${prefix}owner`,
          },
        ],
      },
      {
        title: '𝐊𝐀𝐓𝐄𝐆𝐎𝐑𝐈 𝐓𝐄𝐑𝐒𝐄𝐃𝐈𝐀',
        rows: categoryRows,
      },
      {
        title: '𝐏𝐔𝐒𝐀𝐓 𝐁𝐀𝐍𝐓𝐔𝐀𝐍 & 𝐃𝐔𝐊𝐔𝐍𝐆𝐀𝐍',
        highlightLabel: '𝐒𝐔𝐏𝐏𝐎𝐑𝐓 𝐊𝐀𝐌𝐈',
        rows: [
          {
            header: '💝',
            title: '𝐃𝐨𝐧𝐚𝐬𝐢',
            description: 'Dukung pengembangan dan operasional Omni Zenith',
            command: `${prefix}donasi`,
          },
          {
            header: '📜',
            title: '𝐏𝐞𝐫𝐚𝐭𝐮𝐫𝐚𝐧 𝐁𝐨𝐭',
            description: 'Panduan penggunaan bot yang aman dan tertib',
            command: `${prefix}peraturan`,
          },
        ],
      },
    ],
  }
}

export function buildCategoryText(categoryKey, { prefix = settings.defaultPrefix, pushName = 'Kak', isOwnerUser = false } = {}) {
  const meta = resolveCategoryMeta(categoryKey)

  return [
    buildBrandHeader(),
    '',
    buildInfoBlock({ pushName, isOwnerUser }),
    '',
    `༺━━━〔 ⚡ ${meta.title.toUpperCase()} 〕━━━༻`,
    '',
    getPluginBlocks(categoryKey, prefix).join('\n\n') || 'Belum ada fitur di kategori ini.',
    '',
    `© ${settings.footerYear} • 𝐎𝐌𝐍𝐈 𝐙𝐄𝐍𝐈𝐓𝐇`,
  ].join('\n')
}

export function buildFullMenuText({ prefix = settings.defaultPrefix, pushName = 'Kak', isOwnerUser = false } = {}) {
  const activeCategories = getAllCategories()
    .map((key) => ({ key, meta: resolveCategoryMeta(key) }))
    .filter(({ key }) => getPluginsByCategory(key).length > 0)
    .sort((a, b) => a.key.localeCompare(b.key))

  const blocks = activeCategories.map(({ key, meta }) => {
    return [
      `༺━━━〔 ⚡ ${meta.title.toUpperCase()} 〕━━━༻`,
      ...getPluginBlocks(key, prefix),
    ].join('\n\n')
  })

  return [
    buildBrandHeader(),
    '',
    `┆ 👋 Hai, *${pushName}*!`,
    '┆ Selamat datang di Omni Zenith.',
    '┆ ⚡ Your Ultimate WhatsApp Assistant',
    '┆ ✦ One Bot, Infinite Possibilities.',
    '',
    '╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
    '',
    buildInfoBlock({ pushName, isOwnerUser }),
    '',
    '┏━━━〔 ⚡ 𝐙𝐄𝐍𝐈𝐓𝐇 𝐒𝐘𝐒𝐓𝐄𝐌 〕━━━┓',
    '┃',
    '┃ 𖤐 Beyond Knowledge',
    '┃ 𖤐 Beyond Limits',
    '┃ 𖤐 Beyond Imagination',
    '┗━━━━━━━━━━━━━━━━━━━━━━━━━━┛',
    '',
    blocks.join('\n\n'),
    '',
    `┆ 📜 𝐊𝐞𝐭𝐢𝐤 *${prefix}allmenu*`,
    '┆ 𝐔𝐧𝐭𝐮𝐤 𝐦𝐞𝐥𝐢𝐡𝐚𝐭 𝐬𝐞𝐦𝐮𝐚 𝐟𝐢𝐭𝐮𝐫 𝐛𝐨𝐭.',
    '┆',
    '╰┈➤ *𝐄𝐧𝐣𝐨𝐲 𝐘𝐨𝐮𝐫 𝐄𝐱𝐩𝐞𝐫𝐢𝐞𝐧𝐜𝐞!* ☄️',
    '',
    `© ${settings.footerYear} • 𝐎𝐌𝐍𝐈 𝐙𝐄𝐍𝐈𝐓𝐇`,
  ].join('\n')
}

export function buildMenuText({ prefix = settings.defaultPrefix, pushName = 'Kak', isOwnerUser = false } = {}) {
  return [
    buildBrandHeader(),
    '',
    `┆ 👋 Hai, *${pushName}*!`,
    '┆ Selamat datang di Omni Zenith.',
    '┆ ⚡ Your Ultimate WhatsApp Assistant',
    '┆ ✦ One Bot, Infinite Possibilities.',
    '',
    '╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
    '',
    buildInfoBlock({ pushName, isOwnerUser }),
    '',
    '┏━━━〔 ⚡ 𝐙𝐄𝐍𝐈𝐓𝐇 𝐒𝐘𝐒𝐓𝐄𝐌 〕━━━┓',
    '┃',
    '┃ 𖤐 Beyond Knowledge',
    '┃ 𖤐 Beyond Limits',
    '┃ 𖤐 Beyond Imagination',
    '┗━━━━━━━━━━━━━━━━━━━━━━━━━━┛',
    '',
    `┆ 📜 𝐊𝐞𝐭𝐢𝐤 *${prefix}allmenu*`,
    '┆ 𝐔𝐧𝐭𝐮𝐤 𝐦𝐞𝐥𝐢𝐡𝐚𝐭 𝐬𝐞𝐦𝐮𝐚 𝐟𝐢𝐭𝐮𝐫 𝐛𝐨𝐭.',
    '┆',
    '╰┈➤ *𝐄𝐧𝐣𝐨𝐲 𝐘𝐨𝐮𝐫 𝐄𝐱𝐩𝐞𝐫𝐢𝐞𝐧𝐜𝐞!* ☄️',
    '',
    `© ${settings.footerYear} • 𝐎𝐌𝐍𝐈 𝐙𝐄𝐍𝐈𝐓𝐇`,
  ].join('\n')
}

export function getSystemInfo_() {
  return getSystemInfo()
}