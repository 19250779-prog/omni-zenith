// Fake WhatsApp Chat maker — render murni @napi-rs/canvas, tanpa API luar.
// Tujuannya: hasil sekilas mirip screenshot WA asli (gelap/terang, grup, bisnis).
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'

const W = 620
const K = 2 // supersample biar teks gak pecah setelah dikirim
const LH = 30
const PX = 9 // padding bubble horizontal
const PY = 7
const TAIL = 9

const FONTEK = (() => {
  const ada = (GlobalFonts.families || []).map((f) => f.family || f.name || '')
  const cari = (kandidat) => kandidat.find((k) => ada.includes(k)) || ''
  return {
    teks: cari(['Segoe UI', 'Noto Sans', 'DejaVu Sans', 'Liberation Sans', 'Roboto', 'Arial']),
    emoji: cari(['Segoe UI Emoji', 'Noto Color Emoji', 'Apple Color Emoji', 'Symbola']),
  }
})()

const FAM = FONTEK.teks || 'sans-serif'
const FEM = FONTEK.emoji || FAM
const F = (px, b, i) => `${b ? 'bold ' : ''}${i ? 'italic ' : ''}${px}px ${FAM}`
const FE = (px) => `${px}px ${FEM}`

const isEmoji = (c) => /\p{Extended_Pictographic}|\uFE0F|\u200D/u.test(c)

const TEM = {
  gelap: {
    status: '#1f2c33', header: '#1f2c33', headerTeks: '#e9edef', headerSub: '#8696a0',
    wall: '#0b141a', doodle: 'rgba(233,237,239,.05)',
    masuk: '#1f2c33', masukTeks: '#e9edef', keluar: '#005c4b', keluarTeks: '#e9edef',
    meta: 'rgba(233,237,239,.55)', link: '#53bdeb', chip: 'rgba(26,39,47,.92)', chipTeks: '#8696a0',
    bar: '#111b21', pill: '#1f2c33', pillTeks: '#8696a0', garis: 'rgba(134,150,160,.22)',
    avatar: '#3b4a54', mic: '#00a884',
    nama: ['#efa3a9', '#53bdeb', '#f0a03c', '#7ee3a0', '#4ecfd0', '#c58af9', '#8ff4fe', '#b6e35f'],
  },
  terang: {
    status: '#00776b', header: '#008069', headerTeks: '#ffffff', headerSub: 'rgba(255,255,255,.85)',
    wall: '#efeae2', doodle: 'rgba(140,130,115,.15)',
    masuk: '#ffffff', masukTeks: '#111b21', keluar: '#d9fdd3', keluarTeks: '#111b21',
    meta: 'rgba(17,27,33,.45)', link: '#008069', chip: 'rgba(255,255,255,.94)', chipTeks: '#54656f',
    bar: '#f0f2f5', pill: '#ffffff', pillTeks: '#8696a0', garis: 'rgba(17,27,33,.1)',
    avatar: '#667781', mic: '#00a884',
    nama: ['#e6586f', '#00a5f4', '#e07e26', '#00a884', '#088ea8', '#a05ce0', '#0891b2', '#7cb518'],
  },
}

/* ───────────── teks dengan font campur (teks biasa + emoji) ───────────── */
function ukurTeks(ctx, str, font) {
  let w = 0
  for (const ch of String(str)) {
    ctx.font = isEmoji(ch) ? FE(22) : font
    w += ctx.measureText(ch).width
  }
  return w
}

function gambarTeks(ctx, str, x, y, font) {
  let cursor = x
  for (const ch of String(str)) {
    ctx.font = isEmoji(ch) ? FE(22) : font
    ctx.fillText(ch, cursor, y)
    cursor += ctx.measureText(ch).width
  }
  return cursor - x
}

/* ───────────── format teks WA: *bold* _italic_ ~strike~ `mono` ───────────── */
function kaya(teks) {
  const out = []
  const s = String(teks)
  let b = false, i = false, st = false, mo = false, buf = ''
  const flush = () => { if (buf) out.push({ t: buf, b, i, st, mo }); buf = '' }
  const bisaBuka = (c, p) => {
    const nxt = s[p + 1]
    if (!nxt || /\s/.test(nxt)) return false
    const sisa = s.slice(p + 1)
    return c === '`' ? sisa.includes('`') : new RegExp(`\\S${c}(\\s|$|[^\\w])`).test(sisa) || sisa.includes(c)
  }
  for (let p = 0; p < s.length; p++) {
    const c = s[p]
    if ((c === '*' || c === '_' || c === '~' || c === '`') && (c === '*' ? b : c === '_' ? i : c === '~' ? st : mo)) {
      if (!/\s/.test(s[p - 1] || ' ')) { flush(); if (c === '*') b = false; else if (c === '_') i = false; else if (c === '~') st = false; else mo = false; continue }
    }
    if ((c === '*' || c === '_' || c === '~' || c === '`') && bisaBuka(c, p)) {
      flush()
      if (c === '*') b = true; else if (c === '_') i = true; else if (c === '~') st = true; else mo = true
      continue
    }
    buf += c
  }
  flush()
  return out
}

function keKata(runs) {
  const kata = []
  for (const r of runs) {
    for (const seg of r.t.split(/(\s+)/)) {
      if (!seg) continue
      // pisahin emoji biar font-nya bener
      let cur = '', em = null
      const bagian = []
      for (const ch of seg) {
        const e = isEmoji(ch)
        if (em === null) em = e
        if (e !== em && cur) { bagian.push({ t: cur, em }); cur = '' ; em = e }
        cur += ch
      }
      if (cur) bagian.push({ t: cur, em })
      for (const bgn of bagian) kata.push({ ...r, ...bgn, spasi: /^\s+$/.test(seg) })
    }
  }
  return kata
}

function tata(ctx, runs, maxW) {
  const baris = []
  let jalan = [], wJalan = 0
  const fontDari = (k) => (k.em ? FE(22) : F(23, k.b, k.i))
  const simpan = (isi) => baris.push({ items: isi, w: isi.reduce((t, k) => t + (k.w || 0), 0) })

  for (const k of keKata(runs)) {
    ctx.font = fontDari(k)
    k.w = ctx.measureText(k.t).width
    if (k.spasi && !jalan.length) continue
    if (wJalan + k.w > maxW && jalan.length) {
      while (jalan.length && jalan[jalan.length - 1].spasi) jalan.pop()
      simpan(jalan)
      jalan = k.spasi ? [] : [k]
      wJalan = jalan.reduce((t, x) => t + x.w, 0)
      continue
    }
    jalan.push(k)
    wJalan += k.w
  }
  while (jalan.length && jalan[jalan.length - 1].spasi) jalan.pop()
  if (jalan.length) simpan(jalan)
  if (!baris.length) baris.push({ items: [], w: 0 })
  return baris
}

/* ───────────── bentuk bubble ───────────── */
function bubble(ctx, x, y, w, h, kanan, warna, pakaiEkor) {
  const r = 10, tl = kanan ? r : pakaiEkor ? 0 : r, tr = kanan ? (pakaiEkor ? 0 : r) : r
  ctx.fillStyle = warna
  ctx.beginPath()
  ctx.moveTo(x + tl, y)
  ctx.lineTo(x + w - tr, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + tr)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + tl)
  ctx.quadraticCurveTo(x, y, x + tl, y)
  ctx.closePath()
  ctx.fill()

  if (!pakaiEkor) return
  ctx.beginPath()
  if (kanan) {
    ctx.moveTo(x + w - 1, y + 1)
    ctx.quadraticCurveTo(x + w + TAIL, y + 2, x + w + TAIL - 2, y + 15)
    ctx.quadraticCurveTo(x + w + 2, y + 11, x + w - 1, y + 12)
  } else {
    ctx.moveTo(x + 1, y + 1)
    ctx.quadraticCurveTo(x - TAIL, y + 2, x - TAIL + 2, y + 15)
    ctx.quadraticCurveTo(x + 2, y + 11, x + 1, y + 12)
  }
  ctx.closePath()
  ctx.fill()
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/* ───────────── doodle wallpaper ───────────── */
function doodle(ctx, x, y, s, j) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(((j % 3) - 1) * 0.2)
  ctx.lineWidth = s * 0.15
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const g = j % 8
  ctx.beginPath()
  if (g === 0) {
    ctx.moveTo(0, s * 0.35)
    ctx.bezierCurveTo(-s, -s * 0.35, -s * 0.45, -s * 0.9, 0, -s * 0.3)
    ctx.bezierCurveTo(s * 0.45, -s * 0.9, s, -s * 0.35, 0, s * 0.35)
  } else if (g === 1) {
    ctx.arc(0, 0, s * 0.55, 0, 7)
    ctx.moveTo(-s * 0.26, -s * 0.15); ctx.arc(-s * 0.2, -s * 0.15, s * 0.05, 0, 7)
    ctx.moveTo(s * 0.26, -s * 0.15); ctx.arc(s * 0.2, -s * 0.15, s * 0.05, 0, 7)
    ctx.moveTo(-s * 0.22, s * 0.16); ctx.arc(0, s * 0.06, s * 0.32, 0.5, 2.6)
  } else if (g === 2) {
    for (let k = 0; k < 5; k++) {
      const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5
      const b = a + Math.PI / 5
      ctx.lineTo(Math.cos(a) * s * 0.6, Math.sin(a) * s * 0.6)
      ctx.lineTo(Math.cos(b) * s * 0.26, Math.sin(b) * s * 0.26)
    }
    ctx.closePath()
  } else if (g === 3) {
    ctx.moveTo(-s * 0.15, s * 0.35); ctx.lineTo(-s * 0.15, -s * 0.4); ctx.lineTo(s * 0.35, -s * 0.55)
    ctx.moveTo(-s * 0.36, s * 0.35); ctx.arc(-s * 0.2, s * 0.35, s * 0.16, Math.PI, 0, true)
  } else if (g === 4) {
    ctx.arc(-s * 0.22, 0, s * 0.2, 0, 7); ctx.moveTo(s * 0.36, 0)
    ctx.arc(s * 0.08, -s * 0.12, s * 0.26, 0, 7); ctx.moveTo(s * 0.52, s * 0.05)
    ctx.arc(s * 0.34, s * 0.05, s * 0.16, 0, 7)
  } else if (g === 5) {
    ctx.rect(-s * 0.3, -s * 0.5, s * 0.6, s)
    ctx.moveTo(-s * 0.12, s * 0.32); ctx.lineTo(s * 0.12, s * 0.32)
  } else if (g === 6) {
    ctx.rect(-s * 0.45, -s * 0.25, s * 0.9, s * 0.55)
    ctx.moveTo(-s * 0.15, -s * 0.25); ctx.lineTo(-s * 0.05, -s * 0.42); ctx.lineTo(s * 0.15, -s * 0.42); ctx.lineTo(s * 0.25, -s * 0.25)
    ctx.moveTo(s * 0.17, 0); ctx.arc(0, s * 0.02, s * 0.17, 0, 7)
  } else {
    ctx.moveTo(-s * 0.4, s * 0.1); ctx.lineTo(-s * 0.4, -s * 0.35); ctx.lineTo(-s * 0.15, -s * 0.35)
    ctx.lineTo(-s * 0.05, -s * 0.55); ctx.lineTo(s * 0.12, -s * 0.55); ctx.lineTo(s * 0.05, -s * 0.2)
    ctx.lineTo(s * 0.42, -s * 0.2); ctx.lineTo(s * 0.32, s * 0.35); ctx.lineTo(-s * 0.15, s * 0.35)
    ctx.closePath()
  }
  ctx.stroke()
  ctx.restore()
}

function wallpaper(ctx, y0, y1, t) {
  ctx.fillStyle = t.wall
  ctx.fillRect(0, y0, W, y1 - y0)
  ctx.strokeStyle = t.doodle
  let j = 0
  for (let yy = y0 + 24; yy < y1 - 8; yy += 60) {
    for (let xx = 20; xx < W; xx += 72) doodle(ctx, xx + (j % 2 ? 16 : 0), yy, 15, j++)
  }
}

/* ───────────── ikon ───────────── */
function centang(ctx, x, y, ganda, warna) {
  ctx.save()
  ctx.strokeStyle = warna
  ctx.lineWidth = 2.1
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const gores = (dx) => {
    ctx.beginPath()
    ctx.moveTo(x + dx, y)
    ctx.lineTo(x + dx + 4.2, y + 4.2)
    ctx.lineTo(x + dx + 11.5, y - 4.4)
    ctx.stroke()
  }
  if (ganda) gores(0)
  gores(ganda ? 6.5 : 0)
  ctx.restore()
}

function panah(ctx, x, y, warna) {
  ctx.save()
  ctx.strokeStyle = warna
  ctx.lineWidth = 2.6
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(x + 10, y - 9); ctx.lineTo(x, y); ctx.lineTo(x + 10, y + 9)
  ctx.moveTo(x, y); ctx.lineTo(x + 19, y)
  ctx.stroke()
  ctx.restore()
}

function ikonHeader(ctx, cx, cy, r, warna, jenis) {
  ctx.save()
  ctx.strokeStyle = warna
  ctx.fillStyle = warna
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  if (jenis === 'titik') {
    for (const d of [-6, 0, 6]) { ctx.beginPath(); ctx.arc(cx, cy + d, 1.7, 0, 7); ctx.fill() }
    ctx.restore()
    return
  }
  ctx.beginPath()
  if (jenis === 'video') {
    // kamera video: badan + lensa trapesium
    const w = r * 1.5, h = r * 1.05
    ctx.moveTo(cx - w / 2, cy - h / 2)
    ctx.lineTo(cx + w / 2 - r * 0.45, cy - h / 2)
    ctx.lineTo(cx + w / 2 - r * 0.45, cy + h / 2)
    ctx.lineTo(cx - w / 2, cy + h / 2)
    ctx.closePath()
    ctx.moveTo(cx + w / 2 - r * 0.35, cy - h * 0.18)
    ctx.lineTo(cx + w / 2 + r * 0.25, cy - h * 0.5)
    ctx.lineTo(cx + w / 2 + r * 0.25, cy + h * 0.5)
    ctx.lineTo(cx + w / 2 - r * 0.35, cy + h * 0.18)
    ctx.closePath()
    ctx.stroke()
  } else {
    // gagang telepon: arc tebal + gelombang panggilan
    ctx.lineCap = 'round'
    ctx.lineWidth = r * 0.42
    ctx.beginPath()
    ctx.arc(cx - r * 0.25, cy - r * 0.25, r * 0.78, Math.PI * 0.55, Math.PI * 1.18)
    ctx.stroke()
    ctx.lineWidth = 1.7
    for (const g of [1.05, 1.4]) {
      ctx.beginPath()
      ctx.arc(cx - r * 0.25, cy - r * 0.25, r * g, Math.PI * 1.42, Math.PI * 1.78)
      ctx.stroke()
    }
  }
  ctx.restore()
}

function kunci(ctx, x, y, warna) {
  ctx.save()
  ctx.strokeStyle = warna
  ctx.fillStyle = warna
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x + 2.5, y + 5); ctx.lineTo(x + 2.5, y + 3.2)
  ctx.arc(x + 5.5, y + 3.2, 2.6, Math.PI, 0)
  ctx.lineTo(x + 8.5, y + 5)
  ctx.stroke()
  ctx.beginPath(); ctx.rect(x + 1, y + 5, 9, 6.5); ctx.fill()
  ctx.restore()
}

function statusBar(ctx, jam, t) {
  ctx.fillStyle = t.status
  ctx.fillRect(0, 0, W, 26)
  ctx.fillStyle = t.headerTeks
  ctx.font = F(13, true)
  ctx.fillText(jam, 14, 17)

  const kanan = W - 14
  ctx.fillStyle = t.headerTeks
  ctx.strokeStyle = t.headerTeks
  // sinyal
  for (let k = 0; k < 4; k++) ctx.fillRect(kanan - 62 + k * 4.5, 18 - (k + 1) * 2.6, 3, (k + 1) * 2.6 + 2)
  // wifi
  ctx.lineWidth = 1.8
  ctx.lineCap = 'round'
  for (const r of [3.5, 7, 10.5]) {
    ctx.beginPath()
    ctx.arc(kanan - 38, 18, r, Math.PI * 1.22, Math.PI * 1.78)
    ctx.stroke()
  }
  ctx.beginPath(); ctx.arc(kanan - 38, 17.5, 1.4, 0, 7); ctx.fill()
  // baterai
  ctx.lineWidth = 1.3
  ctx.strokeRect(kanan - 24, 8.5, 20, 10)
  ctx.fillRect(kanan - 3, 11.5, 2, 4)
  ctx.fillRect(kanan - 22, 10.5, 15, 6)
}

function inputBar(ctx, y, t) {
  ctx.fillStyle = t.bar
  ctx.fillRect(0, y, W, 62)
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,.12)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = -1
  ctx.fillStyle = t.pill
  rounded(ctx, 14, y + 11, W - 92, 40, 20)
  ctx.fill()
  ctx.restore()

  ctx.font = FE(21)
  ctx.fillText('😀', 28, y + 38)
  ctx.font = F(17)
  ctx.fillStyle = t.pillTeks
  ctx.fillText('Pesan', 62, y + 37)

  ctx.strokeStyle = t.pillTeks
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(W - 64, y + 22); ctx.lineTo(W - 64, y + 40)
  ctx.moveTo(W - 73, y + 31); ctx.lineTo(W - 55, y + 31)
  ctx.stroke()

  ctx.fillStyle = t.mic
  ctx.beginPath(); ctx.arc(W - 28, y + 31, 19, 0, 7); ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.beginPath(); rounded(ctx, W - 32.5, y + 21, 9, 14, 4.5); ctx.fill()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(W - 28, y + 32, 7.5, Math.PI * 0.15, Math.PI * 0.85)
  ctx.moveTo(W - 28, y + 39.5); ctx.lineTo(W - 28, y + 42)
  ctx.stroke()
}

/* ───────────── layout + render ───────────── */
function render(opt) {
  const t = TEM[opt.tema] || TEM.gelap
  const ukur = createCanvas(W, 100).getContext('2d')
  ukur.font = F(23)

  const maxBubble = Math.round(W * 0.79)
  const metaW = (waktu, ganda, ada) => {
    ukur.font = F(14)
    return ukur.measureText(waktu).width + (ada ? (ganda ? 22 : 13) : 0) + 6
  }

  const item = []
  if (!opt.tanpaEnkrip) {
    ukur.font = F(13)
    const teksChip = 'Pesan dan panggilan terenkripsi secara ujung ke ujung. Ketuk untuk info.'
    const baris = tataSederhana(ukur, teksChip, 320)
    item.push({ jenis: 'chip', baris, teks: teksChip, kunci: true, tinggi: baris.length * 17 + 14, gap: 14 })
  }
  if (opt.tanggal) {
    ukur.font = F(13)
    item.push({ jenis: 'chip', baris: [opt.tanggal], teks: opt.tanggal, kunci: false, tinggi: 31, gap: 12 })
  }

  const pengirim = new Set(opt.pesan.filter((p) => !p.kanan).map((p) => p.nama))
  let dulu = null
  let jam = opt.jam0
  for (const p of opt.pesan) {
    jam += 45_000 + (p.isi.length % 7) * 25_000
    const waktu = new Date(jam).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(':', '.')
    const kanan = p.kanan
    const runs = kaya(p.isi)
    const lebarMeta = metaW(waktu, opt.cek >= 2, kanan && opt.cek !== 0)
    const baris = tata(ukur, runs, maxBubble - PX * 2 - 24)
    const wIsi = Math.max(...baris.map((b) => b.w))
    const muatSebaris = wIsi + lebarMeta <= maxBubble - PX * 2
    const n = baris.length
    const h = (muatSebaris ? n : n + 1) * LH - 8 + PY * 2
    const w = Math.min(maxBubble, Math.max(118, (muatSebaris ? wIsi + lebarMeta : wIsi) + PX * 2))
    const ganti = p.nama !== dulu
    const kepala = !kanan && p.nama && ganti && (opt.grup || pengirim.size > 1) ? p.nama : ''
    item.push({
      jenis: 'pesan', p, baris, w, h, waktu, kanan, kepala,
      ekor: ganti, sendiriBaris: !muatSebaris,
      tinggi: h + (kepala ? 21 : 0),
      gap: ganti ? 9 : 3,
    })
    dulu = p.nama
  }

  if (opt.quick?.length) {
    const rows = opt.quick
    const judul = opt.quickJudul || 'Pilih salah satu'
    ukur.font = F(19)
    const w = Math.min(maxBubble, Math.max(...rows.map((r) => ukurTeks(ukur, r, F(19))) , ukurTeks(ukur, judul, F(15, true)) + 20) + PX * 2 + 26)
    const h = 30 + rows.length * 36 + PY
    item.push({ jenis: 'quick', rows, judul, w, h, tinggi: h, gap: 10 })
  }

  const ATAS = opt.tanpaStatus ? 60 : 84
  const BAWAH = opt.tanpaInput ? 0 : 62
  let tinggi = ATAS + 10 + item.reduce((s, it) => s + it.tinggi + it.gap, 0) + 12 + BAWAH

  const canvas = createCanvas(W * K, tinggi * K)
  const ctx = canvas.getContext('2d')
  ctx.scale(K, K)

  const isiAtas = opt.tanpaStatus ? 0 : 26
  wallpaper(ctx, isiAtas, tinggi - BAWAH, t)
  if (!opt.tanpaStatus) statusBar(ctx, opt.waktuStatus, t)

  // header
  ctx.fillStyle = t.header
  ctx.fillRect(0, isiAtas, W, ATAS - isiAtas)
  const hTop = isiAtas + (ATAS - isiAtas) / 2
  panah(ctx, 16, hTop, t.headerTeks)

  ctx.fillStyle = opt.bisnis ? '#0f5c4a' : t.avatar
  ctx.beginPath(); ctx.arc(48, hTop, 20, 0, 7); ctx.fill()
  ctx.fillStyle = '#fff'
  if (opt.grup) {
    // ikon dua orang untuk grup
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.8; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.arc(43, hTop - 5, 4.6, 0, 7); ctx.stroke()
    ctx.beginPath(); ctx.arc(43, hTop + 10, 8, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke()
    ctx.beginPath(); ctx.arc(54, hTop - 3, 4, 0, 7); ctx.stroke()
    ctx.beginPath(); ctx.arc(54, hTop + 11, 7, Math.PI * 1.2, Math.PI * 1.9); ctx.stroke()
  } else {
    ctx.font = F(17, true)
    const huruf = [...opt.judul].filter((c) => !isEmoji(c)).join('').trim()
    const inisial = huruf.split(/\s+/).slice(0, 2).map((k) => k[0]?.toUpperCase() || '').join('') || 'WA'
    ctx.fillText(inisial, 48 - ctx.measureText(inisial).width / 2, hTop + 6)
  }

  const tx = 78
  ctx.fillStyle = t.headerTeks
  const wJudul = gambarTeks(ctx, opt.judul, tx, hTop - 3, F(20, true))
  if (opt.bisnis) {
    const bx = tx + wJudul + 12
    ctx.fillStyle = '#25d366'
    ctx.beginPath(); ctx.arc(bx, hTop - 10, 7.5, 0, 7); ctx.fill()
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(bx - 3.6, hTop - 10); ctx.lineTo(bx - 0.6, hTop - 6.8); ctx.lineTo(bx + 3.8, hTop - 13.4)
    ctx.stroke()
  }
  ctx.fillStyle = t.headerSub
  gambarTeks(ctx, opt.sub, tx, hTop + 18, F(14))

  ikonHeader(ctx, W - 96, hTop, 13, t.headerTeks, 'video')
  ikonHeader(ctx, W - 56, hTop, 13, t.headerTeks, 'phone')
  ikonHeader(ctx, W - 22, hTop, 12, t.headerTeks, 'titik')

  // badan chat
  let y = ATAS + 10
  const warnaNama = {}
  let counterNama = 0
  for (const it of item) {
    y += it.gap

    if (it.jenis === 'chip') {
      ctx.font = F(13)
      const cw = Math.min(390, Math.max(...it.baris.map((b) => ctx.measureText(b).width)) + 22 + (it.kunci ? 16 : 0))
      const cx = (W - cw) / 2
      ctx.save()
      ctx.shadowColor = 'rgba(0,0,0,.2)'; ctx.shadowBlur = 5
      ctx.fillStyle = t.chip
      rounded(ctx, cx, y, cw, it.tinggi - 4, 8)
      ctx.fill()
      ctx.restore()
      ctx.fillStyle = t.chipTeks
      it.baris.forEach((b, k) => ctx.fillText(b, cx + 11, y + 15 + k * 17))
      if (it.kunci) kunci(ctx, cx + cw - 16, y + 5, t.chipTeks)
      y += it.tinggi
      continue
    }

    if (it.jenis === 'quick') {
      const bx = 18 + TAIL, bw = it.w
      ctx.save()
      ctx.shadowColor = 'rgba(0,0,0,.16)'; ctx.shadowBlur = 6
      bubble(ctx, bx, y, bw, it.h, false, t.masuk, true)
      ctx.restore()
      ctx.fillStyle = t.masukTeks
      gambarTeks(ctx, it.judul, bx + PX, y + PY + 16, F(15, true))
      ctx.font = F(19)
      it.rows.forEach((r, k) => {
        const ry = y + PY + 34 + k * 36
        ctx.fillStyle = t.link
        gambarTeks(ctx, r, bx + PX, ry + 8, F(19))
        if (k < it.rows.length - 1) {
          ctx.strokeStyle = t.garis; ctx.lineWidth = 1
          ctx.beginPath(); ctx.moveTo(bx + PX - 2, ry + 18); ctx.lineTo(bx + bw - PX + 2, ry + 18); ctx.stroke()
        }
        ctx.fillStyle = t.meta
        ctx.beginPath()
        ctx.moveTo(bx + bw - 16, ry + 1); ctx.lineTo(bx + bw - 11, ry + 7); ctx.lineTo(bx + bw - 16, ry + 13)
        ctx.lineWidth = 1.8; ctx.strokeStyle = t.meta; ctx.lineCap = 'round'; ctx.stroke()
      })
      y += it.h
      continue
    }

    const { baris, w, h, waktu, kanan } = it
    if (it.kepala) {
      if (!(it.kepala in warnaNama)) warnaNama[it.kepala] = t.nama[(counterNama++) % t.nama.length]
      ctx.fillStyle = warnaNama[it.kepala]
      gambarTeks(ctx, it.kepala, 20 + TAIL, y + 15, F(16, true))
      y += 21
    }
    const bx = kanan ? W - 12 - TAIL - w : 18 + TAIL
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,.15)'; ctx.shadowBlur = 5
    bubble(ctx, bx, y, w, h, kanan, kanan ? t.keluar : t.masuk, it.ekor)
    ctx.restore()

    const warnaTeks = kanan ? t.keluarTeks : t.masukTeks
    baris.forEach((bl, k) => {
      const ty = y + PY + LH * (k + 1) - 9
      let cursor = bx + PX
      for (const kk of bl.items) {
        ctx.font = kk.em ? FE(22) : F(23, kk.b, kk.i)
        ctx.fillStyle = warnaTeks
        if (kk.st) {
          ctx.strokeStyle = warnaTeks; ctx.lineWidth = 1.4
          ctx.beginPath(); ctx.moveTo(cursor, ty - 7); ctx.lineTo(cursor + kk.w, ty - 7); ctx.stroke()
        }
        if (kk.mo) {
          ctx.fillStyle = kanan ? 'rgba(255,255,255,.15)' : 'rgba(17,27,33,.08)'
          ctx.fillRect(cursor - 1, ty - 17, kk.w + 2, 23)
          ctx.fillStyle = warnaTeks
        }
        ctx.fillText(kk.t, cursor, ty)
        cursor += kk.w
      }
    })

    ctx.font = F(14)
    const tw = ctx.measureText(waktu).width
    const adaCek = kanan && opt.cek !== 0
    const total = tw + (adaCek ? (opt.cek >= 2 ? 22 : 13) : 0)
    const mx = bx + w - PX - total
    const my = it.sendiriBaris ? y + h - 12 : y + PY + LH * baris.length - 9
    ctx.fillStyle = t.meta
    ctx.fillText(waktu, mx, my)
    if (adaCek) centang(ctx, mx + tw + 4, my - 4, opt.cek >= 2, opt.cek === 3 ? t.link : t.meta)

    y += h
  }

  if (BAWAH) inputBar(ctx, tinggi - BAWAH, t)
  return canvas.toBuffer('image/png')
}

function tataSederhana(ctx, teks, maxW) {
  const out = []
  let line = ''
  for (const k of teks.split(' ')) {
    const c = line ? line + ' ' + k : k
    if (ctx.measureText(c).width > maxW && line) { out.push(line); line = k } else line = c
  }
  if (line) out.push(line)
  return out
}

/* ───────────── opsi dari perintah ───────────── */
function bacaOpsi(tokens) {
  const o = {
    tema: 'gelap', bisnis: false, grup: false, cek: 2, quick: null, quickJudul: '',
    tanpaStatus: false, tanpaInput: false, tanpaEnkrip: false,
    jam: null, tanggal: null, sub: null, pesan: [], judul: '',
  }
  const msgs = []
  for (const tok of tokens) {
    if (!/^#[\w-]+(=.*)?$/.test(tok)) { msgs.push(tok); continue }
    const eq = tok.indexOf('=')
    const nama = (eq === -1 ? tok : tok.slice(0, eq)).slice(1).toLowerCase()
    const val = eq === -1 ? '' : tok.slice(eq + 1).trim()
    if (nama === 'terang' || nama === 'light') o.tema = 'terang'
    else if (nama === 'gelap' || nama === 'dark') o.tema = 'gelap'
    else if (nama === 'bisnis' || nama === 'biz') o.bisnis = true
    else if (nama === 'grup' || nama === 'group') o.grup = true
    else if (nama === 'cek') o.cek = Math.max(0, Math.min(3, Number(val) || 2))
    else if (nama === 'tanpastatus' || nama === 'nostatus') o.tanpaStatus = true
    else if (nama === 'tanpabar' || nama === 'nobar') o.tanpaInput = true
    else if (nama === 'tanpaenkrip' || nama === 'noenkrip') o.tanpaEnkrip = true
    else if (nama === 'quick') { o.quick = val.split(';').map((s) => s.trim()).filter(Boolean).slice(0, 6); o.bisnis = true }
    else if (nama === 'judulquick') o.quickJudul = val
    else if (nama === 'jam') o.jam = val
    else if (nama === 'tanggal') o.tanggal = val || new Date().toLocaleDateString('id-ID')
    else if (nama === 'sub') o.sub = val
    else if (nama === 'typing') o.sub = 'mengetik…'
  }
  return { o, msgs }
}

function jamMulai(v) {
  const d = new Date()
  if (!v) { d.setHours(d.getHours(), d.getMinutes() - 10, 0, 0); return d }
  const [h, m] = String(v).split(/[.:]/).map(Number)
  d.setHours(Number.isFinite(h) ? h : 20, Number.isFinite(m) ? m : 0, 0, 0)
  return d
}

const handler = async (m, { conn, text, usedPrefix, command }) => {
  if (!text) {
    return m.reply(
      `🖼️ *Fake WA Chat* — hasil mirip screenshot asli\n\n` +
      `Format:\n*.${command}* <Judul> | <Nama>:<pesan> | me:<balasan> | #opsi\n\n` +
      `Contoh:\n*.${command}* Mommy | Mommy:mana kamu? | me:di rumah mah | Mommy:bohong 😤 | #terang\n\n` +
      `*Opsi* (tulis jadi bagian sendiri, dipisah \`|\`):\n` +
      `• #terang / #gelap — tema chat\n` +
      `• #grup — nama pengirim muncul + warna tetap per orang\n` +
      `• #bisnis — badge centang hijau di header\n` +
      `• #quick=Lihat menu;Cek ongkir — pesan interaktif bisnis\n` +
      `• #cek=1 / #cek=2 / #cek=3 — centang abu / biru\n` +
      `• #jam=21.14 — jam mulai pesan\n` +
      `• #tanggal=10/10/2026 — pemisah tanggal\n` +
      `• #sub=last seen today at 21.03 — teks di bawah judul\n` +
      `• #typing — header jadi "mengetik…"\n` +
      `• #tanpastatus / #tanpabar / #tanpaenkrip — potong bagian screenshot\n\n` +
      `Format teks WA jalan: *bold*, _italic_, ~coret~, \`mono\`, emoji, dan enter.`
    )
  }

  const token = text.split('|').map((s) => s.trim()).filter(Boolean)
  const { o, msgs } = bacaOpsi(token)
  if (msgs.length < 2) {
    return m.reply(`Minimal judul + 1 pesan.\nContoh: .${usedPrefix}${command} Tes | Andi:halo | me:oi`)
  }

  for (const b of msgs.slice(1)) {
    const idx = b.indexOf(':')
    if (idx === -1) { o.pesan.push({ nama: 'me', isi: b, kanan: true }); continue }
    const nama = b.slice(0, idx).trim()
    const isi = b.slice(idx + 1).trim()
    if (!isi) continue
    o.pesan.push({ nama, isi, kanan: /^me$/i.test(nama) })
  }
  if (!o.pesan.length) return m.reply('Gak ada satu pun pesan yang kebaca. Cek formatnya ya.')

  const awal = jamMulai(o.jam)
  let buf
  try {
    buf = render({
      judul: msgs[0].slice(0, 40) || 'Chat',
      sub: o.sub ?? (o.grup ? 'Andi, Bima, Sari, You' : o.bisnis ? 'Bisnis · online' : 'online'),
      tema: o.tema, bisnis: o.bisnis, grup: o.grup, cek: o.cek, quick: o.quick, quickJudul: o.quickJudul,
      tanpaStatus: o.tanpaStatus, tanpaInput: o.tanpaInput, tanpaEnkrip: o.tanpaEnkrip,
      tanggal: o.tanggal, jam0: awal.getTime(),
      waktuStatus: new Date(awal.getTime() + 60_000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(':', '.'),
      pesan: o.pesan,
    })
  } catch (err) {
    return m.reply(`❌ Gagal render: ${err.message}`)
  }

  await conn.sendMessage(m.chat, { image: buf, caption: '🤖 Fake chat — buat konten bercanda ya, jangan buat nipu orang 🙃' }, { quoted: m.raw })
}

handler.command = /^(fakewacas|fakewachat|fwc|fakechat)$/i
handler.help = ['fakewacas <Judul> | <Nama>:<pesan> | me:<balasan> | #opsi']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Bikin screenshot chat WA palsu (mirip asli)'

export { render }
export default handler