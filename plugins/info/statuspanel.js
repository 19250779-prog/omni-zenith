/* eslint-disable */
/**
 * ╔══════════════
 * ║  ------ Omni Zenith --------
 * ║ WA Bot • panel status server (gaya VynzzHost)
 * ╚══════════════
 *
 * Di hosting panel angka "resmi" coming dari cgroup, bukan os.totalmem() yang
 * isi RAM mesin induk. Jadi prioritasnya: cgroup v2 -> cgroup v1 -> os.*.
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { getDb } from '../../core/sqlite.js'
import { pluginStore, getAllCategories } from '../../core/pemuat-plugin.js'
import { getBotMode } from '../../core/mode-bot.js'
import { getDisabledFeatures, getDisabledCategories } from '../../core/feature-toggle.js'
import { tcpUji, hostDari, bar, nilaiLatensi } from '../../lib/jaringan.js'
import { bytes, formatUptime, memori, pakaiDisk, pakaiCpu, identitas } from '../../lib/sistem.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_FILE = path.resolve(__dirname, '../../data/database/Omni Zenith.sqlite')
const W = 780
const H = 560
const K = 2

const FONTEK = (() => {
  const ada = (GlobalFonts.families || []).map((f) => f.family || f.name || '')
  const pilih = (kandidat) => kandidat.find((k) => ada.includes(k)) || 'Arial'
  return pilih(['Segoe UI', 'Noto Sans', 'DejaVu Sans', 'Liberation Sans', 'Roboto', 'Arial'])
})()

function statistikDb() {
  const out = { users: 0, commands: 0, top: [], schedules: 0, notes: 0, owners: 0, ukuran: 0, error: null }
  try {
    const db = getDb()
    out.users = db.prepare('SELECT COUNT(*) AS c FROM users').get()?.c || 0
    out.commands = db.prepare('SELECT COUNT(*) AS c FROM command_usage').get()?.c || 0
    out.top = db
      .prepare('SELECT command, COUNT(*) AS c FROM command_usage GROUP BY command ORDER BY c DESC LIMIT 3')
      .all()
    out.schedules = db.prepare("SELECT COUNT(*) AS c FROM schedules WHERE status = 'pending'").get()?.c || 0
    out.notes = db.prepare('SELECT COUNT(*) AS c FROM notes').get()?.c || 0
    out.owners = db.prepare('SELECT COUNT(*) AS c FROM owners').get()?.c || 0
  } catch (e) {
    out.error = e.message
  }
  try {
    out.ukuran = fs.statSync(DB_FILE).size
  } catch {}
  return out
}

function jumlahPlugin() {
  let total = 0
  try {
    total = pluginStore?.size ?? Object.keys(pluginStore || {}).length
  } catch {}
  let kategori = 0
  try {
    kategori = getAllCategories?.().length || 0
  } catch {}
  return { total, kategori }
}

async function layananUji() {
  const target = [
    { nama: 'WhatsApp', host: 'e1.whatsapp.net', port: 443 },
  ]
  const db = hostDari(process.env.DATABASE_URL, 5432)
  if (db) target.push({ nama: 'Database', ...db })
  const ai = hostDari(process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com', 443)
  if (ai) target.push({ nama: 'AI API', ...ai })
  const musik = hostDari(process.env.MUSIC_PUBLIC_URL, 443)
  if (musik) target.push({ nama: 'Music portal', ...musik })
  const catur = hostDari(process.env.CHESS_API_URL, 8787)
  if (catur) target.push({ nama: 'Chess API', ...catur })
  target.push({ nama: 'Cloudflare', host: '1.1.1.1', port: 443 })

  return Promise.all(
    target.map(async (t) => {
      const r = await tcpUji({ host: t.host, port: t.port, sampel: 3, timeoutMs: 2500, jedaMs: 40 })
      return { ...t, avg: r.ok ? r.avg : null, galat: r.ok ? null : r.galat }
    })
  )
}

async function ambilStatus() {
  const cpu = await pakaiCpu()
  const ram = memori()
  const disk = pakaiDisk()
  const mem = process.memoryUsage()

  return {
    waktu: new Date(),
    ...identitas(),
    cpu,
    batCpu: ram.limitCpu,
    ramTotal: ram.total,
    ramPakai: ram.pakai,
    ramPersen: ram.persen,
    sumberRam: ram.sumber,
    throttled: ram.throttled,
    rss: mem.rss,
    heap: mem.heapUsed,
    heapTotal: mem.heapTotal,
    disk,
    db: statistikDb(),
    plugin: jumlahPlugin(),
  }
}

/* ─────────────── gambar card panel ─────────────── */
const rr = (c, x, y, w, h, r, isi, garis) => {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  if (isi) {
    c.fillStyle = isi
    c.fill()
  }
  if (garis) {
    c.strokeStyle = garis
    c.lineWidth = 1
    c.stroke()
  }
}

const tx = (c, v, x, y, s, warna = '#eef1f5', tebal = false, align = 'left') => {
  c.font = `${tebal ? 'bold ' : ''}${s}px ${FONTEK}`
  c.fillStyle = warna
  c.textAlign = align
  c.textBaseline = 'middle'
  c.fillText(String(v ?? ''), x, y)
}

const neo = (c, x, y, w, h, r = 18) => {
  c.save()
  c.shadowColor = 'rgba(0,0,0,.55)'
  c.shadowBlur = 16
  c.shadowOffsetX = 5
  c.shadowOffsetY = 6
  rr(c, x, y, w, h, r, '#171a20')
  c.restore()
  c.save()
  c.shadowColor = 'rgba(255,255,255,.05)'
  c.shadowBlur = 14
  c.shadowOffsetX = -4
  c.shadowOffsetY = -4
  rr(c, x, y, w, h, r, '#171a20')
  c.restore()
  rr(c, x, y, w, h, r, null, 'rgba(255,255,255,.06)')
}

const garis = (c, x, y, w) => {
  c.strokeStyle = 'rgba(255,255,255,.07)'
  c.lineWidth = 1
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(x + w, y)
  c.stroke()
}

const barPersen = (c, x, y, w, persen, warna) => {
  rr(c, x, y, w, 9, 5, '#0c0e12')
  const isi = Math.max(3, (Math.max(0, Math.min(100, persen)) / 100) * (w - 6))
  rr(c, x + 3, y + 3, isi, 3, 2, warna)
}

const kartu = (c, x, y, judul, nilai, sub, persen, warna) => {
  neo(c, x, y, 168, 76, 16)
  tx(c, judul, x + 16, y + 18, 8, '#79828f', true)
  tx(c, nilai, x + 16, y + 38, 17, '#f2f4f7', true)
  barPersen(c, x + 16, y + 52, 136, persen, warna)
  tx(c, sub, x + 16, y + 68, 8, '#7f8894')
}

// Kanvas tidak punya font emoji, jadi status latensi digambar sebagai titik warna
const warnaLatensi = (ms) => (ms == null ? '#e57373' : ms < 60 ? '#8fd3ad' : ms < 150 ? '#d5b878' : ms < 300 ? '#e59a6a' : '#e57373')

const baris = (c, x, y, w, judul, nilai, warnaNilai = '#e6eaf0', ukuran = 9) => {
  tx(c, judul, x, y, 9, '#79828f')
  c.font = `bold ${ukuran}px ${FONTEK}`
  let teks = String(nilai ?? '–')
  const asli = teks
  while (teks.length > 3 && c.measureText(teks).width > w) teks = teks.slice(0, -1)
  tx(c, teks === asli ? teks : `${teks.slice(0, -1)}…`, x + w, y, ukuran, warnaNilai, true, 'right')
}

function gambarCard(s, layanan, info) {
  const canvas = createCanvas(W * K, H * K)
  const c = canvas.getContext('2d')
  c.scale(K, K)

  const bg = c.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#0e1116')
  bg.addColorStop(0.5, '#181c23')
  bg.addColorStop(1, '#0e1116')
  c.fillStyle = bg
  c.fillRect(0, 0, W, H)

  const glow = c.createRadialGradient(660, 30, 8, 660, 30, 260)
  glow.addColorStop(0, 'rgba(120,220,170,.13)')
  glow.addColorStop(1, 'rgba(120,220,170,0)')
  c.fillStyle = glow
  c.fillRect(400, 0, 380, 220)

  tx(c, (info.namaBot || 'BOT').toUpperCase(), 30, 28, 9, '#8fd3ad', true)
  tx(c, 'SERVER STATUS PANEL', 30, 55, 23, '#f3f5f8', true)
  tx(c, `${info.footer} • ${s.host}`, 30, 78, 9, '#747c87', true)

  neo(c, 620, 24, 130, 36, 18)
  c.fillStyle = '#8fd3ad'
  c.beginPath()
  c.arc(640, 42, 4, 0, Math.PI * 2)
  c.fill()
  tx(c, `UP ${formatUptime(s.uptimePanel)}`, 652, 42, 9, '#dff7e8', true)

  kartu(c, 30, 96, 'CPU', s.cpu == null ? '–' : `${s.cpu}%`, `${s.cores} core • ${s.batCpu} limit`, s.cpu || 0, '#aebcff')
  kartu(c, 218, 96, 'MEMORY', `${s.ramPersen.toFixed(0)}%`, `${bytes(s.ramPakai)} / ${bytes(s.ramTotal)}`, s.ramPersen, '#8fd3ad')
  kartu(
    c,
    406,
    96,
    'DISK',
    s.disk ? `${s.disk.persen.toFixed(0)}%` : '–',
    s.disk ? `${bytes(s.disk.pakai)} / ${bytes(s.disk.total)}` : 'tidak terukur',
    s.disk ? s.disk.persen : 0,
    '#d5b878'
  )
  kartu(c, 594, 96, 'BOT MEMORY', bytes(s.rss), `heap ${bytes(s.heap)}`, s.heapTotal ? (s.heap / s.heapTotal) * 100 : 0, '#9ed9e8')

  // kolom kiri: identitas server
  neo(c, 30, 190, 350, 214, 20)
  tx(c, 'NODE', 50, 214, 8, '#aebcff', true)
  tx(c, 'Server Identity', 50, 232, 13, '#f0f2f5', true)
  garis(c, 50, 246, 310)
  const kiri = [
    ['Hostname', s.host],
    ['System', `${s.os} (${s.arch})`],
    ['Kernel', s.tipe],
    ['Node.js', s.node],
    ['PID', s.pid],
    ['IPv4', s.ip.length ? s.ip.join(', ') : 'internal only'],
    ['Processor', s.cpuModel],
    ['Timezone', info.zone],
  ]
  kiri.forEach(([k, v], i) => baris(c, 50, 264 + i * 17, 310, k, v))

  // kolom kanan: resource + load
  neo(c, 400, 190, 350, 214, 20)
  tx(c, 'RESOURCE', 420, 214, 8, '#9ed9e8', true)
  tx(c, 'Usage & Limits', 420, 232, 13, '#f0f2f5', true)
  garis(c, 420, 246, 310)
  const kanan = [
    ['CPU load', s.cpu == null ? 'n/a' : `${s.cpu}%`, s.cpu || 0, '#aebcff'],
    ['Memory', `${s.ramPersen.toFixed(1)}%`, s.ramPersen, '#8fd3ad'],
    ['Disk', s.disk ? `${s.disk.persen.toFixed(1)}%` : 'n/a', s.disk ? s.disk.persen : 0, '#d5b878'],
    ['Heap', `${bytes(s.heap)} / ${bytes(s.heapTotal)}`, s.heapTotal ? (s.heap / s.heapTotal) * 100 : 0, '#9ed9e8'],
  ]
  kanan.forEach(([k, v, p, warna], i) => {
    const y = 266 + i * 30
    tx(c, k, 420, y, 9, '#79828f')
    tx(c, v, 730, y, 10, '#e6eaf0', true, 'right')
    barPersen(c, 420, y + 9, 310, p, warna)
  })
  tx(c, `Load avg`, 420, 392, 9, '#79828f')
  tx(c, s.load.join(' / '), 730, 392, 10, '#e6eaf0', true, 'right')

  // bawah: bot + layanan
  neo(c, 30, 416, 720, 112, 20)
  tx(c, 'BOT & SERVICE', 50, 438, 8, '#d5b878', true)
  tx(c, `${info.namaBot} v${info.versi} • ${info.mode} • prefix ${info.prefix}`, 50, 456, 12, '#f0f2f5', true)

  const bot = [
    ['Plugin', `${s.plugin.total}`],
    ['Kategori', `${s.plugin.kategori}`],
    ['User', `${s.db.users}`],
    ['Perintah', `${s.db.commands}`],
    ['DB', bytes(s.db.ukuran)],
    ['Off', `${info.disabled} fitur / ${info.offKategori} menu`],
    ['Jadwal', `${s.db.schedules} pending`],
    ['Bot uptime', formatUptime(s.uptimeBot)],
  ]
  bot.forEach(([k, v], i) => {
    const x = 50 + Math.floor(i / 4) * 190
    const y = 478 + (i % 4) * 14
    tx(c, k, x, y, 8, '#79828f')
    tx(c, v, x + 92, y, 8, '#dfe4ea', true)
  })

  tx(c, 'LATENCY', 470, 438, 8, '#8fd3ad', true)
  layanan.slice(0, 5).forEach((l, i) => {
    const y = 460 + i * 15
    c.fillStyle = warnaLatensi(l.avg)
    c.beginPath()
    c.arc(474, y, 3.5, 0, Math.PI * 2)
    c.fill()
    tx(c, l.nama, 486, y, 9, '#79828f')
    tx(c, l.avg == null ? `down (${l.galat || 'timeout'})` : `${l.avg} ms`, 730, y, 9, '#e6eaf0', true, 'right')
  })

  tx(c, `${info.footer} • ${info.tahun}`, 30, 540, 8, '#666d78')
  tx(c, `Generated ${jam(s.waktu, info.zone)}`, W - 30, 540, 8, '#666d78', false, 'right')

  return canvas.toBuffer('image/png')
}

const jam = (d, zona) => {
  try {
    return new Intl.DateTimeFormat('id-ID', { timeZone: zona, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d)
  } catch {
    return d.toLocaleTimeString()
  }
}

/* ─────────────── versi teks (caption & fallback) ─────────────── */
function teksPanel(s, layanan, info) {
  const out = []
  out.push('╭─〔 🖥 SERVER STATUS PANEL 〕')
  out.push('│')
  out.push(`│ ${info.namaBot} v${info.versi} • ${info.mode} • prefix \`${info.prefix}\``)
  out.push(`│ ⏱ Uptime panel : ${formatUptime(s.uptimePanel)}`)
  out.push(`│ ⏱ Uptime bot   : ${formatUptime(s.uptimeBot)} (pid ${s.pid})`)
  out.push('│')
  out.push('├─〔 📦 NODE 〕')
  out.push(`│ Hostname : ${s.host}`)
  out.push(`│ System   : ${s.os} (${s.arch}) • ${s.tipe}`)
  out.push(`│ Runtime  : Node ${s.node}`)
  out.push(`│ CPU      : ${s.cpuModel}`)
  out.push(`│ IPv4     : ${s.ip.length ? s.ip.join(', ') : 'internal only'}`)
  out.push('│')
  out.push('├─〔 📊 RESOURCE 〕')
  out.push(`│ CPU    : ${s.cpu == null ? '–' : `${s.cpu}%`} ${bar((s.cpu || 0) / 100, 12)} ${s.cores} core / limit ${s.batCpu}`)
  out.push(`│ RAM    : ${bytes(s.ramPakai)} / ${bytes(s.ramTotal)} (${s.ramPersen.toFixed(1)}%) ${bar(s.ramPersen / 100, 10)}`)
  out.push(`│ Sumber : ${s.sumberRam}${s.throttled ? ` • throttled ${s.throttled}x` : ''}`)
  out.push(`│ Disk   : ${s.disk ? `${bytes(s.disk.pakai)} / ${bytes(s.disk.total)} (${s.disk.persen.toFixed(1)}%) ${bar(s.disk.persen / 100, 10)}` : '–'}`)
  out.push(`│ Bot    : RSS ${bytes(s.rss)} • heap ${bytes(s.heap)} / ${bytes(s.heapTotal)}`)
  out.push(`│ Load   : ${s.load.join(' / ')}`)
  out.push('│')
  out.push('├─〔 🤖 BOT 〕')
  out.push(`│ Plugin     : ${s.plugin.total} aktif • ${s.plugin.kategori} kategori`)
  out.push(`│ Fitur off  : ${info.disabled} fitur • ${info.offKategori} menu`)
  out.push(`│ Database   : ${s.db.users} user • ${bytes(s.db.ukuran)}`)
  out.push(`│ Perintah   : ${s.db.commands}x dijalankan${s.db.error ? ` (${s.db.error})` : ''}`)
  if (s.db.top?.length) out.push(`│ Top cmd    : ${s.db.top.map((t) => `${t.command}(${t.c})`).join(', ')}`)
  out.push(`│ Tambahan   : ${s.db.schedules} jadwal pending • ${s.db.notes} catatan • ${s.db.owners} owner`)
  out.push('│')
  out.push('├─〔 🌐 LAYANAN 〕')
  out.push('│')
  out.push('```')
  for (const l of layanan) {
    const nilai = l.avg == null ? 'DOWN' : `${String(l.avg).padStart(4)} ms`
    out.push(`${nilaiLatensi(l.avg)} ${l.nama.padEnd(14)} ${nilai}  ${l.avg == null ? l.galat || 'timeout' : bar(1 - Math.min(l.avg, 300) / 300, 10)}`)
  }
  out.push('```')
  out.push('│')
  out.push(`╰─〔 ${info.footer} • ${info.tahun} 〕`)
  return out.join('\n')
}

const handler = async (m, { conn, settings, usedPrefix }) => {
  try {
    const s = await ambilStatus()
    const layanan = await layananUji()

    const info = {
      namaBot: settings?.botName || 'Omni Zenith',
      versi: settings?.botVersion || '2.0.0',
      mode: getBotMode() || settings?.botMode || 'Public',
      prefix: usedPrefix || settings?.defaultPrefix || '.',
      footer: settings?.footerText || 'bot',
      tahun: settings?.footerYear || '',
      zone: settings?.timezone || 'Asia/Jakarta',
      disabled: getDisabledFeatures?.().length || 0,
      offKategori: getDisabledCategories?.().length || 0,
    }

    const panel = teksPanel(s, layanan, info)

    try {
      const gambar = gambarCard(s, layanan, info)
      await conn.sendMessage(m.chat, { image: gambar, caption: panel }, { quoted: m.raw })
    } catch (e) {
      await conn.sendMessage(m.chat, { text: `${panel}\n\n_(gambar gagal dirender: ${e.message})_` }, { quoted: m.raw })
    }

    await m.react('✅')
  } catch (e) {
    await m.react('❌')
    m.reply(`❌ Status panel gagal: ${e.message}`)
  }
}

handler.command = /^(status|statuspanel|panel|server|vynzz)$/i
handler.help = ['status', 'panel']
handler.tags = ['info']
handler.category = 'info'
handler.description = 'Panel status server gaya VynzzHost (CPU/RAM/disk/latensi)'

export default handler