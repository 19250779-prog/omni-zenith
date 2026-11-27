// Catatan pribadi per user — tersimpan di SQLite
import { getDb } from '../../core/sqlite.js'

const handler = async (m, { usedPrefix, command, text }) => {
  const db = getDb()
  const aksi = (m.args[0] || 'list').toLowerCase()

  if (aksi === 'list' || aksi === 'liat') {
    const rows = db.prepare('SELECT * FROM notes WHERE jid = ? ORDER BY createdAt DESC LIMIT 20').all(m.sender)
    if (!rows.length) return m.reply('Belum ada catatan. Tambah: *' + usedPrefix + command + ' add <judul> | <isi>*')
    return m.reply(
      '🗒️ *Catatan kamu:*\n\n' +
      rows.map((r) => `• *${r.nama}* (id ${r.id})\n  ${r.isi}`).join('\n\n')
    )
  }

  if (aksi === 'add' || aksi === 'tambah' || aksi === 'simpan') {
    const isi = text.split(/\s+/).slice(1).join(' ')
    if (!isi) return m.reply('Format: *' + usedPrefix + command + ' add <judul> | <isi>*')
    const [nama, ...rest] = isi.split('|')
    const content = rest.join('|').trim() || ''
    if (!nama?.trim()) return m.reply('Judulnya mana?')
    const info = db.prepare('INSERT INTO notes (jid, nama, isi, createdAt) VALUES (?, ?, ?, ?)').run(m.sender, nama.trim(), content || isi, Date.now())
    return m.reply(`✅ Catatan tersimpan (id: ${info.lastInsertRowid}).`)
  }

  if (aksi === 'del' || aksi === 'hapus') {
    const id = Number(m.args[1])
    if (!id) return m.reply('Format: *' + usedPrefix + command + ' del <id>*')
    const info = db.prepare('DELETE FROM notes WHERE id = ? AND jid = ?').run(id, m.sender)
    return m.reply(info.changes ? `🗑️ Catatan #${id} dihapus.` : 'Catatan itu nggak ditemukan / bukan punya kamu.')
  }

  const cari = text.split(/\s+/).slice(1).join(' ')
  const rows = db.prepare('SELECT * FROM notes WHERE jid = ? AND nama LIKE ? LIMIT 5').all(m.sender, `%${cari}%`)
  if (!rows.length) return m.reply('Catatan nggak ketemu. Aksi: add / list / del <id> / get <judul>')
  return m.reply(rows.map((r) => `*${r.nama}* (id ${r.id})\n${r.isi}`).join('\n\n────────\n\n'))
}

handler.command = /^(notes|catat|catatan)$/i
handler.help = ['notes add <judul> | <isi>', 'notes list', 'notes del <id>', 'notes get <judul>']
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Catat & simpan catatan pribadi di bot'

export default handler