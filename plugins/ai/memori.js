/**
 * .inget / .lupa / .memori — ngatur ingatan AI yang nyimpen di SQLite.
 * Catatannya per pengguna per chat, jadi di group orang gak saling numpuk memori.
 */

import { simpanFakta, daftarFakta, hapusFakta, hapusFaktaTeks, hapusSemuaFakta, hapusRiwayat, statistikMemori } from '../../lib/ai-memory.js'

function clean(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function tanggal(ms) {
  try {
    return new Date(ms).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return ''
  }
}

function daftarFaktaTeks(fakta) {
  if (!fakta.length) return 'Belum ada yang gw inget. Pakai .inget <fakta>.'
  return fakta.map((f, i) => `${i + 1}. ${f.isi}\n   _${tanggal(f.createdAt)}_`).join('\n')
}

async function showMemori(m, conn) {
  const fakta = daftarFakta(m.chat, m.sender)
  const st = statistikMemori(m.chat, m.sender)

  const bagian = []
  if (st.ringkasan) bagian.push(`📝 Ringkasan obrolan lama:\n${st.ringkasan}`)
  if (fakta.length) bagian.push(`📌 Disengaja diinget (.inget):\n${daftarFaktaTeks(fakta)}`)
  if (!bagian.length) bagian.push('Belum ada apa-apa. Coba: *.inget nama gw Val, gw suka jawaban singkat*')

  bagian.push(
    `Riwayat mentah: ${st.riwayat} pesan | fakta: ${st.fakta} |${m.isGroup ? ' chat: grup ini |' : ''} lu: @${clean(m.sender).split('@')[0]}` +
      '\n\nPerintah: .inget <fakta> · .lupa <nomor|semua|obrolan> · .memori'
  )

  await conn.sendMessage(m.chat, { text: bagian.join('\n\n'), mentions: [m.sender] }, { quoted: m.raw })
}

const handler = async (m, { conn, usedPrefix, command }) => {
  const aksi = clean(command).toLowerCase()
  const isi = clean(m.text)

  if (aksi === 'memori' || aksi === 'fakta' || isi === 'lihat') {
    return showMemori(m, conn)
  }

  if (aksi === 'inget' || aksi === 'ingat') {
    if (!isi) {
      return conn.sendMessage(m.chat, { text: `Isi dulu apa yang harus gw inget.\n\nContoh: *${usedPrefix}inget nama gw Val, gw anak BSI*` }, { quoted: m.raw })
    }
    if (isi.length > 800) {
      return conn.sendMessage(m.chat, { text: 'Kepanjangan 😅 Maksimal 800 karakter buat satu catatan.' }, { quoted: m.raw })
    }

    const hasil = simpanFakta(m.chat, m.sender, isi)
    if (!hasil.ok) {
      const mentok = /^MENTOK_/.test(hasil.alasan || '')
      return conn.sendMessage(
        m.chat,
        {
          text: mentok
            ? `Catatan udah penuh (${hasil.alasan.replace('MENTOK_', '')}). Buang dulu pakai *${usedPrefix}lupa <nomor>* atau *${usedPrefix}lupa semua*.`
            : 'Gagal nyimpen catatan (database lagi bermasalah).',
        },
        { quoted: m.raw }
      )
    }

    await m.react?.('🧠')
    return conn.sendMessage(
      m.chat,
      { text: `${hasil.didupdate ? '🙆 Udah gw catat dari dulu, gw perbarui:' : '🧠 Oke, gw inget:'}\n\n"${isi}"\n\nLiat semua catatan: *${usedPrefix}memori*` },
      { quoted: m.raw }
    )
  }

  // .lupa
  if (!isi) {
    return conn.sendMessage(
      m.chat,
      {
        text:
          `Mau lupa yang mana?\n\n*${usedPrefix}lupa 2* → buang catatan nomor 2\n*${usedPrefix}lupa nama gw* → buang catatan yang cocok\n*${usedPrefix}lupa semua* → hapus semua catatan + riwayat\n*${usedPrefix}lupa obrolan* → reset riwayat ngobrol doang (catatan tetep)\n\nLiat nomor catatan: *${usedPrefix}memori*`,
      },
      { quoted: m.raw }
    )
  }

  if (/^(semua|all|reset)$/i.test(isi)) {
    const f = hapusSemuaFakta(m.chat, m.sender)
    hapusRiwayat(m.chat, m.sender)
    return conn.sendMessage(m.chat, { text: `🗑️ Beres. ${f} catatan gw buang, riwayat ngobrol juga di-reset.` }, { quoted: m.raw })
  }

  if (/^(obrolan|riwayat|history|chat)$/i.test(isi)) {
    hapusRiwayat(m.chat, m.sender)
    return conn.sendMessage(m.chat, { text: '🗑️ Riwayat ngobrol di chat ini gw lupa. Catatan .inget masih gw simpen.' }, { quoted: m.raw })
  }

  const terhapus = /^\d+$/.test(isi) ? hapusFakta(m.chat, m.sender, Number(isi)) : hapusFaktaTeks(m.chat, m.sender, isi)

  if (!terhapus) {
    const ada = daftarFakta(m.chat, m.sender)
    return conn.sendMessage(
      m.chat,
      {
        text:
          `Gak nemu catatan "${isi}".\n\n` +
          (ada.length ? daftarFaktaTeks(ada) : 'Catatan lu masih kosong.') +
          `\n\nSisa: *${usedPrefix}lupa <nomor>* atau *${usedPrefix}lupa semua*`,
      },
      { quoted: m.raw }
    )
  }

  return conn.sendMessage(m.chat, { text: `🗑️ Oke, gw lupa:\n"${terhapus.isi}"` }, { quoted: m.raw })
}

handler.command = /^(inget|ingat|lupa|memori|fakta)$/i

handler.help = ['inget', 'lupa', 'memori']
handler.menuHelp = ['inget', 'lupa', 'memori']
handler.tags = ['ai']
handler.category = 'ai'
handler.description = 'Simpan & hapus ingatan AI (per chat, awet walau bot restart)'

export default handler