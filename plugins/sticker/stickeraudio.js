/**
 * .sa / .stickeraudio / .saudio — stiker dengan suara (audio sticker).
 *
 * Processing media pakai helper resmi @hanzofc/baileys
 * (makeSticker / makeAudioMessage / detectKind dari lib/Utils/audio-sticker).
 * Pengiriman tetap lewat proto @whiskeysockets/baileys karena `conn` bot
 * dibuat dari situ — patch audioStickerMessage dipasang di proto tsb.
 *
 *  - Video  -> stiker animasi + audio-nya tertanam (stickerMessage.audioMessage)
 *  - Foto/stiker -> sesi 60 detik, lalu reply audio/video -> digabung
 *  - .sa Pack|Author -> nama pack custom
 *  - .sa cancel -> batalkan sesi
 *
 * Butuh ffmpeg dengan libwebp + libopus.
 */

import crypto from 'crypto'
import {
  proto,
  prepareWAMessageMedia,
  downloadContentFromMessage,
} from '@whiskeysockets/baileys'
import {
  makeSticker,
  makeAudioMessage,
  detectKind,
} from 'baileys/lib/Utils/audio-sticker.js'
import { settings } from '../../config/settings.js'
import { getFfmpegBinPath } from '../../lib/ytdlp.js'

const AUDIO_LIMIT_SEC = 25
const SESSION_TTL_SEC = 60
const audioSessions = (globalThis.__audioStickerSessions ||= new Map())

const MEDIA_TYPES = {
  stickerMessage: 'sticker',
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
}

/* ---------------- utils ---------------- */

function unwrapMessage(message) {
  let current = message
  for (let i = 0; i < 8; i++) {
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

async function react(conn, m, emoji) {
  try {
    await conn.sendMessage(m.chat, { react: { text: emoji, key: m.raw.key } })
  } catch {}
}

function sessionKey(m) {
  return `${m.chat}:${m.sender || ''}`
}

function endSession(key) {
  const s = audioSessions.get(key)
  if (s) clearTimeout(s.timer)
  audioSessions.delete(key)
}

/* ---------------- media extraction ---------------- */

// return { kind, part, quoted, seconds } — pesan sendiri dulu, lalu quoted
function extractMedia(m) {
  const kandidat = [
    { content: unwrapMessage(m.raw?.message), quoted: false },
    { content: unwrapMessage(m.quoted?.message || m.quoted), quoted: true },
  ]

  for (const { content, quoted } of kandidat) {
    for (const [field, kind] of Object.entries(MEDIA_TYPES)) {
      const part = content?.[field]
      if (part) {
        return {
          kind,
          part,
          quoted,
          seconds: Number(part.seconds || 0),
        }
      }
    }
  }
  return null
}

const JENIS_DOWNLOAD = {
  sticker: 'image',
  image: 'image',
  video: 'video',
  audio: 'audio',
}

async function unduhMedia(conn, m, sumber) {
  if (sumber.quoted && typeof m.quoted?.download === 'function') {
    return m.quoted.download()
  }

  const stream = await downloadContentFromMessage(
    sumber.part,
    JENIS_DOWNLOAD[sumber.kind] || 'image',
    { client: conn }
  )
  const chunks = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  const buffer = Buffer.concat(chunks)
  if (!buffer.length) throw new Error('Media kosong.')
  return buffer
}

/* ---------------- protobuf patch (proto whiskeysockets) ---------------- */

// FIELD audioMessage di dalam StickerMessage (field 210) dan wrapper
// audioStickerMessage di Message (field 1074 via FutureProofMessage).
// Sama seperti patchAudioStickerProto() bawaan @hanzofc/baileys,
// tapi dipasang di proto @whiskeysockets/baileys yang dipakai conn bot.
let protobufPatched = false

function patchProtobuf() {
  if (protobufPatched) return
  const Msg = proto?.Message
  if (!Msg || typeof Msg.encode !== 'function') {
    throw new Error('proto.Message.encode tidak ditemukan — patch audio stiker tidak bisa dipasang.')
  }

  if (Msg.StickerMessage) {
    const origEncode = Msg.StickerMessage.encode
    Msg.StickerMessage.encode = function (message, writer) {
      const attached = message?.audioMessage
      if (attached) delete message.audioMessage
      const w = origEncode.call(this, message, writer)
      if (attached && Msg.AudioMessage) {
        message.audioMessage = attached
        Msg.AudioMessage.encode(attached, w.uint32(210).fork()).ldelim()
      }
      return w
    }

    const origFromObject = Msg.StickerMessage.fromObject
    if (typeof origFromObject === 'function') {
      Msg.StickerMessage.fromObject = function (obj) {
        const out = origFromObject.call(this, obj)
        if (obj?.audioMessage) {
          out.audioMessage = Msg.AudioMessage?.fromObject
            ? Msg.AudioMessage.fromObject(obj.audioMessage)
            : obj.audioMessage
        }
        return out
      }
    }
  }

  const origMsgEncode = Msg.encode
  Msg.encode = function (message, writer) {
    const wrapper = message?.audioStickerMessage
    if (wrapper) {
      delete message.stickerMessage
      delete message.audioStickerMessage
    }
    const w = origMsgEncode.call(this, message, writer)
    if (wrapper && Msg.FutureProofMessage) {
      message.audioStickerMessage = wrapper
      Msg.FutureProofMessage.encode(wrapper, w.uint32(1074).fork()).ldelim()
    }
    return w
  }

  const origMsgFromObject = Msg.fromObject
  if (typeof origMsgFromObject === 'function') {
    Msg.fromObject = function (obj) {
      const out = origMsgFromObject.call(this, obj)
      if (obj?.audioStickerMessage) {
        const inner = obj.audioStickerMessage.message || obj.audioStickerMessage
        const innerAudio = obj.audioStickerMessage.message?.stickerMessage?.audioMessage
        if (inner?.stickerMessage && innerAudio) {
          inner.stickerMessage.audioMessage = innerAudio
        }
        out.audioStickerMessage = { message: inner }
        delete out.stickerMessage
        if (inner) Object.setPrototypeOf(out, inner)
      }
      return out
    }
  }

  protobufPatched = true
}

/* ---------------- kirim ---------------- */

async function ffmpegPath() {
  return (await getFfmpegBinPath()) || undefined
}

// mediaBuffer = foto/video/stiker, audioBuffer = suara (kosong -> suara videonya)
async function prosesDanKirim(conn, m, mediaBuffer, kind, audioBuffer, pack, author, fallbackSec = 0) {
  const ff = await ffmpegPath()

  // audio dulu: video bisu gagal cepat sebelum konversi stiker yang berat
  const audioMessage = await makeAudioMessage(conn.waUploadToServer, audioBuffer || mediaBuffer, {
    maxSeconds: AUDIO_LIMIT_SEC,
    ffmpegPath: ff,
    fallbackSeconds: fallbackSec,
  })

  const { sticker, animated } = await makeSticker(mediaBuffer, {
    kind,
    pack,
    author,
    emoji: '🔊',
    maxSeconds: AUDIO_LIMIT_SEC,
    ffmpegPath: ff,
  })

  patchProtobuf()

  const prepared = await prepareWAMessageMedia(
    { sticker, isAnimated: animated },
    { upload: conn.waUploadToServer }
  )
  prepared.stickerMessage.isAnimated = Boolean(animated)
  prepared.stickerMessage.audioMessage = audioMessage

  const q = m.quoted
  if (q?.key && q.message) {
    prepared.stickerMessage.contextInfo = {
      stanzaId: q.key.id,
      participant: q.key.participant || q.key.remoteJid,
      quotedMessage: q.message,
    }
  }

  await conn.relayMessage(
    m.chat,
    {
      __proto__: prepared, // getMediaType() baca message.stickerMessage lewat prototype
      audioStickerMessage: { message: prepared },
      messageContextInfo: { messageSecret: crypto.randomBytes(32) },
    },
    {}
  )
}

/* ---------------- handler ---------------- */

const handler = async (m, { conn, text, command }) => {
  const cmd = `.${String(command || 'sa').toLowerCase()}`
  const key = sessionKey(m)
  const activeSession = audioSessions.get(key)
  const args = String(text || '').trim()

  // --- cancel ---
  if (/^(cancel|stop|batal)$/i.test(args)) {
    if (!activeSession) {
      return m.reply('Tidak ada sesi audio sticker aktif.')
    }
    endSession(key)
    return m.reply('Sesi audio sticker dibatalkan.')
  }

  const media = extractMedia(m)

  if (!media) {
    return m.reply(
      `🔊 *AUDIO STICKER*\n\n` +
      `Stiker yang bisa bunyi!\n\n` +
      `• Kirim/reply *video* dengan *${cmd}* → stiker animasi + suara\n` +
      `• Reply *foto/stiker* dengan *${cmd}* → mulai sesi ${SESSION_TTL_SEC} detik,\n` +
      `  lalu reply *audio/voice note/video* dengan *${cmd}* untuk gabung\n` +
      `• Pack custom: *${cmd} NamaPack|Author*\n` +
      `• Batal: *${cmd} cancel*`
    )
  }

  let [pack, author] = args.split('|').map(v => v.trim())
  pack = pack || String(settings.sticker?.pack || settings.botName || 'Omni Zenith').trim()
  author = author || String(settings.sticker?.author || settings.ownerName || 'Awang Official').trim()

  // --- sesi aktif + audio/video -> merge ---
  if (activeSession && (media.kind === 'audio' || media.kind === 'video')) {
    await react(conn, m, '⏳')
    try {
      const suara = await unduhMedia(conn, m, media)
      await prosesDanKirim(conn, m, activeSession.media, activeSession.kind, suara, pack, author, media.seconds || 0)
      endSession(key)
      await react(conn, m, '✅')
    } catch (error) {
      await react(conn, m, '❌')
      if (error?.code === 'NO_AUDIO') {
        return m.reply('❌ Media ini tidak punya suara.')
      }
      await m.reply(`❌ Gagal gabung audio: ${error?.message || error}`)
    }
    return
  }

  // --- audio tanpa sesi foto ---
  if (media.kind === 'audio') {
    return m.reply(
      `Kirim foto/sticker dulu dengan *${cmd}*, baru reply audionya dengan *${cmd}*.`
    )
  }

  // --- bikin stiker ---
  await react(conn, m, '⏳')

  try {
    const original = await unduhMedia(conn, m, media)
    const kind = detectKind(original)

    // video: langsung pakai audio track-nya
    if (kind === 'video') {
      try {
        await prosesDanKirim(conn, m, original, kind, null, pack, author, media.seconds || 0)
        await react(conn, m, '✅')
        return
      } catch (err) {
        if (err?.code !== 'NO_AUDIO') throw err
        console.log('[saudio] video tanpa audio usable, buka sesi:', err?.message || err)
      }
    }

    // foto / stiker / video senyap: simpan media, tunggu audio
    endSession(key)
    const timer = setTimeout(() => {
      if (audioSessions.delete(key)) {
        conn.sendMessage(m.chat, {
          text: 'Sesi audio sticker kedaluwarsa. Kirim fotonya lagi untuk mulai ulang.'
        })
      }
    }, SESSION_TTL_SEC * 1000)

    audioSessions.set(key, { media: original, kind, timer })

    await m.reply(
      `🔊 *Sesi audio sticker dimulai* (${SESSION_TTL_SEC} detik)\n\n` +
      `Sekarang reply *voice note/audio/video* dengan *${cmd}* untuk digabung\n` +
      `Batal dengan *${cmd} cancel*`
    )
    await react(conn, m, '✅')
  } catch (error) {
    endSession(key)
    await react(conn, m, '❌')
    await m.reply(`❌ Gagal membuat audio sticker.\n\n${error?.message || 'Terjadi kesalahan.'}`)
  }
}

handler.command = /^(sa|stickeraudio|stikeraudio|saudio|audiosticker)$/i
handler.help = ['sa (video/foto+audio)', 'saudio Pack|Author', 'sa cancel']
handler.menuHelp = ['sa']
handler.tags = ['sticker']
handler.category = 'sticker'
handler.description = 'Buat stiker dengan suara (audio sticker) dari video/foto+audio'

export default handler
