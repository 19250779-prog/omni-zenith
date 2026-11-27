// .khodam — cek khodam / vibe harian. Murni hash dari nomor + tanggal,
// jadi hasilnya konsisten seharian tapi beda besok. Sekadar hiburan.

import crypto from 'node:crypto'

const KHODAM = [
  'Mbah Kentir', 'Nyi Roro Kidul', 'Sunarwo Bercanda', 'Kyai Jagung', 'Eyang Garing',
  'Nyi Blorong', 'Mbah Jinem', 'Si Manis nan Galak', 'Kang Bakso', 'Danyang Sakti',
  'Mbah Sarimin', 'Nyai Upik', 'Ki Ageng Pulpen', 'Sang Raja Kantong', 'Eyang Kuntilanak',
  'Mbah Kernet', 'Nyai Melati', 'Ki Sengkol', 'Gurunya Para Pemalas', 'Mbah Turangga',
  'Nyi Larung', 'Kyai Santai', 'Si Ujud Blank', 'Danyang Penunggu WiFi', 'Mbah Bakdom',
  'Ki Komo', 'Nyai Sariawan', 'Eyang Japret', 'Sang Penjaga Indomaret', 'Mbah Kober',
  'Nyi Roro Ngambek', 'Ki Kaporit', 'Danyang Parkiran', 'Mbah Kepiting', 'Nyai Kembang',
  'Kyai Tumbler', 'Si Penunggu Kasur', 'Eyang Gendam', 'Mbah Pelayan', 'Ki Kolang-Kaling',
]

const VIBE = ['lagi wib nya rendah, hindarin debat', 'wib penuh, berani ngomong sama atasan', 'vibe ekonomis, tahan scroll keranjang', 'vibe broses, banyak ide tapi mager', 'vibe alus, orang jadi ramah ke kamu', 'vibe tanding, cocok buat olahraga', 'vibe melankolis, dengerin lagu lama aman', 'vibe fokus, ngerjain tugas beres cepet', 'vibe sosmed, banyak yang nyari kamu', 'vibe hemat energi, rebahan itu produktif']

const WARNA = ['merah bata', 'hijau matcha', 'biru denim', 'kuning kunyit', 'ungu anggur', 'putih kapuk', 'cokelat kopi', 'oranye senja', 'hitam pekat', 'tosca']

const REZEKI = ['kopi gratis dari teman', 'THR mendadak', 'diskong 50 persen', 'nemuin uang di saku celana lama', 'kena undian', 'orderan rame', 'gajian lebih awal', 'dapet diskon admin shop', 'dikasih makanan tetangga', 'cashback aplikasi']

const PANTUN = [
  'Jalan-jalan ke kota Bandung|Jangan lupa beli roti|Kalau kamu lagi banyak tanggung|Khodam ikut bantu beri',
  'Pisang goreng hangat-hangat|Dimakan pagi sama teh|Sabar sedikit jangan cepat|Rezekimu lagi dijahit',
  'Beli batik di pasar baru|Batik tulis warnanya biru|Nggak usah buru-buru|Hari ini kamu lagi ditolong isu',
  'Hujan rintik di jalan raya|Payung lupa dibawa kawan|Tenang saja, khodammu gagah|Yang berat jadi ringan nanti',
]

const ANGKA = (seed, max) => Number(`0x${crypto.createHash('md5').update(seed).digest('hex').slice(0, 6)}`) % max

const tanggalIni = () => new Date().toISOString().slice(0, 10)

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const target = m.mentionedJid?.length ? m.mentionedJid[0] : (text.trim() ? null : m.sender)
  const nama = m.mentionedJid?.length
    ? conn?.getName?.(m.mentionedJid[0]) || 'orang itu'
    : text.trim() || (m.pushName ? m.pushName : 'kamu')

  const seed = target || String(text).toLowerCase() || m.sender
  if (!seed) return m.reply(`Contoh: *${usedPrefix + command}* atau *${usedPrefix + command} @someone*`)

  const hari = tanggalIni()
  const khodam = KHODAM[ANGKA(`${seed}${hari}`, KHODAM.length)]
  const vibe = VIBE[ANGKA(`${seed}vibe${hari}`, VIBE.length)]
  const warna = WARNA[ANGKA(`${seed}warna${hari}`, WARNA.length)]
  const rezeki = REZEKI[ANGKA(`${seed}rezeki${hari}`, REZEKI.length)]
  const pantun = PANTUN[ANGKA(`${seed}pantun${hari}`, PANTUN.length)]
  const tingkat = 42 + ANGKA(`${seed}tingkat${hari}`, 58)
  const hoki = 1 + ANGKA(`${seed}hoki${hari}`, 9)

  return m.reply(
    [
      `🔮 *Cek khodam — ${nama}*`,
      `_dibaca ${hari.replace(/-/g, '/')} · hasil ini buat hari ini doang_`,
      '',
      `🧿 Khodam: *${khodam}*`,
      `📊 Tingkat kesaktian: *${tingkat}/100*`,
      `✨ Vibe: ${vibe}`,
      `🎨 Warna hoki: ${warna}`,
      `🍀 Angka keberuntungan: ${[hoki, (hoki + 3) % 10, (hoki * 2) % 10].join(' · ')}`,
      `💰 Rezeki hari ini: ${rezeki}`,
      '',
      `_${pantun.split('|').join('\n')}_`,
      '',
      '⚠️ Cuma buat seru-seruan ya, bukan ramalan beneran.',
    ].join('\n')
  )
}

handler.command = /^(khodam|vibe|vibeharian|cekkhodam|todak)$/i
handler.help = ['khodam', 'khodam @user', 'vibe']
handler.menuHelp = handler.help
handler.tags = ['game', 'others']
handler.category = 'game'
handler.description = 'Cek khodam, vibe, warna hoki, dan pantun harian (hiburan)'

export default handler