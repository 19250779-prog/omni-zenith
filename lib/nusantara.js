/**
 * Omni Zenith — Data layer Nusantara Explorer.
 *
 * Sumber data wilayah Indonesia (prioritas: dataset lokal, fallback: API).
 *
 * Dataset lokal (letakkan di folder data/nusantara/):
 *   provinces.json            — 38 provinsi
 *   regencies.json            — 514 kabupaten/kota
 *   districts.json            — 7.285 kecamatan
 *   villages.json             — 83.762 desa/kelurahan
 *   wilayah_kodepos.min.json  — mapping kode wilayah -> kode pos
 *
 * Sumber remote:
 *   WILAYAH_BASE  : dataset flat (repo izzulabadi/api-wilayah-indonesia-2026)
 *   POSTAL_BASE   : emsifa v2 (lookup kode pos & desa per kecamatan)
 *
 * Dipakai bersama oleh server/nusantara.js (website) dan
 * plugins/nusantara.js (bot WhatsApp).
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const DATA_DIR =
  process.env.NUSANTARA_DATA_DIR ||
  path.join(__dirname, '..', 'data', 'nusantara')

const WILAYAH_BASE =
  process.env.NUSANTARA_API_BASE ||
  'https://cdn.jsdelivr.net/gh/izzulabadi/api-wilayah-indonesia-2026@v1.0.4/api'

const POSTAL_BASE =
  process.env.NUSANTARA_POSTAL_BASE ||
  'https://www.emsifa.com/api-wilayah-indonesia/v2'

const FILE_KODEPOS = 'wilayah_kodepos.min.json'

const TIMEOUT_DATASET = 30000
const TIMEOUT_POSTAL = 12000

export const NUSANTARA_KATEGORI = {
  provinsi: { label: 'Provinsi' },
  kabupaten: { label: 'Kabupaten/Kota' },
  wilayah: { label: 'Kecamatan & Desa' },
  kodepos: { label: 'Kode Pos' },
}

/* ------------------------------------------------------------------ */
/*  Cache dataset (lazy load, disimpan di memori proses)               */
/* ------------------------------------------------------------------ */

const datasetCache = new Map()
let petaCache = null
let kodeposCache = null

function unwrap(data) {
  if (Array.isArray(data)) return data
  if (data && typeof data === 'object') {
    for (const key of ['data', 'results', 'result', 'items']) {
      if (Array.isArray(data[key])) return data[key]
    }
  }
  return []
}

function bacaJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function fileLokal(nama) {
  return path.join(DATA_DIR, `${nama}.json`)
}

function fileKodeposLokal() {
  return path.join(DATA_DIR, FILE_KODEPOS)
}

function punyaFileLokal(nama) {
  try {
    return fs.existsSync(fileLokal(nama))
  } catch {
    return false
  }
}

async function ambilJson(url, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Ambil dataset. Prioritas file lokal di DATA_DIR, fallback remote API.
 * Hasil selalu di-cache di memori.
 */
function dataset(nama) {
  if (datasetCache.has(nama)) return datasetCache.get(nama)

  const promise = (async () => {
    // 1) Coba file lokal dulu
    if (punyaFileLokal(nama)) {
      const data = unwrap(bacaJsonFile(fileLokal(nama)))
      console.log(`[Nusantara] Dataset lokal: ${nama}.json (${data.length} data)`)
      return data
    }

    // 2) Fallback remote
    console.log(`[Nusantara] Dataset remote: ${nama}.json`)
    const data = unwrap(await ambilJson(`${WILAYAH_BASE}/${nama}.json`, TIMEOUT_DATASET))
    return data
  })().catch(err => {
    datasetCache.delete(nama)
    throw err
  })

  datasetCache.set(nama, promise)
  return promise
}

/** Peta id -> nama untuk provinsi, kabupaten, kecamatan. */
async function peta() {
  if (petaCache) return petaCache

  const [provinsi, kabupaten, kecamatan] = await Promise.all([
    dataset('provinces'),
    dataset('regencies'),
    dataset('districts'),
  ])

  const provMap = new Map(provinsi.map(p => [String(p.id), p.name]))
  const kabMap = new Map(kabupaten.map(k => [String(k.id), k]))
  const kecMap = new Map(kecamatan.map(k => [String(k.id), k]))

  petaCache = { provMap, kabMap, kecMap, provinsi, kabupaten, kecamatan }
  return petaCache
}

function namaProvinsi(id, peta_) {
  return peta_.provMap.get(String(id)) || '-'
}

function namaKabupaten(id, peta_) {
  return peta_.kabMap.get(String(id))?.name || '-'
}

function namaKecamatan(id, peta_) {
  return peta_.kecMap.get(String(id))?.name || '-'
}

function cocok(teks, query) {
  return String(teks || '').toLowerCase().includes(query)
}

function batasi(daftar, maks = 60) {
  return daftar.slice(0, maks)
}

/* ------------------------------------------------------------------ */
/*  Kode pos                                                            */
/* ------------------------------------------------------------------ */

/** Ubah id wilayah dataset flat (317301) -> format emsifa (31.73.01). */
function keKodeEmsifa(id) {
  const s = String(id).replace(/\D/g, '')
  if (s.length === 2) return s
  if (s.length === 4) return `${s.slice(0, 2)}.${s.slice(2)}`
  if (s.length === 6) return `${s.slice(0, 2)}.${s.slice(2, 4)}.${s.slice(4)}`
  if (s.length === 10) {
    return `${s.slice(0, 2)}.${s.slice(2, 4)}.${s.slice(4, 6)}.${s.slice(6)}`
  }
  return s
}

/**
 * Peta kode pos lokal: { desaKeKodepos, kodeposKeDesa }
 * File: wilayah_kodepos.min.json — { "31.73.01.1001": "11730", ... }
 */
function petaKodepos() {
  if (kodeposCache) return kodeposCache

  if (!fs.existsSync(fileKodeposLokal())) {
    kodeposCache = null
    return null
  }

  try {
    const mentah = bacaJsonFile(fileKodeposLokal())
    const desaKeKodepos = new Map()
    const kodeposKeDesa = new Map()

    for (const [kodeDesa, kodepos] of Object.entries(mentah)) {
      desaKeKodepos.set(kodeDesa, String(kodepos))
      if (!kodeposKeDesa.has(kodepos)) kodeposKeDesa.set(kodepos, [])
      kodeposKeDesa.get(kodepos).push(kodeDesa)
    }

    kodeposCache = { desaKeKodepos, kodeposKeDesa }
    console.log(`[Nusantara] Dataset lokal: ${FILE_KODEPOS} (${desaKeKodepos.size} desa)`)
    return kodeposCache
  } catch (err) {
    console.error('[Nusantara] Gagal baca file kode pos lokal:', err?.message || err)
    kodeposCache = null
    return null
  }
}

/** Resolve desa (id flat) -> objek lengkap dengan kode pos. */
async function resolveDesa(kodeDesaDotted, peta_, desaMap) {
  const flatId = String(kodeDesaDotted).replace(/\D/g, '')
  const desa = desaMap.get(flatId)
  if (!desa) return null

  const kec = peta_.kecMap.get(String(desa.districtId))
  const kab = kec ? peta_.kabMap.get(String(kec.regencyId)) : null
  const prov = kab ? peta_.provMap.get(String(kab.provinceId)) : null

  return {
    kodepos: petaKodepos()?.desaKeKodepos.get(kodeDesaDotted) || '-',
    desa: desa.name || '-',
    kecamatan: kec?.name || '-',
    kabupaten: kab?.name || '-',
    provinsi: prov || '-',
  }
}

async function desaMap() {
  const desa = await dataset('villages').catch(() => [])
  return new Map(desa.map(v => [String(v.id), v]))
}

/** Kode pos angka: lokal dulu, fallback emsifa. */
async function kodeposAngka(query, peta_) {
  const lokal = petaKodepos()

  if (lokal?.kodeposKeDesa.has(query)) {
    const dMap = await desaMap()
    const hasil = []
    for (const kodeDesa of lokal.kodeposKeDesa.get(query)) {
      const item = await resolveDesa(kodeDesa, peta_, dMap)
      if (item) hasil.push(item)
      if (hasil.length >= 80) break
    }
    return hasil
  }

  // Fallback remote emsifa
  const data = unwrap(
    await ambilJson(
      `${POSTAL_BASE}/postal-codes/${encodeURIComponent(query)}.json`,
      TIMEOUT_POSTAL
    )
  )

  return data.map(item => ({
    kodepos: item.postal_code || query,
    desa: item.name || '-',
    kecamatan: item.district?.name || '-',
    kabupaten: item.regency?.name || '-',
    provinsi: item.province?.name || '-',
  }))
}

/** Kode pos teks (nama wilayah): cari desa -> kode pos. */
async function kodeposTeks(query, peta_) {
  const lokal = petaKodepos()

  if (lokal) {
    // Cari desa yang namanya cocok, resolve kode pos dari map lokal
    const desa = await dataset('villages').catch(() => [])
    const dMap = new Map(desa.map(v => [String(v.id), v]))
    const hasil = []

    for (const v of desa) {
      if (!cocok(v.name, query)) continue
      const item = await resolveDesa(keKodeEmsifa(v.id), peta_, dMap)
      if (item && item.kodepos !== '-') {
        hasil.push(item)
        if (hasil.length >= 60) break
      }
    }
    return hasil
  }

  // Fallback remote emsifa: cari kecamatan -> ambil desa+kode pos
  const cocokKec = peta_.kecamatan.filter(k => cocok(k.name, query))
  const hasil = []

  for (const kec of cocokKec.slice(0, 6)) {
    try {
      const desa = unwrap(
        await ambilJson(
          `${POSTAL_BASE}/villages/${keKodeEmsifa(kec.id)}.json`,
          TIMEOUT_POSTAL
        )
      )

      const kab = peta_.kabMap.get(String(kec.regencyId))
      const prov = kab ? peta_.provMap.get(String(kab.provinceId)) : null

      for (const d of desa) {
        if (!cocok(d.name, query)) continue
        hasil.push({
          kodepos: d.postal_code || '-',
          desa: d.name || '-',
          kecamatan: kec.name || '-',
          kabupaten: kab?.name || '-',
          provinsi: prov || '-',
        })
        if (hasil.length >= 60) return hasil
      }
    } catch {
      // satu kecamatan gagal — lanjut ke berikutnya
    }
  }

  return hasil
}

/* ------------------------------------------------------------------ */
/*  API utama                                                           */
/* ------------------------------------------------------------------ */

/**
 * Cari data wilayah.
 * @param {string} kategori  provinsi|kabupaten|wilayah|kodepos
 * @param {string} query     kata kunci pencarian
 * @returns {Promise<Array<object>>}
 */
export async function cariNusantara(kategori, query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return []

  const peta_ = await peta()

  if (kategori === 'provinsi') {
    return batasi(
      peta_.provinsi
        .filter(p => cocok(p.name, q))
        .map(p => ({ kode: p.id, provinsi: p.name })),
      60
    )
  }

  if (kategori === 'kabupaten') {
    return batasi(
      peta_.kabupaten
        .filter(k => cocok(k.name, q))
        .map(k => ({
          kode: k.id,
          kabupaten: k.name,
          provinsi: namaProvinsi(k.provinceId, peta_),
        })),
      80
    )
  }

  if (kategori === 'wilayah') {
    const hasil = []

    // Kecamatan
    for (const k of peta_.kecamatan) {
      if (!cocok(k.name, q)) continue
      hasil.push({
        kode: k.id,
        nama: k.name,
        jenis: 'Kecamatan',
        kabupaten: namaKabupaten(k.regencyId, peta_),
        provinsi: namaProvinsi(
          peta_.kabMap.get(String(k.regencyId))?.provinceId,
          peta_
        ),
      })
      if (hasil.length >= 40) break
    }

    // Desa / kelurahan (dataset besar, tetap satu file flat)
    const desa = await dataset('villages').catch(() => [])
    for (const v of desa) {
      if (!cocok(v.name, q)) continue
      const kec = peta_.kecMap.get(String(v.districtId))
      const kab = kec ? peta_.kabMap.get(String(kec.regencyId)) : null
      hasil.push({
        kode: v.id,
        nama: v.name,
        jenis: 'Desa/Kelurahan',
        kecamatan: kec?.name || '-',
        kabupaten: kab?.name || '-',
        provinsi: kab ? namaProvinsi(kab.provinceId, peta_) : '-',
      })
      if (hasil.length >= 80) break
    }

    return hasil
  }

  if (kategori === 'kodepos') {
    if (/^\d{5}$/.test(q)) {
      return batasi(await kodeposAngka(q, peta_), 80)
    }
    return batasi(await kodeposTeks(q, peta_), 60)
  }

  throw new Error('Kategori tidak tersedia')
}
