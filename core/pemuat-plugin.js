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
import { spawn } from 'child_process'
import { fileURLToPath, pathToFileURL } from 'url'
import chokidar from 'chokidar'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PLUGIN_ROOT = path.join(__dirname, '..', 'plugins')

export const pluginStore = new Map()

function isValidPlugin(mod) {
  const handler = mod?.default

  if (typeof handler !== 'function') {
    return false
  }

  return Boolean(
    handler.command ||
    handler.help ||
    handler.before ||
    handler.all
  )
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Normalisasi command berbentuk array menjadi RegExp.
function normalizeCommand(handler) {
  if (Array.isArray(handler.command) && handler.command.length) {
    const alts = handler.command
      .filter(Boolean)
      .map(c => escapeRegExp(String(c)))

    handler.command = new RegExp(`^(${alts.join('|')})$`, 'i')
  }
}

function categoryFromPath(relativePath) {
  const segments = relativePath.split(path.sep)
  return segments.length > 1
    ? segments[0].toLowerCase()
    : 'umum'
}

async function loadOneFile(absPath) {
  const relativePath = path.relative(PLUGIN_ROOT, absPath)

  try {
    const url = `${pathToFileURL(absPath).href}?update=${Date.now()}`
    const mod = await import(url)

    if (!isValidPlugin(mod)) {
      pluginStore.delete(relativePath)
      logSkip(relativePath, 'tidak mengekspor handler yang valid')
      return
    }

    const handler = mod.default

    normalizeCommand(handler)

    handler.category =
      handler.category || categoryFromPath(relativePath)

    handler.filePath = absPath

    // Gunakan path sebagai key agar plugin tidak terhitung ganda.
    pluginStore.set(relativePath, handler)

    return handler
  } catch (err) {
    pluginStore.delete(relativePath)

    const biang = TERINDIK_SYNTAX.test(
      String(err?.message || '')
    )
      ? await cariBiang(absPath)
      : null

    logSkip(relativePath, err.message, biang)
  }
}

const TERINDIK_SYNTAX =
  /Unexpected token|Missing initializer|Unexpected (?:end of input|string|reserved)|await is only|Illegal/i

const MAKS_CEK = 40

async function cekSyntax(file) {
  return await new Promise(resolve => {
    let child

    try {
      child = spawn(
        process.execPath,
        ['--check', file],
        { windowsHide: true }
      )
    } catch {
      resolve(null)
      return
    }

    let keluaran = ''

    child.stdout?.on('data', c => {
      keluaran += c.toString()
    })

    child.stderr?.on('data', c => {
      keluaran += c.toString()
    })

    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve(null)
    }, 15000)

    child.on('error', () => {
      clearTimeout(timer)
      resolve(null)
    })

    child.on('close', code => {
      clearTimeout(timer)

      if (code === 0) {
        resolve(null)
        return
      }

      const baris = keluaran
        .trim()
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean)

      const lokasi = baris[0] || ''

      const pesan =
        baris.find(b =>
          /^(?:SyntaxError|ReferenceError|TypeError)/.test(b)
        ) || ''

      resolve({ file, lokasi, pesan })
    })
  })
}

async function cariBiang(pluginAbs) {
  const dilihat = new Set([path.resolve(pluginAbs)])
  let antrian = [path.resolve(pluginAbs)]
  let cek = 0

  while (antrian.length && cek < MAKS_CEK) {
    const berikutnya = []

    for (const file of antrian) {
      let sumber = ''

      try {
        sumber = await fs.readFile(file, 'utf8')
      } catch {
        continue
      }

      for (const cocok of sumber.matchAll(/['"](\.[^'"]+)['"]/g)) {
        const target = path.resolve(
          path.dirname(file),
          cocok[1].split('?')[0]
        )

        if (!target.endsWith('.js') || dilihat.has(target)) {
          continue
        }

        dilihat.add(target)
        cek++

        const hasil = await cekSyntax(target)

        if (hasil) {
          return hasil
        }

        berikutnya.push(target)
      }
    }

    antrian = berikutnya
  }

  return null
}

function logSkip(relativePath, reason, biang) {
  let keterangan = reason

  if (biang) {
    const nama = path
      .relative(path.join(__dirname, '..'), biang.file)
      .replace(/\\/g, '/')

    const baris = /:(\d+)\s*$/.exec(
      String(biang.lokasi || '')
    )

    const pesan = String(biang.pesan || '')
      .replace(/^[\w]+Error:\s*/, '')

    keterangan +=
      ` — biang kerok: ${nama}` +
      `${baris ? `:${baris[1]}` : ''}`

    if (pesan && !String(reason).includes(pesan)) {
      keterangan += ` | ${pesan.slice(0, 120)}`
    }
  }

  console.log(
    `  \x1b[33m⚠\x1b[0m Plugin dilewati: ${relativePath} (${keterangan})`
  )
}

async function walkDir(dir) {
  const entries = await fs.readdir(dir, {
    withFileTypes: true
  })

  const files = []

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      // Basebot memiliki loader command sendiri; jangan perlakukan file-file
      // internalnya sebagai plugin Omni Zenith.
      if (path.resolve(fullPath) === path.resolve(path.join(PLUGIN_ROOT, 'basebot'))) {
        continue
      }
      files.push(...await walkDir(fullPath))
    } else if (
      entry.isFile() &&
      entry.name.endsWith('.js')
    ) {
      files.push(fullPath)
    }
  }

  return files
}

export async function loadAllPlugins() {
  pluginStore.clear()

  await fs.ensureDir(PLUGIN_ROOT)

  const files = await walkDir(PLUGIN_ROOT)
  let loaded = 0

  for (const file of files) {
    const result = await loadOneFile(file)

    if (result) {
      loaded++
    }
  }

  return {
    total: files.length,
    loaded
  }
}

export function watchPlugins({ onReload } = {}) {
  const watcher = chokidar.watch(PLUGIN_ROOT, {
    ignoreInitial: true,
    persistent: true,
    awaitWriteFinish: {
      stabilityThreshold: 300,
      pollInterval: 100
    }
  })

  watcher.on('add', async file => {
    if (!file.endsWith('.js')) return

    await loadOneFile(file)

    onReload?.(
      'added',
      path.relative(PLUGIN_ROOT, file)
    )
  })

  watcher.on('addDir', async dir => {
    if (dir === PLUGIN_ROOT) return

    const files = await walkDir(dir)

    for (const file of files) {
      await loadOneFile(file)
    }

    if (files.length) {
      onReload?.(
        'folder-baru',
        path.relative(PLUGIN_ROOT, dir)
      )
    }
  })

  watcher.on('change', async file => {
    if (!file.endsWith('.js')) return

    await loadOneFile(file)

    onReload?.(
      'changed',
      path.relative(PLUGIN_ROOT, file)
    )
  })

  watcher.on('unlink', file => {
    if (!file.endsWith('.js')) return

    const relativePath = path.relative(
      PLUGIN_ROOT,
      file
    )

    pluginStore.delete(relativePath)

    onReload?.('removed', relativePath)
  })

  return watcher
}

export function findPluginByCommand(commandText) {
  for (const handler of pluginStore.values()) {
    if (handler.disabled) continue

    if (handler.command instanceof RegExp) {
      handler.command.lastIndex = 0

      if (handler.command.test(commandText)) {
        return handler
      }

      handler.command.lastIndex = 0
    }

    if (
      typeof handler.command === 'string' &&
      handler.command === commandText
    ) {
      return handler
    }

    if (
      Array.isArray(handler.help) &&
      handler.help.includes(commandText)
    ) {
      return handler
    }
  }

  return null
}

export function getCommandEntries() {
  const entries = []

  for (const handler of pluginStore.values()) {
    if (handler.disabled) continue

    const declared = new Set()

    const nama = mentah => {
      const kata = String(mentah || '')
        .trim()
        .toLowerCase()
        .split(/\s+/)[0]

      return /^[a-z0-9][a-z0-9_-]*$/.test(kata)
        ? kata
        : ''
    }

    const help = Array.isArray(handler.help)
      ? handler.help
      : [handler.help]

    const menuHelp = Array.isArray(handler.menuHelp)
      ? handler.menuHelp
      : [handler.menuHelp]

    for (const command of [...help, ...menuHelp]) {
      const bersih = nama(command)

      if (bersih) {
        declared.add(bersih)
      }
    }

    if (typeof handler.command === 'string') {
      const bersih = nama(handler.command)

      if (bersih) {
        declared.add(bersih)
      }
    }

    if (handler.command instanceof RegExp) {
      const source = handler.command.source
        .replace(/^\^/, '')
        .replace(/\$$/, '')
        .replace(/\(\?:/g, '(')
        .replace(/[()]/g, '')

      for (const bagian of source.split('|')) {
        const bersih = nama(bagian)

        if (bersih) {
          declared.add(bersih)
        }
      }
    }

    for (const command of declared) {
      if (handler.hiddenCommands?.has?.(command)) continue

      entries.push({
        command,
        plugin: handler,
        category: handler.commandCategories?.[command] || handler.category || 'umum'
      })
    }
  }

  return entries
}

export function getAllCategories() {
  const categories = new Set()

  for (const handler of pluginStore.values()) {
    if (
      !handler.disabled &&
      !handler.hiddenFromCategory
    ) {
      const commandCategories = handler.commandCategories
      if (commandCategories && typeof commandCategories === 'object') {
        for (const [command, category] of Object.entries(commandCategories)) {
          if (handler.hiddenCommands?.has?.(command)) continue
          if (typeof category === 'string' && category.trim()) {
            categories.add(category)
          }
        }
      } else {
        categories.add(handler.category || 'umum')
      }
    }
  }

  return [...categories]
}

export function getPluginsByCategory(category) {
  return [...pluginStore.values()].filter(
    handler => {
      if (handler.disabled) return false
      if ((handler.category || 'umum') === category) return true
      return Object.entries(handler.commandCategories || {}).some(
        ([command, commandCategory]) =>
          !handler.hiddenCommands?.has?.(command) &&
          commandCategory === category &&
          findPluginByCommand(command) === handler
      )
    }
  )
}

export default {
  pluginStore,
  loadAllPlugins,
  watchPlugins,
  findPluginByCommand,
  getCommandEntries,
  getAllCategories,
  getPluginsByCategory
}