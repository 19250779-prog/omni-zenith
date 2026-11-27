/**
 * Plugin jurnal trading — journal, tradehistory, tradecompare, strategy,
 * backtest, papertrade, virtualbalance, trademood, fomocheck,
 * daily/weekly review, monthlyreport, traderules.
 * Semua data pribadi per user, disimpan di SQLite.
 */

import * as db from '../../lib/market/journal-db.js'
import { formatHarga } from '../../lib/market/quote.js'

function waktuLalu(ms) {
  const selisih = Date.now() - Number(ms)
  const menit = Math.floor(selisih / 60000)
  if (menit < 1) return 'baru aja'
  if (menit < 60) return `${menit} menit lalu`
  const jam = Math.floor(menit / 60)
  if (jam < 24) return `${jam} jam lalu`
  const hari = Math.floor(jam / 24)
  if (hari < 30) return `${hari} hari lalu`
  return new Date(Number(ms)).toLocaleDateString('id-ID')
}

function parseJurnal(text) {
  // format: buy xauusd 2340 2350 0.1 pnl 250 emosi tenang catatan breakout
  const match = /^(buy|sell)\s+(\S+)\s+([\d.,]+)(?:\s+([\d.,]+))?(?:\s+([\d.,]+))?(?:\s+pnl\s+(-?[\d.,]+))?(?:\s+emosi\s+(\S+))?(?:\s+catatan\s+(.+))?$/i.exec(String(text || '').trim())
  if (!match) return null
  const n = (v) => {
    if (!v) return undefined
    const num = Number(String(v).replace(',', '.'))
    return Number.isFinite(num) ? num : undefined
  }
  return {
    arah: match[1].toLowerCase(),
    pair: match[2].toUpperCase(),
    entry: n(match[3]),
    exit: n(match[4]),
    lot: n(match[5]),
    pnl: n(match[6]),
    emosi: match[7] || '',
    catatan: match[8] || '',
  }
}

const handler = async (m, { usedPrefix, command }) => {
  const cmd = String(command || '').toLowerCase()

  /* ---------- journal ---------- */
  if (cmd === 'journal') {
    const sub = String(m.args?.[0] || '').toLowerCase()

    if (sub === 'del' || sub === 'hapus') {
      const id = Number(m.args?.[1])
      if (!Number.isFinite(id)) return m.reply(`Format: *${usedPrefix}journal del <id>*\nLihat id di *${usedPrefix}tradehistory*`)
      return m.reply(db.hapusJurnal(m.sender, id) ? `🗑️ Jurnal #${id} dihapus.` : `❌ Jurnal #${id} nggak ketemu.`)
    }

    const data = parseJurnal(m.text)
    if (!data || data.entry == null) {
      return m.reply(
`📓 *Jurnal Trading*
Catat transaksi biar bisa dievaluasi.

*${usedPrefix}journal buy xauusd 2340 2350 0.1 pnl 250 emosi tenang catatan breakout London*

Bagian *exit*, *lot*, *pnl*, *emosi*, *catatan* opsional.
Arah: buy / sell. Pnl pakai mata uang apapun (konsisten aja).

Lainnya:
• *${usedPrefix}tradehistory* — liat riwayat
• *${usedPrefix}journal del <id>* — hapus entry`
      )
    }

    // RR otomatis kalau ada entry & exit & arah, dari exit-entry (kalau SL-nya dicatat di catatan, manual)
    const id = db.tambahJurnal(m.sender, data)
    const rrText = data.pnl != null ? `\nCatat juga R:R-nya nanti di *${usedPrefix}tradecompare*.` : ''
    return m.reply(`✅ Jurnal #${id} kesimpen.\n${data.arah.toUpperCase()} ${data.pair} @ ${data.entry}${data.exit != null ? ` → ${data.exit}` : ''}${data.pnl != null ? ` (pnl ${data.pnl})` : ''}${rrText}`)
  }

  /* ---------- tradehistory ---------- */
  if (cmd === 'tradehistory') {
    const rows = db.jurnalTerakhir(m.sender, Number(m.args?.[0]) || 15)
    if (!rows.length) {
      return m.reply(`📓 Jurnal masih kosong.\nCatat transaksi pertama: *${usedPrefix}journal buy xauusd 2340 2350 pnl 250*`)
    }

    const s = db.statistikJurnal(m.sender)
    const isi = rows.map((r) => {
      const status = r.pnl != null ? (r.pnl > 0 ? `✅ +${r.pnl}` : r.pnl < 0 ? `❌ ${r.pnl}` : '➖ 0') : '⏳ open'
      return `#${r.id} ${r.arah.toUpperCase()} ${r.pair} @${r.entry}${r.exit != null ? `→${r.exit}` : ''} • ${status} • ${waktuLalu(r.dibuat)}`
    }).join('\n')

    return m.reply(
      [
`📕 *Riwayat Jurnal* (${rows.length} terakhir)`,
'',
isi,
'',
s.total
  ? `📊 Total: ${s.total} trade • Winrate ${s.winrate?.toFixed(0) ?? '?'}% • Net ${s.netProfit >= 0 ? '+' : ''}${s.netProfit.toFixed(0)}`
  : '',
'',
`_Detail: ${usedPrefix}tradecompare <id1> <id2> • Hapus: ${usedPrefix}journal del <id>_`,
      ].filter(Boolean).join('\n')
    )
  }

  /* ---------- tradecompare ---------- */
  if (cmd === 'tradecompare') {
    const [id1, id2] = (m.args || []).map(Number)
    if (!Number.isFinite(id1) || !Number.isFinite(id2)) {
      return m.reply(`Bandingin dua transaksi dari jurnal:\n*${usedPrefix}tradecompare 12 15*\nLihat id di *${usedPrefix}tradehistory*`)
    }
    const a = db.ambilJurnal(m.sender, id1)
    const b = db.ambilJurnal(m.sender, id2)
    if (!a || !b) return m.reply(`❌ Jurnal #${id1} atau #${id2} nggak ketemu.`)

    const baris = (label, va, vb) => `| ${label.padEnd(8)} | ${String(va).padEnd(14)} | ${String(vb).padEnd(14)} |`
    return m.reply(
      [
`⚖️ *Compare #${a.id} vs #${b.id}*`,
'',
'```',
baris('', `#${a.id}`, `#${b.id}`),
baris('Pair', a.pair, b.pair),
baris('Arah', a.arah.toUpperCase(), b.arah.toUpperCase()),
baris('Entry', a.entry, b.entry),
baris('Exit', a.exit ?? 'open', b.exit ?? 'open'),
baris('Lot', a.lot ?? '-', b.lot ?? '-'),
baris('PnL', a.pnl ?? '-', b.pnl ?? '-'),
baris('Emosi', a.emosi || '-', b.emosi || '-'),
'```',
'',
`Catatan A: ${a.catatan || '-'}\nCatatan B: ${b.catatan || '-'}`,
'',
`_Bandingin: apakah setup yang sama hasilnya konsisten? Emosi beda apa beda hasilnya?_`,
      ].join('\n')
    )
  }

  /* ---------- strategy ---------- */
  if (cmd === 'strategy') {
    const args = m.args || []
    const sub = String(args[0] || '').toLowerCase()

    if (!sub) {
      const daftar = db.daftarStrategi(m.sender)
      if (!daftar.length) return m.reply(`🧠 Belum ada strategi tersimpan.\n\nSimpan: *${usedPrefix}strategy breakoutLondon <deskripsi/persamaan>*`)
      const isi = daftar.map((s) => `• *${s.nama}* — ${s.isi.slice(0, 60)}${s.isi.length > 60 ? '…' : ''}`).join('\n')
      return m.reply(`🧠 *Strategi tersimpan:*\n\n${isi}\n\nDetail: *${usedPrefix}strategy <nama>*\nHapus: *${usedPrefix}strategy del <nama>*`)
    }

    if (sub === 'del' || sub === 'hapus') {
      const nama = args.slice(1).join(' ')
      if (!nama) return m.reply(`Format: *${usedPrefix}strategy del <nama>*`)
      return m.reply(db.hapusStrategi(m.sender, nama) ? `🗑️ Strategi "${nama}" dihapus.` : `❌ Strategi "${nama}" nggak ketemu.`)
    }

    const nama = args[0]
    const isi = args.slice(1).join(' ')

    if (!isi) {
      const s = db.ambilStrategi(m.sender, nama)
      if (!s) return m.reply(`❌ Strategi *${nama}* nggak ketemu.\nSimpan: *${usedPrefix}strategy ${nama} <isi>*`)
      return m.reply(`🧠 *${s.nama}*\n\n${s.isi}\n\n_Diupdate ${waktuLalu(s.updatedAt)}_`)
    }

    db.simpanStrategi(m.sender, nama, isi)
    return m.reply(`✅ Strategi *${nama}* kesimpen.\nLihat semua: *${usedPrefix}strategy*`)
  }

  /* ---------- backtest ---------- */
  if (cmd === 'backtest') {
    // backtest <nama strategi> <simbol> — analisa historis naik/turun N candle terakhir
    const nama = String(m.args?.[0] || '')
    const simbol = String(m.args?.[1] || 'XAUUSD').toUpperCase()
    const s = db.ambilStrategi(m.sender, nama)
    if (!s) {
      const daftar = db.daftarStrategi(m.sender)
      return m.reply(
        daftar.length
          ? `❌ Strategi *${nama}* nggak ketemu. Yang ada: ${daftar.map((x) => x.nama).join(', ')}\n\n*${usedPrefix}backtest <nama strategi> <simbol>*`
          : `❌ Belum ada strategi. Simpen dulu: *${usedPrefix}strategy <nama> <isi>*\nTerus: *${usedPrefix}backtest <nama> <simbol>*`
      )
    }

    await m.reply(`⏳ Backtest sederhana strategi *${nama}* di ${simbol}...`)

    try {
      const { klinesOtomatis, formatHarga } = await import('../../lib/market/quote.js')
      const ind = await import('../../lib/market/indicators.js')
      const candles = await klinesOtomatis(simbol, '1h', { limit: 200, range: '3mo' })
      const closes = candles.map((c) => c.close)

      // Backtest sederhana: strategi MA crossover (SMA20 vs SMA50) di data historis
      const sma20 = ind.sma(closes, 20)
      const sma50 = ind.sma(closes, 50)

      let wins = 0, losses = 0, equity = 1000
      const kurangData = sma50.filter((v) => v != null).length < 30

      for (let i = 1; i < closes.length; i++) {
        if (sma20[i] == null || sma50[i] == null || sma20[i - 1] == null || sma50[i - 1] == null) continue
        const crossUp = sma20[i - 1] <= sma50[i - 1] && sma20[i] > sma50[i]
        const crossDown = sma20[i - 1] >= sma50[i - 1] && sma20[i] < sma50[i]
        const nextClose = closes[i + 1] ?? closes[i]

        if (crossUp) {
          const ubah = (nextClose - closes[i]) / closes[i]
          equity *= 1 + ubah
          ubah > 0 ? wins++ : losses++
        } else if (crossDown) {
          const ubah = (closes[i] - nextClose) / closes[i]
          equity *= 1 + ubah
          ubah > 0 ? wins++ : losses++
        }
      }

      const total = wins + losses
      const wr = total ? (wins / total) * 100 : 0

      return m.reply(
        [
`🧪 *Backtest: ${nama}*`,
'',
`Simbol  : ${simbol} (1H, ${candles.length} candle)`,
`Metode  : SMA20/50 crossover (proxy sederhana)`,
'',
total
  ? `Sinyal  : ${total} kali\nWinrate : *${wr.toFixed(0)}%* (${wins}W/${losses}L)\nEquity  : 1000 → *${equity.toFixed(0)}* (${(((equity - 1000) / 1000) * 100).toFixed(1)}%)`
  : 'Nggak ketemu sinyal di periode ini.',
kurangData ? '\n⚠️ Data agak kurang — hasil mungkin kurang akurat.' : '',
'',
'_Backtest proxy pakai MA crossover karena deskripsi strategi nggak bisa dikonversi otomatis. Anggap ini gambaran kasar, bukan bukti._',
        ].filter(Boolean).join('\n')
      )
    } catch (err) {
      return m.reply(`❌ Backtest gagal: ${err?.message || err}`)
    }
  }

  /* ---------- virtualbalance ---------- */
  if (cmd === 'virtualbalance') {
    const sub = String(m.args?.[0] || '').toLowerCase()
    if (sub === 'reset') {
      const saldo = db.resetSaldoVirtual(m.sender)
      return m.reply(`🔄 Saldo virtual direset ke *$${saldo}.*`)
    }
    if (sub === 'set') {
      const nilai = Number(m.args?.[1])
      if (!Number.isFinite(nilai) || nilai <= 0) return m.reply(`Format: *${usedPrefix}virtualbalance set 5000*`)
      db.setSaldoVirtual(m.sender, nilai)
      return m.reply(`✅ Saldo virtual diset ke *$${nilai}.*`)
    }
    const saldo = db.saldoVirtual(m.sender)
    return m.reply(
      [
`💵 *Saldo Virtual: $${saldo}*`,
'',
`Reset : *${usedPrefix}virtualbalance reset* (balik $10.000)`,
`Set   : *${usedPrefix}virtualbalance set 5000*`,
'',
`_Dipakai buat paper trade — simulasi tanpa uang nyata._`,
      ].join('\n')
    )
  }

  /* ---------- papertrade ---------- */
  if (cmd === 'papertrade') {
    const sub = String(m.args?.[0] || '').toLowerCase()

    if (sub === 'close') {
      const id = Number(m.args?.[1])
      const exit = Number(String(m.args?.[2] || '').replace(',', '.'))
      if (!Number.isFinite(id) || !Number.isFinite(exit)) return m.reply(`Format: *${usedPrefix}papertrade close <id> <harga exit>*\nLihat id posisi di *${usedPrefix}papertrade*`)

      const hasil = db.tutupPosisi(m.sender, id, exit)
      if (!hasil) return m.reply(`❌ Posisi #${id} nggak ketemu / udah ditutup.`)

      return m.reply(
        `✅ Posisi #${hasil.id} ${hasil.arah.toUpperCase()} ${hasil.pair} ditutup @ ${exit}\n` +
        `PnL: *${hasil.pnl >= 0 ? '+' : ''}${hasil.pnl.toFixed(2)}* — saldo sekarang $${db.saldoVirtual(m.sender).toFixed(2)}`
      )
    }

    if (sub === 'history') {
      const rows = db.riwayatPaper(m.sender)
      if (!rows.length) return m.reply('Riwayat paper trade masih kosong.')
      const isi = rows.map((r) => `#${r.id} ${r.arah.toUpperCase()} ${r.pair} ${r.entry}→${r.exit} • ${r.pnl >= 0 ? '+' : ''}${r.pnl.toFixed(2)}`).join('\n')
      const total = rows.reduce((a, r) => a + r.pnl, 0)
      return m.reply(`🧾 *Riwayat paper trade:*\n\n${isi}\n\nTotal PnL: ${total >= 0 ? '+' : ''}${total.toFixed(2)}`)
    }

    if (sub === 'open' || !sub) {
      const buka = db.posisiTerbuka(m.sender)
      const saldo = db.saldoVirtual(m.sender)
      const nilaiBuka = buka.reduce((a, p) => a + p.entry * p.lot * 10, 0)

      const baris = [`💵 Saldo: *$${saldo.toFixed(2)}* (margin terpakai ≈ $${nilaiBuka.toFixed(2)})`, '']

      if (!buka.length) {
        baris.push('Nggak ada posisi terbuka.', '', `Buka posisi: *${usedPrefix}papertrade buy xauusd 2340 0.1*`)
      } else {
        baris.push('*Posisi terbuka:*')
        for (const p of buka) {
          baris.push(`#${p.id} ${p.arah.toUpperCase()} ${p.pair} @${p.entry} lot ${p.lot} • ${waktuLalu(p.dibuat)}`)
        }
        baris.push('', `Tutup: *${usedPrefix}papertrade close <id> <harga>*`)
      }
      baris.push(`History: *${usedPrefix}papertrade history*`)
      return m.reply(baris.join('\n'))
    }

    // open posisi: papertrade buy xauusd 2340 0.1
    const arah = sub === 'buy' || sub === 'sell' ? sub : ''
    if (!arah) return m.reply(`Format:\n*${usedPrefix}papertrade buy xauusd 2340 0.1*\n*${usedPrefix}papertrade close <id> <harga>*\n*${usedPrefix}papertrade history*`)

    const pair = String(m.args?.[1] || '').toUpperCase()
    const entry = Number(String(m.args?.[2] || '').replace(',', '.'))
    const lot = Number(String(m.args?.[3] || '0.1').replace(',', '.'))
    if (!pair || !Number.isFinite(entry) || !Number.isFinite(lot)) return m.reply(`Format: *${usedPrefix}papertrade ${arah} <pair> <entry> <lot>*\nContoh: *${usedPrefix}papertrade buy xauusd 2340 0.1*`)

    try {
      const id = db.bukaPosisi(m.sender, pair, arah, entry, lot)
      return m.reply(`✅ Posisi #${id} dibuka: ${arah.toUpperCase()} ${pair} @ ${entry} (lot ${lot})\nSaldo: $${db.saldoVirtual(m.sender).toFixed(2)}\nTutup: *${usedPrefix}papertrade close ${id} <harga>*`)
    } catch (err) {
      return m.reply(`❌ ${err.message}`)
    }
  }

  /* ---------- trademood ---------- */
  if (cmd === 'trademood') {
    const emosi = (m.args || []).join(' ').trim()
    if (!emosi) {
      return m.reply(
`🧘 *Trade Mood*
Catat emosi sebelum masuk posisi — buat evaluasi nanti.

*${usedPrefix}trademood FOMO banget liat BTC naik*
*${usedPrefix}trademood tenang, sesuai plan*

Emosi kesimpen di jurnal. Nanti keliatan pola: emosi apa yang bikin profit/rugi.`
      )
    }
    const id = db.tambahJurnal(m.sender, { pair: 'MOOD', arah: 'buy', entry: 0, emosi: emosi.slice(0, 100), catatan: 'catatan emosi' })
    return m.reply(`🧘 Emosi tercatat (#${id}): _${emosi}_\nSemoga tradingnya sesuai plan, bukan sesuai emosi.`)
  }

  /* ---------- fomocheck ---------- */
  if (cmd === 'fomocheck') {
    return m.reply(
      [
'😤 *FOMO Checklist*',
'',
'Sebelum buru-buru masuk posisi, jawab dulu:',
'',
'1️⃣ Apa aku udah punya rencana entry dari SEBELUM harga gerak?',
'2️⃣ Apa SL & TP-nya udah jelas?',
'3️⃣ Kalau harga gerak MELAWAN aku, aku udah tau mau gimana?',
'4️⃣ Apa aku masuk karena takut ketinggalan, bukan karena setup?',
'5️⃣ Ukuran posisinya masih sesuai rules risiko (≤2% modal)?',
'',
'❌ Kalau ada 1 saja yang jawabannya "nggak" — JANGAN masuk.',
'',
'_Pasar bukan mau kabur. Besok masih ada setup._',
      ].join('\n')
    )
  }

  /* ---------- dailyreview ---------- */
  if (cmd === 'dailyreview') {
    const rows = db.jurnalTerakhir(m.sender, 100).filter((r) => Date.now() - r.dibuat < 86400000 && r.pair !== 'MOOD')
    const moods = db.jurnalTerakhir(m.sender, 100).filter((r) => Date.now() - r.dibuat < 86400000 && r.pair === 'MOOD')

    if (!rows.length && !moods.length) {
      return m.reply(`📅 Belum ada aktivitas trading hari ini.\nCatat: *${usedPrefix}journal buy xauusd 2340 2360 pnl 200*`)
    }

    const selesai = rows.filter((r) => r.pnl != null)
    const wins = selesai.filter((r) => r.pnl > 0)
    const net = selesai.reduce((a, r) => a + r.pnl, 0)

    return m.reply(
      [
`📅 *Review Harian* — ${new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}`,
'',
`Transaksi : ${rows.length} (selesai ${selesai.length})`,
selesai.length ? `Menang    : ${wins.length} (${((wins.length / selesai.length) * 100).toFixed(0)}%)` : '',
selesai.length ? `Net PnL   : ${net >= 0 ? '+' : ''}${net.toFixed(0)}` : '',
moods.length ? `Emosi hari ini: ${moods.map((r) => r.emosi).join(' • ')}` : '',
'',
selesai.length
  ? (net > 0 ? '_Hari yang baik. Apa yang bikin profit — lanjutin._' : '_Hari berat. Ini bagian dari proses — jangan ngandel balas dendam._')
  : '_Belum ada yang ditutup hari ini._',
      ].filter(Boolean).join('\n')
    )
  }

  /* ---------- weeklyreview ---------- */
  if (cmd === 'weeklyreview') {
    const rows = db.jurnalTerakhir(m.sender, 200).filter((r) => Date.now() - r.dibuat < 7 * 86400000 && r.pair !== 'MOOD')
    if (!rows.length) return m.reply(`📅 Belum ada transaksi dalam 7 hari terakhir.`)

    const selesai = rows.filter((r) => r.pnl != null)
    const wins = selesai.filter((r) => r.pnl > 0)
    const net = selesai.reduce((a, r) => a + r.pnl, 0)
    const pairHitung = {}
    for (const r of selesai) pairHitung[r.pair] = (pairHitung[r.pair] || 0) + 1
    const favorit = Object.entries(pairHitung).sort((a, b) => b[1] - a[1])[0]

    return m.reply(
      [
`🗓️ *Review Mingguan* — 7 hari terakhir`,
'',
`Transaksi : ${rows.length} (selesai ${selesai.length})`,
selesai.length ? `Winrate   : ${((wins.length / selesai.length) * 100).toFixed(0)}% (${wins.length}W/${selesai.length - wins.length}L)` : '',
selesai.length ? `Net PnL   : ${net >= 0 ? '+' : ''}${net.toFixed(0)}` : '',
favorit ? `Pair favorit : ${favorit[0]} (${favorit[1]}x)` : '',
'',
selesai.length
  ? (net > 0 ? '_Minggu hijau 🌿. Pertahankan discipline-nya._' : '_Minggu merah 🔴. Review jurnal: setup mana yang paling bikin rugi?_')
  : '',
      ].filter(Boolean).join('\n')
    )
  }

  /* ---------- monthlyreport ---------- */
  if (cmd === 'monthlyreport') {
    const rows = db.jurnalTerakhir(m.sender, 500).filter((r) => Date.now() - r.dibuat < 30 * 86400000 && r.pair !== 'MOOD')
    const s = db.statistikJurnal(m.sender)

    if (!rows.length) return m.reply(`📊 Belum ada transaksi dalam 30 hari terakhir.`)

    const selesai = rows.filter((r) => r.pnl != null)
    const net = selesai.reduce((a, r) => a + r.pnl, 0)
    const profit = selesai.filter((r) => r.pnl > 0).reduce((a, r) => a + r.pnl, 0)
    const loss = Math.abs(selesai.filter((r) => r.pnl <= 0).reduce((a, r) => a + r.pnl, 0))
    const pf = loss > 0 ? profit / loss : (profit > 0 ? Infinity : null)

    return m.reply(
      [
`📊 *Laporan Bulanan* — ${new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}`,
'',
`Transaksi : ${rows.length} (selesai ${selesai.length})`,
s.total ? `Winrate   : ${s.winrate?.toFixed(0)}%` : '',
`Net PnL   : ${net >= 0 ? '+' : ''}${net.toFixed(0)}`,
pf != null ? `Profit factor : ${Number.isFinite(pf) ? pf.toFixed(2) : '∞'}` : '',
'',
pf != null && pf >= 1.5 ? '_Bulan solid. Sistem jalan sesuai ekspektasi._'
  : pf != null && pf >= 1 ? '_Tipis tapi masih hijau. Cari edge tambahan._'
  : selesai.length ? '_Merah. Saatnya audit: setup, lot size, dan emosi._' : '_Belum ada yang closed bulan ini._',
      ].filter(Boolean).join('\n')
    )
  }

  /* ---------- traderules ---------- */
  if (cmd === 'traderules') {
    const rules = db.daftarStrategi(m.sender).find((s) => /^rules$/i.test(s.nama))
    if (rules) return m.reply(`📏 *Aturan Trading Saya:*\n\n${rules.isi}`)
    return m.reply(
      [
'📏 *Aturan Trading*',
'',
'Belum ada rules tersimpan. Simpan sekali, baca tiap hari:',
'',
`*${usedPrefix}strategy rules*`,
`1. Risiko maks 2% per trade`,
`2. SL wajib pasang sebelum entry`,
`3. Max 3 trade sehari`,
`4. Nggak trading saat ada news merah`,
`5. Rugi 2x berturut → stop, review besok`,
'',
'_Rules yang gak ditulis = rules yang gak dijaga._',
      ].join('\n')
    )
  }

  return m.reply(`Perintah jurnal nggak kebaca. Coba: *${usedPrefix}journal buy xauusd 2340 2350 pnl 200*`)
}

handler.command = /^(journal|tradehistory|tradecompare|strategy|backtest|papertrade|virtualbalance|trademood|fomocheck|dailyreview|weeklyreview|monthlyreport|traderules)$/
handler.help = [
  'journal buy <pair> <entry> [exit lot pnl emosi catatan]',
  'tradehistory [n]',
  'tradecompare <id1> <id2>',
  'strategy <nama> <isi>',
  'backtest <nama> <simbol>',
  'papertrade buy|sell <pair> <entry> <lot>',
  'virtualbalance [set|reset]',
  'trademood <emosi>',
  'fomocheck',
  'dailyreview', 'weeklyreview', 'monthlyreport', 'traderules',
]
handler.menuHelp = ['journal', 'tradehistory', 'strategy', 'backtest', 'papertrade', 'trademood', 'fomocheck', 'dailyreview', 'traderules']
handler.tags = ['market']
handler.category = 'market'
handler.description = 'Jurnal trading: catat, evaluasi, paper trade, disiplin'

export default handler