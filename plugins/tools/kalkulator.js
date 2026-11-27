// Kalkulator aman — whitelist karakter & nama fungsi, bukan eval bebas
const ans = new Map()

const FUNGSI = ['sqrt', 'cbrt', 'log', 'ln', 'sin', 'cos', 'tan', 'PI', 'abs', 'round', 'floor', 'ceil', 'ans']

function hitung(expr, prevAns) {
  let e = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/\^/g, '**')

  let cek = e
  for (const f of FUNGSI) cek = cek.split(f).join(' ')
  cek = cek.replace(/[eE][+-]?\d+/g, '')
  if (!/^[0-9+\-*/^%(),.\s]+$/.test(cek)) throw new Error('Karakter tidak didukung')

  const fungsi = new Function(`"use strict"; const ans = ${prevAns ?? 0}; const sqrt=Math.sqrt; const cbrt=Math.cbrt; const log=Math.log10; const ln=Math.log; const sin=Math.sin; const cos=Math.cos; const tan=Math.tan; const PI=Math.PI; const abs=Math.abs; const round=Math.round; const floor=Math.floor; const ceil=Math.ceil; return (${e})`)
  const hasil = fungsi()
  if (typeof hasil !== 'number' || !Number.isFinite(hasil)) throw new Error('Hasil tidak valid')
  return hasil
}

const handler = async (m, { text, command }) => {
  if (!text) {
    return m.reply(
      `🧮 *Kalkulator*\n\n` +
      `Contoh:\n*.${command}* 128*45+12\n*.${command}* 2^10\n*.${command}* sqrt(144)\n*.${command}* ans*7 (ulang hasil sebelumnya)\n\n` +
      `Didukung: + - * / ^ % ( ) sqrt cbrt log ln sin cos tan abs round floor ceil PI`
    )
  }

  try {
    const hasil = hitung(text, ans.get(m.sender))
    ans.set(m.sender, hasil)
    const tampil = Number.isInteger(hasil) ? hasil.toLocaleString('id-ID') : hasil.toPrecision(12).replace(/0+$/, '').replace(/\.$/, '')
    await m.reply(`🧮 \`${text}\`\n\n✖️➗➕➖\n🟰 *${tampil}*`)
  } catch (err) {
    await m.reply(`❌ ${err.message}`)
  }
}

handler.command = /^(kalkulator|calc|kalku|hitung)$/i
handler.help = ['calc <operasi>']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Kalkulator matematika'

export default handler