// Konversi satuan + nilai tukar mata uang real-time
import axios from 'axios'

const TABEL = {
  panjang: { m: 1, mm: 0.001, cm: 0.01, dm: 0.1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 },
  berat: { g: 1, mg: 0.001, kg: 1000, ton: 1e6, ons: 28.3495, lb: 453.592 },
  digital: { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 },
  waktu: { ms: 0.001, s: 1, m: 60, h: 3600, d: 86400, w: 604800, mo: 2629800, y: 31557600 },
  kecepatan: { 'm/s': 1, 'km/h': 0.277778, mph: 0.44704, knot: 0.514444 },
}

const SUHU = ['c', 'f', 'k', 'r']

function konversiSuhu(nilai, dari, ke) {
  let c = dari === 'c' ? nilai : dari === 'f' ? (nilai - 32) * 5 / 9 : dari === 'k' ? nilai - 273.15 : (nilai - 32) * 5 / 9 + 273.15
  return ke === 'c' ? c : ke === 'f' ? c * 9 / 5 + 32 : ke === 'k' ? c + 273.15 : (c + 273.15) * 9 / 5
}

const handler = async (m, { text, usedPrefix, command }) => {
  const parts = (text || '').split(/\s+/).filter(Boolean)
  if (parts.length < 3) {
    return m.reply(
      `📐 *Konversi satuan & currency*\n\n` +
      `Format: *.${command}* <nilai> <satuan-asal> <satuan-tujuan>\n\n` +
      `Contoh:\n• *.${command}* 10 km mi\n• *.${command}* 30 c f\n• *.${command}* 500 usd idr\n\n` +
      `Grup satuan:\n` +
      `• panjang: ${Object.keys(TABEL.panjang).join(', ')}\n` +
      `• berat: ${Object.keys(TABEL.berat).join(', ')}\n` +
      `• digital: ${Object.keys(TABEL.digital).join(', ')}\n` +
      `• waktu: ${Object.keys(TABEL.waktu).join(', ')}\n` +
      `• suhu: c, f, k, r\n` +
      `• kecepatan: ${Object.keys(TABEL.kecepatan).join(', ')}\n` +
      `• currency: USD, EUR, IDR, MYR, SGD, JPY, dst (real-time)`
    )
  }

  const nilai = Number(parts[0])
  const dari = parts[1].toLowerCase()
  const ke = parts[2].toLowerCase()

  if (!Number.isFinite(nilai)) return m.reply('Angkanya nggak valid.')

  if (SUHU.includes(dari) && SUHU.includes(ke)) {
    const hasil = konversiSuhu(nilai, dari, ke)
    return m.reply(`🌡️ ${nilai}°${dari.toUpperCase()} = *${hasil.toFixed(2)}°${ke.toUpperCase()}*`)
  }

  for (const [nama, map] of Object.entries(TABEL)) {
    if (map[dari] && map[ke]) {
      const hasil = nilai * map[dari] / map[ke]
      return m.reply(`📐 ${nilai} ${dari} = *${hasil.toLocaleString('id-ID', { maximumFractionDigits: 6 })} ${ke}* (${nama})`)
    }
  }

  // Kurs: coba beberapa sumber sampai ada yang ngasih angka (kalau salah satu down/limit)
  const asal = dari.toUpperCase()
  const tujuan = ke.toUpperCase()
  const SUMBER = [
    {
      nama: 'er-api',
      async ambil() {
        const { data } = await axios.get(`https://open.er-api.com/v6/latest/${asal}`, { timeout: 15000 })
        if (data?.result !== 'success') throw new Error('kode mata uang nggak dikenal')
        const r = data.rates?.[tujuan]
        return r ? { rate: r, tanggal: data.time_last_update_utc } : null
      },
    },
    {
      nama: 'exchangerate',
      async ambil() {
        const { data } = await axios.get(`https://api.exchangerate-api.com/v4/latest/${asal}`, { timeout: 15000 })
        const r = data?.rates?.[tujuan]
        return r ? { rate: r, tanggal: data.date } : null
      },
    },
    {
      nama: 'currency-api',
      async ambil() {
        const b = asal.toLowerCase()
        const { data } = await axios.get(
          `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${b}.json`,
          { timeout: 15000 }
        )
        const r = data?.[b]?.[tujuan.toLowerCase()]
        return r ? { rate: r, tanggal: data?.date } : null
      },
    },
    {
      nama: 'frankfurter',
      async ambil() {
        const { data } = await axios.get(`https://api.frankfurter.app/latest?from=${asal}&to=${tujuan}`, { timeout: 15000 })
        const r = data?.rates?.[tujuan]
        return r ? { rate: r, tanggal: data?.date } : null
      },
    },
  ]

  const gagal = []
  for (const s of SUMBER) {
    try {
      const kurs = await s.ambil()
      if (!kurs) { gagal.push(`${s.nama}: nggak punya ${tujuan}`); continue }
      const hasil = nilai * kurs.rate
      const tanggal = kurs.tanggal ? new Date(kurs.tanggal).toLocaleDateString('id-ID') : '-'
      return await m.reply(
        `💱 ${nilai.toLocaleString('id-ID')} ${asal} = *${hasil.toLocaleString('id-ID', { maximumFractionDigits: 2 })} ${tujuan}*\n` +
        `📅 Kurs ${tanggal} · 🌐 ${s.nama}`
      )
    } catch (err) {
      gagal.push(`${s.nama}: ${err?.response?.status || err.message}`)
    }
  }

  await m.reply(`❌ Semua sumber kurs gagal/limit:\n${gagal.join('\n')}\nCoba lagi beberapa menit ya.`)
}

handler.command = /^(konversi|convert|kurshrg|kurs)$/i
handler.help = ['konversi <nilai> <asal> <tujuan>']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Konversi satuan & mata uang'

export default handler