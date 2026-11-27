/**
 * .mute @user 10m / .unmute @user / .mutelist
 * WhatsApp nggak punya mute per member, jadi mute di sini dijalankan bot:
 * pesan member yang di-mute dihapus otomatis sampai waktunya habis.
 * Format durasi: 30 (menit), 10m, 1h, 2d, "2 hari". Default 10 menit.
 */

import { isOwner, normalizeNumber } from '../../lib/cek-akses.js'
import { isGroupAdmin, findParticipant, participantIsAdmin, getParticipantJid } from '../../lib/akses-grup.js'
import { getTargetJids } from '../../lib/target-user.js'
import { muteUser, unmuteUser, daftarMute, bersihkanMute, catatAudit } from '../../core/moderasi-grup.js'

const DURASI = {
  d: 86400000,
  h: 3600000,
  m: 60000,
  s: 1000,
}

function parseDurasi(teks) {
  const cocok = /^(\d+(?:[.,]\d+)?)\s*(d|h|m|s|hari|jam|menit|detik)?$/i.exec(String(teks || '').trim())
  if (!cocok) return 0
  const nilai = Number(cocok[1].replace(',', '.'))
  if (!Number.isFinite(nilai) || nilai <= 0) return 0
  const satuan = String(cocok[2] || 'm').toLowerCase()
  const faktor = DURASI[satuan] || (satuan === 'hari' ? DURASI.d : satuan === 'jam' ? DURASI.h : satuan === 'menit' ? DURASI.m : DURASI.s)
  return Math.floor(nilai * faktor)
}

function formatDurasi(ms) {
  const detik = Math.ceil(ms / 1000)
  if (detik < 60) return `${detik} detik`
  const menit = Math.ceil(detik / 60)
  if (menit < 60) return `${menit} menit`
  const jam = Math.floor(menit / 60)
  if (jam < 24) return `${jam} jam ${menit % 60 ? `${menit % 60} menit` : ''}`.trim()
  const hari = Math.floor(jam / 24)
  return `${hari} hari ${jam % 24 ? `${jam % 24} jam` : ''}`.trim()
}

const handler = async (m, { conn, usedPrefix, command }) => {
  if (!m.isGroup) return m.reply('Fitur mute cuma bisa dipakai di dalam group.')
  if (!(await isOwner(m.sender, conn)) && !(await isGroupAdmin(conn, m.chat, m.sender))) {
    return m.reply('Only admin/owner group yang bisa pakai perintah mute.')
  }

  const aksi = String(command || '').toLowerCase()

  if (aksi === 'mutelist') {
    bersihkanMute(m.chat)
    const daftar = daftarMute(m.chat)
    if (!daftar.length) return m.reply('✅ Nggak ada yang lagi di-mute di group ini.')

    let meta = null
    try { meta = await conn.groupMetadata(m.chat) } catch { }

    const isi = daftar.map((row, i) => {
      const p = meta ? findParticipant(meta, `${row.nomor}@s.whatsapp.net`) : null
      const nama = p?.name || p?.notify || `+${row.nomor}`
      const sisa = row.until - Date.now()
      return `${i + 1}. ${nama} (@${row.nomor}) — sisa ${formatDurasi(sisa)}`
    }).join('\n')

    return m.reply(`🔇 *Member yang di-mute:*\n\n${isi}\n\nCabut mute: *${usedPrefix}unmute @user*`)
  }

  // mute / unmute
  let targets = getTargetJids(m)
  const args = [...(m.args || [])]

  // Dukung .mute 628xxx 10m (nomor diketik tanpa @)
  if (!targets.length && /^\d{7,15}$/.test(String(args[0] || '').replace(/[^\d]/g, ''))) {
    const nomor = String(args.shift()).replace(/[^\d]/g, '')
    targets = [`${nomor}@s.whatsapp.net`]
  }

  if (!targets.length) {
    return m.reply(
      aksi === 'mute'
        ? `Cara pakai:\n*${usedPrefix}mute @user [durasi]*\n*${usedPrefix}mute 628xxx 10m*\n\nDurasi: 30s, 10m, 1h, 2d (default 10m)\nContoh: *${usedPrefix}mute @user 10m*`
        : `Reply atau mention orangnya: *${usedPrefix}unmute @user*`
    )
  }

  let meta = null
  try { meta = await conn.groupMetadata(m.chat) } catch { }

  const hasil = []

  for (const jid of targets) {
    const nomor = normalizeNumber(jid)
    if (!nomor) continue

    const p = meta ? (findParticipant(meta, jid) || findParticipant(meta, `${nomor}@s.whatsapp.net`)) : null
    if (!p) {
      hasil.push(`⚠️ +${nomor}: bukan member group ini.`)
      continue
    }

    if (aksi === 'unmute') {
      const ok = unmuteUser(m.chat, nomor)
      if (ok) catatAudit({ chatId: m.chat, aksi: 'unmute', target: nomor, oleh: m.sender })
      hasil.push(ok ? `🔊 @${nomor} udah di-unmute, bisa ngirim pesan lagi.` : `ℹ️ @${nomor} emang nggak lagi di-mute.`)
      continue
    }

    // mute — admin/owner grup nggak bisa di-mute
    if (participantIsAdmin(p) || (await isOwner(jid, conn))) {
      hasil.push(`⚠️ @${nomor}: admin/owner nggak bisa di-mute.`)
      continue
    }

    const durasiArg = args.find((a) => parseDurasi(a) > 0)
    const ms = parseDurasi(durasiArg) || 10 * 60000
    if (ms > 30 * 86400000) {
      hasil.push(`⚠️ @${nomor}: durasi maksimal 30 hari.`)
      continue
    }

    muteUser(m.chat, nomor, Date.now() + ms, normalizeNumber(m.sender))
    catatAudit({
      chatId: m.chat, aksi: 'mute',
      target: nomor, alasan: durasiArg ? `durasi ${durasiArg}` : 'durasi default 10m',
      oleh: m.sender,
    })
    hasil.push(`🔇 @${nomor} di-mute ${formatDurasi(ms)}. Pesan dia bakal dihapus otomatis.\nCabut: *${usedPrefix}unmute @${nomor}*`)
  }

  return conn.sendMessage(m.chat, { text: hasil.join('\n\n').slice(0, 3000), mentions: targets }, { quoted: m.raw })
}

handler.command = /^(mute|unmute|mutelist)$/i
handler.help = ['mute @user [durasi]', 'unmute @user', 'mutelist']
handler.menuHelp = ['mute', 'unmute', 'mutelist']
handler.tags = ['group']
handler.category = 'group'
handler.description = 'Mute member (bot hapus pesannya otomatis sampai waktu habis)'
handler.groupOnly = true

export default handler