/**
 * Omni Zenith - Fitur Pelajaran
 * Command: .pelajaran / .belajar
 *
 * Alur: Kategori (Umum/Teknologi) -> Mapel -> Jenjang/Level -> Topik
 *       -> Materi (AI) -> Latihan soal pilihan ganda (AI)
 *
 * Semua tombol berisi command (stateless untuk navigasi),
 * hanya materi + soal yang disimpan di sesi memori per user.
 */

import fs from 'node:fs'
import path from 'node:path'
import { sendInteractive } from '../../lib/tombol.js'
import { askAIJson } from '../../lib/ai-multi.js'
import { KATEGORI, JENJANG, LEVEL } from '../../lib/pelajaran-data.js'

const TOTAL_SOAL = 5
const TOTAL_TOPIK = 8
const PER_PAGE = 7
const SESSION_TTL = 24 * 60 * 60 * 1000
const CACHE_LIMIT = 200

/**
 * State disimpan di globalThis + file JSON, supaya nggak hilang pas
 * plugin di-hot-reload (edit file) atau bot restart.
 */
const DATA_FILE = path.join(process.cwd(), 'data', 'pelajaran-sessions.json')

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
    return {
      sessions: new Map(Array.isArray(raw?.sessions) ? raw.sessions : []),
      topics: new Map(Array.isArray(raw?.topics) ? raw.topics : []),
    }
  } catch {
    return { sessions: new Map(), topics: new Map() }
  }
}

if (!globalThis.__pelajaranState) globalThis.__pelajaranState = loadState()

const sessions = globalThis.__pelajaranState.sessions
const topicCache = globalThis.__pelajaranState.topics
const busy = new Set()

let saveTimer = null

function saveSoon() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true })
      fs.writeFileSync(
        DATA_FILE,
        JSON.stringify({ sessions: [...sessions], topics: [...topicCache] })
      )
    } catch (err) {
      console.error('[PELAJARAN] gagal simpan sesi:', err.message)
    }
  }, 800)
}

const GURU = `Kamu adalah guru privat yang jago dan sabar untuk pelajar Indonesia.
- Jelaskan dengan bahasa Indonesia yang santai tapi tetap akurat dan mudah dipahami.
- Jangan mengarang fakta. Kalau materi butuh angka/rumus, pastikan benar.
- Sesuaikan kedalaman dengan jenjang/level yang diminta.
- Balas HANYA dengan JSON valid sesuai format yang diminta, tanpa teks lain, tanpa markdown code block.`

/* ───────────── helpers ───────────── */

const clean = (v) => (typeof v === 'string' ? v.trim() : '')

function cut(text, max) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim()
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

function bar(done, total) {
  return '▰'.repeat(done) + '▱'.repeat(Math.max(0, total - done))
}

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function sessionKey(m) {
  return `${m.chat}|${m.sender}`
}

function getSession(m) {
  const key = sessionKey(m)
  const s = sessions.get(key)
  if (!s) return null
  if (Date.now() - s.ts > SESSION_TTL) {
    sessions.delete(key)
    return null
  }
  s.ts = Date.now()
  return s
}

function sweepSessions() {
  const now = Date.now()
  for (const [key, s] of sessions) {
    if (now - s.ts > SESSION_TTL) sessions.delete(key)
  }
}

function setCache(key, value) {
  if (topicCache.size >= CACHE_LIMIT) topicCache.delete(topicCache.keys().next().value)
  topicCache.set(key, value)
}

/* ───────────── path resolver ───────────── */

function resolvePath(tokens) {
  const katKey = tokens[0]
  const kat = KATEGORI[katKey]
  if (!kat) return { stage: 'home' }

  const mapelKey = tokens[1]
  const mapel = kat.mapel[mapelKey]
  if (!mapel) return { stage: 'mapel', katKey, kat }

  if (katKey === 'umum') {
    const jenKey = tokens[2]
    const jen = JENJANG[jenKey]
    if (!jen || !mapel.jenjang.includes(jenKey)) {
      return { stage: 'jenjang', katKey, kat, mapelKey, mapel }
    }

    const kelas = Number(tokens[3])
    if (!jen.kelas.includes(kelas)) {
      return { stage: 'kelas', katKey, kat, mapelKey, mapel, jenKey, jen }
    }

    return {
      stage: 'topik',
      katKey,
      kat,
      path: tokens.slice(0, 4),
      label: `${kat.emoji} ${kat.label} › ${mapel.emoji} ${mapel.label} › ${jen.label} › Kelas ${kelas}`,
      short: `${mapel.label} ${jen.label} Kelas ${kelas}`,
      subject: `${mapel.label} untuk ${jen.label} Kelas ${kelas} (Kurikulum Merdeka Indonesia)`,
    }
  }

  const lvl = LEVEL[tokens[2]]
  if (!lvl) return { stage: 'level', katKey, kat, mapelKey, mapel }

  return {
    stage: 'topik',
    katKey,
    kat,
    path: tokens.slice(0, 3),
    label: `${kat.emoji} ${kat.label} › ${mapel.emoji} ${mapel.label} › ${lvl.label}`,
    short: `${mapel.label} ${lvl.label}`,
    subject: `${mapel.label} level ${lvl.label} (${lvl.desc})`,
  }
}

/* ───────────── AI generators ───────────── */

async function generateTopics(ctx) {
  const { data } = await askAIJson({
    system: GURU,
    prompt:
      `Buat daftar ${TOTAL_TOPIK} topik/bab pelajaran yang paling penting dan berurutan dari dasar untuk: ${ctx.subject}.\n` +
      `Tiap topik singkat (maks 60 karakter), spesifik, dan tidak saling tumpang tindih.\n` +
      `Format JSON: {"topik":["...","..."]}`,
    maxTokens: 800,
  })

  const topics = (Array.isArray(data?.topik) ? data.topik : [])
    .map((t) => cut(t, 70))
    .filter(Boolean)
    .slice(0, TOTAL_TOPIK)

  if (topics.length < 3) throw new Error('Daftar topik dari AI kurang valid, coba lagi')
  return topics
}

async function generateMateri(ctx, topic) {
  const { data, provider } = await askAIJson({
    system: GURU,
    prompt:
      `Buat materi pelajaran singkat untuk: ${ctx.subject}\nTopik: ${topic}\n\n` +
      `Aturan:\n` +
      `- Cocok dibaca di WhatsApp: ringkas, jelas, total maksimal sekitar 1200 karakter.\n` +
      `- 3 sampai 5 poin penting, tiap poin pendek.\n` +
      `- Sertakan 1 contoh konkret (kalau ada hitungan/kode, tulis langkahnya).\n\n` +
      `Format JSON:\n` +
      `{"judul":"...","intro":"1-2 kalimat pengantar","poin":[{"h":"judul poin","d":"penjelasan singkat"}],"contoh":"...","rangkuman":"1 kalimat inti"}`,
    maxTokens: 2500,
  })

  const poin = (Array.isArray(data?.poin) ? data.poin : [])
    .map((p) => ({ h: clean(p?.h), d: clean(p?.d) }))
    .filter((p) => p.h || p.d)

  if (!clean(data?.judul) || !poin.length) throw new Error('Materi dari AI kurang valid, coba lagi')

  return {
    provider,
    judul: clean(data.judul),
    intro: clean(data.intro),
    poin,
    contoh: clean(data.contoh),
    rangkuman: clean(data.rangkuman),
  }
}

function materiToText(ctx, mat) {
  const lines = [
    '📖 *PELAJARAN*',
    ctx.label,
    '━━━━━━━━━━━━━━━',
    `*${mat.judul}*`,
  ]

  if (mat.intro) lines.push('', mat.intro)

  lines.push('', '💡 *Poin Penting*')
  mat.poin.forEach((p, i) => {
    lines.push(`${i + 1}. *${p.h}*${p.h && p.d ? ' — ' : ''}${p.d}`)
  })

  if (mat.contoh) lines.push('', '🧾 *Contoh*', mat.contoh)
  if (mat.rangkuman) lines.push('', `✨ *Intinya:* ${mat.rangkuman}`)

  return lines.join('\n')
}

function stripLabel(text) {
  return clean(text).replace(/^[A-Da-d][\).:\-]\s+/, '')
}

function normalizeQuestions(data) {
  const raw = Array.isArray(data?.soal) ? data.soal : []
  const out = []

  for (const item of raw) {
    const q = clean(item?.q)
    const opsi = Array.isArray(item?.opsi) ? item.opsi.map(stripLabel) : []

    let ans = item?.jawab
    if (typeof ans === 'string' && /^[A-Da-d]$/.test(ans.trim())) {
      ans = ans.trim().toUpperCase().charCodeAt(0) - 65
    }
    ans = Number(ans)

    if (!q || opsi.length !== 4 || opsi.some((o) => !o)) continue
    if (!Number.isInteger(ans) || ans < 0 || ans > 3) continue

    const order = shuffle([0, 1, 2, 3])
    out.push({
      q,
      opsi: order.map((i) => opsi[i]),
      jawab: order.indexOf(ans),
      bahas: clean(item?.bahas),
    })
  }

  if (out.length < 3) throw new Error('Soal dari AI kurang valid, coba lagi')
  return out.slice(0, TOTAL_SOAL)
}

async function generateQuestions(session) {
  const previous = session.prevQ.length
    ? `\nJangan ulangi soal-soal ini:\n${session.prevQ.map((q) => `- ${q}`).join('\n')}\n`
    : ''

  const { data } = await askAIJson({
    system: GURU,
    prompt:
      `Buat ${TOTAL_SOAL} soal pilihan ganda untuk: ${session.subject}\nTopik: ${session.topic}\n\n` +
      `Dasarkan soal pada materi ini:\n${session.materiText}\n${previous}\n` +
      `Aturan:\n` +
      `- Tingkat kesulitan bertahap (mudah ke sedang).\n` +
      `- Tepat 4 opsi per soal, hanya 1 jawaban benar, pengecoh masuk akal.\n` +
      `- Jangan pakai opsi "semua benar", "A dan B benar", atau "tidak ada yang benar".\n` +
      `- Opsi ditulis tanpa awalan A/B/C/D.\n` +
      `- "jawab" adalah index opsi benar (0-3). "bahas" maksimal 2 kalimat.\n\n` +
      `Format JSON:\n` +
      `{"soal":[{"q":"pertanyaan","opsi":["...","...","...","..."],"jawab":0,"bahas":"..."}]}`,
    maxTokens: 3500,
  })

  return normalizeQuestions(data)
}

/* ───────────── UI senders ───────────── */

function makeUI(conn, m, prefix) {
  const cmd = (...parts) => `${prefix}pelajaran${parts.length ? ` ${parts.join(' ')}` : ''}`

  const card = (opts) =>
    sendInteractive(
      conn,
      m.chat,
      { ...opts, footer: cut(opts.footer || 'Pelajaran • Omni Zenith', 60) },
      { quoted: m.raw }
    )

  const text = (t) => conn.sendMessage(m.chat, { text: t }, { quoted: m.raw })

  const row = (title, description, command) => ({
    title: cut(title, 24),
    description: cut(description, 72),
    command,
  })

  return { cmd, card, text, row }
}

async function sendHome(ui) {
  await ui.card({
    title: '📚 PELAJARAN',
    body:
      'Belajar bareng AI 🤓\n\n' +
      '1️⃣ Pilih kategori & topik\n' +
      '2️⃣ Baca materinya dulu\n' +
      `3️⃣ Latihan ${TOTAL_SOAL} soal pilihan ganda\n\n` +
      'Mau belajar apa?',
    buttons: [
      { label: `${KATEGORI.umum.emoji} UMUM`, command: ui.cmd('umum') },
      { label: `${KATEGORI.tek.emoji} TEKNOLOGI`, command: ui.cmd('tek') },
    ],
  })
}

async function sendMapel(ui, ctx, page) {
  const { katKey, kat } = ctx
  const entries = Object.entries(kat.mapel)
  const pages = Math.ceil(entries.length / PER_PAGE)
  const cur = Math.min(Math.max(page, 0), pages - 1)
  const slice = entries.slice(cur * PER_PAGE, (cur + 1) * PER_PAGE)

  const rows = slice.map(([key, mp]) => {
    const single = katKey === 'umum' && mp.jenjang.length === 1
    const desc =
      katKey === 'umum'
        ? mp.jenjang.map((j) => JENJANG[j].label).join(' • ')
        : 'Beginner → Advanced'
    return ui.row(
      `${mp.emoji} ${mp.label}`,
      desc,
      single ? ui.cmd(katKey, key, mp.jenjang[0]) : ui.cmd(katKey, key)
    )
  })

  if (cur < pages - 1) rows.push(ui.row('➡️ Berikutnya', `Halaman ${cur + 2}/${pages}`, ui.cmd(katKey, `p${cur + 2}`)))
  if (cur > 0) rows.push(ui.row('⬅️ Sebelumnya', `Halaman ${cur}/${pages}`, ui.cmd(katKey, `p${cur}`)))
  rows.push(ui.row('🏠 Menu Utama', 'Balik ke awal', ui.cmd()))

  await ui.card({
    title: `${kat.emoji} ${kat.label}`,
    body: `${kat.desc}\n\nPilih pelajaran${pages > 1 ? ` (hal ${cur + 1}/${pages})` : ''}:`,
    list: { listTitle: 'Pilih Pelajaran', sections: [{ title: kat.label, rows }] },
  })
}

async function sendJenjang(ui, ctx) {
  const { katKey, mapelKey, mapel } = ctx
  const rows = mapel.jenjang.map((j) =>
    ui.row(
      JENJANG[j].label,
      `Kelas ${JENJANG[j].kelas[0]} – ${JENJANG[j].kelas.at(-1)}`,
      ui.cmd(katKey, mapelKey, j)
    )
  )
  rows.push(ui.row('⬅️ Kembali', 'Pilih pelajaran lain', ui.cmd(katKey)))

  await ui.card({
    title: `${mapel.emoji} ${mapel.label}`,
    body: `${ctx.kat.emoji} ${ctx.kat.label} › ${mapel.label}\n\nPilih jenjang:`,
    list: { listTitle: 'Pilih Jenjang', sections: [{ title: 'Jenjang', rows }] },
  })
}

async function sendKelas(ui, ctx) {
  const { katKey, mapelKey, mapel, jenKey, jen } = ctx
  const rows = jen.kelas.map((k) => ui.row(`Kelas ${k}`, `${mapel.label} ${jen.label}`, ui.cmd(katKey, mapelKey, jenKey, k)))
  rows.push(ui.row('⬅️ Kembali', 'Pilih jenjang lain', mapel.jenjang.length > 1 ? ui.cmd(katKey, mapelKey) : ui.cmd(katKey)))

  await ui.card({
    title: `${mapel.emoji} ${mapel.label} ${jen.label}`,
    body: `${ctx.kat.emoji} ${ctx.kat.label} › ${mapel.label} › ${jen.label}\n\nPilih kelas:`,
    list: { listTitle: 'Pilih Kelas', sections: [{ title: jen.label, rows }] },
  })
}

async function sendLevel(ui, ctx) {
  const { katKey, mapelKey, mapel } = ctx
  const rows = Object.entries(LEVEL).map(([key, lv]) => ui.row(lv.label, lv.desc, ui.cmd(katKey, mapelKey, key)))
  rows.push(ui.row('⬅️ Kembali', 'Pilih bidang lain', ui.cmd(katKey)))

  await ui.card({
    title: `${mapel.emoji} ${mapel.label}`,
    body: `${ctx.kat.emoji} ${ctx.kat.label} › ${mapel.label}\n\nPilih level lo:`,
    list: { listTitle: 'Pilih Level', sections: [{ title: 'Level', rows }] },
  })
}

async function sendTopik(ui, ctx, { refresh = false } = {}) {
  const key = ctx.path.join(' ')

  if (refresh) topicCache.delete(key)

  let topics = topicCache.get(key)
  if (!topics) {
    await ui.text('⏳ Lagi nyiapin daftar topik...')
    topics = await generateTopics(ctx)
    setCache(key, topics)
  }

  const rows = topics.map((t, i) => ui.row(`${i + 1}. ${t}`, t, ui.cmd(key, `t${i}`)))
  rows.push(ui.row('🔄 Topik Baru', 'Acak daftar topik lain', ui.cmd(key, 'new')))
  rows.push(ui.row('⬅️ Kembali', 'Ganti pilihan', ui.cmd(...ctx.path.slice(0, -1))))

  await ui.card({
    title: '📚 PILIH TOPIK',
    body: `${ctx.label}\n\nMau belajar bab yang mana?`,
    list: { listTitle: 'Daftar Topik', sections: [{ title: cut(ctx.short, 24), rows }] },
  })
}

async function sendMateri(ui, m, ctx, topicIndex) {
  const key = ctx.path.join(' ')
  const topics = topicCache.get(key)
  const topic = topics?.[topicIndex]

  if (!topic) return sendTopik(ui, ctx)

  await ui.text(`⏳ Lagi nyiapin materi *${cut(topic, 50)}*...`)

  const mat = await generateMateri(ctx, topic)
  const text = materiToText(ctx, mat)

  sessions.set(sessionKey(m), {
    ts: Date.now(),
    key,
    label: ctx.label,
    short: ctx.short,
    subject: ctx.subject,
    topic,
    materiText: text.slice(0, 3000),
    prevQ: [],
    questions: null,
    idx: 0,
    score: 0,
    answered: true,
  })

  await ui.text(text)

  await ui.card({
    title: '✅ MATERI SELESAI',
    body: `Udah paham? Yuk uji pemahaman lo lewat ${TOTAL_SOAL} soal pilihan ganda.`,
    footer: cut(topic, 60),
    buttons: [
      { label: '📝 Mulai Soal', command: ui.cmd('soal') },
      { label: '📚 Topik Lain', command: ui.cmd(key) },
      { label: '🏠 Menu Utama', command: ui.cmd() },
    ],
  })
}

async function sendQuestion(ui, session) {
  const total = session.questions.length
  const q = session.questions[session.idx]
  const letters = ['A', 'B', 'C', 'D']

  const body =
    `${bar(session.idx + 1, total)}  ${session.idx + 1}/${total}\n\n` +
    `${q.q}\n\n` +
    q.opsi.map((o, i) => `*${letters[i]}.* ${o}`).join('\n')

  const rows = q.opsi.map((o, i) =>
    ui.row(`${letters[i]}. ${o}`, o, ui.cmd('jawab', session.idx + 1, letters[i]))
  )

  await ui.card({
    title: `📝 SOAL ${session.idx + 1}/${total}`,
    body,
    footer: cut(session.short, 60),
    list: { listTitle: 'Pilih Jawaban', sections: [{ title: 'Jawaban', rows }] },
    buttons: [{ label: '🛑 Berhenti', command: ui.cmd('stop') }],
  })
}

async function sendResult(ui, session) {
  const total = session.questions.length
  const percent = Math.round((session.score / total) * 100)
  const badge = percent === 100 ? '🏆 Sempurna!' : percent >= 80 ? '🔥 Keren banget!' : percent >= 60 ? '👍 Lumayan!' : '💪 Gas lagi, pasti bisa!'

  await ui.card({
    title: '🏁 HASIL LATIHAN',
    body:
      `${session.label}\n*${session.topic}*\n\n` +
      `${bar(session.score, total)}\n` +
      `Benar: *${session.score}/${total}* (${percent}%)\n\n${badge}`,
    footer: 'Mau lanjut?',
    buttons: [
      { label: '🔁 Soal Baru', command: ui.cmd('soal') },
      { label: '📚 Topik Lain', command: ui.cmd(session.key) },
      { label: '🏠 Menu Utama', command: ui.cmd() },
    ],
  })
}

/* ───────────── quiz actions ───────────── */

async function startQuiz(ui, m) {
  const session = getSession(m)

  if (!session?.materiText) {
    await ui.card({
      title: '⚠️ BELUM ADA MATERI',
      body: 'Sesi belajar lo udah habis atau belum dimulai. Pilih topik dulu ya.',
      buttons: [{ label: '📚 Mulai Belajar', command: ui.cmd() }],
    })
    return
  }

  await ui.text('⏳ Lagi bikin soal latihan...')

  const questions = await generateQuestions(session)

  session.prevQ.push(...questions.map((q) => cut(q.q, 80)))
  session.prevQ = session.prevQ.slice(-15)
  session.questions = questions
  session.idx = 0
  session.score = 0
  session.answered = false

  await sendQuestion(ui, session)
}

async function answerQuestion(ui, m, args) {
  const session = getSession(m)

  if (!session?.questions) {
    await ui.card({
      title: '⚠️ SESI HABIS',
      body: 'Sesi soal udah nggak aktif. Mulai lagi dari awal ya.',
      buttons: [{ label: '📚 Mulai Belajar', command: ui.cmd() }],
    })
    return
  }

  const number = Number(args[1])
  const letter = clean(args[2]).toUpperCase()
  const pick = 'ABCD'.indexOf(letter)

  if (number !== session.idx + 1 || session.answered || pick === -1) {
    await ui.text('Soal itu udah dijawab / udah lewat. Pakai tombol dari soal terbaru ya 👍')
    return
  }

  session.answered = true

  const q = session.questions[session.idx]
  const correct = pick === q.jawab
  if (correct) session.score++

  const letters = ['A', 'B', 'C', 'D']
  const isLast = session.idx + 1 >= session.questions.length

  const body =
    (correct
      ? `Jawaban lo: *${letters[pick]}* ✅`
      : `Jawaban lo: *${letters[pick]}* ❌\nYang bener: *${letters[q.jawab]}. ${q.opsi[q.jawab]}*`) +
    (q.bahas ? `\n\n💬 ${q.bahas}` : '') +
    `\n\nSkor: ${session.score}/${session.questions.length}`

  await ui.card({
    title: correct ? '✅ BENAR!' : '❌ BELUM TEPAT',
    body,
    footer: `${bar(session.idx + 1, session.questions.length)}`,
    buttons: [
      isLast
        ? { label: '🏁 Lihat Hasil', command: ui.cmd('hasil') }
        : { label: '➡️ Soal Berikutnya', command: ui.cmd('lanjut') },
      { label: '🛑 Berhenti', command: ui.cmd('stop') },
    ],
  })
}

async function nextQuestion(ui, m, finish = false) {
  const session = getSession(m)

  if (!session?.questions) {
    await ui.text('Sesi soal udah nggak aktif. Ketik .pelajaran buat mulai lagi.')
    return
  }

  if (!session.answered) {
    await ui.text('Jawab dulu soal yang sekarang ya 😄')
    return
  }

  if (finish || session.idx + 1 >= session.questions.length) {
    await sendResult(ui, session)
    return
  }

  session.idx++
  session.answered = false
  await sendQuestion(ui, session)
}

/* ───────────── main handler ───────────── */

const handler = async (m, { conn, usedPrefix }) => {
  sweepSessions()

  const prefix = usedPrefix || '.'
  const ui = makeUI(conn, m, prefix)
  const args = m.args.map((a) => clean(a))
  const verb = (args[0] || '').toLowerCase()

  const lock = sessionKey(m)

  if (busy.has(lock)) {
    await ui.text('⏳ Masih diproses, tunggu sebentar ya...')
    return
  }

  try {
    if (verb === 'jawab') return await answerQuestion(ui, m, args)
    if (verb === 'lanjut') return await nextQuestion(ui, m)
    if (verb === 'hasil') return await nextQuestion(ui, m, true)

    if (verb === 'stop') {
      sessions.delete(lock)
      await ui.card({
        title: '👋 SESI DITUTUP',
        body: 'Oke, udahan dulu. Balik lagi kapan aja buat belajar!',
        buttons: [{ label: '📚 Belajar Lagi', command: ui.cmd() }],
      })
      return
    }

    busy.add(lock)

    if (verb === 'soal') return await startQuiz(ui, m)

    const pageToken = args.find((a) => /^p\d+$/i.test(a))
    const topicToken = args.find((a) => /^t\d+$/i.test(a))
    const wantsNew = args.some((a) => a.toLowerCase() === 'new')
    const tokens = args
      .filter((a) => !/^p\d+$/i.test(a) && !/^t\d+$/i.test(a) && a.toLowerCase() !== 'new')
      .map((a) => a.toLowerCase())

    const ctx = resolvePath(tokens)

    switch (ctx.stage) {
      case 'home':
        return await sendHome(ui)
      case 'mapel':
        return await sendMapel(ui, ctx, pageToken ? Number(pageToken.slice(1)) - 1 : 0)
      case 'jenjang':
        return await sendJenjang(ui, ctx)
      case 'kelas':
        return await sendKelas(ui, ctx)
      case 'level':
        return await sendLevel(ui, ctx)
      case 'topik':
        if (topicToken) return await sendMateri(ui, m, ctx, Number(topicToken.slice(1)))
        return await sendTopik(ui, ctx, { refresh: wantsNew })
    }
  } catch (err) {
    console.error('[PELAJARAN]', err)

    await ui.card({
      title: '❌ GAGAL',
      body: `Gagal nyiapin pelajaran.\n\n${cut(err.message, 300)}`,
      buttons: [
        { label: '🔁 Coba Lagi', command: ui.cmd(...args) },
        { label: '🏠 Menu Utama', command: ui.cmd() },
      ],
    })
  } finally {
    busy.delete(lock)
    saveSoon()
  }
}

handler.command = /^(pelajaran|belajar)$/i
handler.help = ['pelajaran', 'belajar']
handler.menuHelp = ['pelajaran']
handler.tags = ['pelajaran']
handler.category = 'pelajaran'
handler.description = 'Belajar materi + latihan soal dari AI (Umum & Teknologi)'

export default handler
