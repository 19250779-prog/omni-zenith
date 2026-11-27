/* lib/ai-multi.js */
/**
 * AI multi-provider (Gemini / OpenRouter / OpenAI / Pollinations)
 * Urutan default: gemini -> openrouter -> openai -> pollinations.
 * Provider yang key-nya kosong, kena limit, atau kreditnya abis otomatis
 * dilewati. Ubah urutan lewat .env: AI_PROVIDER_ORDER=gemini,openrouter
 * Pollinations gak butuh key — dia tembok terakhir biar bot nggak diem total.
 */

const TIMEOUT_MS = 60000
const DEFAULT_MAX_TOKENS = 3000

const clean = (v) => (typeof v === 'string' ? v.trim() : '')

// Seri 2.5 udah retired/quota-ketat buat key gratis baru, jadi default-nya seri 3.x.
// Model dari .env cuma ditaruh di depan: kalau mati, daftar di bawahnya tetep dicoba.
const GEMINI_TEKS = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-2.5-flash']
const GEMINI_VISION = ['gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-2.5-flash']
const GEMINI_AUDIO = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash']

function daftarModelGemini(utama, cadangan, bawaan) {
  return [clean(utama), clean(cadangan), ...bawaan].filter((m, i, a) => m && a.indexOf(m) === i)
}

/** Daftar model Gemini yang dicoba, utk teks | vision | stt. */
export function modelGemini(jenis = 'teks') {
  const utama =
    jenis === 'vision'
      ? clean(process.env.GEMINI_VISION_MODEL)
      : jenis === 'stt'
        ? clean(process.env.GEMINI_STT_MODEL)
        : clean(process.env.GEMINI_MODEL)
  const bawaan = jenis === 'vision' ? GEMINI_VISION : jenis === 'stt' ? GEMINI_AUDIO : GEMINI_TEKS
  return daftarModelGemini(utama, process.env.GEMINI_FALLBACK_MODEL, bawaan)
}

// Satu env boleh diisi beberapa key dipisah koma: GEMINI_API_KEY=key1,key2,key3
// Kalau salah satu kena limit/kuota habis, otomatis pindah ke key berikutnya.
function kunci(namaEnv) {
  const daftar = clean(process.env[namaEnv])
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return daftar.length ? daftar : [clean(process.env[namaEnv])]
}

// Key yang jelas-jelas gak bisa dipakai (salah / habis kredit) gak perlu dicoba
// buat model lain — langsung ganti ke key berikutnya.
function isKeyMati(err) {
  return /credit|invalid api key|incorrect api key|key not valid|permission|unauthorized/i.test(err?.message || '')
    || err?.status === 401
    || err?.status === 403
}

async function fetchJson(url, options, timeout = TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)

  try {
    const res = await fetch(url, { ...options, signal: controller.signal })
    const text = await res.text()

    let data = {}
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      data = { raw: text }
    }

    if (!res.ok) {
      const err = new Error(
        data?.error?.message || data?.message || data?.raw || `HTTP ${res.status}`
      )
      err.status = res.status
      throw err
    }

    return data
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error('request timeout')
    throw err
  } finally {
    clearTimeout(timer)
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Error yang jelas gak ada gunanya diretry: kuota harian abis, kredit nol,
// atau model yang udah dihapus. Mending langsung geser ke model/key berikutnya.
function sudahTamat(err) {
  return (
    /current quota|per-day|daily limit|no credits remaining|add credits|billing|no longer available|is not found for api version|deprecat/i.test(
      err?.message || ''
    ) || err?.status === 404
  )
}

function isTransient(err) {
  if (sudahTamat(err)) return false
  return (
    [408, 429, 500, 502, 503, 504].includes(err?.status) ||
    /high demand|overloaded|unavailable|timeout|rate limit/i.test(err?.message || '')
  )
}

async function withRetry(fn, retries = 2) {
  for (let i = 0; ; i++) {
    try {
      return await fn()
    } catch (err) {
      if (i >= retries || !isTransient(err)) throw err
      await sleep(1500 * (i + 1))
    }
  }
}

function chatText(data) {
  const content = data?.choices?.[0]?.message?.content
  if (typeof content === 'string') return clean(content)
  if (Array.isArray(content)) {
    return clean(content.map((c) => (typeof c === 'string' ? c : c?.text || '')).join(''))
  }
  return ''
}

function responsesText(data) {
  if (clean(data?.output_text)) return clean(data.output_text)

  const parts = []
  for (const item of data?.output || []) {
    for (const c of item?.content || []) {
      if (c?.type === 'output_text' && clean(c?.text)) parts.push(c.text.trim())
    }
  }
  return clean(parts.join('\n'))
}

async function askGemini({ system, prompt, json, maxTokens }) {
  const keys = kunci('GEMINI_API_KEY')
  const base = (clean(process.env.GEMINI_BASE_URL) || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '')
  const models = modelGemini('teks')

  const call = async (model, key) => {
    const data = await fetchJson(`${base}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: maxTokens + 4096,
          ...(json ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    })

    const text = clean((data?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || '').join(''))
    if (!text) throw new Error('Gemini tidak mengembalikan teks')
    return text
  }

  let lastErr
  for (const key of keys) {
    for (const model of models) {
      try {
        return await withRetry(() => call(model, key))
      } catch (err) {
        lastErr = err
        if (isKeyMati(err)) break // key-nya mati, gak usah coba model lain dgn key ini
      }
    }
  }
  throw lastErr
}

async function askOpenRouter({ system, prompt, maxTokens }) {
  const keys = kunci('OPENROUTER_API_KEY')
  const base = (clean(process.env.OPENROUTER_BASE_URL) || 'https://openrouter.ai/api/v1').replace(/\/+$/, '')

  // Model dicoba urut satu-satu (bukan cuma ngandelin routing OpenRouter),
  // karena banyak model free yang balasannya kosong / limit.
  const models = (
    clean(process.env.OPENROUTER_MODEL) ||
    'cohere/north-mini-code:free,nvidia/nemotron-3-ultra-550b-a55b:free,openrouter/free'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  const call = async (model, key) => {
    const data = await withRetry(() =>
      fetchJson(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
          'X-Title': 'Omni Zenith',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
          // model free banyak yang reasoning, token thinking ikut kehitung
          max_tokens: maxTokens + 2048,
        }),
      })
    )

    const text = chatText(data)
    if (!text) throw new Error('balasan kosong')
    return text
  }

  let lastErr
  for (const key of keys) {
    for (const model of models) {
      try {
        return await call(model, key)
      } catch (err) {
        lastErr = err
        if (isKeyMati(err)) break
      }
    }
  }
  throw new Error(`OpenRouter gagal di semua model/key (${lastErr?.message || lastErr})`)
}

async function askOpenAI({ system, prompt, maxTokens }) {
  const keys = kunci('OPENAI_API_KEY')
  const model = clean(process.env.OPENAI_MODEL) || 'gpt-5.6-luna'
  const base = (clean(process.env.OPENAI_BASE_URL) || 'https://api.openai.com/v1').replace(/\/+$/, '')
  const mode = (clean(process.env.OPENAI_API_MODE) || 'auto').toLowerCase()

  const jalur = async (key) => {
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }
    const errors = []

    if (mode !== 'chat') {
      try {
        const data = await fetchJson(`${base}/responses`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model,
            instructions: system,
            input: [{ role: 'user', content: prompt }],
            max_output_tokens: maxTokens,
            store: false,
          }),
        })
        const text = responsesText(data)
        if (text) return text
        throw new Error('Responses API tidak mengembalikan teks')
      } catch (err) {
        if (mode === 'responses') throw err
        errors.push(err.message)
      }
    }

    const data = await fetchJson(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        max_completion_tokens: maxTokens,
      }),
    })

    const text = chatText(data)
    if (!text) throw new Error([...errors, 'Chat Completions tidak mengembalikan teks'].join(' | '))
    return text
  }

  let lastErr
  for (const key of keys) {
    try {
      return await jalur(key)
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr
}

// Jurus terakhir: Pollinations bisa dipakai tanpa API key sama sekali.
// Mutunya di bawah yang berbayar, tapi lebih baik daripada bot diem total.
async function askPollinations({ system, prompt, maxTokens }) {
  const base = (clean(process.env.POLLINATIONS_BASE_URL) || 'https://text.pollinations.ai').replace(/\/+$/, '')
  const model = clean(process.env.POLLINATIONS_MODEL) || 'openai'

  const data = await fetchJson(
    `${base}/openai`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        max_tokens: Math.min(maxTokens, 4000),
        seed: Math.floor(Math.random() * 100000),
      }),
    },
    50000
  )

  const text = chatText(data)
  if (!text) throw new Error('Pollinations balasannya kosong')
  return clean(text)
}

const PROVIDERS = {
  gemini: { hasKey: () => Boolean(clean(process.env.GEMINI_API_KEY)), ask: askGemini },
  openrouter: { hasKey: () => Boolean(clean(process.env.OPENROUTER_API_KEY)), ask: askOpenRouter },
  openai: { hasKey: () => Boolean(clean(process.env.OPENAI_API_KEY)), ask: askOpenAI },
  pollinations: { hasKey: () => true, ask: askPollinations },
}

export function activeProviders() {
  const order = (clean(process.env.AI_PROVIDER_ORDER) || 'gemini,openrouter,openai,pollinations')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  return order.filter((name) => PROVIDERS[name]?.hasKey())
}

export function parseJson(text) {
  let raw = clean(text).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()

  try {
    return JSON.parse(raw)
  } catch {
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1))
      } catch {}
    }
  }

  throw new Error('Respons AI bukan JSON valid')
}

async function run({ system = '', prompt, json = false, maxTokens = DEFAULT_MAX_TOKENS }, transform) {
  const providers = activeProviders()

  if (!providers.length) {
    throw new Error('Belum ada API key. Isi minimal satu di .env: GEMINI_API_KEY / OPENROUTER_API_KEY / OPENAI_API_KEY')
  }

  const errors = []

  for (const name of providers) {
    const attempts = name === 'openrouter' ? 2 : 1
    let lastErr

    for (let i = 0; i < attempts; i++) {
      try {
        const text = await PROVIDERS[name].ask({ system, prompt, json, maxTokens })
        return { provider: name, result: transform(text) }
      } catch (err) {
        lastErr = err
      }
    }

    errors.push(`${name}: ${String(lastErr?.message || lastErr).slice(0, 90)}`)
  }

  throw new Error(errors.join(' | '))
}

export async function askAI(options) {
  const { provider, result } = await run(options, (t) => t)
  return { provider, text: result }
}

export async function askAIJson(options) {
  const { provider, result } = await run({ ...options, json: true }, parseJson)
  return { provider, data: result }
}

/* ================= VISION (gambar) ================= */

function dataUri(image) {
  return `data:${image.mimeType || 'image/jpeg'};base64,${image.base64}`
}

async function seeGemini({ system, prompt, image, maxTokens }) {
  const keys = kunci('GEMINI_API_KEY')
  const base = (clean(process.env.GEMINI_BASE_URL) || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '')
  const models = modelGemini('vision')

  const call = async (model, key) => {
    const data = await fetchJson(`${base}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{
          role: 'user',
          parts: [
            { text: prompt },
            { inlineData: { mimeType: image.mimeType || 'image/jpeg', data: image.base64 } },
          ],
        }],
        generationConfig: { maxOutputTokens: maxTokens },
      }),
    })
    const text = clean((data?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || '').join(''))
    if (!text) throw new Error('Gemini tidak melihat apa-apa di gambar ini')
    return text
  }

  let lastErr
  for (const key of keys) {
    for (const model of models) {
      try {
        return await withRetry(() => call(model, key))
      } catch (err) {
        lastErr = err
        if (isKeyMati(err)) break // key-nya mati, gak usah coba model lain dgn key ini
      }
    }
  }
  throw lastErr
}

async function seeChatCompletions({ name, system, prompt, image, maxTokens }) {
  const isOpenai = name === 'openai'
  const keys = kunci(isOpenai ? 'OPENAI_API_KEY' : 'OPENROUTER_API_KEY')
  const base = (
    clean(isOpenai ? process.env.OPENAI_BASE_URL : process.env.OPENROUTER_BASE_URL) ||
    (isOpenai ? 'https://api.openai.com/v1' : 'https://openrouter.ai/api/v1')
  ).replace(/\/+$/, '')
  const model = clean(
    isOpenai
      ? process.env.OPENAI_VISION_MODEL || process.env.OPENAI_MODEL
      : process.env.OPENROUTER_VISION_MODEL
  ) || (isOpenai ? 'gpt-4o-mini' : 'google/gemini-2.5-flash')

  const call = async (key) => {
    const data = await withRetry(() =>
      fetchJson(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
          ...(isOpenai ? {} : { 'X-Title': 'Omni Zenith' }),
        },
        body: JSON.stringify({
          model,
          max_completion_tokens: maxTokens,
          messages: [
            { role: 'system', content: system },
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: dataUri(image) } },
              ],
            },
          ],
        }),
      })
    )
    const text = chatText(data)
    if (!text) throw new Error(`${name} tidak mengembalikan jawaban`)
    return text
  }

  let lastErr
  for (const key of keys) {
    try {
      return await call(key)
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr
}

const VISION = {
  gemini: (o) => seeGemini(o),
  openrouter: (o) => seeChatCompletions({ ...o, name: 'openrouter' }),
  openai: (o) => seeChatCompletions({ ...o, name: 'openai' }),
}

export async function askVision({ system = 'Jawab dalam bahasa Indonesia santai.', prompt, image, maxTokens = 1024 }) {
  const providers = activeProviders().filter((n) => VISION[n])
  if (!providers.length) {
    throw new Error('Belum ada API key AI. Isi GEMINI_API_KEY / OPENROUTER_API_KEY / OPENAI_API_KEY di .env')
  }

  const errors = []
  for (const name of providers) {
    try {
      const text = await VISION[name]({ system, prompt, image, maxTokens })
      return { provider: name, text: clean(text) }
    } catch (err) {
      errors.push(`${name}: ${String(err?.message || err).slice(0, 90)}`)
    }
  }
  throw new Error(errors.join(' | '))
}

/* ================= SPEECH-TO-TEXT (audio) ================= */

async function dengarOpenAI({ buffer, mimeType }) {
  const keys = kunci('OPENAI_API_KEY')
  const base = (clean(process.env.OPENAI_BASE_URL) || 'https://api.openai.com/v1').replace(/\/+$/, '')

  const call = async (key) => {
    const form = new FormData()
    form.append('file', new Blob([buffer], { type: mimeType || 'audio/ogg' }), 'suara.ogg')
    form.append('model', clean(process.env.OPENAI_STT_MODEL) || 'whisper-1')
    form.append('language', clean(process.env.STT_LANGUAGE) || 'id')

    const data = await fetchJson(`${base}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
    })

    const text = clean(data?.text)
    if (!text) throw new Error('Whisper tidak menangkap ucapan')
    return text
  }

  let lastErr
  for (const key of keys) {
    try {
      return await call(key)
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr
}

async function dengarGemini({ buffer, mimeType }) {
  const keys = kunci('GEMINI_API_KEY')
  const base = (clean(process.env.GEMINI_BASE_URL) || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '')
  const models = modelGemini('stt')

  const call = async (model, key) => {
    const data = await fetchJson(`${base}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            {
              text:
                'Transkrip persis apa yang diucapkan di audio ini (bahasa aslinya, jangan diterjemahkan, jangan ditambah komentar). ' +
                'Kalau benar-benar tidak ada suara, balas tepat: TIDAK_ADA_SUARA',
            },
            { inlineData: { mimeType: mimeType || 'audio/ogg', data: buffer.toString('base64') } },
          ],
        }],
        generationConfig: { maxOutputTokens: 2048 },
      }),
    })
    const text = clean((data?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || '').join(''))
    if (!text || /^TIDAK_ADA_SUARA/i.test(text)) throw new Error('Gemini tidak menangkap ucapan')
    return text
  }

  let lastErr
  for (const key of keys) {
    for (const model of models) {
      try {
        return await withRetry(() => call(model, key))
      } catch (err) {
        lastErr = err
        if (isKeyMati(err)) break // key-nya mati, gak usah coba model lain dgn key ini
      }
    }
  }
  throw lastErr
}

const AUDIO = {
  gemini: (o) => dengarGemini(o),
  openai: (o) => dengarOpenAI(o),
}

export async function askAudio({ buffer, mimeType = 'audio/ogg' }) {
  const urutan = (clean(process.env.STT_PROVIDER_ORDER) || 'gemini,openai')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter((n) => AUDIO[n] && PROVIDERS[n]?.hasKey())

  if (!urutan.length) {
    throw new Error('Belum ada API key untuk STT. Isi GEMINI_API_KEY / OPENAI_API_KEY di .env')
  }

  const errors = []
  for (const name of urutan) {
    try {
      const text = await AUDIO[name]({ buffer, mimeType })
      return { provider: name, text: clean(text) }
    } catch (err) {
      errors.push(`${name}: ${String(err?.message || err).slice(0, 90)}`)
    }
  }
  throw new Error(errors.join(' | '))
}

export default { askAI, askAIJson, askVision, askAudio, activeProviders, parseJson, modelGemini }