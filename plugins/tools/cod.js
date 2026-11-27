// .cod — cek risiko penipuan transaksi COD / beli online.
// Pendeteksi pola bahasa iklan + pengecekan format nomor rekening/HP. Tanpa API.

const TANDABAHAYA = [
  [/transfer\s*(dulu|di\s*muka|sebelum|ongkir|dp)/i, 26, 'minta transfer sebelum barang diterima'],
  [/bayar\s*(di\s*muka|muka|awal|dp)/i, 24, 'ada pembayaran di muka'],
  [/(kode|otp)\s*(verifikasi|minta|kirim)/i, 30, 'minta kode OTP — pola takeover akun'],
  [/minta\s*(foto|scan)\s*(ktp|kk|selfie)/i, 22, 'ngumpulin data pribadi (KTP/selfie)'],
  [/rekening\s*(bersama\s*)?(dulu|ke\s*rekening\s*saya)/i, 20, 'arah transfer ke rekening pribadi'],
  [/(murah\s*banget|harga\s*miring|diskon\s*\d{2}\s*%)/i, 12, 'harga jauh di bawah pasar'],
  [/lelang|sisa\s*expor|sisa\s*proyek|sitaan/i, 16, 'pola "lelang/sitaan" yang sering dipakai penipu'],
  [/(wa|wm|chat)\s*(only|saja|aja)\s*no\s*call/i, 10, 'cuma mau chat, nggak bisa dihubungi langsung'],
  [/akun\s*baru|belum\s*sebulan|baru\s*buat/i, 14, 'akun penjual baru dibuat'],
  [/(link|url)\s*(pembayaran|bayar|payment)/i, 18, 'kirimin link pembayaran sendiri'],
  [/biaya\s*(admin|pajak)\s*(dulu|di\s*muka)/i, 20, 'minta biaya admin/pajak sebelum barang keluar'],
  [/(paket|barang)\s*(ditahan|ditahan\s*jasa\s*ekspedisi|tidak\s*bisa\s*dibuka)/i, 18, 'ancaman paket ditahan — pola pemungutan liar'],
  [/janji\s*garansi\s*(seumur\s*hidup|100\s*%)/i, 10, 'garansi berlebihan, nggak masuk akal'],
  [/(terima\s*titip|tt)\s*(slot|dp\s*)?\d{5,}/i, 15, 'skema terima titip bayar di depan'],
]

const TANDAAMAN = [
  [/rekber|rek\s*ber|rekening\s*bersama/i, 14, 'pakai rekber/rekening bersama'],
  [/(bisa|boleh)\s*(buka|cek)\s*(paket|barang)\s*(di\s*depan|didepan)/i, 18, 'kurir boleh buka paket di depan pembeli'],
  [/garansi\s*(toko|resmi|garansi\s*resmi)|service\s*center/i, 10, 'ada garansi resmi'],
  [/(testimoni|review)\s*\d+|ribuan\s*(review|testimoni)/i, 8, 'punya testimoni dengan angka'],
  [/(shopee|tokopedia|lazada|bukalapak)\s*(link|tautan)?/i, 12, 'transaksi lewat marketplace (ada escrow)'],
  [/cod\s*resmi|bayar\s*di\s*tempat\s*resmi/i, 16, 'COD resmi lewat ekspedisi'],
  [/(nomor|hp|wa)\s*(saya|kami|penjual)?\s*\d{8,}/i, 4, 'nomor kontak jelas'],
]

const BANK = [
  { nama: 'BCA', panjang: [15, 16], awalan: ['126', '512', '39', '45', '604', '888'] },
  { nama: 'BRI', panjang: [15], awalan: ['0', '53', '7'] },
  { nama: 'BNI', panjang: [10, 11, 12, 13, 14], awalan: ['88', '8', '03'] },
  { nama: 'Mandiri', panjang: [13, 14, 15, 16], awalan: ['1', '88', '0'] },
]

const OPERATOR = {
  '0811': 'Telkomsel (simPATI/Kartu As)', '0812': 'Telkomsel', '0813': 'Telkomsel', '0821': 'Telkomsel',
  '0822': 'Telkomsel', '0823': 'Telkomsel', '0851': 'Telkomsel (As)', '0852': 'Telkomsel (As)', '0853': 'Telkomsel (As)',
  '0814': 'Indosat', '0815': 'Indosat', '0816': 'Indosat', '0855': 'Indosat', '0856': 'Indosat', '0857': 'Indosat', '0858': 'Indosat',
  '0817': 'XL', '0818': 'XL', '0819': 'XL', '0859': 'XL', '0877': 'XL (Xpri)', '0878': 'XL (Xpri)',
  '0895': 'Three', '0896': 'Three', '0897': 'Three', '0898': 'Three', '0899': 'Three',
  '0881': 'Smartfren', '0882': 'Smartfren', '0883': 'Smartfren', '0884': 'Smartfren', '0885': 'Smartfren', '0886': 'Smartfren',
  '0801': 'panggilan tetap', '021': 'Jakarta (nomor tetap)', '022': 'Bandung (nomor tetap)', '031': 'Surabaya (nomor tetap)',
}

const angka = (s) => String(s || '').replace(/\D/g, '')

function cekNomor(n) {
  const d = angka(n)
  if (!d) return null

  if (d.length >= 10 && d.length <= 16 && /^(6|8|9|4|1|3)/.test(d)) {
    const kandidat = BANK.filter((b) => b.panjang.includes(d.length))
    const cocok = kandidat.find((b) => b.awalan.some((a) => d.startsWith(a)))
    return {
      jenis: 'rekening',
      teks: `${d.length} digit${cocok ? ` — kemungkinan *${cocok.nama}*` : ' — formatnya nggak cocok sama pola BCA/BRI/BNI/Mandiri, hati-hati'}`,
      catatan: cocok
        ? `Nama di rekening *wajib* sama dengan nama penjual. Kalau beda (apalagi atas nama orang lain + alasan "lagi di luar kota"), itu red flag besar.`
        : 'Cek manual di m-banking: transfer Rp10 rupiah buat lihat nama pemiliknya.',
    }
  }

  const pref4 = d.slice(0, 4)
  const pref3 = d.slice(0, 3)
  const operator = OPERATOR[pref4] || OPERATOR[pref3]

  if (/^0?8/.test(d)) {
    return {
      jenis: 'hp',
      teks: `${operator ? `kemungkinan operator *${operator}*` : 'nomor seluler (prefix nggak dikenal)'} · ${d.length} digit`,
      catatan: 'Nomor aktif ≠ penjual jujur. Cek juga: foto profil WA, pernah dipakai laporan penipuan, dan apakah bisa ditelepon.',
    }
  }

  return { jenis: 'lain', teks: `kelihatan nomor tapi formatnya aneh (${d.length} digit)`, catatan: 'Kalau ini nomor rekening, pastiin panjangnya 10-16 digit.' }
}

function skor(teks) {
  const bahaya = []
  const aman = []

  for (const [re, poin, alasan] of TANDABAHAYA) if (re.test(teks)) bahaya.push({ poin, alasan })
  for (const [re, poin, alasan] of TANDAAMAN) if (re.test(teks)) aman.push({ poin, alasan })

  const kotor = bahaya.reduce((t, b) => t + b.poin, 0)
  const bersih = aman.reduce((t, b) => t + b.poin, 0)
  const nilai = kotor || bersih ? Math.max(0, Math.min(100, Math.round(kotor * 2.2 - bersih * 0.8))) : 30

  return { nilai, bahaya, aman, kotor, bersih, kosong: !kotor && !bersih }
}

const level = (r) => (r.kosong
  ? '⚪ TEKSNYA NGGAK CUKUP — nggak ada sinyal yang bot kenal, bukan berarti aman'
  : r.nilai >= 70 ? '🔴 BERBAHAYA — jangan transfer apa pun'
    : r.nilai >= 45 ? '🟠 WASPADA — banyak tanda nggak beres'
      : r.nilai >= 25 ? '🟡 CUPLAK-CUPLIK — cek lagi sebelum deal'
      : '🟢 KECIL KEMUNGKINAN TIPU — tetap pakai COD resmi')

const CHECKLIST = [
  'Transaksi lewat marketplace atau ekspedisi resmi (kurir pegang uang, bukan transfer).',
  'Nama pemilik rekening = nama penjual di iklan. Kalau beda, tolak.',
  'Jangan pernah buka link pembayaran yang dikirim penjual.',
  'Jangan pernah kasih kode OTP, bahkan kalau yang minta ngaku kurir/bank.',
  'Cek harga pasar: selisih lebih 30% dari harga wajar = pancingan.',
  'Video unboxing dari stok *barang yang sama*, bukan video katalog.',
  'Catatan & resi difoto sebelum dibuka; rekam video buka paket.',
  'Kalau barang elektronik: cek IMEI/serial di situs resmi sebelum bayar.',
  'Simpan chat & iklan asli (screenshot) buat laporan kalau ketipu.',
  'Lapor: Patroli Siber Polri, marketplace, atau call center bank (rekening bisa dibekukan).',
]

const handler = async (m, { args, usedPrefix, command, text }) => {
  const sub = (args[0] || '').toLowerCase()
  const isi = String(text || args.join(' '))

  if (!sub || sub === 'bantu') {
    return m.reply(
      `🛡️ *Anti-penipuan COD / beli online*\n\n` +
        `Pakai:\n` +
        `• *${usedPrefix + command} cek <tempel teks iklan/chat>* → bot nilai risikonya\n` +
        `• *${usedPrefix + command} nomor <no. rekening>* → cek format & indikasi bank\n` +
        `• *${usedPrefix + command} hp <08xxx>* → cek prefix operator\n` +
        `• *${usedPrefix + command} checklist* → ${CHECKLIST.length} aturan wajib\n\n` +
        `Contoh:\n*${usedPrefix + command} cek iPhone 11 mulus 2 juta transfer dp dulu ya bro*`
    )
  }

  if (sub === 'checklist') return m.reply(`✅ *Checklist sebelum COD*\n\n${CHECKLIST.map((c, i) => `${i + 1}. ${c}`).join('\n')}`)

  if (sub === 'nomor' || sub === 'rek' || sub === 'hp' || sub === 'telp') {
    const n = args.slice(1).join('')
    if (n.replace(/\D/g, '').length < 6) return m.reply(`Kirim nomornya. Contoh: *${usedPrefix}${command} nomor 8880123456789*`)
    const hasil = cekNomor(n)
    return m.reply(`🔎 *Analisis nomor*\n${hasil.teks}\n\n💡 ${hasil.catatan}\n\n_Ini pengecekan format, bukan verifikasi kepemilikan. Yang paling pasti: transfer Rp10 dan cocokkan nama._`)
  }

  const target = sub === 'cek' ? isi.slice(isi.toLowerCase().indexOf('cek') + 3) : isi
  if (target.trim().length < 12) return m.reply(`Teks iklannya pendek banget. Contoh:\n*${usedPrefix}${command} cek jual ps5 3 juta, dp dulu 500rb, transfer sebelum dikirim*`)

  const r = skor(target)

  return m.reply(
    [
      `🛡️ *Skor risiko: ${r.nilai}/100*`,
      level(r),
      '',
      r.bahaya.length ? `⚠️ *Tanda bahaya (${r.bahaya.length}):*` : '✅ Tidak ada frasa berbahaya yang dikenal bot',
      ...r.bahaya.map((b) => `• ${b.alasan} (+${b.poin})`),
      r.aman.length ? `\n💚 *Sinyal aman:*` : '',
      ...r.aman.map((b) => `• ${b.alasan} (-${b.poin})`),
      '',
      `*Yang harus dilakukan:*`,
      ...CHECKLIST.slice(0, 4).map((c, i) => `${i + 1}. ${c}`),
      '',
      `_Bot cuma baca pola bahasa. Nggak bisa mastiin siapa pun jujur._`,
    ].join('\n').slice(0, 3800)
  )
}

handler.command = /^(cod|anticod|cekpenipu|penipu|risikocod)$/i
handler.help = ['cod checklist', 'cod cek <teks iklan>', 'cod nomor <norek>', 'cod hp <08xxx>']
handler.menuHelp = handler.help
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Nilai risiko penipuan dari teks iklan COD + cek format nomor rekening/HP'

export default handler