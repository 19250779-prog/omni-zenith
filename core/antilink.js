/**
 * ╔═════════════════════════════════════════════╗
 * ║                 OMNI ZENITH                  ║
 * ║       Beyond Knowledge, Beyond Limits.        ║
 * ╠═════════════════════════════════════════════╣
 * ║  Intelligent Automation Engine               ║
 * ║  WhatsApp AI • Plugins • Commands            ║
 * ╚═════════════════════════════════════════════╝
 *
 * @name       Omni Zenith
 * @version    2.0.0
 * @runtime    Node.js
 * @platform   WhatsApp
 * @modules    AI, Plugins, Commands & Automation
 * @license    See LICENSE file
 */

import { getDb } from './sqlite.js'
import { isOwner, normalizeNumber, resolvePhoneNumber } from '../lib/cek-akses.js'
import {
  findParticipant,
  participantIsAdmin,
  getParticipantJid,
  isBotAdmin,
} from '../lib/akses-grup.js'

const GROUP_LINK_RE =
  /(?:https?:\/\/)?(?:www\.)?chat\.whatsapp\.com\/[A-Za-z0-9_-]+/i

const CHANNEL_LINK_RE =
  /(?:https?:\/\/)?(?:www\.)?(?:whatsapp\.com\/channel\/|wa\.me\/channel\/)[A-Za-z0-9_-]+/i

const metadataCache = new Map()
const noticeCache = new Map()

function asText(value) {
  return typeof value === 'string' ? value : ''
}

function unwrapMessage(message) {
  let current = message

  for (let i = 0; i < 8; i++) {
    if (!current || typeof current !== 'object') break

    const next =
      current.ephemeralMessage?.message ||
      current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message ||
      current.documentWithCaptionMessage?.message ||
      current

    if (next === current) break
    current = next
  }

  return current || {}
}

export function extractMessageText(message) {
  const content = unwrapMessage(message)

  const texts = [
    content.conversation,
    content.extendedTextMessage?.text,
    content.imageMessage?.caption,
    content.videoMessage?.caption,
    content.documentMessage?.caption,
    content.documentWithCaptionMessage?.message?.documentMessage?.caption,
    content.buttonsResponseMessage?.selectedButtonId,
    content.listResponseMessage?.singleSelectReply?.selectedRowId,
    content.templateButtonReplyMessage?.selectedId,
  ]

  return texts
    .filter((value) => typeof value === 'string' && value.trim())
    .join('\n')
}

export function detectLinkType(text) {
  const value = asText(text)

  if (GROUP_LINK_RE.test(value)) return 'gc'
  if (CHANNEL_LINK_RE.test(value)) return 'ch'

  return null
}

export function getAntiLinkStatus(groupId) {
  const row = getDb()
    .prepare(
      'SELECT gc_enabled, ch_enabled FROM group_antilink WHERE chatId = ?',
    )
    .get(groupId)

  return {
    gc: Boolean(row?.gc_enabled),
    ch: Boolean(row?.ch_enabled),
  }
}

export function setAntiLinkStatus(groupId, type, enabled) {
  if (type !== 'gc' && type !== 'ch') {
    throw new Error(`Tipe anti-link tidak valid: ${type}`)
  }

  const column = type === 'gc' ? 'gc_enabled' : 'ch_enabled'
  const db = getDb()

  // Pertahankan pengaturan tipe link lainnya.
  db.prepare(`
    INSERT INTO group_antilink (chatId, gc_enabled, ch_enabled)
    VALUES (
      ?,
      CASE WHEN ? = 'gc' THEN ? ELSE 0 END,
      CASE WHEN ? = 'ch' THEN ? ELSE 0 END
    )
    ON CONFLICT(chatId) DO UPDATE SET
      ${column} = excluded.${column}
  `).run(
    groupId,
    type,
    enabled ? 1 : 0,
    type,
    enabled ? 1 : 0,
  )

  if (!enabled) {
    db.prepare(
      'DELETE FROM antilink_strikes WHERE chatId = ? AND type = ?',
    ).run(groupId, type)
  }

  return getAntiLinkStatus(groupId)
}

export function getAntiLinkStrike(groupId, senderJid, type) {
  const key = normalizeNumber(senderJid) || senderJid

  const row = getDb()
    .prepare(
      'SELECT strikes FROM antilink_strikes WHERE chatId = ? AND senderJid = ? AND type = ?',
    )
    .get(groupId, key, type)

  return Number(row?.strikes || 0)
}

async function getMetadata(conn, groupId) {
  const cached = metadataCache.get(groupId)

  if (cached && cached.expiresAt > Date.now()) {
    return cached.metadata
  }

  const metadata = await conn.groupMetadata(groupId)

  metadataCache.set(groupId, {
    metadata,
    expiresAt: Date.now() + 15000,
  })

  return metadata
}

async function resolveSenderJid(senderJid, conn) {
  const value = asText(senderJid)

  if (!value) return ''

  if (value.includes('@s.whatsapp.net')) return value

  try {
    const number = await resolvePhoneNumber(value, conn)

    if (number) return `${number}@s.whatsapp.net`
  } catch {
    // Nomor tidak dapat di-resolve.
  }

  return value
}

async function canBypass(conn, senderJid, metadata) {
  if (await isOwner(senderJid, conn)) return true

  const participant = findParticipant(metadata, senderJid)

  if (participant && participantIsAdmin(participant)) {
    return true
  }

  const resolved = await resolveSenderJid(senderJid, conn)
  const resolvedParticipant = findParticipant(metadata, resolved)

  return Boolean(
    resolvedParticipant && participantIsAdmin(resolvedParticipant),
  )
}

async function sendBotAdminNotice(conn, groupId, type) {
  const key = `${groupId}:${type}`
  const last = noticeCache.get(key) || 0

  if (Date.now() - last < 30 * 60 * 1000) return

  noticeCache.set(key, Date.now())

  await conn.sendMessage(groupId, {
    text: [
      '╭─〔 ANTI LINK 〕',
      '│',
      '│ ANTI-LINK NGGAK BISA JALAN!',
      '│ Bot harus menjadi admin grup.',
      '│ Tanpa izin admin, bot nggak bisa',
      '│ menghapus pesan atau kick member.',
      '╰──────────────',
    ].join('\n'),
  })
}

async function deleteMessage(conn, raw, senderJid) {
  const base = {
    remoteJid: raw.key.remoteJid,
    fromMe: false,
    id: raw.key.id,
  }

  const participants = [
    ...new Set(
      [
        raw.key.participant,
        raw.key.participantAlt,
        senderJid,
      ].filter(Boolean),
    ),
  ]

  const keys = participants.map((participant) => ({
    ...base,
    participant,
  }))

  if (!keys.length) keys.push(raw.key)

  for (const key of keys) {
    try {
      await conn.sendMessage(key.remoteJid, { delete: key })

      console.log(
        `  ✔ Anti-link: pesan ${key.id} berhasil dihapus.`,
      )

      return true
    } catch (err) {
      console.log(
        `  ⚠ Gagal menghapus pesan anti-link: ${err.message}`,
      )
    }
  }

  return false
}

async function removeParticipant(conn, groupId, participantJid) {
  const jid = asText(participantJid)

  if (!jid) return false

  try {
    await conn.groupParticipantsUpdate(groupId, [jid], 'remove')
    return true
  } catch (firstError) {
    try {
      const number = await resolvePhoneNumber(jid, conn)

      if (number) {
        await conn.groupParticipantsUpdate(
          groupId,
          [`${number}@s.whatsapp.net`],
          'remove',
        )

        return true
      }
    } catch {
      // Percobaan kedua gagal.
    }

    console.log(
      `  ⚠ Gagal kick member anti-link: ${firstError.message}`,
    )

    return false
  }
}

function kickMessage(type, deleted, removed) {
  const label =
    type === 'gc' ? 'LINK GRUP' : 'LINK SALURAN WHATSAPP'

  return [
    '╭─〔 𝐀𝐍𝐓𝐈 𝐋𝐈𝐍𝐊 〕',
    '│',
    `│ 𝐖𝐎𝐈, 𝐁𝐀𝐍𝐆𝐒𝐀𝐓! ${label} 𝐊𝐄𝐓𝐀𝐇𝐔𝐀𝐍!`,
    deleted
      ? '│ 𝐏𝐞𝐬𝐚𝐧 𝐥𝐮 𝐮𝐝𝐚𝐡 𝐠𝐮𝐞 𝐡𝐚𝐩𝐮𝐬.'
      : '│ 𝐏𝐞𝐬𝐚𝐧 𝐥𝐮 𝐠𝐚𝐠𝐚𝐥 𝐝𝐢𝐡𝐚𝐩𝐮𝐬!',
    '│',
    '│ 𝐔𝐝𝐚𝐡 𝐚𝐝𝐚 𝐚𝐭𝐮𝐫𝐚𝐧, 𝐦𝐚𝐬𝐢𝐡 𝐚𝐣𝐚 𝐧𝐠𝐞𝐲𝐞𝐥.',
    '│ 𝐆𝐫𝐮𝐩 𝐢𝐧𝐢 𝐛𝐮𝐤𝐚𝐧 𝐭𝐞𝐦𝐩𝐚𝐭 𝐥𝐮 𝐧𝐲𝐞𝐛𝐚𝐫 𝐥𝐢𝐧𝐤 𝐬𝐞𝐦𝐛𝐚𝐫𝐚𝐧𝐠𝐚𝐧.',
    ...(removed ? ['│ 𝐌𝐈𝐍𝐈𝐌𝐀𝐋 𝐁𝐀𝐂𝐀 𝐃𝐄𝐒𝐊𝐑𝐈𝐏𝐒𝐈 𝐆𝐑𝐔𝐏 𝐊𝐎𝐍𝐓𝐎𝐋 🖕'] : []),
    '╰──────────────',
  ].join('\n')
}

export async function handleAntiLinkMessage(conn, raw) {
  const groupId = asText(raw?.key?.remoteJid)

  if (!groupId.endsWith('@g.us')) return false
  if (raw?.key?.fromMe) return false
  if (!raw?.message) return false

  const status = getAntiLinkStatus(groupId)

  if (!status.gc && !status.ch) return false

  const text = extractMessageText(raw.message)
  const type = detectLinkType(text)

  if (!type) return false
  if (type === 'gc' && !status.gc) return false
  if (type === 'ch' && !status.ch) return false

  const senderJid = asText(
    raw?.key?.participant ||
      raw?.key?.participantAlt ||
      raw?.participant ||
      '',
  )

  if (!senderJid) return false

  let metadata

  try {
    metadata = await getMetadata(conn, groupId)
  } catch (err) {
    console.log(
      `  ⚠ Metadata anti-link tidak tersedia: ${err.message}`,
    )

    return false
  }

  // Admin grup dan owner bot tidak terkena anti-link.
  if (await canBypass(conn, senderJid, metadata)) {
    return false
  }

  // Bot wajib menjadi admin agar dapat menghapus pesan dan kick.
  const botAdmin = await isBotAdmin(conn, groupId, metadata)

  if (!botAdmin) {
    await sendBotAdminNotice(conn, groupId, type)
    return false
  }

  const resolvedSender = await resolveSenderJid(senderJid, conn)

  const participant =
    findParticipant(metadata, senderJid) ||
    findParticipant(metadata, resolvedSender)

  const targetJid =
    getParticipantJid(participant, resolvedSender) || senderJid

  // Hapus pesan, lalu langsung kick tanpa strike/peringatan.
  const deleted = await deleteMessage(conn, raw, senderJid)
  const removed = await removeParticipant(conn, groupId, targetJid)

  // Coba JID asal jika JID hasil resolusi gagal.
  let finalRemoved = removed

  if (!finalRemoved && targetJid !== senderJid) {
    finalRemoved = await removeParticipant(
      conn,
      groupId,
      senderJid,
    )
  }

  await conn.sendMessage(groupId, {
    text: kickMessage(type, deleted, finalRemoved),
    mentions: [targetJid],
  })

  return true
}

export function clearAntiLinkCache(groupId = '') {
  if (groupId) {
    metadataCache.delete(groupId)
    noticeCache.delete(`${groupId}:gc`)
    noticeCache.delete(`${groupId}:ch`)
    return
  }

  metadataCache.clear()
  noticeCache.clear()
}

export default {
  getAntiLinkStatus,
  setAntiLinkStatus,
  getAntiLinkStrike,
  handleAntiLinkMessage,
  detectLinkType,
  extractMessageText,
  clearAntiLinkCache,
}
