// Tes jaringan konsepnya "latensi ke server": handshake TCP diukur berkali-kali
// per target (min/avg/max/jitter/loss), bukan speedtest-cli + Python.
// TCP dipilih karena ICMP ping dan binary eksternal biasanya diblok panel hosting.
import os from 'os'
import {
  tcpUji,
  httpUji,
  unduhUji,
  unggahUji,
  hostDari,
  bar,
  nilaiLatensi,
  mutuLatensi,
} from '../../lib/jaringan.js'

const SAMPEL = 5
const MELEBAR = 18

const rata = {
  whatsapp: { nama: 'WhatsApp node', host: 'e1.whatsapp.net', port: 443 },
  cloudflare: { nama: 'Cloudflare DNS', host: '1.1.1.1', port: 443 },
  google: { nama: 'Google DNS', host: 'dns.google', port: 443 },
  github: { nama: 'GitHub', host: 'github.com', port: 443 },
}

function targetBawaan() {
  const daftar = [rata.whatsapp, rata.cloudflare, rata.google, rata.github]

  const push = (nama, url, portDefault = 443) => {
    const h = hostDari(url, portDefault)
    if (!h) return
    if (h.host === 'localhost' || h.host === '127.0.0.1') return
    if (daftar.some((d) => d.host === h.host && d.port === h.port)) return
    daftar.push({ nama, host: h.host, port: h.port })
  }

  push('Database', process.env.DATABASE_URL, 5432)
  push('Chess API', process.env.CHESS_API_URL, 8787)
  push('Music portal', process.env.MUSIC_PUBLIC_URL, 443)
  push('AI Google', process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com', 443)
  push('AI OpenRouter', 'https://openrouter.ai', 443)

  return daftar.slice(0, 8)
}

const rapi = (teks, len) => (teks.length > len ? `${teks.slice(0, len - 1)}…` : teks.padEnd(len))
const angka = (v, len) => String(v ?? '–').padStart(len)

function tabel(hasils) {
  const kepala = `${'SERVER'.padEnd(MELEBAR)}   AVG  MIN  MAX  JIT  LOSS`
  const garis = '─'.repeat(MELEBAR + 26)
  const baris = hasils.map((h) => {
    if (!h.ok) return `${rapi(h.label, MELEBAR)}   ${angka('–', 4)}  ${angka('–', 3)}  ${angka('–', 3)}  ${angka('–', 3)}  ${angka(`${h.sampel}/${h.sampel}`, 4)}`
    return `${rapi(h.label, MELEBAR)}   ${angka(h.avg, 4)}  ${angka(h.min, 3)}  ${angka(h.max, 3)}  ${angka(h.jitter, 3)}  ${angka(`${h.loss}/${h.sampel}`, 4)}`
  })
  return [kepala, garis, ...baris].join('\n')
}

function skor(hasils) {
  return hasils.map((h) => {
    if (!h.ok) return `${h.emoji} ${rapi(h.label, MELEBAR)} ${'–'.padStart(5)} ms  ${bar(0)}  TIDAK BISA DIHUBUNGI (${h.galat})`
    const skala = h.avg <= 300 ? 1 - h.avg / 300 : 0
    return `${h.emoji} ${rapi(h.label, MELEBAR)} ${angka(h.avg, 5)} ms  ${bar(skala, 10)}  ${mutuLatensi(h.avg)}`
  }).join('\n')
}

const jam = (d, zona) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: zona, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d)

const tanggal = (d, zona) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: zona, day: '2-digit', month: 'short', year: 'numeric' }).format(d)

const handler = async (m, { conn, usedPrefix, args, settings }) => {
  const mentah = (args || []).join(' ').trim()
  let daftar

  if (mentah) {
    const custom = hostDari(mentah.includes('://') ? mentah : `tcp://${mentah}`, 443)
    if (!custom) {
      return conn.sendMessage(m.chat, { text: `❌ Target tidak valid: *${mentah}*\n\nContoh: *${usedPrefix}speedtest github.com* atau *${usedPrefix}speedtest 1.1.1.1:443*` }, { quoted: m.raw })
    }
    daftar = [{ nama: 'TARGET', ...custom }, { ...rata.cloudflare }]
  } else {
    daftar = targetBawaan()
  }

  await m.react('📡')
  const jalur = mentah ? `target khusus *${daftar[0].host}:${daftar[0].port}*` : `${daftar.length} server pembanding`
  await conn.sendMessage(
    m.chat,
    { text: `📡 *MENGUJI JARINGAN*\n\nRouter/panel mengukur latensi handshake TCP ke ${jalur}, ${SAMPEL} sampel per target.\nTunggu sebentar...` },
    { quoted: m.raw }
  )

  // Semua di paralel: latensi + TTFB + throughput barengan, jadi total durasi
  // tetap beberapa detik walaupun targetnya banyak.
  const janjiLatensi = Promise.all(
    daftar.map(async (t) => {
      const hasil = await tcpUji({ host: t.host, port: t.port, sampel: SAMPEL, timeoutMs: 3000 })
      return { ...t, ...hasil, label: `${t.nama}` }
    })
  )
  const janjiTtfb = Promise.all([
    httpUji('https://www.google.com/generate_204', 6000),
    httpUji('https://speed.cloudflare.com/__down?bytes=0', 6000),
  ])
  const janjiUnduh = unduhUji('https://speed.cloudflare.com/__down?bytes=5000000', 12000)
  const janjiUnggah = unggahUji(1_500_000, 'https://speed.cloudflare.com/__up', 12000)

  const [mentahHasil, ttfb, unduh, unggah] = await Promise.all([janjiLatensi, janjiTtfb, janjiUnduh, janjiUnggah])

  const hasils = mentahHasil.map((h) => ({ ...h, emoji: h.ok ? nilaiLatensi(h.avg) : '🔴' }))
  const hidup = hasils.filter((h) => h.ok)
  const terbaik = hidup.slice().sort((a, b) => a.avg - b.avg)[0]
  const terburuk = hidup.slice().sort((a, b) => b.avg - a.avg)[0]
  const lossTotal = hasils.reduce((s, h) => s + (h.loss || 0), 0)
  const rerata = hidup.length ? Math.round(hidup.reduce((s, h) => s + h.avg, 0) / hidup.length) : null

  const zona = settings?.timezone || 'Asia/Jakarta'
  const sekarang = new Date()

  const bagian = []
  bagian.push(`╭─〔 📡 NETWORK LATENCY TEST 〕`)
  bagian.push('│')
  bagian.push(`│ ⌚ ${tanggal(sekarang, zona)} • ${jam(sekarang, zona)} (${zona})`)
  bagian.push(`│ 🖥 ${os.hostname()} • ${os.platform()}/${os.arch()} • node ${process.version}`)
  bagian.push(`│ 🎯 ${SAMPEL}x handshake TCP per target`)
  bagian.push('│')
  bagian.push('├─〔 TABLE · ms 〕')
  bagian.push('│')
  bagian.push('```')
  bagian.push(tabel(hasils))
  bagian.push('```')
  bagian.push('│')
  bagian.push('├─〔 MUTU LINK 〕')
  bagian.push('│')
  bagian.push('```')
  bagian.push(skor(hasils))
  bagian.push('```')
  bagian.push('│')

  if (terbaik) {
    bagian.push(`│ Rerata latensi : *${rerata} ms* • mutu *${mutuLatensi(rerata)}*`)
    bagian.push(`│ Terbaik        : ${nilaiLatensi(terbaik.avg)} ${terbaik.nama} (${terbaik.avg} ms)`)
    if (terburuk && terburuk !== terbaik) bagian.push(`│ Tertinggi      : ${nilaiLatensi(terburuk.avg)} ${terburuk.nama} (${terburuk.avg} ms)`)
    bagian.push(`│ Paket gagal    : ${lossTotal}/${SAMPEL * hasils.length}${lossTotal ? ' ⚠️' : ' ✅'}`)
  } else {
    bagian.push('│ ⚠️ Semua target gagal dijangkau — router/panel kemungkinan tidak punya akses keluar.')
  }

  bagian.push('│')
  bagian.push('├─〔 HTTP & THROUGHPUT 〕')
  bagian.push('│')
  const ttfbTeks = (h) => (h.status ? `${h.ms} ms (HTTP ${h.status})` : `gagal (${h.galat})`)
  bagian.push(`│ ⏳ TTFB google    : ${ttfbTeks(ttfb[0])}`)
  bagian.push(`│ ⏳ TTFB cloudflare: ${ttfbTeks(ttfb[1])}`)
  bagian.push(`│ ⬇️ Download    : ${unduh.mbps != null ? `${unduh.mbps} Mbps` : `gagal (${unduh.galat})`}${unduh.detik ? ` • ${unduh.byte / 1e6} MB / ${unduh.detik}s` : ''}`)
  bagian.push(`│ ⬆️ Upload      : ${unggah.mbps != null ? `${unggah.mbps} Mbps` : `gagal (${unggah.galat})`}${unggah.detik ? ` • ${unggah.byte / 1e6} MB / ${unggah.detik}s` : ''}`)
  bagian.push('│')
  bagian.push(`╰─〔 ${settings?.botName || 'bot'} • jaringan ${terbaik ? nilaiLatensi(rerata) : '⚫'} 〕`)

  await m.react('✅')
  await conn.sendMessage(m.chat, { text: bagian.join('\n') }, { quoted: m.raw })
}

handler.command = /^(speedtest|nettest|tesjaringan|latensi|jaringantes|pingnet)$/i
handler.help = ['speedtest', 'speedtest <host:port>']
handler.tags = ['info']
handler.category = 'info'
handler.description = 'Tes latensi TCP ke beberapa server + throughput'

export default handler