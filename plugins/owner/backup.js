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

import fs from 'fs'
import path from 'path'
import { once } from 'events'
import { createDeflateRaw } from 'zlib'
import { Transform } from 'stream'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '../..')
const BACKUP_DIR = path.join(ROOT_DIR, 'data', 'backups')
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files'
const EXCLUDED_ROOT_DIRS = new Set([
  'sessions',
  'session',
  'auth',
  'logs',
  'tmp',
  'temp'
])
const UPLOAD_CHUNK_SIZE = 8 * 1024 * 1024
const CRC_TABLE = new Uint32Array(256)
let backupInProgress = false

for (let n = 0; n < CRC_TABLE.length; n++) {
  let value = n
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  }
  CRC_TABLE[n] = value >>> 0
}

function getGoogleDriveCredentials() {
  const credentials = {
    clientId: process.env.GOOGLE_DRIVE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_DRIVE_CLIENT_SECRET,
    refreshToken: process.env.GOOGLE_DRIVE_REFRESH_TOKEN
  }

  if (!credentials.clientId || !credentials.clientSecret || !credentials.refreshToken) {
    throw new Error(
      'Konfigurasi Google Drive belum lengkap. Isi GOOGLE_DRIVE_CLIENT_ID, ' +
      'GOOGLE_DRIVE_CLIENT_SECRET, dan GOOGLE_DRIVE_REFRESH_TOKEN di file .env.'
    )
  }

  return credentials
}

function buildBackupName() {
  const now = new Date()
  const pad = n => String(n).padStart(2, '0')

  return (
    `Omni Zenith-backup-` +
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}` +
    `.zip`
  )
}

function shouldExcludeBackupPath(relativePath) {
  const segments = relativePath.split(path.sep)
  const fileName = segments[segments.length - 1]
  const rootDirectory = segments[0]

  if (segments.includes('node_modules') || segments.includes('.git')) return true
  if (EXCLUDED_ROOT_DIRS.has(rootDirectory)) return true
  if (rootDirectory === 'data' && ['sessions', 'backups'].includes(segments[1])) return true
  if (fileName === '.env' || fileName.startsWith('.env.')) return true
  if (/\.(sqlite|db)(?:-|$)/i.test(fileName)) return true
  if (/\.(log|tmp)$/i.test(fileName)) return true

  return false
}

function updateCrc32(crc, buffer) {
  let value = crc
  for (const byte of buffer) {
    value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8)
  }
  return value >>> 0
}

function dosDateTime(date) {
  return {
    date: ((date.getFullYear() - 1980) << 9) |
      ((date.getMonth() + 1) << 5) |
      date.getDate(),
    time: (date.getHours() << 11) |
      (date.getMinutes() << 5) |
      Math.floor(date.getSeconds() / 2)
  }
}

function zipLocalHeader(name, dateTime) {
  const nameBuffer = Buffer.from(name, 'utf8')
  const header = Buffer.alloc(30 + nameBuffer.length)
  header.writeUInt32LE(0x04034b50, 0)
  header.writeUInt16LE(20, 4)
  header.writeUInt16LE(0x0808, 6)
  header.writeUInt16LE(8, 8)
  header.writeUInt16LE(dateTime.time, 10)
  header.writeUInt16LE(dateTime.date, 12)
  header.writeUInt16LE(nameBuffer.length, 26)
  nameBuffer.copy(header, 30)
  return header
}

function zipDataDescriptor(crc, compressedSize, size) {
  const descriptor = Buffer.alloc(16)
  descriptor.writeUInt32LE(0x08074b50, 0)
  descriptor.writeUInt32LE(crc, 4)
  descriptor.writeUInt32LE(compressedSize, 8)
  descriptor.writeUInt32LE(size, 12)
  return descriptor
}

function zipCentralHeader(entry) {
  const nameBuffer = Buffer.from(entry.name, 'utf8')
  const header = Buffer.alloc(46 + nameBuffer.length)
  header.writeUInt32LE(0x02014b50, 0)
  header.writeUInt16LE(0x0314, 4)
  header.writeUInt16LE(20, 6)
  header.writeUInt16LE(0x0808, 8)
  header.writeUInt16LE(8, 10)
  header.writeUInt16LE(entry.time, 12)
  header.writeUInt16LE(entry.date, 14)
  header.writeUInt32LE(entry.crc, 16)
  header.writeUInt32LE(entry.compressedSize, 20)
  header.writeUInt32LE(entry.size, 24)
  header.writeUInt16LE(nameBuffer.length, 28)
  header.writeUInt32LE(0, 38)
  header.writeUInt32LE(entry.offset, 42)
  nameBuffer.copy(header, 46)
  return header
}

async function writeBuffer(output, buffer) {
  await new Promise((resolve, reject) => {
    output.write(buffer, error => error ? reject(error) : resolve())
  })
}

async function appendZipFile(output, absolutePath, relativePath, entries, offset) {
  if (entries.length >= 0xffff) {
    throw new Error('Backup terlalu banyak file untuk format ZIP standar (maksimal 65.535 file).')
  }

  const name = relativePath.split(path.sep).join('/')
  const stat = await fs.promises.stat(absolutePath)
  if (offset > 0xffffffff) {
    throw new Error('Backup melebihi batas ukuran ZIP standar (4 GB).')
  }

  const dateTime = dosDateTime(stat.mtime)
  await writeBuffer(output, zipLocalHeader(name, dateTime))

  let crc = 0xffffffff
  let size = 0
  let compressedSize = 0
  const checksum = new Transform({
    transform(chunk, encoding, callback) {
      crc = updateCrc32(crc, chunk)
      size += chunk.length
      callback(null, chunk)
    }
  })
  const source = fs.createReadStream(absolutePath)
  const compressed = source.pipe(checksum).pipe(createDeflateRaw())

  for await (const chunk of compressed) {
    compressedSize += chunk.length
    if (compressedSize > 0xffffffff || size > 0xffffffff) {
      source.destroy()
      throw new Error(`File terlalu besar untuk format ZIP standar: ${relativePath}`)
    }
    await writeBuffer(output, chunk)
  }

  crc = (crc ^ 0xffffffff) >>> 0
  await writeBuffer(output, zipDataDescriptor(crc, compressedSize, size))

  entries.push({
    name,
    date: dateTime.date,
    time: dateTime.time,
    crc,
    compressedSize,
    size,
    offset
  })

  return offset + 30 + Buffer.byteLength(name, 'utf8') + compressedSize + 16
}

async function addBackupFiles(output, directory, zipEntries, offset, relativeDirectory = '') {
  const directoryEntries = await fs.promises.readdir(directory, { withFileTypes: true })

  for (const entry of directoryEntries) {
    const relativePath = path.join(relativeDirectory, entry.name)
    if (shouldExcludeBackupPath(relativePath)) continue

    const absolutePath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      offset = await addBackupFiles(output, absolutePath, zipEntries, offset, relativePath)
    } else if (entry.isFile()) {
      offset = await appendZipFile(output, absolutePath, relativePath, zipEntries, offset)
    }
  }

  return offset
}

async function createBackupZip(filePath) {
  const output = fs.createWriteStream(filePath)
  const entries = []
  let offset = 0

  try {
    offset = await addBackupFiles(output, ROOT_DIR, entries, offset)
    const centralDirectoryOffset = offset

    for (const entry of entries) {
      const header = zipCentralHeader(entry)
      await writeBuffer(output, header)
      offset += header.length
    }

    const directorySize = offset - centralDirectoryOffset
    if (offset > 0xffffffff || directorySize > 0xffffffff) {
      throw new Error('Backup melebihi batas ukuran ZIP standar (4 GB).')
    }

    const endRecord = Buffer.alloc(22)
    endRecord.writeUInt32LE(0x06054b50, 0)
    endRecord.writeUInt16LE(entries.length, 8)
    endRecord.writeUInt16LE(entries.length, 10)
    endRecord.writeUInt32LE(directorySize, 12)
    endRecord.writeUInt32LE(centralDirectoryOffset, 16)
    await writeBuffer(output, endRecord)
    const finished = once(output, 'finish')
    output.end()
    await finished
  } catch (error) {
    output.destroy()
    throw error
  }
}

async function getGoogleAccessToken() {
  const { clientId, clientSecret, refreshToken } = getGoogleDriveCredentials()

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  })
  const result = await response.json()

  if (!response.ok || !result.access_token) {
    throw new Error(
      `Gagal mendapatkan akses Google Drive: ${result.error_description || result.error || response.statusText}`
    )
  }

  return result.access_token
}

async function uploadToGoogleDrive(fileName, filePath) {
  const accessToken = await getGoogleAccessToken()
  const stat = await fs.promises.stat(filePath)
  const uploadUrl = new URL(GOOGLE_UPLOAD_URL)
  uploadUrl.searchParams.set('uploadType', 'resumable')
  uploadUrl.searchParams.set('fields', 'id,name,webViewLink')

  const sessionResponse = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': 'application/zip',
      'X-Upload-Content-Length': String(stat.size)
    },
    body: JSON.stringify({ name: fileName, mimeType: 'application/zip' })
  })

  if (!sessionResponse.ok) {
    const result = await sessionResponse.json()
    throw new Error(
      `Gagal memulai upload Google Drive: ${result.error?.message || sessionResponse.statusText}`
    )
  }

  const sessionUrl = sessionResponse.headers.get('location')
  if (!sessionUrl) {
    throw new Error('Google Drive tidak memberikan URL sesi upload.')
  }

  const fileHandle = await fs.promises.open(filePath, 'r')
  let result

  try {
    const chunkBuffer = Buffer.allocUnsafe(UPLOAD_CHUNK_SIZE)

    for (let start = 0; start < stat.size;) {
      const { bytesRead } = await fileHandle.read(
        chunkBuffer,
        0,
        chunkBuffer.length,
        start
      )
      if (!bytesRead) throw new Error('File backup terpotong saat upload.')

      const end = start + bytesRead - 1
      const uploadResponse = await fetch(sessionUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/zip',
          'Content-Length': String(bytesRead),
          'Content-Range': `bytes ${start}-${end}/${stat.size}`
        },
        body: chunkBuffer.subarray(0, bytesRead)
      })

      if (uploadResponse.status === 308) {
        start = end + 1
        continue
      }

      const responseText = await uploadResponse.text()
      try {
        result = JSON.parse(responseText)
      } catch {
        throw new Error(
          `Respons upload Google Drive tidak valid (HTTP ${uploadResponse.status}).`
        )
      }

      if (!uploadResponse.ok || !result.id) {
        throw new Error(
          `Gagal mengunggah backup ke Google Drive: ${result.error?.message || uploadResponse.statusText}`
        )
      }

      start = end + 1
      if (start < stat.size) {
        throw new Error('Google Drive mengakhiri upload sebelum seluruh backup terkirim.')
      }
    }
  } finally {
    await fileHandle.close()
  }

  if (!result?.id) throw new Error('Google Drive belum mengonfirmasi file backup.')
  return result.webViewLink || `https://drive.google.com/file/d/${result.id}/view`
}

const handler = async (m, { conn }) => {
  let outputPath

  if (backupInProgress) {
    return m.reply('⏳ Backup sedang berjalan. Tunggu sampai selesai sebelum memulai backup lain.')
  }

  backupInProgress = true

  try {
    getGoogleDriveCredentials()

    await conn.sendMessage(
      m.chat,
      { text: '⏳ *Membuat dan mengunggah backup source code ke Google Drive...*\n\nMohon tunggu.' },
      { quoted: m.raw }
    )

    await fs.promises.mkdir(BACKUP_DIR, { recursive: true })

    const fileName = buildBackupName()
    outputPath = path.join(BACKUP_DIR, fileName)

    await createBackupZip(outputPath)

    const stat = await fs.promises.stat(outputPath)
    if (!stat.size) throw new Error('File backup kosong.')

    const sizeMB = (stat.size / 1024 / 1024).toFixed(2)
    const driveLink = await uploadToGoogleDrive(fileName, outputPath)

    await conn.sendMessage(
      m.chat,
      {
        text:
          `✅ *BACKUP BERHASIL DIUNGGAH KE GOOGLE DRIVE*\n\n` +
          `📦 File: ${fileName}\n` +
          `💾 Ukuran: ${sizeMB} MB\n` +
          (driveLink ? `🔗 ${driveLink}\n\n` : '\n') +
          `🔒 node_modules, session/auth, SQLite, .git, log, dan file .env tidak disertakan.`
      },
      { quoted: m.raw }
    )

  } catch (err) {
    console.error('[BACKUPSC ERROR]', err)

    await conn.sendMessage(
      m.chat,
      {
        text:
          `❌ *BACKUP GAGAL*\n\n` +
          `${err?.message || String(err)}`
      },
      { quoted: m.raw }
    )
  } finally {
    if (outputPath) {
      await fs.promises.rm(outputPath, { force: true }).catch(() => {})
    }
    backupInProgress = false
  }
}

handler.command = /^backupsc|backup$/i
handler.help = ['backupsc']
handler.tags = ['owner']
handler.description = 'Backup source code ZIP ke Google Drive tanpa dependency dan database'
handler.ownerOnly = true

export default handler
