// Jaga disk & RAM panel: hapus file sampah media + manggil garbage collector.
// Jalan otomatis tiap jam (ga perlu setting apa pun) + bisa dipanggil manual.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SAMPAH = /^(Omni Zenith[-.]|lv_video_|lv_thumb_|tmp-|ffmpeg-|puppeteer_)/i
const UMUR_DEFAULT = 60 // menit
const DIR_LOKAL = ['tmp', 'tmp/typogaleri']
const BATAS_RAM = 0.78
const JEDA_JAM = 3600000

let connRef = null
let ownerJid = null

const bytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`)

function umurMenit(ms) {
  return (Date.now() - ms) / 60000
}

function hapusDir(dir, umur, kering) {
  const hasil = { jumlah: 0, byte: 0 }
  let entries = []

  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return hasil
  }

  for (const e of entries) {
    const penuh = path.join(dir, e.name)

    try {
      if (e.isDirectory()) {
        // subfolder dilonggorin, file di dalemnya yang dibersihin
        if (['fonts', 'cache', 'session', 'sessions'].includes(e.name)) continue
        const anak = hapusDir(penuh, umur, kering)
        hasil.jumlah += anak.jumlah
        hasil.byte += anak.byte
        continue
      }
      if (!SAMPAH.test(e.name)) continue

      const stat = fs.statSync(penuh)
      if (umurMenit(stat.mtimeMs) < umur) continue

      hasil.jumlah += 1
      hasil.byte += stat.size
      if (!kering) fs.unlinkSync(penuh)
    } catch {}
  }

  return hasil
}

function cekRam() {
  const m = process.memoryUsage()
  const batas = m.heapTotal || 1
  const dipakai = m.heapUsed / batas
  const dikosongin = typeof global.gc === 'function' && dipakai >= BATAS_RAM

  if (dikosongin) {
    try {
      global.gc()
    } catch {}
  }

  return {
    dipakai,
    heap: bytes(m.heapUsed),
    rss: bytes(m.rss),
    gc: dikosongin,
    flag: typeof global.gc === 'function' ? 'ON (--expose-gc)' : 'OFF (butuh flag --expose-gc)',
  }
}

function bersihinSemua(umur, kering) {
  const total = { jumlah: 0, byte: 0 }
  const tempat = [os.tmpdir(), ...DIR_LOKAL.map((d) => path.resolve(d))]

  for (const dir of tempat) {
    const r = hapusDir(dir, umur, kering)
    total.jumlah += r.jumlah
    total.byte += r.byte
  }

  return total
}

async function jalanTiapJam() {
  try {
    const sampah = bersihinSemua(UMUR_DEFAULT, false)
    const ram = cekRam()

    if (sampah.jumlah || ram.gc) {
      console.log(`[BERSIH] ${sampah.jumlah} file sampah dihapus (${bytes(sampah.byte)}) · RAM ${(ram.dipakai * 100).toFixed(0)}%${ram.gc ? ' · gc() dipanggil' : ''}`)
    }

    if (ram.dipakai >= 0.92 && connRef && ownerJid) {
      try {
        await connRef.sendMessage(ownerJid, {
          text: `🧠 *RAM bot udah ${Math.round(ram.dipakai * 100)}%*\nheap ${ram.heap} · RSS ${ram.rss}\nKalau naik terus, restart bot dari panel ya.\n${ram.flag.includes('OFF') ? 'Saran: tambahin --expose-gc biar bot bisa ngosongin RAM sendiri.' : ''}`,
        })
      } catch {}
    }
  } catch {}
}

const timer = setInterval(() => void jalanTiapJam(), JEDA_JAM)
if (typeof timer?.unref === 'function') timer.unref()

const handler = async (m, { args, usedPrefix, command }) => {
  ownerJid = m.sender

  const sub = (args[0] || '').toLowerCase()
  const umur = [args[0], args[1]].map(Number).find((n) => n > 0 && n < 100000) || UMUR_DEFAULT

  if (sub === 'ram' || sub === 'memori') {
    const ram = cekRam()
    return m.reply(
      `🧠 *Kondisi RAM*\nheap dipakai: ${(ram.dipakai * 100).toFixed(1)}% (${ram.heap})\nRSS proses: ${ram.rss}\ngc() barusan: ${ram.gc ? 'dipanggil' : 'ga dipanggil'}\nstatus flag: ${ram.flag}`
    )
  }

  const kering = sub === 'cek' || sub === 'dry'
  const hasil = bersihinSemua(umur, kering)

  const ram = cekRam()
  const tempat = [os.tmpdir(), ...DIR_LOKAL].join('\n• ')

  return m.reply(
    [
      kering ? `🔍 *Pratinjau bersih-bersih* (> ${umur} menit)` : `🧹 *Bersih-bersih jalan* (> ${umur} menit)`,
      `${kering ? 'ketemu' : 'dihapus'}: ${hasil.jumlah} file · ${bytes(hasil.byte)}`,
      `RAM: ${(ram.dipakai * 100).toFixed(0)}% heap · ${ram.rss} RSS · gc ${ram.gc ? 'panggil' : 'nggak'} (${ram.flag})`,
      '',
      `📂 yang dicek:\n• ${tempat}`,
      '',
      kering ? `Mau beneran hapus: *${usedPrefix}${command} jalan*` : `Pratinjau dulu: *${usedPrefix}${command} cek*`,
      `Auto: tiap jam, file > ${UMUR_DEFAULT} menit.`,
    ].join('\n')
  )
}

handler.before = async (m, { conn }) => {
  connRef = conn
}

handler.command = /^(bersihin|sapu|gc|freedisk)$/i
handler.help = ['bersihin', 'bersihin cek', 'bersihin jalan 120', 'bersihin ram']
handler.menuHelp = handler.help
handler.tags = ['owner']
handler.category = 'owner'
handler.ownerOnly = true
handler.description = 'Hapus file sampah media di panel + jagain RAM biar disk ga penuh'

export default handler