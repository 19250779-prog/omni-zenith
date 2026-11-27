/* plugins/tools/data.js */
/**
 * Omni Zenith — analisis data tabular (insight, pivot, korelasi, bersih-bersih, harga satuan).
 * Semua dihitung manual di JS: nggak butuh library dataframe/API berbayar.
 *
 * Input tabel: CSV / TSV / pemisah ";" ATAU JSON array-of-object.
 * Cara paling enak: reply pesan berisi tabel, lalu ketik command-nya.
 */

const BATAS_KARAKTER = 3800
const MONO = (s) => '```' + s + '```'
const AMBIL = (m, text) => (text || m.quoted?.text || '').trim()

function potong(s) {
  return s.length > BATAS_KARAKTER ? `${s.slice(0, BATAS_KARAKTER)}\n… _(dipotong, total ${s.length} karakter)_` : s
}

const angkaId = (n, desimal = 2) => (Number.isFinite(n) ? n.toLocaleString('id-ID', { maximumFractionDigits: desimal }) : '-')

/* ============================ parser tabel ============================ */
function pemisahTerdeteksi(baris) {
  let terbaik = ','
  let skor = -1
  for (const d of [',', ';', '\t']) {
    let n = 0
    let kutip = false
    for (const c of baris) {
      if (c === '"') kutip = !kutip
      else if (c === d && !kutip) n++
    }
    if (n > skor) {
      skor = n
      terbaik = d
    }
  }
  return terbaik
}

function potongBaris(baris, pemisah) {
  const keluar = []
  let sel = ''
  let kutip = false
  for (let i = 0; i < baris.length; i++) {
    const c = baris[i]
    if (kutip) {
      if (c === '"') {
        if (baris[i + 1] === '"') {
          sel += '"'
          i++
        } else kutip = false
      } else sel += c
      continue
    }
    if (c === '"') {
      kutip = true
      continue
    }
    if (c === pemisah) {
      keluar.push(sel.trim())
      sel = ''
      continue
    }
    sel += c
  }
  keluar.push(sel.trim())
  return keluar
}

// "1.234,56" | "1,234.56" | "Rp45.000" | "-12" -> angka murni.
// Pemisah terakhir dianggap desimal KALAU digit sesudahnya bukan tepat 3 digit;
// "1.234" sendirian dianggap ribuan gaya Indonesia (=> 1234).
export function angkaDari(nilai) {
  if (typeof nilai === 'number') return Number.isFinite(nilai) ? nilai : NaN
  let t = String(nilai ?? '').trim()
  if (!t) return NaN
  const negatif = t.trimStart().startsWith('-') || t.trimEnd().endsWith('-')
  t = t.replace(/[^\d.,]/g, '')
  const kelompok = t.split(/[.,]/).filter(Boolean)
  if (!kelompok.length) return NaN
  if (kelompok.length === 1) return Number((negatif ? '-' : '') + kelompok[0])
  const pemisah = t.match(/[.,]/g) || []
  const ekor = kelompok[kelompok.length - 1]
  const pakaiDesimal = !(ekor.length === 3 && pemisah.length === 1)
  const badan = (pakaiDesimal ? kelompok.slice(0, -1) : kelompok).join('')
  const n = Number(`${badan || '0'}${pakaiDesimal ? '.' + ekor : ''}`)
  return Number.isFinite(n) ? (negatif ? -n : n) : NaN
}

const adaAngka = (s) => /\d/.test(String(s ?? '')) && Number.isFinite(angkaDari(s))

function tabelDariJson(teks) {
  const data = JSON.parse(teks)
  let mentah = []
  if (Array.isArray(data)) mentah = data
  else if (data && typeof data === 'object') {
    const kunci = Object.keys(data)
    if (kunci.length && kunci.every((k) => Array.isArray(data[k]))) {
      const panjang = Math.max(...kunci.map((k) => data[k].length))
      for (let i = 0; i < panjang; i++) {
        const r = {}
        for (const k of kunci) r[k] = data[k][i]
        mentah.push(r)
      }
    } else mentah = [data]
  } else throw new Error('JSON-nya bukan array atau objek')

  const barisObj = mentah.filter((r) => r && typeof r === 'object')
  if (!barisObj.length) throw new Error('JSON-nya kosong')
  const kolom = [...new Set(barisObj.flatMap((r) => Object.keys(r)))]
  const baris = barisObj.map((r) => {
    const o = {}
    for (const k of kolom) {
      const v = r[k]
      o[k] = v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
    }
    return o
  })
  return { kolom, baris }
}

export function bacaTabel(teks) {
  const t = (teks || '').trim()
  if (!t) throw new Error('Tabelnya kosong.')
  if (/^[[]/.test(t) || /^\{/.test(t)) return tabelDariJson(t)

  const barisText = t.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^[-|:\s]+$/.test(l))
  if (barisText.length < 2) throw new Error('Butuh minimal 1 baris header + 1 baris data.')
  const pemisah = pemisahTerdeteksi(barisText[0])
  const kolom = potongBaris(barisText[0], pemisah).map((c, i) => c || `kolom${i + 1}`)
  const baris = barisText.slice(1).map((l) => {
    const sel = potongBaris(l, pemisah)
    const o = {}
    kolom.forEach((k, i) => {
      o[k] = (sel[i] ?? '').trim()
    })
    return o
  })
  return { kolom, baris }
}

function pilihKolom(kolom, nama) {
  if (!nama) return null
  const cari = String(nama).toLowerCase().trim()
  return kolom.find((k) => k.toLowerCase() === cari) || kolom.find((k) => k.toLowerCase().includes(cari)) || null
}

function tabelKeTeks({ kolom, baris }, maks = 30) {
  const tampil = baris.slice(0, maks)
  const lebar = kolom.map((k) => Math.min(Math.max(k.length, ...tampil.map((r) => String(r[k] ?? '').length)), 24))
  const rapi = (arr) => arr.map((sel, i) => String(sel).slice(0, lebar[i]).padEnd(lebar[i])).join(' | ').trimEnd()
  const keluar = [rapi(kolom), lebar.map((w) => '-'.repeat(Math.max(w, 3))).join('-+-'), ...tampil.map((r) => rapi(kolom.map((k) => r[k] ?? '')))]
  const sisa = baris.length - tampil.length
  return keluar.join('\n') + (sisa > 0 ? `\n… ${sisa} baris lainnya nggak ditampilkan` : '')
}

/* ============================ statistik ============================ */
function statistik(nilai) {
  const n = nilai.length
  if (!n) return null
  const urut = [...nilai].sort((a, b) => a - b)
  const kuartil = (p) => {
    const idx = (n - 1) * p
    const bawah = Math.floor(idx)
    const atas = Math.ceil(idx)
    return urut[bawah] + (urut[atas] - urut[bawah]) * (idx - bawah)
  }
  const total = nilai.reduce((a, b) => a + b, 0)
  const mean = total / n
  const q1 = kuartil(0.25)
  const q3 = kuartil(0.75)
  const iqr = q3 - q1
  const varian = n > 1 ? nilai.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1) : 0
  return {
    n,
    total,
    mean,
    min: urut[0],
    max: urut[n - 1],
    median: kuartil(0.5),
    q1,
    q3,
    std: Math.sqrt(varian),
    outlier: nilai.filter((v) => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr).length,
  }
}

function insight({ kolom, baris }) {
  const garis = [`📊 *Insight tabel* — ${baris.length} baris × ${kolom.length} kolom`, '']
  for (const k of kolom) {
    const nilai = baris.map((r) => String(r[k] ?? '').trim())
    const kosong = nilai.filter((v) => v === '' || /^(na|n\/a|null|-)$/.test(v.toLowerCase())).length
    const unik = [...new Set(nilai.filter((v) => v && v.toLowerCase() !== 'n/a'))]
    const numerik = nilai.filter(adaAngka).map(angkaDari)
    const rasio = numerik.length / Math.max(nilai.length - kosong, 1)
    const tipe = rasio > 0.7 ? 'angka' : unik.length <= 8 ? 'kategori' : 'teks'
    garis.push(`▪️ *${k}* — ${tipe} · ${unik.length} unik · ${Math.round((kosong / baris.length) * 100)}% kosong`)
    if (tipe === 'angka') {
      const s = statistik(numerik)
      if (s) {
        garis.push(
          `   n ${s.n} · total ${angkaId(s.total)} · rata2 ${angkaId(s.mean)} · median ${angkaId(s.median)}`,
          `   min ${angkaId(s.min)} · max ${angkaId(s.max)} · Q1 ${angkaId(s.q1)} · Q3 ${angkaId(s.q3)}`,
          `   stddev ${angkaId(s.std)} · pencilan ${s.outlier}`,
        )
      }
    } else {
      const hitung = new Map()
      for (const v of nilai) if (v) hitung.set(v, (hitung.get(v) || 0) + 1)
      const atas = [...hitung.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
      garis.push(`   teratas: ${atas.map(([v, c]) => `${v} (${c})`).join(', ') || '-'}`)
    }
    garis.push('')
  }
  return potong(garis.join('\n').trim())
}

const FUNGSI_PIVOT = ['count', 'sum', 'avg', 'mean', 'min', 'max', 'median', 'unik']

function hitungFungsi(fungsi, barisGrup, kolomNilai) {
  if (fungsi === 'count' || !kolomNilai) return barisGrup.length
  const nums = barisGrup.map((r) => r[kolomNilai]).filter(adaAngka).map(angkaDari)
  if (fungsi === 'unik') return new Set(barisGrup.map((r) => String(r[kolomNilai] ?? '').trim())).size
  if (!nums.length) return NaN
  switch (fungsi) {
    case 'sum':
      return nums.reduce((a, b) => a + b, 0)
    case 'avg':
    case 'mean':
      return nums.reduce((a, b) => a + b, 0) / nums.length
    case 'min':
      return Math.min(...nums)
    case 'max':
      return Math.max(...nums)
    default: {
      const u = [...nums].sort((a, b) => a - b)
      const t = Math.floor(u.length / 2)
      return u.length % 2 ? u[t] : (u[t - 1] + u[t]) / 2
    }
  }
}

function pivot({ kolom, baris }, spec) {
  const bagian = spec.split(/[;,]/).map((s) => s.trim()).filter(Boolean)
  const kolomBaris = pilihKolom(kolom, bagian[0])
  if (!kolomBaris) throw new Error(`Kolom "${bagian[0] || '?'}" nggak ada. Pilihan: ${kolom.join(', ')}`)
  const fungsi = (bagian.find((b) => FUNGSI_PIVOT.includes(b.toLowerCase())) || 'count').toLowerCase()
  const kolomNilai = pilihKolom(kolom, bagian.find((b) => !FUNGSI_PIVOT.includes(b.toLowerCase()) && b !== bagian[0]))

  const grup = new Map()
  for (const r of baris) {
    const kunci = String(r[kolomBaris] ?? '').trim() || '(kosong)'
    if (!grup.has(kunci)) grup.set(kunci, [])
    grup.get(kunci).push(r)
  }

  const namaHasil = fungsi === 'count' ? 'jumlah' : `${fungsi}(${kolomNilai || kolomBaris})`
  const hasil = [...grup.entries()]
    .map(([k, isi]) => ({ [kolomBaris]: k, [namaHasil]: angkaId(hitungFungsi(fungsi, isi, kolomNilai), 2), baris: String(isi.length) }))
    .sort((a, b) => (angkaDari(b[namaHasil]) || 0) - (angkaDari(a[namaHasil]) || 0))

  const tabel = { kolom: [kolomBaris, namaHasil, 'baris'], baris: hasil }
  const total = hasil.reduce((s, r) => s + (angkaDari(r[namaHasil]) || 0), 0)
  return `🧇 *Pivot ${kolomBaris}* — ${grup.size} kelompok, fungsi *${namaHasil}*\n\n${MONO(potong(tabelKeTeks(tabel, 20)))}\n\n_Total: ${angkaId(total)} · diburut dari nilai terbesar._`
}

function korelasi({ kolom, baris }, spec) {
  const bagian = spec.split(/[;,]/).map((s) => s.trim())
  const ka = pilihKolom(kolom, bagian[0])
  const kb = pilihKolom(kolom, bagian[1])
  if (!ka || !kb) throw new Error(`Kolom "${bagian[0] || '?'}" / "${bagian[1] || '?'}" nggak ada. Pilihan: ${kolom.join(', ')}`)
  const pasangan = []
  for (const r of baris) {
    if (adaAngka(r[ka]) && adaAngka(r[kb])) pasangan.push([angkaDari(r[ka]), angkaDari(r[kb])])
  }
  if (pasangan.length < 3) throw new Error(`Pasangan angka lengkap cuma ${pasangan.length} — minimal 3.`)

  const n = pasangan.length
  const mx = pasangan.reduce((s, p) => s + p[0], 0) / n
  const my = pasangan.reduce((s, p) => s + p[1], 0) / n
  let xy = 0
  let xx = 0
  let yy = 0
  for (const [x, y] of pasangan) {
    xy += (x - mx) * (y - my)
    xx += (x - mx) ** 2
    yy += (y - my) ** 2
  }
  if (!xx || !yy) throw new Error('Salah satu kolom isinya angka sama semua, korelasi nggak kebentuk.')
  const r = xy / Math.sqrt(xx * yy)

  const ranking = (arr) => {
    const urut = arr.map((v, i) => ({ v, i })).sort((p, q) => p.v - q.v)
    const out = new Array(arr.length)
    for (let i = 0; i < urut.length;) {
      let j = i
      while (j + 1 < urut.length && urut[j + 1].v === urut[i].v) j++
      const rank = (i + j) / 2 + 1
      for (let k = i; k <= j; k++) out[urut[k].i] = rank
      i = j + 1
    }
    return out
  }
  const rx = ranking(pasangan.map((p) => p[0]))
  const ry = ranking(pasangan.map((p) => p[1]))
  const m1 = rx.reduce((s, v) => s + v, 0) / n
  const m2 = ry.reduce((s, v) => s + v, 0) / n
  let a1 = 0
  let b1 = 0
  let c1 = 0
  for (let i = 0; i < n; i++) {
    a1 += (rx[i] - m1) * (ry[i] - m2)
    b1 += (rx[i] - m1) ** 2
    c1 += (ry[i] - m2) ** 2
  }
  const rho = b1 && c1 ? a1 / Math.sqrt(b1 * c1) : NaN

  const eratan = Math.abs(r)
  const label = eratan >= 0.8 ? 'sangat kuat' : eratan >= 0.6 ? 'kuat' : eratan >= 0.4 ? 'sedang' : eratan >= 0.2 ? 'lemah' : 'nyaris nggak ada'
  const arah = r > 0 ? 'searah' : 'berlawanan arah'
  return [
    `🔗 *Korelasi ${ka} vs ${kb}*`,
    `n lengkap          : ${pasangan.length} dari ${baris.length} baris`,
    `Pearson r          : ${angkaId(r, 3)} (${arah}, ${label})`,
    `Spearman rho       : ${angkaId(rho, 3)}`,
    `r²                 : ${angkaId(r * r * 100, 1)}% variasi ${kb} keterangkan ${ka}`,
    '',
    `${eratan >= 0.6 ? `Hubungan ${label} — ${ka} cukup bisa dipakai buat nebak ${kb}.` : 'Hubungan linear lemah; jangan bergantung ke satu kolom ini.'}`,
    `${Math.abs(r - rho) > 0.2 ? 'Catatan: Pearson beda jauh dari Spearman → kemungkinan ada pencilan atau hubungan nggak linear.' : ''}`,
    '_Korelasi bukan sebab-akibat; bisa ada variabel ketiga._',
  ].filter(Boolean).join('\n')
}

function cleanData(teks, opsi) {
  const { kolom, baris } = bacaTabel(teks)
  const pakai = String(opsi || 'trim,rapispasi,hapuskosong,dedupe')
    .split(/[;,]/)
    .map((s) => s.trim().toLowerCase().replace(/[-\s]/g, ''))
    .filter(Boolean)
  const asli = baris.length
  let hasil = baris.map((r) => {
    const o = {}
    for (const k of kolom) {
      let v = String(r[k] ?? '')
      if (pakai.includes('lower')) v = v.toLowerCase()
      if (pakai.includes('upper')) v = v.toUpperCase()
      if (pakai.includes('trim') || pakai.includes('rapispasi')) v = v.replace(/\s+/g, ' ').trim()
      if (pakai.includes('rapiangka')) v = adaAngka(v) ? angkaId(angkaDari(v)) : v
      o[k] = v
    }
    return o
  })
  if (pakai.includes('hapuskosong')) hasil = hasil.filter((r) => kolom.some((k) => r[k] !== ''))
  if (pakai.includes('hapuskolomkosong')) {
    const simpan = kolom.filter((k) => hasil.some((r) => r[k] !== ''))
    hasil = hasil.map((r) => Object.fromEntries(simpan.map((k) => [k, r[k]])))
    kolom.length = 0
    kolom.push(...simpan)
  }
  if (pakai.includes('dedupe')) {
    const dilihat = new Set()
    hasil = hasil.filter((r) => {
      const kunci = kolom.map((k) => r[k]).join('')
      if (dilihat.has(kunci)) return false
      dilihat.add(kunci)
      return true
    })
  }
  const contoh = kolom.filter((k) => hasil.some((r) => String(r[k] || '').trim() === '')).slice(0, 5)
  return `🧹 *Clean data* — ${asli} → ${hasil.length} baris (${asli - hasil.length} dibuang)\nOpsi: ${pakai.join(', ')}${contoh.length ? `\nKolom masih ada sel kosong: ${contoh.join(', ')}` : ''}\n\n${MONO(potong(tabelKeTeks({ kolom, baris: hasil }, 25)))}`
}

/* ============================ harga satuan ============================ */
const KONVERSI = {
  l: [1000, 'ml'], liter: [1000, 'ml'], litre: [1000, 'ml'], ml: [1, 'ml'], cc: [1, 'ml'],
  kg: [1000, 'g'], kilo: [1000, 'g'], gr: [1, 'g'], gram: [1, 'g'], g: [1, 'g'],
  ons: [100, 'g'], lb: [453.6, 'g'], oz: [28.35, 'g'], ton: [1000000, 'g'], kwintal: [100000, 'g'],
  pcs: [1, 'pcs'], pc: [1, 'pcs'], buah: [1, 'pcs'], item: [1, 'pcs'], unit: [1, 'pcs'],
  lusin: [12, 'pcs'], dz: [12, 'pcs'], lusinnya: [12, 'pcs'],
  rim: [500, 'lembar'], lembar: [1, 'lembar'],
  m: [100, 'cm'], meter: [100, 'cm'], cm: [1, 'cm'], mm: [0.1, 'cm'], km: [100000, 'cm'],
  kodi: [20, 'pcs'], pack: [1, 'pcs'], bungkus: [1, 'pcs'],
}

function bacaPenawaran(teksBaris) {
  // penanda list ("- ", "1. ") hanya dilepas kalau ada spasi sesudahnya,
  // biar "12.000" (ribuan) nggak kepotong jadi "000"
  const t = teksBaris.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/, '').trim()
  const temuan = [...t.matchAll(/\d[\d.,]*/g)]
  if (temuan.length < 2) return null
  const harga = angkaDari(temuan[0][0])
  const setelah = t.slice(temuan[0].index + temuan[0][0].length)
  const q = /(\d[\d.,]*)\s*([a-zA-Z]{0,9})?/.exec(setelah)
  if (!q || !q[1]) return null
  const jumlah = angkaDari(q[1])
  const satuanMentah = (q[2] || '').toLowerCase()
  const konv = KONVERSI[satuanMentah]
  const riil = konv ? jumlah * konv[0] : jumlah
  const satuan = konv ? konv[1] : satuanMentah || 'unit'
  const nama = setelah.slice(q.index + q[0].length).replace(/^[\s\-–:]+/, '').trim()
  if (!Number.isFinite(harga) || !Number.isFinite(riil) || riil <= 0) return null
  return { harga, jumlah, riil, satuan, nama: nama || `${q[1]}${satuanMentah}`, per: harga / riil }
}

function unitPrice(teks) {
  const penawaran = teks
    .split(/\r?\n|\|{1,2}/)
    .map((s) => s.trim())
    .filter((s) => s && !/^unitprice$/i.test(s))
    .map(bacaPenawaran)
    .filter(Boolean)
  if (!penawaran.length) {
    throw new Error('Nggak ada penawaran kebaca. Tiap baris: <harga> <jumlah><satuan> [nama]. Contoh: "45000 1L susu UHT".')
  }
  const urut = [...penawaran].sort((a, b) => a.per - b.per)
  if (urut.length === 1) {
    const p = urut[0]
    return `🏷️ *Harga satuan — ${p.nama}*\n\n${angkaId(p.harga)} untuk ${p.jumlah} ${p.satuan === 'unit' ? 'unit' : p.satuan} → *${angkaId(p.per)} per ${p.satuan}*\n\nBandingkan 2 penawaran atau lebih:\n_45000 1L susu UHT_\n_28000 750ml susu UHT_`
  }
  const satuan = [...new Set(urut.map((p) => p.satuan))].join('/')
  const daftar = urut.map((p, i) => `${i + 1}. ${p.nama}\n   ${angkaId(p.harga)} / ${angkaId(p.riil)} ${p.satuan} = *${angkaId(p.per)} per ${p.satuan}`).join('\n')
  const termurah = urut[0]
  const termahal = urut[urut.length - 1]
  const hemat = termahal.per ? ((termahal.per - termurah.per) / termahal.per) * 100 : 0
  return [
    `🏷️ *Perbandingan harga satuan* (${satuan})`,
    '',
    daftar,
    '',
    `🏆 Paling worth it: *${termurah.nama}* — ${angkaId(termurah.per)} per ${termurah.satuan}`,
    `Lebih hemat ${angkaId(hemat, 1)}% dibanding ${termahal.nama} (${angkaId(termahal.per)} per ${termahal.satuan}).`,
    '_Satuan udah dinormalisasi (L→ml, kg→g, lusin→pcs, rim→lembar)._',
  ].join('\n')
}

/* ============================ handler ============================ */
const PETUNJUK = {
  datainsight: 'datainsight <tabel csv/json> — atau reply tabelnya lalu ketik .datainsight',
  pivot: 'pivot <kolomBaris;fungsi;kolomNilai> || <tabel>\n   fungsi: count, sum, avg, min, max, median, unik\n   contoh: pivot kategori;sum;harga || <csv>',
  korelasi: 'korelasi <kolomA;kolomB> || <tabel>',
  cleandata: 'cleandata <opsi> || <tabel>\n   opsi: trim, lower, upper, rapispasi, rapiangka, hapuskosong, dedupe',
  unitprice: 'unitprice 45000 1L susu || 28000 750ml susu',
}

const handler = async (m, { text, command, usedPrefix }) => {
  const cmd = (command || '').toLowerCase()
  if (!PETUNJUK[cmd]) return m.reply(`Command *${cmd}* belum terdaftar di modul data.`)

  const mentah = AMBIL(m, text)
  if (!mentah) return m.reply(`📊 *${cmd}*\n\nContoh:\n*${usedPrefix}${PETUNJUK[cmd]}*`)
  if (mentah.length > 20000) return m.reply('Tabelnya kedoian (maks 20.000 karakter). Potong dulu ya.')

  const pisah = mentah.split('||')
  const dua = pisah.length >= 2
  const spec = (dua ? String(pisah[0]) : '').trim()
  const badan = (dua ? pisah.slice(1).join('||') : mentah).trim()

  if (!spec && (cmd === 'pivot' || cmd === 'korelasi')) {
    return m.reply(`Kolom yang dipakai belum ditulis.\n\nContoh:\n*${usedPrefix}${PETUNJUK[cmd]}*`)
  }

  try {
    let hasil = ''
    if (cmd === 'unitprice') hasil = unitPrice(mentah)
    else if (cmd === 'cleandata') hasil = cleanData(badan, spec)
    else if (cmd === 'datainsight') hasil = insight(bacaTabel(badan))
    else if (cmd === 'pivot') hasil = pivot(bacaTabel(badan), spec)
    else if (cmd === 'korelasi') hasil = korelasi(bacaTabel(badan), spec)

    return m.reply(potong(hasil))
  } catch (err) {
    return m.reply(`❌ ${cmd} gagal: ${err?.message || err}\n\nContoh:\n*${usedPrefix}${PETUNJUK[cmd]}*`)
  }
}

handler.command = /^(datainsight|pivot|korelasi|cleandata|unitprice)$/i
handler.help = ['datainsight <tabel>', 'pivot <kolom;fungsi;kolom> || <tabel>', 'korelasi <kolomA;kolomB> || <tabel>', 'cleandata <opsi> || <tabel>', 'unitprice <harga> <jumlah><satuan>']
handler.menuHelp = handler.help
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Analisis data: insight, pivot, korelasi, clean data, harga satuan'

export default handler