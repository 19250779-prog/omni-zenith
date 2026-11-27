/**
 * .cveinfo CVE-2024-1234 — detail kerentanan dari CVE API resmi MITRE
 * (cveawg.mitre.org). Gratis, tanpa API key.
 */

import axios from 'axios'

const CVE_RE = /CVE-\d{4}-\d{4,7}/i

function deskripsiEn(data) {
  const item = (data?.descriptions || []).find((d) => d.lang === 'en')
  return item?.value || ''
}

function metrics(data) {
  const daftar = []
  for (const m of data?.metrics || []) {
    const cvss = m.cvssV31 || m.cvssV30 || m.cvssV40 || m.cvssV20
    if (!cvss) continue
    daftar.push({
      versi: cvss.version || '?',
      skor: cvss.baseScore ?? '?',
      severity: cvss.baseSeverity || '',
      vektor: cvss.vectorString || '',
    })
    if (daftar.length >= 2) break
  }
  return daftar
}

const handler = async (m, { usedPrefix, command }) => {
  const cocok = String(m.text || '').match(CVE_RE)
  if (!cocok) {
    return m.reply(
`🔓 *CVE Info*
Cari detail kerentanan CVE.

Cara pakai:
*${usedPrefix}${command} CVE-2024-1234*
atau reply pesan yang isinya CVE ID.`
    )
  }

  const cveId = cocok[0].toUpperCase()
  await m.reply(`⏳ Nyari *${cveId}* di database MITRE...`)

  try {
    const { data } = await axios.get(`https://cveawg.mitre.org/api/cve/${cveId}`, { timeout: 20000 })

    const cve = data?.cveMetadata
    const kontainer = data?.containers?.cna || {}
    const deskripsi = deskripsiEn(kontainer)
    const skor = metrics(kontainer)

    const baris = [
`🔓 *${cveId}*`,
'',
`Status : ${cve?.state || '-'}`,
`Dipublikasi : ${(cve?.datePublished || '').slice(0, 10) || '-'}`,
`Diupdate : ${(cve?.dateUpdated || '').slice(0, 10) || '-'}`,
    ]

    for (const s of skor) {
      baris.push(`Skor   : *${s.skor}* ${s.severity ? `(${s.severity})` : ''} — CVSS v${s.versi}`)
    }

    if (deskripsi) {
      baris.push('', `*Deskripsi:*\n${deskripsi.length > 900 ? deskripsi.slice(0, 900) + '…' : deskripsi}`)
    }

    const rujukan = (kontainer.references || []).slice(0, 4)
    if (rujukan.length) {
      baris.push('', '*Referensi:*')
      for (const r of rujukan) baris.push(`• ${r.url}`)
    }

    const produk = (kontainer.affected || []).slice(0, 3)
    if (produk.length) {
      baris.push('', '*Produk terdampak:*')
      for (const p of produk) {
        const vendor = p.vendor || '?'
        const namaProduk = p.product || '?'
        const versi = Array.isArray(p.versions) && p.versions.length
          ? p.versions.slice(0, 2).map((v) => v.version).join(', ')
          : ''
        baris.push(`• ${vendor} ${namaProduk}${versi ? ` (v${versi})` : ''}`)
      }
    }

    return m.reply(baris.join('\n'))
  } catch (err) {
    const status = err?.response?.status
    if (status === 404) {
      return m.reply(`❌ *${cveId}* nggak ketemu di database CVE.\nCek penulisannya — format: CVE-TAHUN-NOMOR.`)
    }
    return m.reply(`❌ Gagal ambil data CVE: ${err?.message || err}\nCoba lagi bentar lagi.`)
  }
}

handler.command = /^cveinfo$/i
handler.help = ['cveinfo CVE-XXXX-XXXX']
handler.menuHelp = ['cveinfo']
handler.tags = ['tools']
handler.description = 'Detail kerentanan CVE dari database resmi MITRE'

export default handler