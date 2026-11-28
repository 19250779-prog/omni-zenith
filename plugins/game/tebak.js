import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SONG_DIR = path.join(ROOT, 'assets', 'audio', 'tebaklagu')
const IMAGE_DIR = path.join(ROOT, 'assets', 'image', 'tebakgambar')
const GAME_TTL = 5 * 60 * 1000
const MAX_ATTEMPTS = 5
const sessions = new Map()

const WORDS = [
  ['kompas', 'Alat penunjuk arah yang punya jarum magnet.'],
  ['pelangi', 'Muncul setelah hujan, punya tujuh warna.'],
  ['samudra', 'Hamparan air asin yang sangat luas.'],
  ['kamera', 'Alat untuk menangkap foto dan video.'],
  ['bintang', 'Benda langit yang tampak berkelip pada malam hari.'],
  ['jendela', 'Bagian rumah untuk melihat ke luar dan mengatur udara.'],
  ['sepeda', 'Kendaraan beroda dua yang digerakkan dengan pedal.'],
  ['cermin', 'Benda yang memantulkan bayangan.'],
]

const RIDDLES = [
  ['Aku punya banyak gigi, tapi tidak bisa menggigit. Apakah aku?', 'sisir'],
  ['Semakin diisi, semakin ringan. Apakah itu?', 'balon'],
  ['Punya leher tetapi tidak punya kepala. Apakah itu?', 'botol'],
  ['Selalu ikut ke mana pun kamu pergi, tapi menghilang dalam gelap. Apakah itu?', 'bayangan'],
  ['Punya kota tanpa rumah, sungai tanpa air, dan hutan tanpa pohon. Apakah itu?', 'peta'],
]

function bersihkan(value) {
  return String(value || '').toLocaleLowerCase('id-ID').replace(/[^\p{L}\p{N}]/gu, '')
}

function acak(array) {
  return array[Math.floor(Math.random() * array.length)]
}

function acakHuruf(word) {
  const letters = [...word]
  for (let index = letters.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    ;[letters[index], letters[other]] = [letters[other], letters[index]]
  }
  const result = letters.join('')
  return result === word ? `${result.slice(1)}${result[0]}` : result
}

function sessionAktif(chat) {
  const session = sessions.get(chat)
  if (session && Date.now() - session.startedAt > GAME_TTL) sessions.delete(chat)
  return sessions.get(chat) || null
}

function namaLagu(file) {
  const base = path.parse(file).name
  const [artist, ...title] = base.split('__')
  return title.length
    ? { artist: artist.replace(/[_-]+/g, ' '), title: title.join('__').replace(/[_-]+/g, ' ') }
    : { artist: '', title: base.replace(/[_-]+/g, ' ') }
}

async function startSong(m, prefix, conn) {
  let files = []
  try {
    files = (await fs.readdir(SONG_DIR)).filter(file => /\.(mp3|m4a|ogg|wav)$/i.test(file))
  } catch {
    // The local song deck is optional.
  }
  if (!files.length) {
    return m.reply(`Katalog lagu masih kosong. Taruh audio berlisensi milikmu di *assets/audio/tebaklagu/* dengan nama *Artis__Judul.mp3*, lalu coba *${prefix}tebaklagu* lagi.`)
  }

  const file = acak(files)
  const answer = namaLagu(file)
  sessions.set(m.chat, {
    type: 'tebaklagu',
    answer: bersihkan(answer.title),
    displayAnswer: `${answer.title}${answer.artist ? ` — ${answer.artist}` : ''}`,
    attempts: 0,
    startedAt: Date.now(),
  })
  const mime = path.extname(file).toLowerCase() === '.ogg' ? 'audio/ogg' :
    path.extname(file).toLowerCase() === '.m4a' ? 'audio/mp4' :
      path.extname(file).toLowerCase() === '.wav' ? 'audio/wav' : 'audio/mpeg'
  await m.reply('🎧 *Tebak judul lagu ini!*\nKirim judulnya atau pakai *.jawab <judul>*.')
  return conn.sendMessage(m.chat, {
    audio: await fs.readFile(path.join(SONG_DIR, file)),
    mimetype: mime,
    ptt: false,
  }, { quoted: m })
}

async function startImage(m, prefix, conn) {
  let files = []
  try {
    files = (await fs.readdir(IMAGE_DIR)).filter(file => /\.(jpe?g|png|webp)$/i.test(file) && path.parse(file).name.includes('__'))
  } catch {
    // The local image deck is optional.
  }
  if (!files.length) {
    return m.reply(`Katalog gambar masih kosong. Taruh gambar berlisensi milikmu di *assets/image/tebakgambar/* dengan nama *jawaban__petunjuk.jpg*, lalu coba *${prefix}tebakgambar* lagi.`)
  }

  const file = acak(files)
  const [answer, ...hint] = path.parse(file).name.split('__')
  sessions.set(m.chat, {
    type: 'tebakgambar', answer: bersihkan(answer), displayAnswer: answer.replace(/[_-]+/g, ' '),
    hint: hint.join(' ').replace(/[_-]+/g, ' '), attempts: 0, startedAt: Date.now(),
  })
  await conn.sendMessage(m.chat, {
    image: await fs.readFile(path.join(IMAGE_DIR, file)),
    caption: `🖼️ *Tebak gambar!*${hint.length ? `\nPetunjuk: ${hint.join(' ').replace(/[_-]+/g, ' ')}` : ''}\nJawab dengan *.jawab <jawaban>*.`,
  }, { quoted: m })
}

async function mulai(m, type, prefix, conn) {
  if (type === 'tebaklagu') return startSong(m, prefix, conn)
  if (type === 'tebakgambar') return startImage(m, prefix, conn)

  let answer
  let question
  let displayAnswer
  if (type === 'tebakangka') {
    answer = String(Math.floor(Math.random() * 100) + 1)
    displayAnswer = answer
    question = 'Aku memilih angka dari 1 sampai 100. Tebak angkanya!'
  } else if (type === 'susunkata') {
    const [word, clue] = acak(WORDS)
    answer = word
    displayAnswer = word
    question = `Susun huruf *${acakHuruf(word).toUpperCase()}* menjadi kata yang benar.\nPetunjuk: ${clue}`
  } else {
    const [riddle, word] = acak(RIDDLES)
    answer = word
    displayAnswer = word
    question = riddle
  }
  sessions.set(m.chat, { type, answer: bersihkan(answer), displayAnswer, attempts: 0, startedAt: Date.now() })
  return m.reply(`🎮 *${type === 'tebakangka' ? 'Tebak angka' : type === 'susunkata' ? 'Susun kata' : 'Teka-teki'}*\n${question}\n\nJawab dengan *.jawab <jawaban>* atau kirim argumen pada command game.`)
}

async function jawab(m, input, prefix) {
  const session = sessionAktif(m.chat)
  if (!session) return m.reply(`Tidak ada permainan aktif. Mulai dengan *${prefix}tebaklagu*, *${prefix}tebakgambar*, *${prefix}tebakangka*, *${prefix}susunkata*, atau *${prefix}tekateki*.`)

  const guess = bersihkan(input)
  if (!guess) return m.reply(`Ketik jawabanmu: *${prefix}jawab <jawaban>*`)
  session.attempts += 1
  if (guess === session.answer) {
    sessions.delete(m.chat)
    return m.reply(`✅ Betul! Jawabannya *${session.displayAnswer}*.\nMain lagi: *${prefix}${session.type}*`)
  }
  if (session.type === 'tebakangka') {
    const direction = Number(guess) < Number(session.answer) ? 'Lebih besar' : 'Lebih kecil'
    return m.reply(session.attempts >= MAX_ATTEMPTS
      ? `❌ Kesempatan habis. Angkanya *${session.answer}*. Mulai lagi dengan *${prefix}tebakangka*.`
      : `Belum tepat. Petunjuk: *${direction}*. Sisa ${MAX_ATTEMPTS - session.attempts} kesempatan.`)
  }
  if (session.attempts >= MAX_ATTEMPTS) {
    sessions.delete(m.chat)
    return m.reply(`❌ Kesempatan habis. Jawabannya *${session.displayAnswer}*. Mulai lagi dengan *${prefix}${session.type}*.`)
  }
  return m.reply(`Belum tepat. Coba lagi, sisa ${MAX_ATTEMPTS - session.attempts} kesempatan.`)
}

const handler = async (m, { text, command, usedPrefix, conn }) => {
  const cmd = String(command || '').toLowerCase()
  const aliases = {
    tebaklagu: 'tebaklagu', tebakgambar: 'tebakgambar', tebakangka: 'tebakangka',
    susunkata: 'susunkata', tebakkata: 'susunkata', tekateki: 'tekateki',
    teka: 'tekateki', jawab: 'jawab',
  }
  const type = aliases[cmd]
  const session = sessionAktif(m.chat)
  const input = String(text || '').trim()

  if (type === 'jawab') return jawab(m, input, usedPrefix)
  if (input && session?.type === type) return jawab(m, input, usedPrefix)
  return mulai(m, type, usedPrefix, conn)
}

handler.help = ['tebaklagu', 'tebakgambar', 'tebakangka', 'susunkata', 'tekateki', 'jawab <jawaban>']
handler.tags = ['game']
handler.command = /^(tebaklagu|tebakgambar|tebakangka|susunkata|tebakkata|tekateki|teka|jawab)$/i
handler.category = 'game'
handler.description = 'Kuis lagu/gambar lokal, tebak angka, susun kata, dan teka-teki'

export default handler