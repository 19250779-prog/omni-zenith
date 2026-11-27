// .darurat — nomor telepon darurat Indonesia.
// .faskes — cari rumah sakit/klinik/apotek terdekat (OpenStreetMap, tanpa API key).

import { fetchBuffer } from '../../lib/http.js'

const UA = 'QiroAI/1.0 (bot edukasi, kontak lewat .feedback)'

const NOMOR = [
  { n: '112', l: 'Nomor darurat nasional (polisi, ambulans, damkar, SAR)', c: 'Bisa dari HP tanpa pulsa dan tanpa sinyal operator lain. Mulai dari sini kalau bingung.' },
  { n: '110', l: 'Polisi / SPKT', c: 'Kejahatan, kecelakaan, kehilangan, laporan polisi.' },
  { n: '119', l: 'Ambulans & krisis kesehatan', c: 'Gratis. Kalau Gawat Darurat, sebut lokasi lengkap + patokan.' },
  { n: '113', l: 'Pemadam kebakaran (Damkar)', c: 'Beberapa daerah pakai 113, sebagian pakai 112. Coba 112 kalau nggak nyambung.' },
  { n: '115', l: 'BASARNAS — pencarian & penyelamatan', c: 'Orang hilang, bencana, kecelakaan laut/pegunungan.' },
  { n: '129', l: 'SAPA Perempuan & Anak (KemenPPPA)', c: 'Kekerasan dalam rumah tangga, kekerasan anak, perdagangan orang.' },
  { n: '184', l: 'BNN — laporan narkoba', c: 'Laporan peredaran atau rehabilitasi.' },
  { n: '123', l: 'PLN — gangguan listrik', c: 'Listrik padam, kabel putus, meteran bermasalah.' },
  { n: '119 ekst. 8', l: 'Layanan kesehatan 24 jam', c: 'Tanya prosedur rujukan & rumah sakit rujukan.' },
  { n: '021-8005909', l: 'NTMC Polri — info lalu lintas', c: 'Cek jalan ditutup, macet, kecelakaan di jalur utama.' },
  { n: '112 lalu sebut "BPBD"', l: 'Badan Penanggulangan Bencana Daerah', c: 'Banjir, longsor, gempa. Nomor BPBD tiap kota beda, operator 112 bisa sambungkan.' },
]

const JENIS_FASKES = {
  rs: ['hospital', 'Klinik'],
  rumahsakit: ['hospital'],
  klinik: ['clinic'],
  apotek: ['pharmacy'],
  apothecary: ['pharmacy'],
  dokter: ['doctors', 'clinic'],
  pusk: ['clinic', 'doctors'],
}

const LABEL = { hospital: 'Rumah sakit', clinic: 'Klinik / puskesmas', doctors: 'Praktik dokter', pharmacy: 'Apotek' }

function haversine(a, b, c, d) {
  const r = (x) => (x * Math.PI) / 180
  const dk = r(c - a)
  const bt = r(d - b)
  const h = Math.sin(dk / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(bt / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

async function cariTempat(q) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&q=${encodeURIComponent(q)}`
  const { buffer } = await fetchBuffer(url, { timeout: 15000, maxBytes: 400000, headers: { 'user-agent': UA, accept: 'application/json' } })
  const data = JSON.parse(buffer.toString('utf8'))
  if (Array.isArray(data) && data.length) return { lat: Number(data[0].lat), lon: Number(data[0].lon), nama: data[0].display_name.split(',').slice(0, 3).join(', ') }

  // fallback: photon (juga OpenStreetMap, beda server)
  const b = await fetchBuffer(`https://photon.komoot.io/api/?limit=1&q=${encodeURIComponent(q)}`, { timeout: 15000, maxBytes: 400000, headers: { 'user-agent': UA } })
  const f = JSON.parse(b.buffer.toString('utf8'))?.features?.[0]
  if (!f?.geometry?.coordinates?.length) throw new Error(`lokasi "${q}" nggak ketemu di peta`)
  const [lon, lat] = f.geometry.coordinates
  const p = f.properties || {}
  return { lat, lon, nama: [p.name, p.city, p.state].filter(Boolean).join(', ') }
}

const CERMIN = ['https://overpass-api.de/api/interpreter', 'https://lz4.overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']

async function cariFaskes(lat, lon, amenities, radius) {
  const tanya = `[out:json][timeout:25];nwr[amenity~"^(${amenities.join('|')})$"](around:${radius},${lat},${lon});out center tags 40;`
  let error = null

  for (const dasar of CERMIN) {
    try {
      const { buffer } = await fetchBuffer(`${dasar}?data=${encodeURIComponent(tanya)}`, {
        timeout: 40000,
        maxBytes: 6 * 1024 * 1024,
        headers: { 'user-agent': UA },
      })
      const data = JSON.parse(buffer.toString('utf8'))
      return (data.elements || []).map((e) => {
        const t = e.tags || {}
        const la = e.lat ?? e.center?.lat
        const lo = e.lon ?? e.center?.lon
        return {
          nama: t.name || t['name:id'] || LABEL[t.amenity] || 'tanpa nama',
          jenis: LABEL[t.amenity] || t.amenity,
          telepon: t.phone || t['contact:phone'] || null,
          alamat: [t['addr:street'], t['addr:subdistrict'], t['addr:city']].filter(Boolean).join(' · ') || null,
          jarak: Number.isFinite(la) && Number.isFinite(lo) ? haversine(lat, lon, la, lo) : null,
          peta: Number.isFinite(la) && Number.isFinite(lo) ? `https://maps.google.com/?q=${la},${lo}` : null,
        }
      })
    } catch (err) {
      error = err
    }
  }

  throw error || new Error('peta lagi sibuk')
}

const handler = async (m, { args, usedPrefix, command }) => {
  const sub = (args[0] || '').toLowerCase()

  if (command === 'darurat') {
    const kata = args.join(' ').toLowerCase()
    const cocok = kata ? NOMOR.filter((x) => `${x.l} ${x.n}`.toLowerCase().includes(kata)) : []
    const daftar = (cocok.length ? cocok : NOMOR).slice(0, 12)

    return m.reply(
      [
        `🚨 *Nomor darurat${kata ? ` — ${kata}` : ''}*`,
        ...daftar.map((x) => `• *${x.n}* — ${x.l}\n  _${x.c}_`),
        '',
        `💡 ${cocok.length ? 'Butuh yang lain: ' : ''}*${usedPrefix}darurat* → semua nomor`,
        '_112 berlaku nasional, gratis, tanpa pulsa. Simpan juga nomor polsek & puskesmas daerahmu._',
      ].join('\n').slice(0, 3800)
    )
  }

  const teks = args.join(' ').trim()
  if (!teks) {
    return m.reply(
      `🏥 *Cari fasilitas kesehatan terdekat*\n\n` +
        `Format: *${usedPrefix}${command} <jenis> <kota/alamat>*\n` +
        `Jenis: ${Object.keys(JENIS_FASKES).join(', ')}\n\n` +
        `Contoh:\n` +
        `• *${usedPrefix}${command} rs bekasi*\n` +
        `• *${usedPrefix}${command} apotek jalan diponegoro bandung*\n` +
        `• *${usedPrefix}${command} klinik -6.2088,106.8456 3* → koordinat + radius km\n\n` +
        `Data dari OpenStreetMap, jadi nomor teleponnya cuma muncul kalau yang ngisi peta mencantumkan.`
    )
  }

  let jenis = 'hospital'
  let badan = teks

  const kunci = Object.keys(JENIS_FASKES).find((k) => teks.toLowerCase().startsWith(`${k} `))
  if (kunci) {
    jenis = kunci
    badan = teks.slice(kunci.length + 1)
  }

  const koordinat = /^(-?\d{1,2}\.\d+)[ ,]+(-?\d{1,3}\.\d+)([ ,]+(\d{1,2}))?/.exec(badan)
  let titik
  let radius = 5000

  if (koordinat) {
    titik = { lat: Number(koordinat[1]), lon: Number(koordinat[2]), nama: `${koordinat[1]}, ${koordinat[2]}` }
    if (koordinat[4]) radius = Math.max(500, Math.min(Number(koordinat[4]) * 1000, 20000))
    badan = badan.slice(koordinat[0].length).trim()
    if (badan) {
      const r2 = /(\d{1,2})\s*(km|kilo)?/i.exec(badan)
      if (r2) radius = Math.max(500, Math.min(Number(r2[1]) * 1000, 20000))
    }
  } else {
    await m.reply('🗺️ Ngecek lokasi dulu...')
    try {
      titik = await cariTempat(badan)
    } catch (err) {
      return m.reply(`❌ ${err?.message || err}\n\nCoba tulis lebih lengkap, contoh: *${usedPrefix}${command} rs Rumah Sakit Kabupaten Bandung*`)
    }
  }

  try {
    const amenities = JENIS_FASKES[jenis] || [jenis]
    const hasil = (await cariFaskes(titik.lat, titik.lon, amenities, radius))
      .filter((f) => f.nama !== 'tanpa nama' || f.alamat)
      .sort((a, b) => (a.jarak ?? 999) - (b.jarak ?? 999))
      .slice(0, 10)

    if (!hasil.length) return m.reply(`🏥 Tidak ada ${jenis} dalam radius ${(radius / 1000).toFixed(1)} km dari ${titik.nama}.\nCoba radius lebih besar: *${usedPrefix}${command} ${kunci || 'rs'} ${titik.lat},${titik.lon} 10*`)

    return m.reply(
      [
        `🏥 *${hasil.length} faskes terdekat* — ${titik.nama}`,
        `_radius ${(radius / 1000).toFixed(1)} km · data OpenStreetMap, bisa ketinggalan pembaruan_`,
        '',
        ...hasil.map((f, i) =>
          [
            `${i + 1}. *${f.nama}*`,
            `   ${f.jenis}${f.jarak != null ? ` · ${f.jarak < 1 ? `${Math.round(f.jarak * 1000)} m` : `${f.jarak.toFixed(1)} km`}` : ''}`,
            f.telepon ? `   📞 ${f.telepon}` : null,
            f.alamat ? `   📍 ${f.alamat}` : null,
            f.peta ? `   ${f.peta}` : null,
          ].filter(Boolean).join('\n')
        ),
        '',
        `⛑️ Darurat? *${usedPrefix}darurat*`,
      ].filter(Boolean).join('\n').slice(0, 3800)
    )
  } catch (err) {
    return m.reply(`❌ Peta lagi nggak bisa dihubungi: ${String(err?.message || err).slice(0, 160)}\n\nCoba lagi 1-2 menit lagi ya.`)
  }
}

handler.command = /^(darurat|faskes|112|rumahsakitdekat|rsdekat)$/i
handler.help = ['darurat', 'faskes <jenis> <kota>', 'faskes rs -6.2,106.8 5']
handler.menuHelp = handler.help
handler.tags = ['tools', 'info']
handler.category = 'info'
handler.description = 'Nomor darurat Indonesia + cari RS/klinik/apotek terdekat dari peta OpenStreetMap'

export default handler