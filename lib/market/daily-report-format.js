const esc = (value) => String(value ?? '')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

export function marketDirection(change) {
  if (change == null || change === '') return 'N/A'
  if (!Number.isFinite(Number(change))) return 'N/A'
  if (Number(change) >= 0.5) return 'NAIK'
  if (Number(change) <= -0.5) return 'TURUN'
  return 'SIDEWAYS'
}

export function localDateParts(date = new Date(), timeZone = 'Asia/Jakarta') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return {
    dateKey: `${fields.year}-${fields.month}-${fields.day}`,
    hour: Number(fields.hour),
    minute: Number(fields.minute),
    label: new Intl.DateTimeFormat('id-ID', {
      timeZone,
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(date),
    time: `${fields.hour}:${fields.minute}`,
  }
}

export function formatMarketPrice(asset) {
  if (asset?.price == null || asset.price === '') return '-'
  const amount = Number(asset?.price)
  if (!Number.isFinite(amount)) return '-'
  const fractionDigits = amount >= 1000 ? 2 : amount >= 1 ? 4 : 8
  const formatted = amount.toLocaleString('en-US', {
    maximumFractionDigits: fractionDigits,
  })
  return `${asset.currency === 'IDR' ? 'Rp' : asset.currency === 'USD' ? '$' : ''}${formatted}`
}

export function formatMarketChange(change) {
  if (change == null || change === '') return 'N/A'
  const number = Number(change)
  if (!Number.isFinite(number)) return 'N/A'
  return `${number >= 0 ? '+' : ''}${number.toFixed(2)}%`
}

export function formatMarketText(report) {
  const lines = [
    `🦖 *OMNI MARKET RUN — ${report.date.label.toUpperCase()}*`,
    `⏱️ Update ${report.date.time} WIB · Data publik`,
    '',
  ]

  for (const group of report.groups) {
    lines.push(`${group.icon} *${group.title}*`)
    for (const asset of group.assets) {
      lines.push(
        `• ${asset.name}: *${formatMarketPrice(asset)}* · ${formatMarketChange(asset.change)} · ${marketDirection(asset.change)}`
      )
      if (asset.technical) {
        const { trend, rsi } = asset.technical
        lines.push(`  1H: ${trend || 'N/A'}${Number.isFinite(rsi) ? ` · RSI ${rsi.toFixed(1)}` : ''}`)
      }
      if (asset.error) lines.push(`  Data detail: ${asset.error}`)
    }
    if (!group.assets.length) lines.push('• Data tidak tersedia saat laporan dibuat.')
    lines.push('')
  }

  if (report.cryptoMood) {
    const mood = report.cryptoMood
    lines.push('🎭 *SENTIMEN CRYPTO*')
    lines.push(`Fear & Greed: ${mood.fearGreed ?? 'N/A'}${mood.fearGreedLabel ? ` (${mood.fearGreedLabel})` : ''}`)
    lines.push(`Dominasi BTC/ETH: ${mood.btcDominance ?? 'N/A'}% / ${mood.ethDominance ?? 'N/A'}%`)
    if (mood.marketCapChange != null) {
      lines.push(`Market cap 24 jam: ${formatMarketChange(mood.marketCapChange)}`)
    }
    if (mood.btcFunding != null) lines.push(`BTC funding rate: ${formatMarketChange(mood.btcFunding * 100)}%`)
    if (mood.btcOpenInterest != null) {
      lines.push(`BTC futures OI: ${Number(mood.btcOpenInterest).toLocaleString('id-ID')} kontrak`)
    }
    if (mood.error) lines.push(`Catatan: ${mood.error}`)
    lines.push('')
  }

  if (report.events.length) {
    lines.push('📅 *EVENT EKONOMI HARI INI*')
    for (const event of report.events.slice(0, 6)) {
      lines.push(`• ${event.time} · ${event.impact} · ${event.title} (${event.country})`)
    }
    if (report.events.length > 6) lines.push(`• +${report.events.length - 6} event lainnya`)
    lines.push('')
  } else if (report.eventsError) {
    lines.push(`📅 Event ekonomi: ${report.eventsError}`, '')
  } else {
    lines.push('📅 Tidak ada event ekonomi berdampak tinggi/menengah hari ini.', '')
  }

  lines.push(
    '🧭 *Bacaan cepat:* ringkasan harga dan teknikal 1H, bukan prediksi pasti.',
    '_Data bisa terlambat/gagal dari penyedia. Bukan saran finansial; cek ulang sebelum mengambil keputusan._'
  )
  return lines.join('\n')
}

function svgText(value, x, y, size, color, weight = 400, anchor = 'start') {
  return `<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${esc(value)}</text>`
}

function svgCard(asset, x, y, width, index) {
  const change = asset.change == null ? NaN : Number(asset.change)
  const accent = !Number.isFinite(change) ? '#8ba7a2' : change >= 0 ? '#61f4c2' : '#ff718c'
  const state = marketDirection(asset.change)
  const trend = asset.technical?.trend || 'Teknikal 1H tidak tersedia'
  const rsi = Number.isFinite(asset.technical?.rsi) ? `RSI ${asset.technical.rsi.toFixed(1)}` : ''
  const technical = [trend, rsi].filter(Boolean).join('  ·  ')

  return [
    `<rect x="${x}" y="${y}" width="${width}" height="154" rx="22" fill="#0b191b" stroke="#aaffdd" stroke-opacity=".17"/>`,
    `<circle cx="${x + 27}" cy="${y + 33}" r="7" fill="${accent}"/>`,
    svgText(asset.symbol, x + 46, y + 39, 15, '#8ba7a2', 700),
    svgText(asset.name, x + 22, y + 76, 23, '#f2fff9', 700),
    svgText(formatMarketPrice(asset), x + 22, y + 111, 28, '#f2fff9', 700),
    svgText(`${formatMarketChange(asset.change)}  ·  ${state}`, x + 22, y + 137, 14, accent, 700),
    svgText(technical, x + width - 22, y + 137, 11, '#8ba7a2', 600, 'end'),
    asset.error ? svgText(`Data parsial: ${asset.error}`, x + 22, y + 150, 9, '#ffd66b') : '',
  ].join('')
}

export function buildMarketDashboardSvg(report) {
  const assets = report.groups.flatMap((group) =>
    group.assets.map((asset) => ({ ...asset, groupIcon: group.icon, groupTitle: group.title }))
  )
  const width = 1100
  const margin = 42
  const gap = 18
  const cardWidth = (width - margin * 2 - gap) / 2
  const rowCount = Math.ceil(assets.length / 2)
  const cardsTop = 280
  const cardsBottom = cardsTop + rowCount * 172
  const moodHeight = report.cryptoMood ? 178 : 0
  const eventHeight = Math.min(report.events.length, 4) * 27 + 94
  const height = cardsBottom + moodHeight + eventHeight + 170
  const defs = `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#071b20"/><stop offset=".56" stop-color="#0b302f"/><stop offset="1" stop-color="#04090b"/></linearGradient>
    <radialGradient id="glow"><stop stop-color="#61f4c2" stop-opacity=".25"/><stop offset="1" stop-color="#61f4c2" stop-opacity="0"/></radialGradient>
  </defs>`
  const dino = `<g transform="translate(934 66)" fill="#b9ff78">
    <rect x="12" y="3" width="56" height="40" rx="8"/><rect x="36" y="-7" width="22" height="18" rx="5"/>
    <rect x="54" y="23" width="29" height="10" rx="4"/><rect x="23" y="38" width="15" height="29" rx="5"/>
    <rect x="55" y="38" width="14" height="29" rx="5"/><rect x="-3" y="25" width="20" height="9" rx="4"/>
    <circle cx="52" cy="3" r="3" fill="#071b20"/>
  </g>`
  const cards = assets.map((asset, index) => {
    const x = margin + (index % 2) * (cardWidth + gap)
    const y = cardsTop + Math.floor(index / 2) * 172
    return svgCard(asset, x, y, cardWidth, index)
  }).join('')
  let y = cardsBottom + 24
  let sections = ''

  if (report.cryptoMood) {
    sections += `<rect x="${margin}" y="${y}" width="${width - margin * 2}" height="150" rx="22" fill="#0b191b" stroke="#aaffdd" stroke-opacity=".17"/>`
    sections += svgText('CRYPTO SENTIMENT', margin + 24, y + 34, 13, '#61f4c2', 700)
    sections += svgText(`Fear & Greed: ${report.cryptoMood.fearGreed ?? 'N/A'} ${report.cryptoMood.fearGreedLabel || ''}`, margin + 24, y + 73, 21, '#f2fff9', 700)
    sections += svgText(`Dominasi BTC ${report.cryptoMood.btcDominance ?? 'N/A'}%   ·   ETH ${report.cryptoMood.ethDominance ?? 'N/A'}%`, margin + 24, y + 108, 17, '#d3ff70', 600)
    sections += svgText(`Market cap 24 jam: ${formatMarketChange(report.cryptoMood.marketCapChange)}`, width - margin - 24, y + 73, 16, '#8ba7a2', 600, 'end')
    const derivativeInfo = [
      report.cryptoMood.btcFunding != null ? `BTC funding ${formatMarketChange(report.cryptoMood.btcFunding * 100)}%` : '',
      report.cryptoMood.btcOpenInterest != null ? `BTC OI ${Number(report.cryptoMood.btcOpenInterest).toLocaleString('id-ID')}` : '',
    ].filter(Boolean).join('  ·  ')
    if (derivativeInfo) sections += svgText(derivativeInfo, width - margin - 24, y + 108, 13, '#8ba7a2', 500, 'end')
    y += moodHeight
  }

  sections += `<rect x="${margin}" y="${y}" width="${width - margin * 2}" height="${eventHeight}" rx="22" fill="#0b191b" stroke="#aaffdd" stroke-opacity=".17"/>`
  sections += svgText('RADAR EVENT EKONOMI', margin + 24, y + 34, 13, '#ffd66b', 700)
  const events = report.events.slice(0, 4)
  if (events.length) {
    events.forEach((event, index) => {
      sections += svgText(`${event.time}  ·  ${event.impact}  ·  ${event.title} (${event.country})`, margin + 24, y + 69 + index * 27, 15, '#f2fff9', 500)
    })
  } else {
    sections += svgText(report.eventsError || 'Tidak ada event berdampak tinggi/menengah yang tercatat.', margin + 24, y + 74, 16, '#8ba7a2')
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    ${defs}<rect width="100%" height="100%" fill="url(#bg)"/><circle cx="100" cy="40" r="280" fill="url(#glow)"/>
    <path d="M0 ${cardsTop - 24} Q130 ${cardsTop - 52} 260 ${cardsTop - 24} T520 ${cardsTop - 24} T780 ${cardsTop - 24} T1100 ${cardsTop - 24}" fill="none" stroke="#61f4c2" stroke-opacity=".26" stroke-width="2"/>
    ${dino}
    ${svgText('OMNI ZENITH', margin, 55, 14, '#61f4c2', 700)}
    ${svgText('MARKET RUN', margin, 108, 46, '#f2fff9', 800)}
    ${svgText(`${report.date.label} · UPDATE ${report.date.time} WIB`, margin, 145, 17, '#8ba7a2', 600)}
    ${svgText(`${assets.length} ASET  ·  PUBLIK DATA  ·  SNAPSHOT PAGI`, margin, 185, 12, '#d3ff70', 700)}
    ${svgText('MARKET TRACK', margin, 248, 13, '#61f4c2', 700)}
    ${cards}${sections}
    ${svgText('Ringkasan kondisi, bukan prediksi atau saran finansial.', margin, height - 60, 14, '#8ba7a2')}
    ${svgText('OMNI MARKET RUN  ·  05:00 WIB', width - margin, height - 60, 12, '#8ba7a2', 600, 'end')}
  </svg>`
}

export function buildMarketDashboardHtml(report) {
  const groups = report.groups.map((group) => `
    <section class="group">
      <div class="groupTitle">${esc(group.icon)} ${esc(group.title)}</div>
      <div class="grid">${group.assets.map((asset) => {
        const changeClass = asset.change == null
          ? 'flat'
          : Number(asset.change) >= 0
            ? 'up'
            : 'down'
        const trend = asset.technical?.trend || 'Data teknikal belum tersedia'
        const rsi = Number.isFinite(asset.technical?.rsi) ? `RSI ${asset.technical.rsi.toFixed(1)}` : ''
        return `<article class="card"><div class="assetTop"><span>${esc(asset.symbol)}</span><b class="${changeClass}">${esc(formatMarketChange(asset.change))}</b></div>
          <h2>${esc(asset.name)}</h2><div class="price">${esc(formatMarketPrice(asset))}</div>
          <div class="trend">${esc(trend)}${rsi ? ` · ${esc(rsi)}` : ''}</div>
          ${asset.error ? `<small>${esc(asset.error)}</small>` : ''}
        </article>`
      }).join('')}</div>
    </section>`).join('')
  const mood = report.cryptoMood ? `
    <section class="group">
      <div class="groupTitle">🎭 Sentimen Crypto</div>
      <article class="card mood"><div><small>FEAR &amp; GREED</small><strong>${esc(report.cryptoMood.fearGreed ?? 'N/A')}</strong><span>${esc(report.cryptoMood.fearGreedLabel || 'belum ada data')}</span></div>
      <div><small>DOMINASI BTC / ETH</small><strong>${esc(report.cryptoMood.btcDominance ?? 'N/A')}% / ${esc(report.cryptoMood.ethDominance ?? 'N/A')}%</strong><span>Market cap 24 jam ${esc(formatMarketChange(report.cryptoMood.marketCapChange))}</span>
      <span>${report.cryptoMood.btcFunding != null ? `Funding BTC ${esc(formatMarketChange(report.cryptoMood.btcFunding * 100))}%` : ''}${report.cryptoMood.btcOpenInterest != null ? ` · OI ${esc(Number(report.cryptoMood.btcOpenInterest).toLocaleString('id-ID'))}` : ''}</span></div></article>
    </section>` : ''
  const eventRows = report.events.length
    ? report.events.slice(0, 8).map((event) => `<li><b>${esc(event.time)}</b><span>${esc(event.impact)}</span>${esc(event.title)} <small>${esc(event.country)}</small></li>`).join('')
    : `<li>${esc(report.eventsError || 'Tidak ada event berdampak tinggi/menengah hari ini.')}</li>`

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      *{box-sizing:border-box}body{margin:0;padding:14px;background:radial-gradient(circle at 15% -8%,#1d5a4c,#0a2224 38%,#04090b 82%);color:#f2fff9;font:14px Arial,sans-serif}
      main{max-width:760px;margin:auto}.header{position:relative;overflow:hidden;padding:22px 20px 18px;border:1px solid #aaffdd25;border-radius:22px;background:linear-gradient(135deg,#ffffff12,#ffffff04);box-shadow:0 18px 50px #0006}
      .eyebrow,.groupTitle{color:#61f4c2;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;font-size:11px}.header h1{font-size:27px;margin:8px 0}.header p{color:#8ba7a2;margin:0}.dino{position:absolute;right:16px;top:12px;font-size:45px;filter:drop-shadow(0 0 15px #61f4c277)}
      .stats{display:flex;gap:8px;margin:12px 0}.pill{padding:9px 12px;border-radius:12px;background:#ffffff0b;border:1px solid #aaffdd1c;color:#d3ffda;font-size:11px}
      .group{margin-top:14px}.groupTitle{margin:0 0 8px 2px}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
      .card{padding:13px;border-radius:17px;border:1px solid #aaffdd20;background:linear-gradient(145deg,#0b191b,#102426);box-shadow:0 10px 25px #0003}
      .assetTop{display:flex;justify-content:space-between;color:#8ba7a2;font-size:11px;font-weight:700}.assetTop b{color:#61f4c2}.assetTop b.down{color:#ff718c}.assetTop b.flat{color:#8ba7a2}.card h2{font-size:15px;margin:10px 0 4px}.price{font-size:21px;font-weight:800}.trend{margin-top:7px;color:#8ba7a2;font-size:11px}.card small{display:block;color:#ffd66b;margin-top:7px}
      .mood{display:flex;justify-content:space-between;gap:12px}.mood div{display:flex;flex-direction:column;gap:6px}.mood small{color:#8ba7a2;font-size:9px;letter-spacing:.7px}.mood strong{font-size:18px;color:#d3ff70}.mood span{font-size:11px;color:#8ba7a2}
      .events{list-style:none;padding:0;margin:0}.events li{display:flex;gap:8px;align-items:baseline;padding:9px 2px;border-top:1px solid #aaffdd13;font-size:12px}.events li:first-child{border-top:0}.events b{color:#ffd66b}.events span{color:#ff9b6d;font-size:10px}.events small{color:#8ba7a2}
      footer{padding:16px 4px;color:#8ba7a2;font-size:10px;line-height:1.5}.ground{height:5px;border-radius:9px;background:linear-gradient(90deg,#52e7b6,#b9ff78,#52e7b6);margin-top:14px;box-shadow:0 0 16px #63f4c277}
      @media(max-width:420px){body{padding:9px}.grid{gap:7px}.card{padding:11px}.price{font-size:17px}.header h1{font-size:23px}.mood strong{font-size:15px}}
    </style></head><body><main><header class="header"><div class="dino">🦖</div><div class="eyebrow">Omni Zenith · Market Run</div>
      <h1>Market Briefing</h1><p>${esc(report.date.label)} · Update ${esc(report.date.time)} WIB</p></header>
      <div class="stats"><span class="pill">${report.groups.reduce((count, group) => count + group.assets.length, 0)} aset</span><span class="pill">Snapshot pagi</span><span class="pill">Data publik</span></div>
      ${groups}${mood}<section class="group"><div class="groupTitle">📡 Radar Event Ekonomi</div><article class="card"><ul class="events">${eventRows}</ul></article></section>
      <div class="ground"></div><footer>Harga/teknikal dapat terlambat atau tidak tersedia. Ringkasan ini bukan prediksi atau saran finansial; verifikasi data sebelum mengambil keputusan.</footer>
    </main></body></html>`
}

export default {
  marketDirection,
  localDateParts,
  formatMarketPrice,
  formatMarketChange,
  formatMarketText,
  buildMarketDashboardSvg,
  buildMarketDashboardHtml,
}
