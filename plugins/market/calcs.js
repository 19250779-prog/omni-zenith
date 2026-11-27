/**
 * Plugin kalkulator trading — pip, lot, risiko, SL/TP, RR, margin,
 * leverage, breakeven, drawdown, winrate, expectancy, profit factor.
 * Murni hitung lokal, tanpa internet.
 */

const handler = async (m, { usedPrefix, command }) => {
  const cmd = String(command || '').toLowerCase()
  const angka = (m.args || []).map((a) => Number(String(a).replace(',', '.')))

  const pakai = (contoh) => m.reply(`Contoh: *${usedPrefix}${command} ${contoh}*`)

  /* ---------- pipcalc ---------- */
  if (cmd === 'pipcalc') {
    // pipcalc <pair> <lot> [pips]
    const pair = String(m.args?.[0] || '').toUpperCase()
    const lot = Number(m.args?.[1])
    const pips = Number(m.args?.[2] || 1)
    if (!/^[A-Z]{6}$/.test(pair) || !Number.isFinite(lot)) return pakai('XAUUSD 0.1 10')

    const pipSize = pair.includes('JPY') ? 0.01 : /^XAU|^XAG/.test(pair) ? 0.1 : pair.includes('XAU') || pair.includes('XAG') ? 0.1 : 0.0001
    const nilaiPipPerLot = pair.includes('JPY') ? 1000 : /^XAU/.test(pair) ? 10 : /^XAG/.test(pair) ? 50 : 10 // USD per pip per lot (approx)
    const nilai = nilaiPipPerLot * lot * pips

    return m.reply(
      [
`🧮 *Pip Calculator*`,
'',
`Pair    : ${pair}`,
`Lot     : ${lot}`,
`Pips    : ${pips}`,
'',
`Ukuran pip : ${pipSize}`,
`Nilai ${pips} pip @ ${lot} lot : *≈ $${nilai.toFixed(2)}*`,
'',
'_Aproksimasi USD. Nilai exact tergantung pair & konversi mata uang._',
      ].join('\n')
    )
  }

  /* ---------- lotcalc ---------- */
  if (cmd === 'lotcalc') {
    // lotcalc <modal> <risiko%> <sl pips>
    const [modal, risiko, slPips] = angka
    if (![modal, risiko, slPips].every(Number.isFinite)) return pakai('1000 2 25')
    const resikoUang = modal * (risiko / 100)
    const lot = resikoUang / (slPips * 10)
    return m.reply(
      [
`🧮 *Lot Calculator*`,
'',
`Modal      : $${modal}`,
`Risiko     : ${risiko}% ($${resikoUang.toFixed(2)})`,
`Stop loss  : ${slPips} pips`,
'',
`Lot size   : *${lot.toFixed(2)}* (standard lot)`,
`≈ ${(lot * 100000).toFixed(0)} unit, margin kecil di akun micro`,
'',
'_Asumsi $10/pip/lot. Sesuaikan sama spesifikasi broker._',
      ].join('\n')
    )
  }

  /* ---------- riskcalc ---------- */
  if (cmd === 'riskcalc') {
    // riskcalc <modal> <entry> <sl> [lot]
    const [modal, entry, sl, lot] = angka
    if (![modal, entry, sl].every(Number.isFinite)) return pakai('1000 1950 1940 0.1')
    const risikoHarga = Math.abs(entry - sl)
    const risikoPersen = ((risikoHarga / entry) * 100).toFixed(2)
    let uang = null
    if (Number.isFinite(lot)) uang = risikoHarga * lot * 10 // approx forex style
    return m.reply(
      [
`⚠️ *Risk Calculator*`,
'',
`Modal     : $${modal}`,
`Entry     : ${entry}`,
`Stop loss : ${sl} (${sl < entry ? 'buy' : 'sell'})`,
'',
`Risiko/harga  : ${risikoHarga} (${risikoPersen}%)`,
uang != null ? `Risiko uang   : ≈ $${uang.toFixed(2)} (${((uang / modal) * 100).toFixed(2)}% dari modal)` : '',
'',
'_Patokan umum: risiko maksimal 1–2% per transaksi._',
      ].filter(Boolean).join('\n')
    )
  }

  /* ---------- slcalc ---------- */
  if (cmd === 'slcalc') {
    // slcalc <modal> <risiko%> <entry> <arah buy|sell>
    const [modal, risiko, entry] = angka
    const arah = String(m.args?.[3] || 'buy').toLowerCase()
    if (![modal, risiko, entry].every(Number.isFinite)) return pakai('1000 2 1950 buy')
    const resikoUang = modal * (risiko / 100)
    const jarakHarga = resikoUang / 10 // approx $10 per lot — per 0.1 lot
    const sl = arah === 'sell' ? entry + jarakHarga : entry - jarakHarga
    return m.reply(
      [
`🛑 *Stop Loss Calculator*`,
'',
`Modal     : $${modal}`,
`Risiko    : ${risiko}% ($${resikoUang.toFixed(2)})`,
`Entry     : ${entry} (${arah})`,
'',
`SL saran  : *${sl.toFixed(entry < 100 ? 4 : 2)}*`,
`(jarak ${jarakHarga.toFixed(2)}, asumsi 0.1 lot / $10 per poin)`,
'',
'_Kalau pakai lot beda, gedein/kecilin jaraknya proporsional._',
      ].join('\n')
    )
  }

  /* ---------- tpcalc ---------- */
  if (cmd === 'tpcalc') {
    // tpcalc <entry> <sl> <rr> [arah]
    const [entry, sl, rr] = angka
    if (![entry, sl, rr].every(Number.isFinite)) return pakai('1950 1940 2')
    const arah = sl < entry ? 'buy' : 'sell'
    const jarak = Math.abs(entry - sl)
    const tp = arah === 'buy' ? entry + jarak * rr : entry - jarak * rr
    return m.reply(
      [
`🎯 *Take Profit Calculator*`,
'',
`Entry : ${entry} (${arah})`,
`SL    : ${sl} (jarak ${jarak})`,
`R:R   : 1:${rr}`,
'',
`TP saran : *${tp.toFixed(entry < 100 ? 4 : 2)}*`,
'',
'_TP = entry + (jarak SL × risk-reward yang diincer)._',
      ].join('\n')
    )
  }

  /* ---------- rrcalc ---------- */
  if (cmd === 'rrcalc') {
    // rrcalc <entry> <sl> <tp>
    const [entry, sl, tp] = angka
    if (![entry, sl, tp].every(Number.isFinite)) return pakai('1950 1940 1975')
    const risk = Math.abs(entry - sl)
    const reward = Math.abs(tp - entry)
    if (!risk || !reward) return m.reply('⚠️ Entry, SL, TP nggak boleh sama.')
    const rr = reward / risk
    return m.reply(
      [
`⚖️ *Risk/Reward Calculator*`,
'',
`Entry  : ${entry}`,
`SL     : ${sl} (risiko ${risk})`,
`TP     : ${tp} (imbal hasil ${reward})`,
'',
`R:R = *1:${rr.toFixed(2)}*`,
'',
rr >= 2 ? 'Bagus — minimal target R:R 1:2 biar winrate rendah tetap cuan.' : rr >= 1 ? 'Cukup — usahakan R:R minimal 1:1.5 ke atas.' : 'Kurang — potensi rugi lebih gede dari potensi untung. Pikir ulang.',
      ].join('\n')
    )
  }

  /* ---------- margin ---------- */
  if (cmd === 'margin') {
    // margin <harga> <lot> <leverage>
    const [harga, lot, leverage] = angka
    if (![harga, lot, leverage].every(Number.isFinite) || !leverage) return pakai('1950 0.1 100')
    const exposure = harga * lot * 10
    const margin = exposure / leverage
    return m.reply(
      [
`💳 *Margin Calculator*`,
'',
`Harga     : ${harga}`,
`Lot       : ${lot} (≈ ${(lot * 100000).toFixed(0)} unit)`,
`Leverage  : 1:${leverage}`,
'',
`Exposure  : ${exposure.toFixed(2)}`,
`Margin    : *${margin.toFixed(2)}*`,
'',
'_Margin = nilai posisi ÷ leverage. Jangan pakai semua margin — sisakan buat floating loss._',
      ].join('\n')
    )
  }

  /* ---------- leverage ---------- */
  if (cmd === 'leverage') {
    // leverage <modal> <posisi>
    const [modal, posisi] = angka
    if (![modal, posisi].every(Number.isFinite) || !modal) return pakai('100 10000')
    const lev = posisi / modal
    const gerak1persen = posisi * 0.01
    return m.reply(
      [
`🎚️ *Leverage Calculator*`,
'',
`Modal    : $${modal}`,
`Posisi   : $${posisi}`,
'',
`Leverage efektif : *1:${lev.toFixed(1)}*`,
'',
`Harga gerak 1%  : ±$${gerik1persen ? '' : ''}${gerik1persen ? '' : ''}`.replace('gerik', 'gerak'),
`Harga gerak ${(100 / lev).toFixed(1)}% : likuidasi total`,
'',
'_Leverage memperbesar untung DAN rugi. Makin tinggi, makin cepat kena liquidation._',
      ].join('\n')
    )
  }

  /* ---------- breakeven ---------- */
  if (cmd === 'breakeven') {
    // breakeven <entry> <komisi%> ... atau winrate berimbang: breakeven <winrate>
    if (angka.length === 1 && Number.isFinite(angka[0])) {
      const wr = angka[0]
      if (wr <= 0 || wr >= 100) return m.reply('⚠️ Winrate 0–100%.')
      const rr = (100 - wr) / wr
      return m.reply(
        [
`⚖️ *Breakeven Winrate*`,
'',
`Winrate ${wr}% butuh R:R minimal *1:${rr.toFixed(2)}* buat balik modal.`,
'',
`> Artinya: tiap loss boleh sebesar ${(rr * 1).toFixed(2)}x keuntungan tiap win.`,
        ].join('\n')
      )
    }
    const [modal, target] = angka
    if (![modal, target].every(Number.isFinite) || !target) return pakai('modal target — misal: 1000 1100')
    const naik = ((target - modal) / modal) * 100
    return m.reply(
      [
`⚖️ *Breakeven Harga*`,
'',
`Modal      : ${modal}`,
`Target     : ${target}`,
'',
`Perlu naik : *${naik.toFixed(2)}%*`,
`Perlu turun: ${naik < 0 ? `${Math.abs(naik).toFixed(2)}%` : '— (udah di atas target)'}`,
      ].join('\n')
    )
  }

  /* ---------- drawdown ---------- */
  if (cmd === 'drawdown') {
    // drawdown <puncak> <terendah>
    const [puncak, terendah] = angka
    if (![puncak, terendah].every(Number.isFinite) || !puncak) return pakai('10000 7500')
    const dd = ((puncak - terendah) / puncak) * 100
    const butuhNaik = ((puncak - terendah) / terendah) * 100
    return m.reply(
      [
`📉 *Drawdown Calculator*`,
'',
`Puncak equity  : ${puncak}`,
`Terendah       : ${terendah}`,
'',
`Drawdown : *-${dd.toFixed(2)}%*`,
`Buat balik modal perlu naik *+${butuhNaik.toFixed(2)}%*`,
'',
'_Drawdown 50% butuh +100% buat balik. Makin dalam, makin berat — jaga DD di bawah 20–30%._',
      ].join('\n')
    )
  }

  /* ---------- winrate ---------- */
  if (cmd === 'winrate') {
    // winrate <menang> <kalah>
    const [menang, kalah] = angka
    if (![menang, kalah].every(Number.isFinite) || (!menang && !kalah)) return pakai('12 8')
    const total = menang + kalah
    const wr = (menang / total) * 100
    const rrMin = kalah > 0 ? (kalah / menang).toFixed(2) : '0'
    return m.reply(
      [
`🏆 *Winrate Calculator*`,
'',
`Menang : ${menang} transaksi`,
`Kalah  : ${kalah} transaksi`,
`Total  : ${total} transaksi`,
'',
`Winrate : *${wr.toFixed(1)}%*`,
'',
`Biar breakeven (R:R 1:1), butuh winrate ≥ 50%.`,
`Winrate ${wr.toFixed(1)}% butuh R:R ≥ 1:${menang > 0 ? (kalah / menang).toFixed(2) : '∞'} buat profit.`,
      ].join('\n')
    )
  }

  /* ---------- expectancy ---------- */
  if (cmd === 'expectancy') {
    // expectancy <winrate%> <rr> [risiko uang]
    const [wr, rr, risiko] = angka
    if (![wr, rr].every(Number.isFinite)) return pakai('55 1.5 100')
    const probMenang = wr / 100
    const probKalah = 1 - probMenang
    const nilaiRisiko = Number.isFinite(risiko) ? risiko : 1
    const ekspektasi = (probMenang * rr * nilaiRisiko) - (probKalah * nilaiRisiko)
    const perTrade = ekspektasi
    return m.reply(
      [
`🔮 *Expectancy Calculator*`,
'',
`Winrate     : ${wr}%`,
`R:R         : 1:${rr}`,
`Risiko/trade: ${nilaiRisiko}`,
'',
`Expectancy  : *+${perTrade.toFixed(2)} per transaksi*`,
'',
ekspektasi > 0
  ? 'Positif — strategi ini secara statistik menghasilkan uang dalam jangka panjang.'
  : 'Negatif — secara statistik menggerus modal. Perbaiki winrate atau R:R.',
'',
'_Expectancy = (winrate × reward) − (lossrate × risk). Dalam 100 trade yang sama persis._',
      ].join('\n')
    )
  }

  /* ---------- profitfactor ---------- */
  if (cmd === 'profitfactor') {
    // profitfactor <total profit> <total loss>
    const [profit, loss] = angka
    if (![profit, loss].every(Number.isFinite) || !loss) return pakai('1500 800')
    const pf = profit / loss
    const nilai = Number.isFinite(pf) ? pf.toFixed(2) : '∞'
    return m.reply(
      [
`💰 *Profit Factor*`,
'',
`Total profit : ${profit}`,
`Total loss   : ${loss}`,
'',
`Profit factor : *${nilai}*`,
'',
pf >= 2 ? 'Luar biasa — profit 2x lipat dari loss.' :
pf >= 1.5 ? 'Bagus — di atas rata-rata trader retail.' :
pf >= 1 ? 'Masih profit tapi tipis — cari perbaikan.' :
'Rugi — strategi perlu dievaluasi total.',
'',
'_PF = gross profit ÷ gross loss. Di atas 1.5 udah tergolong bagus._',
      ].join('\n')
    )
  }

  return m.reply(`Perintah kalkulator nggak kebaca. Coba: *${usedPrefix}pipcalc XAUUSD 0.1 10*`)
}

handler.command = /^(pipcalc|lotcalc|riskcalc|slcalc|tpcalc|rrcalc|margin|leverage|breakeven|drawdown|winrate|expectancy|profitfactor)$/i
handler.help = ['pipcalc <pair> <lot> [pips]', 'lotcalc <modal> <%risiko> <sl pips>', 'riskcalc <modal> <entry> <sl> [lot]', 'slcalc <modal> <%> <entry> <arah>', 'tpcalc <entry> <sl> <rr>', 'rrcalc <entry> <sl> <tp>', 'margin <harga> <lot> <lev>', 'leverage <modal> <posisi>', 'breakeven <winrate%|modal target>', 'drawdown <puncak> <terendah>', 'winrate <menang> <kalah>', 'expectancy <wr%> <rr> [risiko]', 'profitfactor <profit> <loss>']
handler.menuHelp = ['pipcalc', 'lotcalc', 'riskcalc', 'slcalc', 'tpcalc', 'rrcalc', 'margin', 'leverage', 'breakeven', 'drawdown', 'winrate', 'expectancy', 'profitfactor']
handler.tags = ['market']
handler.category = 'market'
handler.description = 'Kalkulator trading: pip, lot, risiko, SL/TP, R:R, margin, leverage, statistik'

export default handler