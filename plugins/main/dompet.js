/**
 * Omni Zenith — dompet / pencatat uang pribadi.
 * Semua masuk ke SQLite (tabel wallet_entries) jadi riwayat tetap ada walau
 * bot restart. Angka gaya Indonesia ngerti: 25000, "25rb", "1,5jt", "Rp45.000".
 * Tanggal dipakai WIB supaya "hari ini" sama dengan hari di Indonesia.
 *
 * .pengeluaran 25rb kopi pagi      catat pengeluaran (kategori otomatis ditebak)
 * .pemasukan 1jt gaji              catat pemasukan
 * .dompet                         ringkasan bulan ini + kategori + budget
 * .dompet list | hapus 12 | target 1500000 | tren
 */

import { getDb } from '../../core/sqlite.js'
import { angkaDari } from '../tools/data.js'

const BATAS = 3500
const ZONA = 'Asia/Jakarta'
const MAKS_CATATAN = 120

const MONO = (s) => '```' + s + '```'

function potong(s) {
  return s.length > BATAS ? `${s.slice(0, BATAS)}\n… _(dipotong)_` : s
}

const KELIPATAN = {
  k: 1000, kb: 1000, rb: 1000, ribu: 1000, rbu: 1000,
  m: 1e6, jt: 1e6, juta: 1e6,
  mi: 1e9, milyar: 1e9, miliar: 1e9,
}

// "25rb" -> 25000, "1,5jt" -> 1500000, "Rp45.000" -> 45000
function bacaJumlah(teks) {
  const t = String(teks || '').trim().replace(/^rp\.?\s*/i, '')
  const cocok = /^(\d[\d.,]*)\s*([a-z]{1,6})?/i.exec(t)
  if (!cocok) return NaN
  const dasar = angkaDari(cocok[1])
  if (!Number.isFinite(dasar)) return NaN
  const akhiran = (cocok[2] || '').toLowerCase()
  const kelipatan = KELIPATAN[akhiran]
  if (kelipatan) return dasar * kelipatan
  // "5000rb" ditulis tanpa spasi sudah beres di atas; "50000" polos ya 50000
  return dasar
}

const KATEGORI = {
  makanan: ['makan', 'nasi', 'bakso', 'kopi', 'coffee', 'warung', 'sate', 'martabak', 'bubur', 'gado', 'ayam', 'mie', 'indomie', 'roti', 'snack', 'jajan', 'susu', 'teh', 'minum', 'deals', 'mcd', 'kfc', 'hokben'],
  transport: ['bensin', 'bbm', 'pertalite', 'pertamax', 'solar', 'parkir', 'tol', 'ojek', 'gojek', 'grab', 'bus', 'kereta', 'krl', '地铁', 'travel', 'bensinmotor', 'servis'],
  tagihan: ['pulsa', 'kuota', 'paket', 'listrik', 'token', 'pdam', 'air', 'wifi', 'internet', 'indihome', 'tnb', 'sewa', 'kontrakan', 'cicilan', 'paylater', 'bank', 'admin'],
  belanja: ['belanja', 'baju', 'sepatu', 'celana', 'skincare', 'cosmetic', 'tas', 'hp', 'gadget', 'marketplace', 'shopee', 'tokped'],
  hiburan: ['nonton', 'bioskop', 'game', 'diamond', 'langganan', 'netflix', 'spotify', 'youtube', 'karaoke', 'liburan', 'wisata', 'rokok', 'vape'],
  kesehatan: ['obat', 'dokter', 'apotek', 'vitamin', 'rs', 'klinik', 'halal bi halal', 'checkup'],
  pendidikan: ['buku', 'kuliah', 'spp', 'les', 'kursus', 'skripsi', 'print', 'fotokopi', 'seminar'],
  sosial: ['kado', 'angpao', 'sumbangan', 'infaq', 'sodaqoh', 'traktir', 'arisan', 'iuran', 'kado', 'donasi'],
  pemasukan: ['gaji', 'upah', 'bonus', 'THR', 'jualan', 'commission', 'komisi', 'transfer masuk', 'cashback', 'dividen'],
}

function tebakKategori(teks, jenis) {
  const b = String(teks || '').toLowerCase()
  for (const [nama, kata] of Object.entries(KATEGORI)) {
    if (kata.some((k) => b.includes(k))) return nama
  }
  return jenis === 'masuk' ? 'pemasukan lain' : 'lainnya'
}

const rupiah = (n) => {
  const v = Math.round(Number(n) || 0)
  const tanda = v < 0 ? '-' : ''
  return `${tanda}Rp${Math.abs(v).toLocaleString('id-ID')}`
}

const tanggalWIB = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: ZONA })

function batasBulan(tanggalBaru = new Date()) {
  // awal & akhir bulan WIB -> dipakai buat WHERE createdAt
  const bagian = tanggalWIB(tanggalBaru.getTime()).split('-').map(Number)
  const [y, m] = bagian
  const mulai = Date.UTC(y, m - 1, 1, 0, 0, 0) - 7 * 3600 * 1000
  const habis = Date.UTC(y, m, 1, 0, 0, 0) - 7 * 3600 * 1000
  return { mulai, habis, y, m }
}

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

function jumlah(jid, jenis, mulai, habis) {
  const row = getDb()
    .prepare('SELECT COALESCE(SUM(jumlah),0) AS total, COUNT(*) AS n FROM wallet_entries WHERE jid = ? AND jenis = ? AND createdAt >= ? AND createdAt < ?')
    .get(jid, jenis, mulai, habis)
  return { total: row.total || 0, n: row.n || 0 }
}

function kategoriBulanan(jid, mulai, habis) {
  return getDb()
    .prepare(
      `SELECT kategori, SUM(jumlah) AS total, COUNT(*) AS n
       FROM wallet_entries WHERE jid = ? AND jenis = 'keluar' AND createdAt >= ? AND createdAt < ?
       GROUP BY kategori ORDER BY total DESC`
    )
    .all(jid, mulai, habis)
}

const bar = (persen) => {
  const isi = Math.max(0, Math.min(20, Math.round((Number(persen) || 0) / 5)))
  return '█'.repeat(isi) + '░'.repeat(20 - isi)
}

function tambah(m, jenis, teks) {
  const bagian = String(teks || '').trim().split(/\s+/)
  const jumlahRupiah = bacaJumlah(bagian[0])
  if (!Number.isFinite(jumlahRupiah) || jumlahRupiah <= 0) {
    throw new Error(`Angka "${bagian[0] || '?'}" nggak kebaca. Contoh: *25rb kopi pagi* atau *45000 bensin*.`)
  }
  if (jumlahRupiah > 1e12) throw new Error('Ini bukan uang jajan, ini utang negara. Maks Rp1 triliun.')
  const sisa = bagian.slice(1).join(' ').trim()
  const kategori = tebakKategori(sisa, jenis)
  const catatan = (sisa || (jenis === 'masuk' ? 'pemasukan' : 'pengeluaran')).slice(0, MAKS_CATATAN)
  const info = getDb()
    .prepare('INSERT INTO wallet_entries (jid, jenis, jumlah, kategori, catatan, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
    .run(m.sender, jenis, Math.round(jumlahRupiah), kategori, catatan, Date.now())
  return { id: Number(info.lastInsertRowid), jumlah: Math.round(jumlahRupiah), kategori, catatan, jenis }
}

function ringkas(m) {
  const { mulai, habis, y, m: bulan } = batasBulan()
  const masuk = jumlah(m.sender, 'masuk', mulai, habis)
  const keluar = jumlah(m.sender, 'keluar', mulai, habis)
  const saldo = masuk.total - keluar.total
  const hariIni = new Date().toLocaleDateString('en-GB', { timeZone: ZONA, day: 'numeric' })
  const sudah = Number(hariIni)
  const sehari = keluar.total / Math.max(sudah, 1)
  const estimasi = sehari * 30

  const budgetRow = getDb().prepare('SELECT nominal FROM wallet_budget WHERE jid = ?').get(m.sender)
  const budget = budgetRow?.nominal || 0

  const garis = [
    `💰 *Dompet ${m.pushName || ''} — ${NAMA_BULAN[bulan - 1]} ${y}*`,
    `_${keluar.n + masuk.n} transaksi tercatat, tanggal ikut waktu WIB_`,
    '',
    `➕ Masuk   : ${rupiah(masuk.total)} (${masuk.n}x)`,
    `➖ Keluar  : ${rupiah(keluar.total)} (${keluar.n}x)`,
    `${saldo >= 0 ? '🟢' : '🔴'} Sisa    : *${rupiah(saldo)}*`,
    `📅 Rata-rata ${rupiah(sehari)} / hari · estimasi sebulan ${rupiah(estimasi)}`,
  ]

  if (budget) {
    const persen = (keluar.total / budget) * 100
    const sisaBudget = budget - keluar.total
    garis.push(
      '',
      `🎯 Budget ${rupiah(budget)} → ${bar(persen)} ${persen.toFixed(0)}%`,
      sisaBudget >= 0
        ? `Sisa budget ${rupiah(sisaBudget)} · ${rupiah(sisaBudget / Math.max(30 - sudah, 1))} bebas dipakai per hari sisa bulan ini`
        : `Udah lewat ${rupiah(-sisaBudget)} dari target — bulan depan potong kategori terbesar.`
    )
  }

  const kat = kategoriBulanan(m.sender, mulai, habis)
  if (kat.length) {
    const terbesar = kat[0].total || 1
    garis.push(
      '',
      '*Kategori pengeluaran* (urut dari paling besar):',
      MONO(
        kat
          .slice(0, 8)
          .map((k) => `${k.kategori.padEnd(12)} ${rupiah(k.total).padStart(14)}  ${bar((k.total / terbesar) * 100)} ${((k.total / (keluar.total || 1)) * 100).toFixed(0)}%`)
          .join('\n')
      ),
      `Penyumbang terbesar: *${kat[0].kategori}* — ${((kat[0].total / (keluar.total || 1)) * 100).toFixed(0)}% dari pengeluaran bulan ini.`
    )
  } else {
    garis.push('', 'Belum ada pengeluaran bulan ini. Catat: *.pengeluaran 25rb kopi*')
  }

  garis.push(
    '',
    `_Lihat transaksi: *.dompet list_ · hapus: *.dompet hapus <id>* · target: *.dompet target 1500000* · tren: *.dompet tren*`
  )
  return potong(garis.filter((l) => l !== undefined).join('\n'))
}

function daftar(m, teks) {
  const n = Math.min(Math.max(Number(bacaJumlah(String(teks || '').split(/\s+/)[1] || '')) || 15, 1), 40)
  const rows = getDb()
    .prepare('SELECT id, jenis, jumlah, kategori, catatan, createdAt FROM wallet_entries WHERE jid = ? ORDER BY createdAt DESC, id DESC LIMIT ?')
    .all(m.sender, n)
  if (!rows.length) return `Belum ada catatan sama sekali.\nMulai: *.pengeluaran 25rb kopi pagi* atau *.pemasukan 1jt gaji*`
  const isi = rows.map((r) => {
    const t = new Date(r.createdAt).toLocaleString('id-ID', { timeZone: ZONA, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    return `${String(r.id).padStart(4)}  ${t}  ${r.jenis === 'masuk' ? '➕' : '➖'} ${rupiah(r.jumlah).padStart(13)}  ${r.catatan || r.kategori}`
  })
  return `🧾 *${rows.length} transaksi terakhir* (nomor di kiri = id buat hapus)\n\n${MONO(isi.join('\n'))}\n\nHapus: *.dompet hapus <id>* · mau lebih banyak: *.dompet list 30*`
}

function hapus(m, teks) {
  const id = Number(String(teks || '').replace(/\D/g, ''))
  if (!id) throw new Error('Tulis id-nya. Contoh: *.dompet hapus 12* (id kelihatan di *.dompet list*)')
  const info = getDb().prepare('DELETE FROM wallet_entries WHERE id = ? AND jid = ?').run(id, m.sender)
  if (!info.changes) throw new Error(`Id ${id} nggak ada di dompet kamu (atau bukan punya kamu).`)
  return `🗑️ Transaksi #${id} dihapus.`
}

function target(m, teks) {
  const mentah = String(teks || '').replace(/^target\s*/i, '').replace(/^budget\s*/i, '').trim()
  if (/^0[\D]*$/.test(mentah)) {
    getDb().prepare('DELETE FROM wallet_budget WHERE jid = ?').run(m.sender)
    return '🎯 Budget dihapus, ringkasan *.dompet* nggak lagi nampilin target.'
  }
  const nominal = bacaJumlah(mentah)
  if (!Number.isFinite(nominal) || nominal <= 0) {
    const row = getDb().prepare('SELECT nominal FROM wallet_budget WHERE jid = ?').get(m.sender)
    return row
      ? `🎯 Budget sekarang ${rupiah(row.nominal)} per bulan.\nGanti: *.dompet target 1500000* · hapus: *.dompet target 0*`
      : 'Belum ada budget. Bikin: *.dompet target 1,5jt* (rupiah per bulan)'
  }
  if (nominal > 1e12) throw new Error('Kedoian. Maks Rp1 triliun.')
  getDb()
    .prepare('INSERT INTO wallet_budget (jid, nominal, updatedAt) VALUES (?, ?, ?) ON CONFLICT(jid) DO UPDATE SET nominal = excluded.nominal, updatedAt = excluded.updatedAt')
    .run(m.sender, Math.round(nominal), Date.now())
  return `🎯 Budget bulanan disetel ke *${rupiah(nominal)}*. *.dompet* bakal nunjukin bar pemakaian + sisa jatah per hari.`
}

function tren(m) {
  const baris = []
  const sekarang = new Date()
  for (let i = 5; i >= 0; i--) {
    const tanggal = new Date(sekarang.getFullYear(), sekarang.getMonth() - i, 15)
    const { mulai, habis, y, m: bulan } = batasBulan(tanggal)
    const masuk = jumlah(m.sender, 'masuk', mulai, habis)
    const keluar = jumlah(m.sender, 'keluar', mulai, habis)
    if (!masuk.n && !keluar.n) continue
    baris.push({ label: `${NAMA_BULAN[bulan - 1].slice(0, 3)} ${String(y).slice(2)}`, masuk: masuk.total, keluar: keluar.total, netto: masuk.total - keluar.total })
  }
  if (!baris.length) return 'Belum ada data buat tren 6 bulan.'
  const terbesar = Math.max(...baris.map((b) => Math.max(b.masuk, b.keluar)), 1)
  const isi = baris.map((b) => `${b.label}  ➕${rupiah(b.masuk).padStart(12)}  ➖${rupiah(b.keluar).padStart(12)}  ${bar((b.keluar / terbesar) * 100)}`)
  const bulanNisa = baris.filter((b) => b.netto < 0).length
  return `📈 *Tren 6 bulan terakhir*\n\n${MONO(isi.join('\n'))}\n\n_${bulanNisa ? `${bulanNisa} bulan pengeluaran lebih besar dari pemasukan` : 'Semua bulan masih tertutup pemasukan'} · bar = besarnya pengeluaran dibanding bulan terbesar._`
}

const SUB = { list: daftar, hapus, del: hapus, target, budget: target, tren }

const handler = async (m, { text, command, usedPrefix }) => {
  const cmd = (command || '').toLowerCase()
  const argumen = (text || m.quoted?.text || '').trim()

  try {
    if (cmd === 'pengeluaran' || cmd === 'expense') {
      if (!argumen) return m.reply(`✍️ Contoh: *${usedPrefix}pengeluaran 25rb kopi pagi*\nKategori ditebak sendiri (makan, transport, tagihan, belanja, hiburan, kesehatan, pendidikan, sosial).`)
      const e = tambah(m, 'keluar', argumen)
      return m.reply(`${e.jumlah >= 0 ? '➖' : ''} Tercatat #${e.id}: *${rupiah(e.jumlah)}* — ${e.catatan} _(kategori: ${e.kategori})_\n\nLihat semua: *.dompet list* · ringkas: *.dompet*`)
    }
    if (cmd === 'pemasukan' || cmd === 'income') {
      if (!argumen) return m.reply(`✍️ Contoh: *${usedPrefix}pemasukan 1jt gaji*`)
      const e = tambah(m, 'masuk', argumen)
      return m.reply(`➕ Tercatat #${e.id}: *${rupiah(e.jumlah)}* — ${e.catatan} _(kategori: ${e.kategori})_`)
    }

    const pertama = (argumen.split(/\s+/)[0] || '').toLowerCase()
    if (SUB[pertama]) return m.reply(String(SUB[pertama](m, argumen)))

    // ".dompet 25000 makan" = jalan pintas .pengeluaran
    if (argumen && Number.isFinite(bacaJumlah(pertama)) && bacaJumlah(pertama) > 0) {
      const e = tambah(m, 'keluar', argumen)
      return m.reply(`➖ Tercatat #${e.id}: *${rupiah(e.jumlah)}* — ${e.catatan} _(kategori: ${e.kategori})_`)
    }

    return m.reply(ringkas(m))
  } catch (err) {
    return m.reply(`❌ ${err?.message || err}\n\nContoh:\n*${usedPrefix}pengeluaran 25rb kopi*\n*${usedPrefix}pemasukan 1jt gaji*\n*${usedPrefix}dompet list*`)
  }
}

handler.command = /^(dompet|wallet|pengeluaran|pemasukan|expense|income|catatuang)$/i
handler.help = ['pengeluaran <jumlah> [catatan]', 'pemasukan <jumlah> [catatan]', 'dompet [list|hapus|target|tren]']
handler.menuHelp = handler.help
handler.tags = ['main']
handler.category = 'main'
handler.description = 'Pencatat uang pribadi: catat pengeluaran/pemasukan, ringkasan bulanan, budget, tren'

export default handler