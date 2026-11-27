/**
 * .warn / .warnlist / .unwarn / .clearwarn — sistem strike per group.
 * Warn nyimpen di SQLite (group_warns) biar awet walau bot restart dan punya umur.
 * Strike penuh -> bot nendang member, warn-nya dibuang biar bersih kalau dia masuk lagi.
 */

import { getDb } from '../../core/sqlite.js'
import { isOwner, normalizeNumber } from '../../lib/cek-akses.js'
import { isGroupAdmin, isBotAdmin, findParticipant, participantIsAdmin, getParticipantJid } from '../../lib/akses-grup.js'
import { getTargetJids } from '../../lib/target-user.js'

const MAKS_WARN = 3
const UMUR_HARI = 30

function clean(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function cutoff() {
  return Date.now() - UMUR_HARI * 86400000
}

function umur(ms) {
  const hari = Math.floor((Date.now() - Number(ms)) / 86400000)
  if (!(hari > 0)) return 'hari ini'
  return `${hari} hari lalu`
}

function alasanTanpaMention(text) {
  return clean(clean(text).replace(/@\S+/g, ' ').replace(/\s+/g, ' '))
}

function member(meta, jid) {
  if (!meta?.participants) return null
  return findParticipant(meta, jid) || findParticipant(meta, `${normalizeNumber(jid)}@s.whatsapp.net`)
}

function nama(meta, jid) {
  const p = member(meta, jid)
  return clean(p?.name || p?.notify || '') || `+${normalizeNumber(jid)}`
}

function jidGroup(meta, jid) {
  const p = member(meta, jid)
  if (p) return getParticipantJid(p, jid)
  const nomor = normalizeNumber(jid)
  return nomor ? `${nomor}@s.whatsapp.net` : clean(jid)
}

function daftarWarn(chatId, nomor) {
  try {
    return getDb()
      .prepare('SELECT * FROM group_warns WHERE chatId = ? AND nomor = ? AND dibuat >= ? ORDER BY dibuat ASC')
      .all(chatId, nomor, cutoff())
  } catch {
    return []
  }
}

function tambahWarn(chatId, nomor, senderJid, alasan, oleh) {
  try {
    getDb()
      .prepare('INSERT INTO group_warns (chatId, nomor, senderJid, alasan, oleh, dibuat) VALUES (?, ?, ?, ?, ?, ?)')
      .run(chatId, nomor, senderJid, alasan, oleh, Date.now())
    return true
  } catch {
    return false
  }
}

function buangWarn(chatId, nomor, jumlah = 0) {
  try {
    const db = getDb()
    if (!jumlah) return db.prepare('DELETE FROM group_warns WHERE chatId = ? AND nomor = ?').run(chatId, nomor).changes || 0
    const rows = db
      .prepare('SELECT id FROM group_warns WHERE chatId = ? AND nomor = ? ORDER BY dibuat DESC LIMIT ?')
      .all(chatId, nomor, jumlah)
    if (!rows.length) return 0
    db.prepare(`DELETE FROM group_warns WHERE id IN (${rows.map(() => '?').join(',')})`).run(...rows.map((r) => r.id))
    return rows.length
  } catch {
    return 0
  }
}

function semuaWarn(chatId) {
  try {
    return getDb()
      .prepare('SELECT nomor, COUNT(*) AS total FROM group_warns WHERE chatId = ? AND dibuat >= ? GROUP BY nomor ORDER BY total DESC')
      .all(chatId, cutoff())
  } catch {
    return []
  }
}

async function cekAdmin(conn, chatId, jid) {
  if (await isOwner(jid, conn)) return true
  return isGroupAdmin(conn, chatId, jid)
}

const handler = async (m, { conn, usedPrefix, command }) => {
  if (!m.isGroup) return m.reply('Fitur warn cuma bisa dipakai di dalam group.')

  const aksi = clean(command).toLowerCase()

  let meta = null
  try {
    meta = await conn.groupMetadata(m.chat)
  } catch {
    meta = null
  }

  if (!(await cekAdmin(conn, m.chat, m.sender))) {
    return m.reply('Only admin/owner group yang bisa pakai perintah warn.')
  }

  const targets = getTargetJids(m)

  if (aksi === 'warn') {
    if (!targets.length) {
      return m.reply(`Cara pakai:\n*${usedPrefix}warn @user [alasan]*\natau reply pesan orangnya lalu *${usedPrefix}warn sering telat*`)
    }

    const alasan = alasanTanpaMention(m.text) || 'tanpa alasan'
    const hasil = []

    for (const jid of targets) {
      const nomor = normalizeNumber(jid)
      if (!nomor || nomor === normalizeNumber(m.sender)) {
        hasil.push(`⚠️ ${nama(meta, jid)}: gak bisa warn diri sendiri.`)
        continue
      }

      const p = member(meta, jid)
      if (!p) {
        hasil.push(`⚠️ +${nomor}: bukan member group ini.`)
        continue
      }
      if (participantIsAdmin(p) || (await isOwner(jid, conn))) {
        hasil.push(`⚠️ ${nama(meta, jid)}: admin/owner gak bisa di-warn.`)
        continue
      }

      if (!tambahWarn(m.chat, nomor, jid, alasan, normalizeNumber(m.sender))) {
        hasil.push(`❌ ${nama(meta, jid)}: gagal nyimpen warn (database bermasalah).`)
        continue
      }

      const total = daftarWarn(m.chat, nomor).length

      if (total >= MAKS_WARN) {
        buangWarn(m.chat, nomor)
        if (!(await isBotAdmin(conn, m.chat, meta))) {
          hasil.push(`🚨 ${nama(meta, jid)} kena warn *${total}/${MAKS_WARN}* (alasan: ${alasan}).\nBot belum jadi admin, jadi belum bisa nendang.`)
          continue
        }
        try {
          await conn.groupParticipantsUpdate(m.chat, [jidGroup(meta, jid)], 'remove')
          hasil.push(`👋 @${nomor} dikeluarkan — warn habis (${total}/${MAKS_WARN}).\nAlasan terakhir: ${alasan}`)
        } catch (err) {
          hasil.push(`🚨 @${nomor} udah ${total} warn, tapi bot gagal nendang (${clean(err?.message) || 'error'}).`)
        }
        continue
      }

      hasil.push(
        `⚠️ @${nomor} di-warn *${total}/${MAKS_WARN}* — ${alasan}\n${total === MAKS_WARN - 1 ? 'Satu warn lagi = keluar group.' : `${MAKS_WARN - total} warn lagi baru di-kick.`}`
      )
    }

    return conn.sendMessage(m.chat, { text: hasil.join('\n\n').slice(0, 3000), mentions: targets }, { quoted: m.raw })
  }

  if (aksi === 'warnlist') {
    if (targets.length) {
      const baris = []
      for (const jid of targets) {
        const nomor = normalizeNumber(jid)
        const aktif = daftarWarn(m.chat, nomor)
        const rinci = aktif.length
          ? aktif.map((w, i) => `${i + 1}. ${w.alasan || 'tanpa alasan'} — ${umur(w.dibuat)}`).join('\n')
          : 'Gak ada warn aktif.'
        baris.push(`👤 ${nama(meta, jid)} (@${nomor}) — ${aktif.length}/${MAKS_WARN}\n${rinci}`)
      }
      return conn.sendMessage(m.chat, { text: baris.join('\n\n').slice(0, 3000), mentions: targets }, { quoted: m.raw })
    }

    const daftar = semuaWarn(m.chat)
    if (!daftar.length) return m.reply(`✅ Belum ada warn aktif di group ini.\n\nWarn hangus setelah ${UMUR_HARI} hari.`)

    const isi = daftar.map((r) => `• ${nama(meta, r.nomor)} (@${r.nomor}) — ${r.total}/${MAKS_WARN} warn`).join('\n')
    return m.reply(
      `📋 Warn aktif (umur ${UMUR_HARI} hari):\n\n${isi}\n\nDetail: *${usedPrefix}warnlist @user*\nHapus: *${usedPrefix}unwarn @user* / *${usedPrefix}clearwarn @user*`
    )
  }

  if (aksi === 'unwarn') {
    if (!targets.length) return m.reply(`Reply atau mention orangnya: *${usedPrefix}unwarn @user*`)
    const baris = []
    for (const jid of targets) {
      const nomor = normalizeNumber(jid)
      const aktif = daftarWarn(m.chat, nomor)
      if (!aktif.length) {
        baris.push(`ℹ️ ${nama(meta, jid)} (@${nomor}) emang gak ada warn aktif.`)
        continue
      }
      const terakhir = aktif[aktif.length - 1]
      buangWarn(m.chat, nomor, 1)
      baris.push(`✅ Warn @${nomor} dihapus 1 ("${terakhir.alasan || 'tanpa alasan'}"), sisa ${aktif.length - 1}/${MAKS_WARN}.`)
    }
    return conn.sendMessage(m.chat, { text: baris.join('\n\n'), mentions: targets }, { quoted: m.raw })
  }

  if (aksi === 'clearwarn' || aksi === 'removewarn') {
    if (!targets.length) return m.reply(`Reply atau mention orangnya: *${usedPrefix}clearwarn @user*`)
    const baris = []
    for (const jid of targets) {
      const nomor = normalizeNumber(jid)
      const n = buangWarn(m.chat, nomor)
      baris.push(
        n
          ? `✅ Semua warn ${nama(meta, jid)} (@${nomor}) dibersihkan (${n} baris).`
          : `ℹ️ ${nama(meta, jid)} (@${nomor}) emang gak ada warn.`
      )
    }
    return conn.sendMessage(m.chat, { text: baris.join('\n\n'), mentions: targets }, { quoted: m.raw })
  }

  return m.reply(
    `Perintah warn:\n*${usedPrefix}warn @user [alasan]*\n*${usedPrefix}warnlist*\n*${usedPrefix}unwarn @user*\n*${usedPrefix}clearwarn @user*\n\n${MAKS_WARN} warn aktif = kick otomatis (warn hangus setelah ${UMUR_HARI} hari).`
  )
}

handler.command = /^(warn|warnlist|unwarn|clearwarn|removewarn)$/i

handler.help = ['warn @user [alasan]', 'warnlist', 'unwarn @user', 'clearwarn @user']
handler.menuHelp = ['warn', 'warnlist', 'unwarn', 'clearwarn']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Sistem warn admin, 3 warn otomatis kick'
handler.groupOnly = true

export default handler