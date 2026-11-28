import { downloadContentFromMessage } from 'baileys'
import { detectKind } from 'baileys/lib/Utils/audio-sticker.js'
import { settings } from '../../config/settings.js'
import { getFfmpegBinPath } from '../../lib/ytdlp.js'

const AUDIO_LIMIT_SEC = 25
const SESSION_TTL_SEC = 99
const audioSessions = (globalThis.__audioStickerSessions ||= new Map())

const MEDIA_TYPES = {
  stickerMessage: 'sticker',
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
}

const JENIS_DOWNLOAD = {
  sticker: 'image',
  image: 'image',
  video: 'video',
  audio: 'audio',
}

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

function extractMedia(m) {
  const kandidat = [
    { content: unwrapMessage(m.raw?.message), quoted: false },
    { content: unwrapMessage(m.quoted?.message || m.quoted), quoted: true },
  ]
  for (const { content, quoted } of kandidat) {
    for (const [field, kind] of Object.entries(MEDIA_TYPES)) {
      const part = content?.[field]
      if (part) {
        return { kind, part, quoted, seconds: Number(part.seconds || 0) }
      }
    }
  }
  return null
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

async function kirimAudioSticker(conn, m, mediaBuffer, kind, audioBuffer, pack, author) {
  if (typeof conn.sendAudioSticker !== 'function') {
    throw new Error(
      'conn.sendAudioSticker tidak ada. Pastikan koneksi bot (core/connection.js) dibuat dari ' +
      "'baileys' (@hanzofc/baileys), lalu restart bot."
    )
  }
  const ffmpegPath = (await getFfmpegBinPath()) || undefined
  const payload = {
    media: mediaBuffer,
    kind,
    pack,
    author,
    emoji: '🔊',
    maxSeconds: AUDIO_LIMIT_SEC,
  }
  if (audioBuffer) payload.audio = audioBuffer
  if (ffmpegPath) payload.ffmpegPath = ffmpegPath
  await conn.sendAudioSticker(m.chat, payload, { quoted: m.raw })
}

const handler = async (m, { conn, text, command }) => {
  const cmd = `.${String(command || 'sa').toLowerCase()}`
  const key = sessionKey(m)
  const activeSession = audioSessions.get(key)
  const args = String(text || '').trim()

  if (/^(cancel|stop|batal)$/i.test(args)) {
    if (!activeSession) return m.reply('Tidak ada sesi audio sticker aktif.')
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
      `  lalu kirim audio/voice note langsung, atau reply audio dengan *${cmd}*\n` +
      `• Pack custom: *${cmd} NamaPack|Author*\n` +
      `• Batal: *${cmd} cancel*`
    )
  }

  let [pack, author] = args.split('|').map(v => v.trim())
  pack = pack || String(settings.sticker?.pack || settings.botName || 'Omni Zenith').trim()
  author = author || String(settings.sticker?.author || settings.ownerName || 'Awang Official').trim()

  if (activeSession && (media.kind === 'audio' || media.kind === 'video')) {
    await react(conn, m, '⏳')
    try {
      const suara = await unduhMedia(conn, m, media)
      await kirimAudioSticker(
        conn,
        m,
        activeSession.media,
        activeSession.kind,
        suara,
        activeSession.pack || pack,
        activeSession.author || author
      )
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

  if (media.kind === 'audio') {
    return m.reply(
      `Kirim foto/sticker dulu dengan *${cmd}*, baru reply audionya dengan *${cmd}*.`
    )
  }

  await react(conn, m, '⏳')

  try {
    const original = await unduhMedia(conn, m, media)
    const kind = detectKind(original)

    if (kind === 'video') {
      try {
        await kirimAudioSticker(conn, m, original, kind, null, pack, author)
        await react(conn, m, '✅')
        return
      } catch (err) {
        if (err?.code !== 'NO_AUDIO') throw err
        console.log('[saudio] video bisu, buka sesi:', err?.message || err)
      }
    }

    endSession(key)
    const timer = setTimeout(() => {
      if (audioSessions.delete(key)) {
        conn.sendMessage(m.chat, {
          text: 'Sesi audio sticker kedaluwarsa. Kirim fotonya lagi untuk mulai ulang.',
        })
      }
    }, SESSION_TTL_SEC * 1000)

    audioSessions.set(key, {
      media: original,
      kind,
      pack,
      author,
      startedAt: Date.now(),
      timer,
    })

    await m.reply(
      `🔊 *Sesi audio sticker dimulai* (${SESSION_TTL_SEC} detik)\n\n` +
      `Sekarang kirim *voice note/audio* langsung, atau reply audio dengan *${cmd}*\n` +
      `Batal dengan *${cmd} cancel*`
    )
    await react(conn, m, '✅')
  } catch (error) {
    endSession(key)
    await react(conn, m, '❌')
    await m.reply(`❌ Gagal membuat audio sticker.\n\n${error?.message || 'Terjadi kesalahan.'}`)
  }
}

handler.onMessage = async (m, { conn }) => {
  if (m.isSelf) return false

  const key = sessionKey(m)
  const activeSession = audioSessions.get(key)
  if (!activeSession) return false
  if (Date.now() - activeSession.startedAt > SESSION_TTL_SEC * 1000) {
    endSession(key)
    return false
  }

  const media = extractMedia(m)
  if (media?.kind !== 'audio') return false

  await react(conn, m, '⏳')
  try {
    const audio = await unduhMedia(conn, m, media)
    await kirimAudioSticker(
      conn,
      m,
      activeSession.media,
      activeSession.kind,
      audio,
      activeSession.pack,
      activeSession.author
    )
    endSession(key)
    await react(conn, m, '✅')
  } catch (error) {
    await react(conn, m, '❌')
    await m.reply(`❌ Gagal gabung audio: ${error?.message || error}`)
  }
  return true
}

handler.command = /^(sa|stickeraudio|stikeraudio|stikaudio|saudio|audiosticker)$/i
handler.help = ['sa (video/foto+audio)', 'saudio Pack|Author', 'sa cancel']
handler.menuHelp = ['sa']
handler.tags = ['sticker']
handler.category = 'sticker'
handler.description = 'Buat stiker dengan suara (audio sticker) dari video/foto+audio'

export default handler
