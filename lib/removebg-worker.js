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

// Kenapa harus child process:
// 1. @imgly/background-removal-node bawa sharp 0.32, bot pakai 0.35. Dua libvips
//    dalam satu proses bikin segmentation fault — bot mati total.
// 2. Inference ONNX rakus memori. Kalau panel kill prosesnya, yang mati cuma worker.

import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

// Default library menghitung letak model dari folder tempat bot dijalankan,
// di panel hosting foldernya sering beda — ditegakkan dari letak paketnya.
function lokasiResource() {
  try {
    return pathToFileURL(path.dirname(require.resolve('@imgly/background-removal-node'))).href + '/'
  } catch {
    return ''
  }
}

async function jalan() {
  const [inputPath, outputPath, mimetype = 'application/octet-stream'] = process.argv.slice(2)
  if (!inputPath || !outputPath) {
    throw new Error('Pemakaian: removebg-worker <file-masuk> <file-keluar> [mimetype]')
  }

  let mod
  try {
    mod = await import('@imgly/background-removal-node')
  } catch (err) {
    const pesan = String(err?.message || err)
    if (/Cannot find (?:package|module)|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND/i.test(pesan)) {
      throw new Error('Modul `@imgly/background-removal-node` belum terpasang di server — install dulu: npm install @imgly/background-removal-node')
    }
    throw new Error(`Library gagal dimuat: ${pesan.slice(0, 300)}`)
  }

  const removeBackground = mod.removeBackground || mod.default
  if (typeof removeBackground !== 'function') {
    throw new Error('Library tidak menyediakan removeBackground.')
  }

  const config = {}
  const publicPath = lokasiResource()
  if (publicPath) config.publicPath = publicPath

  const buffer = await fs.readFile(inputPath)
  const hasil = await removeBackground(new Blob([buffer], { type: mimetype }), config)
  await fs.writeFile(outputPath, Buffer.from(await hasil.arrayBuffer()))
}

// Pakai exitCode, bukan process.exit(): keluar paksa bikin tulisan error
// ke pipe kepotong sebelum sampai ke bot.
jalan().then(
  () => { process.exitCode = 0 },
  (err) => {
    console.error(String(err?.message || err || 'Worker gagal tanpa keterangan').slice(0, 400))
    process.exitCode = 1
  }
)