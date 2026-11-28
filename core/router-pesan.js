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

import { settings } from '../config/settings.js'
import { getActivePrefix } from './prefix.js'
import { downloadContentFromMessage } from 'baileys'
import { findPluginByCommand, pluginStore } from './pemuat-plugin.js'
import { sendTypoSuggestion } from './deteksi-typo.js'
import { enqueue } from './antrian-pesan.js'
import { isOwner } from '../lib/cek-akses.js'
import { isSelfMode } from './mode-bot.js'
import { touchUser } from './database-user.js'
import { printCommandLog } from '../tampilan/banner.js'
import { handleAntiLinkMessage } from './antilink.js'
import { createStyledConnection, sendGroupOnlyReply, sendStyledReply } from '../lib/reply-style.js'
import { isFeatureEnabled, isCategoryEnabled } from './feature-toggle.js'
import { catatPemakaian, isCommandOffDiGroup } from './penggunaan-command.js'
import { getDb } from './sqlite.js'
import { rememberGroupMessage } from './group-message-history.js'

function unwrapMessage(message) {
  let current = message
  for (let i = 0; i < 6; i++) {
    const next =
      current?.ephemeralMessage?.message ||
      current?.viewOnceMessage?.message ||
      current?.viewOnceMessageV2?.message ||
      current?.viewOnceMessageV2Extension?.message ||
      current?.documentWithCaptionMessage?.message
    if (!next || next === current) break
    current = next
  }
  return current || {}
}

function extractText(message) {
  message = unwrapMessage(message)
  const nativeFlowResponse = message?.interactiveResponseMessage?.nativeFlowResponseMessage

  if (nativeFlowResponse?.paramsJson) {
    try {
      const params = JSON.parse(nativeFlowResponse.paramsJson)
      if (params?.id) return params.id
    } catch {

    }
  }

  return (
    message?.conversation ||
    message?.extendedTextMessage?.text ||
    message?.imageMessage?.caption ||
    message?.videoMessage?.caption ||
    message?.documentMessage?.caption ||
    message?.documentWithCaptionMessage?.message?.documentMessage?.caption ||
    message?.buttonsResponseMessage?.selectedButtonId ||
    message?.listResponseMessage?.singleSelectReply?.selectedRowId ||
    message?.templateButtonReplyMessage?.selectedId ||
    ''
  )
}

function parseCommand(text, prefix) {
  if (!text.startsWith(prefix)) return null

  const withoutPrefix = text.slice(prefix.length).trim()
  const [command, ...rest] = withoutPrefix.split(/\s+/)

  return {
    command: (command || '').toLowerCase(),
    args: rest,
    text: rest.join(' '),
  }
}

// Media yang melekat pada pesan command itu sendiri (bukan yang di-reply).
// Plugin lama memanggil m.download() untuk kasus "kirim gambar + caption .sticker".
const MEDIA_PESAN = {
  imageMessage: 'image',
  videoMessage: 'video',
  pttMessage: 'audio',
  audioMessage: 'audio',
  stickerMessage: 'sticker',
  documentMessage: 'document',
}

function mediaPadaPesan(content) {
  for (const [key, tipe] of Object.entries(MEDIA_PESAN)) {
    if (content?.[key]) return { node: content[key], tipe }
  }
  return null
}

// Ubah quotedMessage mentah Baileys (mis. { documentMessage: {...} }) jadi objek
// ter-serialize yang dipahami plugin: { text, mimetype, filename, download(), ... }
function serializeQuoted(conn, chat, contextInfo) {
  const raw = contextInfo?.quotedMessage
  if (!raw) return null

  const quoted = unwrapMessage(raw)
  const keys = Object.keys(quoted)
  const msgKey =
    keys.find((k) => k.endsWith('Message') && quoted[k] && typeof quoted[k] === 'object') ||
    (keys.includes('conversation') ? 'conversation' : null)
  if (!msgKey) return null

  const inner = msgKey === 'conversation' ? null : quoted[msgKey]
  const type = msgKey === 'conversation' ? 'text' : msgKey.replace(/Message$/i, '').toLowerCase()

  const text =
    (msgKey === 'conversation' ? quoted.conversation : '') ||
    inner?.text ||
    inner?.caption ||
    ''

  const serialized = {
    ...quoted,
    type,
    text,
    mimetype: inner?.mimetype || '',
    filename: inner?.fileName || inner?.title || '',
    isMedia: Boolean(inner?.url),
    sender: contextInfo.participant || null,
    key: {
      remoteJid: chat,
      fromMe: Boolean(contextInfo.fromMe),
      id: contextInfo.stanzaId || '',
      participant: contextInfo.participant || undefined,
    },
    message: quoted,
    download: async () => {
      if (!inner?.url) throw new Error('Pesan quoted tidak berisi media')
      const stream = await downloadContentFromMessage(inner, type === 'ptt' ? 'audio' : type, { client: conn })
      const chunks = []
      for await (const chunk of stream) chunks.push(chunk)
      return Buffer.concat(chunks)
    },
  }

  return serialized
}

export function attachMessageRouter(conn) {
  conn.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return

    for (const raw of messages) {
      if (!raw.message) continue
      rememberGroupMessage(raw)
      const allowSelf = settings.messageRouting?.respondToSelf !== false
      if (raw.key.fromMe && !allowSelf) continue

      enqueue(raw.key.id, async () => {
        await handleIncomingMessage(conn, raw)
      })
    }
  })
}

async function handleIncomingMessage(conn, raw) {
  const chat = raw.key.remoteJid
  if (!chat || chat === 'status@broadcast') return
  const isSelf = Boolean(raw.key.fromMe)
  const sender = isSelf ? (conn.user?.id || raw.key.participant || raw.key.remoteJid) : (raw.key.participant || raw.key.remoteJid)
  const prefix = await getActivePrefix(chat)

  const messageContent = unwrapMessage(raw.message)
  const moderated = await handleAntiLinkMessage(conn, raw)
  if (moderated) return

  const text = extractText(messageContent)
  const parsed = text ? parseCommand(text, prefix) : null

  // Mode self: cuma owner / akun bot sendiri yang boleh pakai command
  if (isSelfMode() && !isSelf && !(await isOwner(sender, conn))) return

  const plugin = parsed ? findPluginByCommand(parsed.command) : null
  if (parsed && !plugin) {
    try {
      const handled = await sendTypoSuggestion(conn, raw, chat, prefix, parsed.command)
      if (!handled) {
        console.log(`  \x1b[33m⚠\x1b[0m  Tidak ada saran typo untuk: ${parsed.command}`)
      }
    } catch (err) {
      console.log(`  \x1b[31m✗\x1b[0m  Deteksi typo gagal: ${err?.message || err}`)
    }
    return
  }

  const contextInfo =
    messageContent?.extendedTextMessage?.contextInfo ||
    messageContent?.imageMessage?.contextInfo ||
    messageContent?.videoMessage?.contextInfo ||
    messageContent?.audioMessage?.contextInfo ||
    messageContent?.stickerMessage?.contextInfo ||
    messageContent?.documentMessage?.contextInfo ||
    messageContent?.documentWithCaptionMessage?.message?.documentMessage?.contextInfo
  const quotedMessage = contextInfo?.quotedMessage || null

  const mentionCtx = contextInfo || null

  const mediaAktif = mediaPadaPesan(messageContent)

  const m = {
    key: raw.key,
    chat,
    sender,
    isGroup: chat.endsWith('@g.us'),
    text: parsed?.text || text || '',
    args: parsed?.args || [],
    command: parsed?.command || '',
    pushName: raw.pushName || (isSelf ? 'Owner' : 'Kak'),
    isSelf,
    mentionedJid: mentionCtx?.mentionedJid || [],
    raw,
    currentMessage: messageContent,
    // Baileys butuh quoted.key + quoted.message (lihat generateWAMessageFromContent).
    // Tanpa field message, plugin mana pun yang kirim `{ quoted: m }` crash dengan
    // "Cannot read properties of undefined (reading 'undefined')" saat kirim media.
    message: raw.message,
    // Media yang nempel di pesan command (plugin lama pakai `q = m.quoted || m`
    // lalu q.download() / (q.msg || q).mimetype — tanpa ini jalur itu undefined).
    msg: mediaAktif?.node || null,
    mimetype: mediaAktif?.node?.mimetype || '',
    isMedia: Boolean(mediaAktif?.node?.url),
    quoted: serializeQuoted(conn, chat, contextInfo),
    quotedMessage: quotedMessage
      ? {
          key: {
            remoteJid: chat,
            fromMe: false,
            id: contextInfo.stanzaId,
            participant: contextInfo.participant || undefined,
          },
          message: quotedMessage,
        }
      : null,
  }

  m.reply = async (text, options = {}) => {
    const quoted = Object.prototype.hasOwnProperty.call(options, 'quoted')
      ? options.quoted
      : raw
    return sendStyledReply(conn, chat, text, {
      ...options,
      originalMessage: quoted === false ? null : quoted,
      mentions: options?.mentions || [],
    })
  }

  // Kompat buat plugin eksternal (format RennZSync/dkk) yang panggil m.react(emoji)
  m.react = async (emoji) => {
    try {
      await conn.sendMessage(chat, { react: { text: emoji, key: raw.key } })
    } catch (err) {
      console.log(`  \x1b[33m⚠\x1b[0m  Gagal react: ${err?.message || err}`)
    }
  }

  // Unduh media yang nempel di pesan command (sama kayak m.quoted.download)
  m.download = async () => {
    if (!mediaAktif?.node?.url) throw new Error('Pesan ini tidak berisi media')
    const stream = await downloadContentFromMessage(mediaAktif.node, mediaAktif.tipe, { client: conn })
    const chunks = []
    for await (const chunk of stream) chunks.push(chunk)
    return Buffer.concat(chunks)
  }

  if (!parsed) {
    const messageContext = { conn, rawConn: conn, usedPrefix: prefix, settings }
    for (const hookPlugin of pluginStore.values()) {
      if (hookPlugin.disabled || typeof hookPlugin.onMessage !== 'function') continue
      try {
        if (await hookPlugin.onMessage(m, messageContext)) return
      } catch (err) {
        console.log(`  \x1b[33m⚠\x1b[0m  Hook onMessage gagal (${hookPlugin.filePath || '?'}): ${err.message}`)
      }
    }
    return
  }

  const styledConn = createStyledConnection(conn, m)

  await touchUser(sender, m.pushName)

  printCommandLog({
    pushName: m.pushName,
    sender,
    message: text,
    command: parsed.command,
    isGroup: m.isGroup,
    chat,
  })

  if (parsed.command === 'menu') {
    try {
      await conn.sendMessage(chat, { react: { text: '🤖', key: raw.key } })
    } catch (err) {
      console.log(`  \x1b[33m⚠\x1b[0m  Gagal mengirim reaction .menu: ${err.message}`)
    }
  }

  if ((plugin.ownerOnly || plugin.owner) && !(await isOwner(sender, conn))) {
    await sendStyledReply(conn, chat, 'Perintah ini khusus untuk owner bot.', { originalMessage: raw })
    return
  }

  // Cek apakah fitur/kategori dinonaktifkan (owner tetap bisa pakai)
  const pluginCategory = plugin.category || 'umum'
  if (!isFeatureEnabled(parsed.command, pluginCategory) && !(await isOwner(sender, conn))) {
    const catOff = !isCategoryEnabled(pluginCategory)
    const label = catOff
      ? `Semua fitur di menu *${pluginCategory}* sedang dinonaktifkan oleh owner.`
      : `Fitur *.${parsed.command}* sedang dinonaktifkan oleh owner.`
    await sendStyledReply(conn, chat, label, { originalMessage: raw })
    return
  }

  // Command dimatikan admin khusus di group ini (owner tetap bisa pakai)
  if (m.isGroup && isCommandOffDiGroup(chat, parsed.command) && !(await isOwner(sender, conn))) {
    await sendStyledReply(conn, chat, `Command *.${parsed.command}* lagi dimatiin admin di group ini.`, { originalMessage: raw })
    return
  }

  catatPemakaian(parsed.command, sender)

  if ((plugin.groupOnly || plugin.category === 'rpg') && !m.isGroup) {
    await sendGroupOnlyReply(conn, chat, 'Perintah ini hanya bisa dipakai di dalam group.', raw)
    return
  }

  const pluginCtx = {
    conn: styledConn,
    rawConn: conn,
    usedPrefix: prefix,
    settings,
    // text/args/command ikut dikirim di sini juga buat kompat plugin eksternal
    // yang destructure { text, args, command } langsung dari argumen kedua
    // (bukan dari m.text / m.args / m.command seperti plugin native Omni Zenith).
    text: m.text,
    args: m.args,
    command: m.command,
  }

  try {
    // Jalankan hook `before` (mis. auto quoted status/newsletter di plugins/core)
    // supaya m.reply ter-wrap sebelum handler mengirim balasan.
    // PENTING: hook dapat conn MENTAH (bukan styledConn proxy) — hook ini
    // me-patch conn.sendMessage, dan patch lewat proxy bikin panggilan rekursif
    // tanpa batas (proxy -> wrapper -> proxy -> ...).
    const hookCtx = { ...pluginCtx, conn }
    for (const hookPlugin of pluginStore.values()) {
      if (hookPlugin.disabled || typeof hookPlugin.before !== 'function') continue
      try {
        await hookPlugin.before(m, hookCtx)
      } catch (err) {
        console.log(`  \x1b[33m⚠\x1b[0m  Hook before gagal (${hookPlugin.filePath || '?'}): ${err.message}`)
      }
    }

    await plugin(m, pluginCtx)
  } catch (err) {
    console.log(`  \x1b[31m✗\x1b[0m  Error di plugin "${parsed.command}": ${err.message}`)
    await sendStyledReply(
      conn,
      chat,
      `╭──「 *SYSTEM ERROR* 」\n│\n│ ❌ Gagal memproses perintah:\n│ ${err.message}\n│\n╰────────────────`,
      { originalMessage: raw }
    )
  }
}

export default { attachMessageRouter }