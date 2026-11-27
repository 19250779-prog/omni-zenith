// .spill — ngatur + ngetes pengaman gosip grup.
// Deteksi otomatisnya di core/spill.js (dicolok ke router), file ini cuma remote-nya.

import { isOwner } from '../../lib/cek-akses.js'
import { bedah, level, kotak, spillAktif, setSpill, GARIS } from '../../core/spill.js'

const BATAS_BISU = 3

async function admin(conn, chatId, sender) {
  if (await isOwner(sender, conn)) return true
  try {
    const meta = await conn.groupMetadata(chatId)
    return meta.participants.find((p) => p.id === sender)?.admin != null
  } catch {
    return false
  }
}

const handler = async (m, { conn, usedPrefix, command, text }) => {
  const aksi = (m.args[0] || '').toLowerCase()

  if (aksi === 'tes' || aksi === 'coba') {
    const badan = String(text || '').replace(/^\S+\s*/, '').trim()
    if (badan.length < 4) return m.reply(`Contoh: *${usedPrefix}${command} tes orang itu emang gitu dari kecil*`)
    const r = bedah(badan)
    const baris = [`level: *${level(r.skor)}* (skor ${r.skor})`]
    if (r.kena.length) baris.push('', ...r.kena.map((x) => `${x.label} (+${x.poin})\n   → ${x.aman}`))
    else baris.push(r.gosip ? 'Nggak kena garis merah, tapi ini keliatan gosip — jaga nama orangnya.' : 'Aman, nggak bakal nyeletuk di grup.')
    return m.reply(kotak('SPILL TES', baris))
  }

  if (aksi === 'daftar' || aksi === 'aturan') {
    return m.reply(
      `📜 *Yang dianggap kebablasan:*\n\n` +
        GARIS.map((g, i) => `${i + 1}. *${g[2]}* (+${g[1]})\n   → ${g[3]}`).join('\n') +
        `\n\nMakian biasa nggak diurus di sini — pakai *${usedPrefix}badword*.`
    )
  }

  if (!m.isGroup) return m.reply('Fitur ini cuma buat di dalam group.\nNgetes teks boleh di mana aja: *' + usedPrefix + command + ' tes <teks>*')

  if (aksi === 'on' || aksi === 'off') {
    if (!(await admin(conn, m.chat, m.sender))) return m.reply('Cuma admin/owner group yang bisa ngatur ini.')
    setSpill(m.chat, aksi === 'on' ? 1 : 0)
    return m.reply(
      `🗣️ *Spill Sampai Mana* ${aksi === 'on' ? 'AKTIF 🟢' : 'MATI 🔴'} di group ini.\n\n` +
        (aksi === 'on'
          ? `Mulai sekarang bot nyeletuk kalau ada pesan yang nyeret agama, suku/ras, fisik, atau aib orang.\nAdmin nggak kena. Setelah ${BATAS_BISU} peringatan dalam sejam, pengirim dibisuin 6 jam.\n\nAturan lengkap: *${usedPrefix}${command} daftar*`
          : 'Bot diem lagi soal gosip. Yang ngatur makian: .badword')
    )
  }

  const status = spillAktif(m.chat)
  return m.reply(
    `🗣️ *Spill Sampai Mana*: *${status ? 'AKTIF 🟢' : 'MATI 🔴'}*\n\n` +
      `• *${usedPrefix}${command} on* / *${usedPrefix}${command} off*\n` +
      `• *${usedPrefix}${command} daftar* → lihat semua aturan\n` +
      `• *${usedPrefix}${command} tes <teks>* → cek teks bakal kena atau nggak\n\n` +
      `Ide: fitur ini bukan sensor, cuma rem biar grup nggak memanas.`
  )
}

handler.command = /^(spill|spillmana|batasgosip|gosip|redline)$/i
handler.help = ['spill on/off', 'spill daftar', 'spill tes <teks>']
handler.menuHelp = handler.help
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Rem otomatis pas gosip grup mulai bawa agama, suku, fisik, atau aib orang'

export default handler