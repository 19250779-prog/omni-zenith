/**
 * Plugin saham & indeks — IHSG, info emiten, perbandingan, market cap,
 * dividen, PE, EPS. Data: Yahoo Finance (gratis, tanpa API key).
 */

import { hargaYahoo, fundamentalYahoo } from '../../lib/market/fetcher.js'
import { formatHarga, formatBesar } from '../../lib/market/quote.js'

function simbolIdx(input) {
  // BBCA / TLKM / ASII → BBCA.JK (BEI)
  const s = String(input || '').toUpperCase().trim()
  if (!s) return ''
  if (s === 'IHSG') return '^JKSE'
  if (/^[A-Z]{4}$/.test(s)) return `${s}.JK`
  return s
}

async function ambilInfo(input) {
  const simbol = simbolIdx(input)
  const harga = await hargaYahoo(simbol)
  let fund = null
  try {
    fund = await fundamentalYahoo(simbol)
  } catch {
    fund = null
  }
  return { simbol: harga.simbol, harga, fund }
}

const handler = async (m, { usedPrefix, command }) => {
  const cmd = String(command || '').toLowerCase()

  /* ---------- IHSG ---------- */
  if (cmd === 'ihsg') {
    await m.reply('⏳ Ambil data IHSG...')
    try {
      const d = await hargaYahoo('^JKSE')
      const naik = d.perubahanPersen >= 0
      return m.reply(
        [
` *IHSG (^JKSE)* ${naik ? '🟢' : '🔴'}`,
'',
`Level   : *${formatHarga(d.harga)}*`,
`Perubahan: ${d.perubahanPersen != null ? `${naik ? '+' : ''}${d.perubahanPersen.toFixed(2)}%` : '-'}`,
`Update  : ${d.waktu.toLocaleString('id-ID')}`,
'',
'_Indeks Harga Saham Gabungan — BEI._',
        ].join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Gagal ambil IHSG: ${err?.message || err}`)
    }
  }

  /* ---------- info saham ---------- */
  if (cmd === 'saham') {
    const input = String(m.args?.[0] || '')
    if (!input) {
      return m.reply(
`📈 *Info Saham*
Cek harga emiten IDX/US.

*${usedPrefix}${command} BBCA* → BBCA.JK otomatis
*${usedPrefix}${command} TLKM.JK*
*${usedPrefix}${command} AAPL* → saham US

Sekalian fundamental (kalau ada): market cap, PE, dividen yield.`
      )
    }

    await m.reply(`⏳ Ambil data *${input.toUpperCase()}*...`)
    try {
      const { simbol, harga, fund } = await ambilInfo(input)
      const naik = (harga.perubahanPersen ?? 0) >= 0

      const baris = [
`📈 *${simbol}* ${naik ? '🟢' : '🔴'}`,
'',
`Harga   : *${harga.mataUang === 'IDR' ? 'Rp' : harga.mataUang === 'USD' ? '$' : ''}${formatHarga(harga.harga)}*`,
`Perubahan: ${harga.perubahanPersen != null ? `${naik ? '+' : ''}${harga.perubahanPersen.toFixed(2)}%` : '-'}`,
`Bursa   : ${harga.bursa || '-'}`,
      ]

      if (fund) {
        if (fund.nama) baris.push(`Nama    : ${fund.nama}`)
        if (fund.marketCap != null) baris.push(`Mkt cap : ${harga.mataUang === 'IDR' ? 'Rp' : '$'}${formatBesar(fund.marketCap)}`)
        if (fund.trailingPE != null) baris.push(`P/E     : ${fund.trailingPE.toFixed(2)}`)
        if (fund.dividendYield != null) baris.push(`Dividen : ${(fund.dividendYield * 100).toFixed(2)}%/th`)
        if (fund.rekomendasi) baris.push(`Analis  : ${fund.rekomendasi}`)
      } else {
        baris.push('', '_Fundamental nggak keambil (Yahoo lagi ngambek), tapi harga tetap valid._')
      }

      return m.reply(baris.join('\n'))
    } catch (err) {
      return m.reply(`❌ Gagal ambil data saham: ${err?.message || err}`)
    }
  }

  /* ---------- perbandingan dua saham ---------- */
  if (cmd === 'stockcompare') {
    const [a, b] = (m.args || []).map((s) => String(s || '').toUpperCase()).filter(Boolean)
    if (!a || !b) return m.reply(`Bandingin dua saham: *${usedPrefix}${command} BBCA BMRI*`)

    await m.reply(`⏳ Bandingin *${a}* vs *${b}*...`)
    try {
      const [x, y] = await Promise.all([ambilInfo(a), ambilInfo(b)])

      const baris = (label, vx, vy, fmt = (v) => v) => `| ${label.padEnd(10)} | ${fmt(vx)} | ${fmt(vy)} |`
      const tabel = [
`⚖️ *Perbandingan ${x.simbol} vs ${y.simbol}*`,
'',
'```',
baris('', x.simbol, y.simbol),
baris('Harga', x.harga.harga, y.harga.harga, (v) => `${x.harga.mataUang === 'IDR' ? 'Rp' : ''}${formatHarga(v)}`),
baris('Δ%', x.harga.perubahanPersen ?? 0, y.harga.perubahanPersen ?? 0, (v) => `${v >= 0 ? '+' : ''}${Number(v).toFixed(2)}%`),
baris('P/E', x.fund?.trailingPE ?? '-', y.fund?.trailingPE ?? '-', (v) => (typeof v === 'number' ? v.toFixed(2) : v)),
baris('EPS', x.fund?.trailingEps ?? '-', y.fund?.trailingEps ?? '-', (v) => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : v)),
baris('Dividen%', x.fund?.dividendYield != null ? x.fund.dividendYield * 100 : '-', y.fund?.dividendYield != null ? y.fund.dividendYield * 100 : '-', (v) => (typeof v === 'number' ? `${v.toFixed(2)}%` : v)),
baris('Mkt cap', x.fund?.marketCap ?? '-', y.fund?.marketCap ?? '-', (v) => (typeof v === 'number' ? formatBesar(v) : v)),
'```',
      ]
      return m.reply(tabel.join('\n'))
    } catch (err) {
      return m.reply(`❌ Gagal bandingin: ${err?.message || err}`)
    }
  }

  /* ---------- marketcap / pe / eps / dividend ---------- */
  if (['marketcap', 'pe', 'eps', 'dividend'].includes(cmd)) {
    const input = String(m.args?.[0] || '')
    if (!input) return m.reply(`Sebutin emitennya: *${usedPrefix}${command} BBCA*`)

    await m.reply(`⏳ Ambil fundamental *${input.toUpperCase()}*...`)
    try {
      const simbol = simbolIdx(input)
      const fund = await fundamentalYahoo(simbol)
      const harga = await hargaYahoo(simbol)
      const kur = harga.mataUang === 'IDR' ? 'Rp' : '$'

      if (cmd === 'marketcap') {
        return m.reply(
[
`💼 *Market Cap ${fund.simbol || simbol}*`,
'',
`Market cap : *${fund.marketCap != null ? kur + formatBesar(fund.marketCap) : 'nggak tersedia'}*`,
fund.nama ? `Nama       : ${fund.nama}` : '',
'',
'_Total nilai pasar = harga saham × jumlah saham beredar._',
].join('\n')
        )
      }

      if (cmd === 'pe') {
        if (fund.trailingPE == null) return m.reply(`❌ P/E *${simbol}* nggak tersedia.`)
        return m.reply(
[
`📊 *P/E Ratio ${fund.simbol || simbol}*`,
'',
`Trailing P/E : *${fund.trailingPE.toFixed(2)}*`,
fund.forwardPE != null ? `Forward P/E  : ${fund.forwardPE.toFixed(2)}` : '',
'',
`Harga : ${kur}${formatHarga(harga.harga)}${fund.trailingEps ? `\nEPS   : ${fund.trailingEps}` : ''}`,
'',
'_P/E tinggi = mahal (atau expectation besar), rendah = murah (atau growth kecil). Bandingin sejenis!_',
].join('\n')
        )
      }

      if (cmd === 'eps') {
        if (fund.trailingEps == null) return m.reply(`❌ EPS *${simbol}* nggak tersedia.`)
        return m.reply(
[
`📄 *EPS ${fund.simbol || simbol}*`,
'',
`Trailing EPS : *${fund.trailingEps}*`,
`Harga        : ${kur}${formatHarga(harga.harga)}`,
fund.trailingPE != null ? `P/E (implisit): ${fund.trailingPE.toFixed(2)}` : '',
'',
'_EPS = laba bersih dibagi jumlah saham. Naik konsisten = fundamental sehat._',
].join('\n')
        )
      }

      if (cmd === 'dividend') {
        if (fund.dividendYield == null) return m.reply(`❌ Data dividen *${simbol}* nggak tersedia (mungkin emang nggak bagi dividen).`)
        return m.reply(
[
`💵 *Dividen ${fund.simbol || simbol}*`,
'',
`Dividend yield : *${(fund.dividendYield * 100).toFixed(2)}% / tahun*`,
`Harga          : ${kur}${formatHarga(harga.harga)}`,
'',
`Estimasi dividen per saham: ±${kur}${formatHarga(harga.harga * fund.dividendYield)}`,
].join('\n')
        )
      }
    } catch (err) {
      return m.reply(`❌ Gagal ambil data: ${err?.message || err}`)
    }
  }

  return m.reply(`Perintah saham nggak kebaca. Coba: *${usedPrefix}saham BBCA*`)
}

handler.command = /^(ihsg|saham|stockcompare|marketcap|pe|eps|dividend)$/i
handler.help = ['ihsg', 'saham <kode>', 'stockcompare <a> <b>', 'marketcap <kode>', 'pe <kode>', 'eps <kode>', 'dividend <kode>']
handler.menuHelp = ['ihsg', 'saham', 'stockcompare', 'marketcap', 'pe', 'eps', 'dividend']
handler.tags = ['market']
handler.category = 'market'
handler.description = 'Info saham IDX & US: harga, valuasi, dividen, perbandingan emiten'

export default handler