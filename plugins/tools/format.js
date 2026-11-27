/**
 * Omni Zenith — konversi format teks/data (YAML, XML, JSON, CSV, HTML, Markdown).
 * Sengaja pakai parser sendiri: di package.json nggak ada js-yaml/fast-xml-parser,
 * jadi nggak perlu `npm install` tambahan di panel.
 *
 * Catatan jujur: YAML yang didukung subset umum (map berindentasi, list,
 * scalar, flow list [a, b], komentar). YAML anchor/alias/multi-doc nggak.
 */

const BATAS_OUTPUT = 4000
const MONO = (s) => '```' + s + '```'
const AMBIL = (m, text) => (text || m.quoted?.text || '').trim()

function potong(s) {
  return s.length > BATAS_OUTPUT ? `${s.slice(0, BATAS_OUTPUT)}\n\n… _(dipotong, total ${s.length} karakter)_` : s
}

/* ============================ YAML ============================ */
function skalarYaml(s) {
  const v = s.trim()
  if (v === '' || v === 'null' || v === '~') return null
  if (v === 'true') return true
  if (v === 'false') return false
  if (/^-?\d+$/.test(v)) return Number(v)
  if (/^-?\d*\.\d+$/.test(v)) return Number(v)
  if (/^\[.*\]$/.test(v)) {
    return v.slice(1, -1).split(',').map((x) => skalarYaml(x)).filter((x) => x !== null || /,/.test(v))
  }
  if (/^".*"$/.test(v) || /^'.*'$/.test(v)) return v.slice(1, -1)
  return v
}

function yamlKeObjek(input) {
  const baris = input
    .split(/\r?\n/)
    .map((l) => ({ ind: (l.match(/^[ \t]*/) || [''])[0].length, txt: l.replace(/\s+#(?=[^'"]*$)/, '').trim() }))
    .filter((l) => l.txt && !l.txt.startsWith('#'))

  if (!baris.length) return {}
  let i = 0

  const pasangan = (s) => /^([^:]+):\s*(.*)$/.exec(s)

  function blok() {
    const jangkar = baris[i].ind

    if (baris[i].txt.startsWith('-')) {
      const arr = []
      while (i < baris.length && baris[i].ind === jangkar && baris[i].txt.startsWith('-')) {
        const maju = /^-\s*/.exec(baris[i].txt)[0].length
        const isi = baris[i].txt.slice(maju).trim()
        if (!isi) {
          i++
          if (i < baris.length && baris[i].ind > jangkar) arr.push(blok())
          else arr.push(null)
          continue
        }
        // item list yang isinya map ("- name: a"): geser baris ke kolom setelah "- "
        // lalu baca sebagai map. Item scalar ("- a") langsung diambil nilainya.
        if (pasangan(isi)) {
          baris[i] = { ind: baris[i].ind + maju, txt: isi }
          arr.push(blok())
        } else {
          i++
          arr.push(skalarYaml(isi))
        }
      }
      return arr
    }

    const obj = {}
    while (i < baris.length && baris[i].ind === jangkar && !baris[i].txt.startsWith('-')) {
      const kv = pasangan(baris[i].txt)
      const kunci = (kv ? kv[1] : baris[i].txt).trim().replace(/^["']|["']$/g, '')
      if (!kv) { i++; continue }
      i++
      if (kv[2] === '') {
        if (i < baris.length && baris[i].ind > jangkar) obj[kunci] = blok()
        else if (i < baris.length && baris[i].ind === jangkar && baris[i].txt.startsWith('-')) obj[kunci] = blok()
        else obj[kunci] = null
      } else {
        obj[kunci] = skalarYaml(kv[2])
      }
    }
    return obj
  }

  return blok()
}

function perluKutip(s) {
  return s === '' || /^[\s\-[{:>#&*!@'%`"]/.test(s) || /:\s/.test(s) || /\s#/.test(s) || /^(true|false|null|~)$/i.test(s) || /^-?\d/.test(s)
}

function objekKeYaml(nilai, ind = 0, keluar = []) {
  const spasi = ' '.repeat(ind)
  if (Array.isArray(nilai)) {
    if (!nilai.length) { keluar.push(`${spasi}[]`); return keluar }
    for (const item of nilai) {
      if (item && typeof item === 'object') {
        const sub = objekKeYaml(item, ind + 2, [])
        const pertama = sub[0] ? sub[0].slice(ind + 2) : ''
        keluar.push(`${spasi}- ${pertama}`)
        for (const l of sub.slice(1)) keluar.push(l)
      } else {
        keluar.push(`${spasi}- ${nilaiYaml(item)}`)
      }
    }
    return keluar
  }
  if (nilai && typeof nilai === 'object') {
    const kunci = Object.keys(nilai)
    if (!kunci.length) { keluar.push(`${spasi}{}`); return keluar }
    for (const k of kunci) {
      const v = nilai[k]
      if (v && typeof v === 'object' && (Array.isArray(v) ? v.length : Object.keys(v).length)) {
        keluar.push(`${spasi}${k}:`)
        objekKeYaml(v, ind + 2, keluar)
      } else if (v && typeof v === 'object') {
        keluar.push(`${spasi}${k}: ${Array.isArray(v) ? '[]' : '{}'}`)
      } else {
        keluar.push(`${spasi}${k}: ${nilaiYaml(v)}`)
      }
    }
    return keluar
  }
  keluar.push(`${spasi}${nilaiYaml(nilai)}`)
  return keluar
}

function nilaiYaml(v) {
  if (v === null || v === undefined) return 'null'
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  const s = String(v)
  return perluKutip(s) ? JSON.stringify(s) : s
}

/* ============================ XML ============================ */
function xmlKeObjek(teks) {
  const bersih = teks
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, isi) => isi)
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')

  const akar = { nama: '#root', anak: [], teks: '', attrs: {}, induk: null }
  let kini = akar

  for (const bagian of bersih.split(/(<[^>]+>)/).filter(Boolean)) {
    if (!bagian.startsWith('<')) {
      kini.teks += bagian.trim()
      continue
    }
    if (bagian.startsWith('</')) {
      if (kini.induk) kini = kini.induk
      continue
    }
    const isi = bagian.slice(1, -1).trim()
    const mandiri = isi.endsWith('/')
    const body = mandiri ? isi.slice(0, -1).trim() : isi
    const nama = (body.match(/^[^\s/]+/) || [''])[0]
    if (!nama) continue
    const node = { nama, anak: [], teks: '', attrs: {}, induk: kini }
    const atribut = body.slice(nama.length)
    for (const a of atribut.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      node.attrs[a[1]] = (a[2] ?? a[3] ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    }
    kini.anak.push(node)
    if (!mandiri) kini = node
  }

  const ubah = (node) => {
    const keluaran = {}
    for (const [k, v] of Object.entries(node.attrs)) keluaran[`@${k}`] = v
    if (node.anak.length) {
      for (const anak of node.anak) {
        const nilai = ubah(anak)
        if (keluaran[anak.nama] !== undefined) {
          if (!Array.isArray(keluaran[anak.nama])) keluaran[anak.nama] = [keluaran[anak.nama]]
          keluaran[anak.nama].push(nilai)
        } else {
          keluaran[anak.nama] = nilai
        }
      }
      if (node.teks) keluaran['#text'] = node.teks
    } else {
      return node.teks || (Object.keys(keluaran).length ? keluaran : '')
    }
    return keluaran
  }

  if (!akar.anak.length) throw new Error('Nggak ada tag XML yang kebaca')
  const hasil = {}
  for (const anak of akar.anak) hasil[anak.nama] = ubah(anak)
  return hasil
}

function objekKeXml(objek, nama = 'root') {
  const luput = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  const jalan = (nilai, tag) => {
    if (nilai === null || nilai === undefined) return `<${tag}/>`
    if (Array.isArray(nilai)) return nilai.map((v) => jalan(v, tag)).join('')
    if (typeof nilai !== 'object') return `<${tag}>${luput(nilai)}</${tag}>`

    const attrs = []
    const anak = []
    let teks = ''
    for (const [k, v] of Object.entries(nilai)) {
      if (k === '@text' || k === '#text') teks = String(v)
      else if (k.startsWith('@')) attrs.push(`${k.slice(1)}="${luput(v)}"`)
      else anak.push(jalan(v, k))
    }
    const pembuka = `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>`
    if (!anak.length) return teks ? `${pembuka}${luput(teks)}</${tag}>` : `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}/>`
    return `${pembuka}${teks}${anak.join('')}</${tag}>`
  }

  if (typeof objek !== 'object' || objek === null) throw new Error('JSON-nya bukan objek')
  const kunci = Object.keys(objek)
  if (kunci.length === 1 && !kunci[0].startsWith('@') && !kunci[0].startsWith('#')) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n${jalan(objek[kunci[0]], kunci[0])}`
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n${jalan(objek, nama)}`
}

/* ============================ CSV ============================ */
function parseCsv(teks, batasBaris = 40) {
  const delimiter = ['\t', ';', ','].map((d) => ({ d, n: (teks.match(new RegExp(`\\${d}`, 'g')) || []).length }))
    .sort((a, b) => b.n - a.n)[0].d

  const baris = []
  let kolom = []
  let sel = ''
  let dalamKutip = false

  const tutupSel = () => {
    kolom.push(sel.trim())
    sel = ''
  }
  const tutupBaris = () => {
    tutupSel()
    if (kolom.some((c) => c !== '')) baris.push(kolom)
    kolom = []
  }

  for (let i = 0; i < teks.length; i++) {
    const c = teks[i]
    if (dalamKutip) {
      if (c === '"') {
        if (teks[i + 1] === '"') { sel += '"'; i++ }
        else dalamKutip = false
      } else sel += c
      continue
    }
    if (c === '"') { dalamKutip = true; continue }
    if (c === delimiter) { tutupSel(); continue }
    if (c === '\n') { tutupBaris(); continue }
    if (c === '\r') continue
    sel += c
  }
  if (sel !== '' || kolom.length) tutupBaris()

  const lebar = []
  for (const r of baris.slice(0, batasBaris)) {
    r.forEach((sel_, i) => { lebar[i] = Math.max(lebar[i] || 0, [...String(sel_)].length) })
  }
  const tabel = baris.slice(0, batasBaris).map((r) =>
    r.map((sel_, i) => String(sel_).padEnd(lebar[i] || 0)).join(' | ').trimEnd()
  )
  const pemisah = lebar.map((w) => '-'.repeat(w)).join('-+-')

  return {
    jumlahBaris: baris.length,
    jumlahKolom: Math.max(...baris.map((r) => r.length), 0),
    isi: [tabel[0], pemisah, ...tabel.slice(1)].join('\n'),
    terpotong: baris.length > batasBaris ? `\n\n… ${baris.length - batasBaris} baris lainnya nggak ditampilkan.` : '',
  }
}

/* ============================ HTML ============================ */
const ENTITAS = {
  '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"',
  '&#39;': "'", '&apos;': "'", '&ndash;': '-', '&mdash;': '—', '&hellip;': '…', '&bull;': '•',
}

function lepasEntitas(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(nbsp|amp|lt|gt|quot|apos|ndash|mdash|hellip|bull);/gi, (cocok) => ENTITAS[cocok.toLowerCase()] ?? cocok)
}

function htmlKeTeks(html) {
  const tanpa = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
  const judul = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(tanpa)?.[1]?.trim()
  // title dibaca dulu lalu dibuang dari badan biar nggak muncul dobel
  const badan = tanpa.replace(/<title[\s\S]*?<\/title>/i, ' ')
  return (judul ? `${lepasEntitas(judul)}\n\n` : '')
    + badan
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|section|article|header|footer|li|tr|h[1-6]|blockquote|pre)>/gi, '\n')
      .replace(/<(li|tr)[^>]*>/gi, '\n• ')
      .replace(/<[^>]+>/g, ' ')
      .split('\n')
      .map((l) => lepasEntitas(l).replace(/[ \t]+/g, ' ').trim())
      .filter((l, i, arr) => l || (i && arr[i - 1]))
      .join('\n')
      .trim()
}

/* ============================ Markdown -> HTML ============================ */
function markdownKeHtml(md) {
  const blokKode = []
  let teks = md.replace(/```([\s\S]*?)```/g, (_, isi) => {
    const [bahasa, ...baris] = isi.trim().split('\n')
    const kode = (baris.length ? baris : [isi]).join('\n').trim()
    const kelas = /^[a-z0-9+#-]+$/i.test(bahasa) && baris.length ? ` class="${bahasa.toLowerCase()}"` : ''
    blokKode.push(`<pre><code${kelas}>${escapeHtml(kode)}</code></pre>`)
    return `\u0000${blokKode.length - 1}\u0000`
  })

  const inline = (s) => s
    .replace(/`([^`]+)`/g, (_, k) => `<code>${escapeHtml(k)}</code>`)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^\w~])_([^_\n]+)_(?=[^\w~]|$)/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')

  const keluar = []
  let list = null
  for (const baris of teks.split(/\r?\n/)) {
    const l = baris.trimEnd()
    if (/^\s*$/.test(l)) { if (list) { keluar.push(list === 'ul' ? '</ul>' : '</ol>'); list = null } continue }

    const kode = /\u0000(\d+)\u0000/.exec(l)
    if (kode) { if (list) { keluar.push(list === 'ul' ? '</ul>' : '</ol>'); list = null } keluar.push(blokKode[Number(kode[1])]); continue }

    const h = /^(#{1,6})\s+(.*)$/.exec(l)
    if (h) {
      if (list) { keluar.push(list === 'ul' ? '</ul>' : '</ol>'); list = null }
      keluar.push(`<h${h[1].length}>${inline(escapeHtml(h[2]))}</h${h[1].length}>`)
      continue
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(l.trim())) {
      if (list) { keluar.push(list === 'ul' ? '</ul>' : '</ol>'); list = null }
      keluar.push('<hr>')
      continue
    }
    const bq = /^>\s?(.*)$/.exec(l)
    if (bq) { keluar.push(`<blockquote>${inline(escapeHtml(bq[1]))}</blockquote>`); continue }

    const ul = /^\s*[-*+]\s+(.*)$/.exec(l)
    if (ul) {
      if (list && list !== 'ul') { keluar.push('</ol>'); list = null }
      if (!list) { keluar.push('<ul>'); list = 'ul' }
      keluar.push(`<li>${inline(escapeHtml(ul[1]))}</li>`)
      continue
    }
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(l)
    if (ol) {
      if (list && list !== 'ol') { keluar.push('</ul>'); list = null }
      if (!list) { keluar.push('<ol>'); list = 'ol' }
      keluar.push(`<li>${inline(escapeHtml(ol[1]))}</li>`)
      continue
    }

    if (list) { keluar.push(list === 'ul' ? '</ul>' : '</ol>'); list = null }
    keluar.push(`<p>${inline(escapeHtml(l))}</p>`)
  }
  if (list) keluar.push(list === 'ul' ? '</ul>' : '</ol>')
  return keluar.join('\n')
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/* ============================ Diff ============================ */
function hitungDiff(a, b) {
  const A = a.split('\n')
  const B = b.split('\n')
  const batas = 200
  if (A.length > batas || B.length > batas) throw new Error(`Maksimal ${batas} baris per sisi (yang masuk: ${A.length} & ${B.length}).`)

  // LCS tabel — O(n*m), makanya dibatasi 200x200
  const tabel = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1))
  for (let i = A.length - 1; i >= 0; i--) {
    for (let j = B.length - 1; j >= 0; j--) {
      tabel[i][j] = A[i] === B[j] ? tabel[i + 1][j + 1] + 1 : Math.max(tabel[i + 1][j], tabel[i][j + 1])
    }
  }

  const keluar = []
  let i = 0
  let j = 0
  let tambah = 0
  let kurang = 0
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { keluar.push(`  ${A[i]}`); i++; j++ }
    else if (tabel[i + 1][j] >= tabel[i][j + 1]) { keluar.push(`- ${A[i]}`); i++; kurang++ }
    else { keluar.push(`+ ${B[j]}`); j++; tambah++ }
  }
  while (i < A.length) { keluar.push(`- ${A[i++]}`); kurang++ }
  while (j < B.length) { keluar.push(`+ ${B[j++]}`); tambah++ }

  return { isi: keluar.join('\n'), tambah, kurang, sama: keluar.length - tambah - kurang }
}

/* ============================ handler ============================ */
const PETUNJUK = {
  yamljson: '.yamljson <isi YAML>  (atau reply file/catatan YAML)',
  jsonyaml: '.jsonyaml <isi JSON>',
  xmljson: '.xmljson <isi XML>',
  jsonxml: '.jsonxml {"merah":"#f00","nama":"Omni Zenith"}  |  .jsonxml <json> root',
  csvtable: '.csvtable <isi csv>  (pemisah , ; atau tab kebaca otomatis)',
  htmltext: '.htmltext <html>  atau reply/pin message berisi HTML',
  markdownhtml: '.markdownhtml # Judul\\n- butir',
  textdiff: '.textdiff <teks lama> || <teks baru>  (atau reply teks lama lalu tulis teks baru)',
}

const handler = async (m, { text, command, usedPrefix }) => {
  const cmd = (command || '').toLowerCase()
  const contoh = PETUNJUK[cmd] || ''
  const args = AMBIL(m, text)

  if (!args) return m.reply(`🧾 Inputsnya belum ada.\n\nContoh:\n*${usedPrefix}${contoh}*`)

  let hasil = ''
  let keterangan = ''

  try {
    if (cmd === 'yamljson' || cmd === 'yml2json') {
      hasil = JSON.stringify(yamlKeObjek(args), null, 2)
      keterangan = 'YAML → JSON (subset umum: map berindentasi, list, scalar)'
    } else if (cmd === 'jsonyaml' || cmd === 'json2yml') {
      hasil = objekKeYaml(JSON.parse(args)).join('\n')
      keterangan = 'JSON → YAML'
    } else if (cmd === 'xmljson' || cmd === 'xml2json') {
      hasil = JSON.stringify(xmlKeObjek(args), null, 2)
      keterangan = 'XML → JSON (atribut jadi "@nama", teks jadi "#text")'
    } else if (cmd === 'jsonxml' || cmd === 'json2xml') {
      const [json, nama] = args.split('|').map((s) => s?.trim())
      hasil = objekKeXml(JSON.parse(json || args), nama || 'root')
      keterangan = 'JSON → XML'
    } else if (cmd === 'csvtable') {
      const t = parseCsv(args)
      hasil = t.isi + t.terpotong
      keterangan = `CSV → tabel • ${t.jumlahBaris} baris × ${t.jumlahKolom} kolom`
    } else if (cmd === 'htmltext') {
      hasil = htmlKeTeks(args)
      keterangan = 'HTML → teks rapi'
    } else if (cmd === 'markdownhtml') {
      hasil = markdownKeHtml(args)
      keterangan = 'Markdown → HTML'
    } else if (cmd === 'textdiff' || cmd === 'textcompare') {
      // Dua sisi: dipisah "||", atau reply teks lama lalu tulis teks baru
      const dua = args.includes('||') ? args.split('||') : [m.quoted?.text || '', text]
      const [lama, baru] = dua.map((s) => (s || '').trim())
      if (!lama || !baru) {
        return m.reply(`Butuh dua teks buat dibandingkan.\n\nContoh:\n*${usedPrefix}${contoh}*`)
      }
      const d = hitungDiff(lama, baru)
      hasil = d.isi
      keterangan = `Diff: +${d.tambah} baris baru, -${d.kurang} baris hilang, ${d.sama} baris sama`
    } else {
      return m.reply(`Command *${cmd}* belum terdaftar di modul ini.`)
    }
  } catch (err) {
    return m.reply(`❌ Gagal mengkonversi: ${err.message}\n\nPastikan format inputnya bener. Contoh:\n*${usedPrefix}${contoh}*`)
  }

  if (!hasil) return m.reply('Hasilnya kosong.')
  return m.reply(`${keterangan ? `🧾 ${keterangan}\n\n` : ''}${MONO(potong(hasil))}`)
}

handler.command = /^(yamljson|yml2json|jsonyaml|json2yml|xmljson|xml2json|jsonxml|json2xml|csvtable|htmltext|markdownhtml|textdiff|textcompare)$/i
handler.help = Object.values(PETUNJUK).map((s) => s.replace(/^\.?/, ''))
handler.menuHelp = handler.help
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Konversi YAML / XML / JSON / CSV / HTML / Markdown'

export default handler