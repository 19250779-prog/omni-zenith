/**
 * Plugin kalender & sesi — calendar (ekonomi), newsimpact (dampak berita),
 * session (jam pasar), eventradar (event hari ini), setupscan (scan setup).
 */

import { kalenderEkonomi } from '../../lib/market/fetcher.js'
import { klinesOtomatis, hargaOtomatis, formatHarga } from '../../lib/market/quote.js'
import * as ind from '../../lib/market/indicators.js'

// Jam buka sesi pasar (UTC, musim panas/panas-hujan beda dikit — ini patokan kasar)
const SESI = [
  { nama: 'Sydney', bukaUtc: 21, tutupUtc: 6 },
  { nama: 'Tokyo', bukaUtc: 0, tutupUtc: 9 },
  { nama: 'London', bukaUtc: 7, tutupUtc: 16 },
  { nama: 'New York', bukaUtc: 12, tutupUtc: 21 },
]

function sesiAktif() {
  const jam = new Date().getUTCHours()
  return SESI.map((s) => {
    const aktif = s.bukaUtc < s.tutupUtc
      ? (jam >= s.bukaUtc && jam < s.tutupUtc)
      : (jam >= s.bukaUtc || jam < s.tutupUtc)
    return { ...s, aktif }
  })
}

const handler = async (m, { usedPrefix, command }) => {
  const cmd = String(command || '').toLowerCase()

  /* ---------- session ---------- */
  if (cmd === 'session') {
    const daftar = sesiAktif()
    const jamLokal = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    const utc = `${String(new Date().getUTCHours()).padStart(2, '0')}:${String(new Date().getUTCMinutes()).padStart(2, '0')}`

    const isi = daftar.map((s) => {
      const jam = (h) => `${String(h).padStart(2, '0')}:00`
      const waktu = `${jam(s.bukaUtc)}–${jam(s.tutupUtc)} UTC`
      // Konversi ke WIB (UTC+7)
      const bukaWib = (s.bukaUtc + 7) % 24
      const tutupWib = (s.tutupUtc + 7) % 24
      return `${s.aktif ? '🟢' : '⚪'} *${s.nama}* — ${String(bukaWib).padStart(2, '0')}:00–${String(tutupWib).padStart(2, '0')}:00 WIB (${waktu})`
    }).join('\n')

    const aktif = daftar.filter((s) => s.aktif).map((s) => s.nama)
    return m.reply(
      [
`🕐 *Sesi Pasar* — ${jamLokal} WIB (${utc} UTC)`,
'',
isi,
'',
aktif.length ? `Sedang buka: *${aktif.join(', ')}*` : 'Semua pasar utama tutup — likuiditas tipis.',
'',
'_Overlaps London+NY (17:00–21:00 WIB) = jam paling ramai & volatil._',
      ].join('\n')
    )
  }

  /* ---------- calendar ---------- */
  if (cmd === 'calendar') {
    const filterHari = String(m.args?.[0] || '').toLowerCase()
    await m.reply('⏳ Ambil kalender ekonomi minggu ini...')

    try {
      const events = await kalenderEkonomi()
      const hariIni = new Date()
      hariIni.setHours(0, 0, 0, 0)

      let daftar = events
      if (['today', 'hariini', 'ini'].includes(filterHari)) {
        daftar = events.filter((e) => {
          const d = new Date(e.waktu)
          d.setHours(0, 0, 0, 0)
          return d.getTime() === hariIni.getTime()
        })
      } else if (['high', 'tinggi'].includes(filterHari)) {
        daftar = events.filter((e) => e.dampak === 'High')
      }

      if (!daftar.length) return m.reply(`📅 Nggak ada event ${filterHari === 'today' ? 'hari ini' : 'berdampak tinggi'} minggu ini.`)

      // Kelompokkan per hari
      const perHari = {}
      for (const e of daftar) {
        const d = new Date(e.waktu)
        const kunci = d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })
        perHari[kunci] = perHari[kunci] || []
        perHari[kunci].push(e)
      }

      const baris = ['📅 *Kalender Ekonomi*', '']
      const emoji = { High: '🔴', Medium: '🟠', Low: '🟡', Holiday: '🏁' }

      for (const [hari, list] of Object.entries(perHari).slice(0, 7)) {
        baris.push(`*${hari}:*`)
        for (const e of list.slice(0, 12)) {
          const jam = new Date(e.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
          baris.push(`${emoji[e.dampak] || '⚪'} ${jam} WIB — ${e.judul} (${e.negara})${e.peramal ? ` • ramal ${e.peramal}` : ''}`)
        }
        baris.push('')
      }
      baris.push('_Sumber: ForexFactory. 🔴 = dampak tinggi, waspada gerakan liar._')
      return m.reply(baris.join('\n').slice(0, 3500))
    } catch (err) {
      return m.reply(`❌ Gagal ambil kalender: ${err?.message || err}`)
    }
  }

  /* ---------- newsimpact ---------- */
  if (cmd === 'newsimpact') {
    await m.reply('⏳ Rangkum event berdampak tinggi...')

    try {
      const events = (await kalenderEkonomi()).filter((e) => e.dampak === 'High')
      const hariIni = new Date()
      hariIni.setHours(0, 0, 0, 0)
      const lusa = new Date(hariIni.getTime() + 2 * 86400000)

      const dekat = events.filter((e) => {
        const d = new Date(e.waktu)
        return d >= hariIni && d <= lusa
      })

      const baris = ['📰 *Event Dampak Tinggi (±2 hari)*', '']

      if (!dekat.length) {
        baris.push('Tenang — nggak ada event merah besar hari ini & besok. 1️⃣')
      } else {
        const perNegara = {}
        for (const e of dekat) {
          perNegara[e.negara] = perNegara[e.negara] || []
          perNegara[e.negara].push(e)
        }
        for (const [negara, list] of Object.entries(perNegara)) {
          baris.push(`*${negara}:*`)
          for (const e of list) {
            const waktu = new Date(e.waktu).toLocaleString('id-ID', { weekday: 'short', hour: '2-digit', minute: '2-digit' })
            baris.push(`• ${e.judul} — ${waktu} WIB${e.peramal ? ` (ramal ${e.peramal}, sblm ${e.sebelumnya})` : ''}`)
          }
          baris.push('')
        }
        baris.push('⚠️ Pas event merah: spread melebar, SL gampang kena lonjakan. Pertimbangkan pinggir lapangan dulu.')
      }
      return m.reply(baris.join('\n').slice(0, 3500))
    } catch (err) {
      return m.reply(`❌ Gagal ambil berita: ${err?.message || err}`)
    }
  }

  /* ---------- eventradar ---------- */
  if (cmd === 'eventradar') {
    const sub = String(m.args?.[0] || 'today').toLowerCase()

    if (sub !== 'today' && sub !== 'hariini' && sub !== 'ini') {
      return m.reply(`Format: *${usedPrefix}${command} today*\n(_Fitur ini nampilin event ekonomi hari ini._)`)
    }

    await m.reply('⏳ Radar event hari ini...')

    try {
      const events = await kalenderEkonomi()
      const hariIni = new Date()
      hariIni.setHours(0, 0, 0, 0)
      const besok = new Date(hariIni.getTime() + 86400000)

      const today = events.filter((e) => {
        const d = new Date(e.waktu)
        return d >= hariIni && d < besok
      })

      if (!today.length) return m.reply('📡 Hari ini kosong — nggak ada data kalender utk hari ini.')

      const penting = today.filter((e) => e.dampak === 'High' || e.dampak === 'Medium')
      const baris = [
`📡 *Event Radar — ${new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}*`,
'',
`Total event hari ini: ${today.length} (🔴 ${today.filter((e) => e.dampak === 'High').length} merah, 🟠 ${today.filter((e) => e.dampak === 'Medium').length} oranye)`,
'',
      ]

      for (const e of penting.slice(0, 10)) {
        const jam = new Date(e.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        baris.push(`${e.dampak === 'High' ? '🔴' : '🟠'} ${jam} — ${e.judul} (${e.negara})${e.peramal ? ` • ramal ${e.peramal}` : ''}`)
      }

      if (!penting.length) baris.push('Nggak ada event penting hari ini. Biasanya market jalan sesuai teknikal.')
      return m.reply(baris.join('\n'))
    } catch (err) {
      return m.reply(`❌ Radar gagal: ${err?.message || err}`)
    }
  }

  /* ---------- setupscan ---------- */
  if (cmd === 'setupscan') {
    const simbol = String(m.args?.[0] || 'XAUUSD').toUpperCase()
    await m.reply(`⏳ Scan setup di *${simbol}*...`)

    try {
      const [harga, candles] = await Promise.all([
        hargaOtomatis(simbol),
        klinesOtomatis(simbol, '1h', { limit: 200, range: '3mo' }),
      ])

      const t = ind.trendcheck(candles)
      const closes = candles.map((c) => c.close)
      const nilaiRsi = ind.rsi(closes).filter((v) => v !== null).pop()
      const nilaiAtr = ind.atr(candles).filter((v) => v !== null).pop()
      const fib = ind.fibonacci(candles)
      const pola = ind.cariPola(candles, 5)

      const setup = []
      if (t.skor >= 3) setup.push('Tren kuat NAIK — cari pullback ke area support/SMA20 buat continuation buy.')
      if (t.skor <= -3) setup.push('Tren kuat TURUN — cari pullback ke resistance/SMA20 buat continuation sell.')
      if (nilaiRsi != null && nilaiRsi <= 30) setup.push('RSI oversold — pantulan teknikal ke atas mungkin dekat. Konfirmasi dulu sama candle.')
      if (nilaiRsi != null && nilaiRsi >= 70) setup.push('RSI overbought — waspada koreksi turun.')
      if (pola.length) setup.push(`Pola candle terdeteksi: ${pola[pola.length - 1].pola.join(', ')}.`)

      // Cek deket fib 38.2-61.8
      const hargaNow = harga.harga
      const zonaFib = fib.retracement.filter((l) => [0.382, 0.5, 0.618].includes(l.rasio))
      const deket = zonaFib.find((l) => Math.abs(hargaNow - l.harga) <= (nilaiAtr || hargaNow * 0.005))
      if (deket) setup.push(`Harga di zona fibonacci golden ${(deket.rasio * 100).toFixed(1)}% (${formatHarga(deket.harga)}) — area entry populer.`)

      const baris = [
`🔎 *Setup Scan: ${simbol}* (1H)`,
'',
`Harga : ${formatHarga(hargaNow)}`,
`Tren  : ${t.arah} (skor ${t.skor > 0 ? '+' : ''}${t.skor})`,
`RSI   : ${nilaiRsi != null ? nilaiRsi.toFixed(1) : '-'} | ATR: ${nilaiAtr != null ? formatHarga(nilaiAtr) : '-'}`,
'',
      ]

      baris.push(setup.length ? '*Setup terdeteksi:*\n' + setup.map((s, i) => `${i + 1}. ${s}`).join('\n') : 'Nggak ada setup mencolok — sabar itu juga posisi.')
      baris.push('', '_Bukan saran entry. Selalu konfirmasi sendiri & pasang SL._')
      return m.reply(baris.join('\n'))
    } catch (err) {
      return m.reply(`❌ Scan gagal: ${err?.message || err}\nContoh: *${usedPrefix}setupscan XAUUSD*`)
    }
  }

  return m.reply(`Perintah nggak kebaca. Coba: *${usedPrefix}calendar today* / *${usedPrefix}session*`)
}

handler.command = /^(calendar|newsimpact|session|eventradar|setupscan)$/i
handler.help = ['calendar [today|high]', 'newsimpact', 'session', 'eventradar today', 'setupscan <simbol>']
handler.menuHelp = ['calendar', 'newsimpact', 'session', 'eventradar', 'setupscan']
handler.tags = ['market']
handler.category = 'market'
handler.description = 'Kalender ekonomi, dampak berita, sesi pasar, radar event, scan setup'

export default handler