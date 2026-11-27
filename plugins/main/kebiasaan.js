/**
 * Omni Zenith — pelacak kebiasaan (habit tracker).
 * Semua riwayat masuk SQLite (tabel habit_items + habit_logs) jadi streak
 * tetap nyambung walau bot restart atau ganti HP.
 * Hitung "hari ini" pakai WIB, bukan jam server.
 *
 * .kebiasaan                      daftar semua kebiasaan + streak
 * .kebiasaan tambah olahraga 5    bikin kebiasaan (5 = target per minggu)
 * .kebiasaan catat olahraga       centang hari ini
 * .kebiasaan lihat olahraga       grid 21 hari terakhir
 * .kebiasaan stats                rekap semua kebiasaan
 */

import { getDb } from '../../core/sqlite.js'

const BATAS = 3500
const ZONA = 'Asia/Jakarta'
const MAKS_KEBIASAAN = 40
const HARI_GRID = 21
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

function potong(s) {
  return s.length > BATAS ? `${s.slice(0, BATAS)}\n… _(dipotong)_` : s
}

const tanggalWIB = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: ZONA })

// tanggal n hari yang lalu (n=0 → hari ini), dihitung dalam WIB
const hariKe = (n) => tanggalWIB(Date.now() - n * 86400000)

function labelTanggal(t) {
  const d = new Date(`${t}T12:00:00Z`)
  return `${d.getUTCDate()} ${BULAN_PENDEK[d.getUTCMonth()]}`
}

function bar(isi, total = 7) {
  const n = Math.max(0, Math.min(total, isi))
  return '▓'.repeat(n) + '░'.repeat(total - n)
}

function daftarKebiasaan(jid) {
  return getDb().prepare('SELECT * FROM habit_items WHERE jid = ? ORDER BY id').all(jid)
}

function logSet(habitId) {
  return new Set(getDb().prepare('SELECT tanggal FROM habit_logs WHERE habitId = ?').all(habitId).map((r) => r.tanggal))
}

// streak berjalan: hari ini belum dicatat boleh, asal kemarin nyambung
function streakJalan(set) {
  let i = set.has(hariKe(0)) ? 0 : 1
  let jalan = 0
  while (i < 500 && set.has(hariKe(i))) {
    jalan++
    i++
  }
  return jalan
}

function streakTerbaik(habitId) {
  const rows = getDb().prepare('SELECT tanggal FROM habit_logs WHERE habitId = ? ORDER BY tanggal').all(habitId)
  let terbaik = 0
  let jalan = 0
  let prev = null
  for (const r of rows) {
    const d = new Date(`${r.tanggal}T12:00:00Z`)
    jalan = prev && d - prev === 86400000 ? jalan + 1 : 1
    if (jalan > terbaik) terbaik = jalan
    prev = d
  }
  return terbaik
}

function jumlahLog(habitId, hari) {
  const mulai = tanggalWIB(Date.now() - (hari - 1) * 86400000)
  return getDb()
    .prepare('SELECT COUNT(*) AS n FROM habit_logs WHERE habitId = ? AND tanggal >= ?')
    .get(habitId, mulai).n
}

function cariKebiasaan(jid, nama) {
  const semua = daftarKebiasaan(jid)
  if (!semua.length) return { pesan: 'Belum ada kebiasaan sama sekali.\nContoh: *.kebiasaan tambah olahraga 5*' }
  const q = String(nama || '').trim().toLowerCase()
  if (!q) return { pesan: 'Sebut nama kebiasaannya.\nContoh: *.kebiasaan catat olahraga*' }
  const pas = semua.find((h) => h.nama.toLowerCase() === q)
  if (pas) return { item: pas }
  const dekat = semua.filter((h) => h.nama.toLowerCase().includes(q) || q.includes(h.nama.toLowerCase()))
  if (dekat.length === 1) return { item: dekat[0] }
  if (dekat.length > 1) return { pesan: `Maksudnya yang mana: ${dekat.map((d) => d.nama).join(' / ')}?` }
  const mirip = semua
    .map((h) => ({ h, skor: h.nama.toLowerCase().split(/\s+/).filter((k) => q.includes(k) || k.includes(q)).length }))
    .filter((x) => x.skor)
    .sort((a, b) => b.skor - a.skor)[0]
  return { pesan: `Kebiasaan "${nama}" nggak ditemukan.${mirip ? `\nMungkin maksud: *${mirip.h.nama}*` : ''}\nCek daftar: *.kebiasaan*` }
}

function tambah(m, teks) {
  const jid = m.sender
  const semua = daftarKebiasaan(jid)
  if (semua.length >= MAKS_KEBIASAAN) return `🚫 Maksimal ${MAKS_KEBIASAAN} kebiasaan per orang.`

  const potongan = String(teks || '').trim().split(/\s+/)
  let target = 7
  const akhir = Number(potongan[potongan.length - 1])
  if (potongan.length > 1 && akhir >= 1 && akhir <= 7 && /^\d$/.test(potongan[potongan.length - 1])) {
    target = akhir
    potongan.pop()
  }
  const nama = potongan.join(' ')
  if (!nama) return 'Contoh: *.kebiasaan tambah baca buku 5*\nAngka terakhir = berapa kali seminggu (1–7, boleh dikosongkan = 7).'

  const ada = semua.find((h) => h.nama.toLowerCase() === nama.toLowerCase())
  if (ada) return `✅ *${ada.nama}* udah ada (target ${ada.targetMingguan}x/minggu). Langsung catat: *.kebiasaan catat ${ada.nama.toLowerCase()}*`

  getDb()
    .prepare('INSERT INTO habit_items (jid, nama, targetMingguan, createdAt) VALUES (?, ?, ?, ?)')
    .run(jid, nama, target, Date.now())
  return `➕ Kebiasaan baru: *${nama}*\n🎯 Target ${target}x seminggu. Catat tiap hari pakai *.kebiasaan catat ${nama.toLowerCase()}*`
}

function catat(m, teks, jenis = 'isi') {
  const { item, pesan } = cariKebiasaan(m.sender, teks)
  if (pesan) return pesan
  const db = getDb()
  const tanggal = hariKe(0)
  if (jenis === 'batal') {
    const info = db.prepare('DELETE FROM habit_logs WHERE habitId = ? AND tanggal = ?').run(item.id, tanggal)
    return info.changes
      ? `↩️ Centang *${item.nama}* hari ini dibatalin. Streak sekarang ${streakJalan(logSet(item.id))} hari.`
      : `*${item.nama}* memang belum dicatat hari ini.`
  }
  const info = db
    .prepare('INSERT OR IGNORE INTO habit_logs (habitId, jid, tanggal, createdAt) VALUES (?, ?, ?, ?)')
    .run(item.id, m.sender, tanggal, Date.now())
  const set = logSet(item.id)
  const jalan = streakJalan(set)
  const minggu = [...Array(7)].reduce((n, _, i) => n + (set.has(hariKe(i)) ? 1 : 0), 0)
  if (!info.changes) return `ℹ️ *${item.nama}* udah dicatat hari ini. Jalan *${jalan}* hari.`
  const capai = minggu >= item.targetMingguan ? `\n🎉 Target minggu ini udah kecapai (${minggu}/${item.targetMingguan}).` : ''
  return [
    `✅ *${item.nama}* dicatat (${labelTanggal(tanggal)}).`,
    `🔥 Streak: ${jalan} hari berturut-turut`,
    `📅 Minggu ini: ${bar(minggu)} ${minggu}/${item.targetMingguan}${capai}`,
  ].join('\n')
}

function list(m) {
  const semua = daftarKebiasaan(m.sender)
  if (!semua.length) {
    return [
      '🧾 *Kebiasaan belum ada.*',
      '',
      'Mulai: *.kebiasaan tambah olahraga 5*',
      'Lalu tiap hari: *.kebiasaan catat olahraga*',
      '',
      '_Cocok buat yang lagi nyicel: baca, nulis, olahraga, minum air, coding._',
    ].join('\n')
  }
  const baris = semua.map((h) => {
    const set = logSet(h.id)
    const minggu = [...Array(7)].reduce((n, _, i) => n + (set.has(hariKe(i)) ? 1 : 0), 0)
    const jalan = streakJalan(set)
    const nama = h.nama.length > 18 ? `${h.nama.slice(0, 17)}…` : h.nama
    return `${nama.padEnd(19)}${bar(minggu, Math.max(7, h.targetMingguan))} ${String(minggu).padStart(2)}/${h.targetMingguan}  🔥${jalan}`
  })
  return potong([
    `🧾 *${semua.length} kebiasaan* — ${new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: ZONA })}`,
    '',
    '```' + baris.join('\n') + '```',
    '',
    baris.some((b) => b.includes('🔥0'))
      ? '💡 Ada yang streak-nya putus. Centang: *.kebiasaan catat <nama>*'
      : '💪 Semua streak masih jalan.',
    '',
    '_Detail: .kebiasaan lihat <nama> · hapus: .kebiasaan hapus <nama>_',
  ].join('\n'))
}

function lihat(m, teks) {
  const { item, pesan } = cariKebiasaan(m.sender, teks)
  if (pesan) return pesan
  const set = logSet(item.id)
  const tanggal = [...Array(HARI_GRID)].map((_, i) => hariKe(HARI_GRID - 1 - i))
  const baris = []
  for (let i = 0; i < tanggal.length; i += 7) {
    const bagian = tanggal.slice(i, i + 7)
    const sel = bagian.map((t) => (set.has(t) ? '▓' : '·')).join(' ')
    baris.push(`${labelTanggal(bagian[0])}–${labelTanggal(bagian[6])}  ${sel}  ${bagian.filter((t) => set.has(t)).length}/7`)
  }
  const jalan = streakJalan(set)
  const total = getDb().prepare('SELECT COUNT(*) AS n FROM habit_logs WHERE habitId = ?').get(item.id).n
  const tigaPuluh = jumlahLog(item.id, 30)
  return [
    `📆 *${item.nama}* — ${HARI_GRID} hari terakhir`,
    '```' + baris.join('\n') + '```',
    '',
    `🔥 Streak sekarang : ${jalan} hari`,
    `🏅 Streak terbaik  : ${Math.max(streakTerbaik(item.id), jalan)} hari`,
    `🎯 Target          : ${item.targetMingguan}x seminggu (minggu ini ${[...Array(7)].reduce((n, _, i) => n + (set.has(hariKe(i)) ? 1 : 0), 0)})`,
    `📊 30 hari terakhir: ${tigaPuluh}x (${Math.round((tigaPuluh / 30) * 100)}%)`,
    `🧮 Total catatan   : ${total} sejak ${labelTanggal(tanggalWIB(item.createdAt))}`,
    '',
    `Catat: *.kebiasaan catat ${item.nama.toLowerCase()}* · batal: *.kebiasaan batal ${item.nama.toLowerCase()}*`,
  ].join('\n')
}

function hapus(m, teks) {
  const { item, pesan } = cariKebiasaan(m.sender, teks)
  if (pesan) return pesan
  const db = getDb()
  const riwayat = db.prepare('SELECT COUNT(*) AS n FROM habit_logs WHERE habitId = ?').get(item.id).n
  db.transaction(() => {
    db.prepare('DELETE FROM habit_logs WHERE habitId = ?').run(item.id)
    db.prepare('DELETE FROM habit_items WHERE id = ? AND jid = ?').run(item.id, m.sender)
  })()
  return `🗑️ Kebiasaan *${item.nama}* dihapus bareng ${riwayat} catatan riwayat.`
}

function stats(m) {
  const semua = daftarKebiasaan(m.sender)
  if (!semua.length) return 'Belum ada kebiasaan. Bikin dulu: *.kebiasaan tambah membaca*'
  const ringkas = semua.map((h) => ({ h, set: logSet(h.id) }))
  const totalCatatan = ringkas.reduce((n, x) => n + x.set.size, 0)
  const terbaik = ringkas.reduce(
    (a, x) => (x.set.size > (a?.set.size || 0) ? x : a),
    ringkas[0]
  )
  const palingPanjang = ringkas.reduce((a, x) => (Math.max(streakTerbaik(x.h.id), streakJalan(x.set)) > a.skor ? { nama: x.h.nama, skor: Math.max(streakTerbaik(x.h.id), streakJalan(x.set)) } : a), { nama: '-', skor: 0 })
  const jalanSekarang = ringkas.reduce((n, x) => n + (x.set.has(hariKe(0)) ? 1 : 0), 0)
  const bulan = ringkas.reduce((n, x) => n + jumlahLog(x.h.id, 30), 0)
  return potong([
    '📊 *Rekap kebiasaan*',
    '',
    `Kebiasaan aktif : ${semua.length}`,
    `Sentuh hari ini : ${jalanSekarang}/${semua.length}`,
    `Total catatan   : ${totalCatatan}`,
    `30 hari terakhir: ${bulan} catatan (${Math.round((bulan / (30 * semua.length)) * 100)}% konsisten)`,
    palingPanjang.skor > 1 ? `Streak terbaik  : ${palingPanjang.nama} — ${palingPanjang.skor} hari` : '',
    `Paling sering   : ${terbaik.h.nama} (${terbaik.set.size}x)`,
    '',
    '_Konsistensi > sempurna. Yang penting jangan putus streak._',
    'Lihat detail: *.kebiasaan lihat <nama>*',
  ].filter(Boolean).join('\n'))
}

const SUB = {
  tambah: { fn: tambah, kira: 'tambah <nama> [target seminggu]' },
  bikin: { fn: tambah, kira: 'bikin <nama> [target]' },
  add: { fn: tambah, kira: 'add <nama> [target]' },
  catat: { fn: (m, t) => catat(m, t, 'isi'), kira: 'catat <nama>' },
  done: { fn: (m, t) => catat(m, t, 'isi'), kira: 'done <nama>' },
  check: { fn: (m, t) => catat(m, t, 'isi'), kira: 'check <nama>' },
  centang: { fn: (m, t) => catat(m, t, 'isi'), kira: 'centang <nama>' },
  batal: { fn: (m, t) => catat(m, t, 'batal'), kira: 'batal <nama>' },
  undo: { fn: (m, t) => catat(m, t, 'batal'), kira: 'undo <nama>' },
  lihat: { fn: lihat, kira: 'lihat <nama>' },
  detail: { fn: lihat, kira: 'detail <nama>' },
  hapus: { fn: hapus, kira: 'hapus <nama>' },
  del: { fn: hapus, kira: 'del <nama>' },
  list: { fn: list, kira: 'list' },
  stats: { fn: stats, kira: 'stats' },
  rekap: { fn: stats, kira: 'rekap' },
  stat: { fn: stats, kira: 'stat' },
  streak: { fn: (m, t) => (t ? lihat(m, t) : stats(m)), kira: 'streak [nama]' },
}

const handler = async (m, { text, command, usedPrefix }) => {
  const bagian = String(text || '').trim().split(/\s+/)
  const anak = (bagian[0] || '').toLowerCase()
  const sisa = bagian.slice(1).join(' ')

  try {
    if (!anak) return m.reply(list(m))
    if (SUB[anak]) return m.reply(SUB[anak].fn(m, sisa))
    // ".kebiasaan baca buku" (tanpa subcommand) = langsung buka detail
    const { item, pesan } = cariKebiasaan(m.sender, text)
    return m.reply(item ? lihat(m, item.nama) : `${list(m)}\n\n_${pesan}_`)
  } catch (err) {
    return m.reply(`❌ ${err?.message || err}\n\nContoh: *${usedPrefix}${command} tambah olahraga 5*`)
  }
}

handler.command = /^(kebiasaan|habit|streak|tracking)$/i
handler.help = ['kebiasaan', 'kebiasaan tambah <nama> [target]', 'kebiasaan catat <nama>']
handler.menuHelp = handler.help
handler.tags = ['main']
handler.category = 'main'
handler.description = 'Pelacak kebiasaan harian: streak, target mingguan, grid 21 hari, rekap bulanan'

export default handler