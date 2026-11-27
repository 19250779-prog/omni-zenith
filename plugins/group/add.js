import { isOwner, normalizeNumber } from '../../lib/cek-akses.js'
import { isBotAdmin } from '../../lib/akses-grup.js'

function extractNumbers(text) {
  const raw = String(text || '').replace(/[,\n]/g, ' ')
  const matches = raw.match(/\+?\d[\d\s().-]*\d/g) || []
  const numbers = []
  for (const candidate of matches) {
    const number = normalizeNumber(candidate)
    if (number.length >= 7 && number.length <= 15) numbers.push(number)
  }
  return [...new Set(numbers)]
}

const handler = async (m, { conn, usedPrefix }) => {
  if (!await isOwner(m.sender, conn)) {
    return conn.sendMessage(m.chat, { text: '❌ Perintah ini khusus owner bot.' }, { quoted: m.raw })
  }
  if (!await isBotAdmin(conn, m.chat)) {
    return conn.sendMessage(m.chat, { text: '❌ Bot harus jadi admin dulu buat nambahin member.' }, { quoted: m.raw })
  }

  const numbers = extractNumbers(m.text)
  if (!numbers.length) {
    return conn.sendMessage(m.chat, {
      text: `Cara pakai:\n${usedPrefix}add 628xxxxxxxxxx\nBisa lebih dari satu, pisahin spasi/koma.`,
    }, { quoted: m.raw })
  }

  const jids = numbers.map((n) => `${n}@s.whatsapp.net`)
  try {
    const result = await conn.groupParticipantsUpdate(m.chat, jids, 'add')
    const lines = (Array.isArray(result) ? result : []).map((r) => {
      const status = r.status === '200' || r.status === 200 ? '✅' : '⚠️'
      return `${status} ${r.jid?.split('@')[0] || '-'}${r.status && r.status !== '200' && r.status !== 200 ? ` (status ${r.status})` : ''}`
    })
    await conn.sendMessage(m.chat, {
      text: lines.length ? `Hasil nambahin member:\n${lines.join('\n')}` : '✅ Permintaan tambah member terkirim.',
    }, { quoted: m.raw })
  } catch (error) {
    await conn.sendMessage(m.chat, {
      text: `❌ Gagal nambahin member.\n\n${error?.message || 'Terjadi kesalahan.'}\n\n⚠️ Kalau nomornya privasi-nya ketat, WhatsApp bisa nolak add langsung -- bot bakal kirim invite link sebagai gantinya kalau didukung.`,
    }, { quoted: m.raw })
  }
}

handler.command = /^(add|addmember|invite)$/i
handler.help = ['add <nomor>']
handler.tags = ['group']
handler.description = 'Menambahkan member ke grup lewat nomor HP'
handler.groupOnly = true

export default handler
