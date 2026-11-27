/**
 * Konversi wilayah_indonesia.sql (ibnux/data-indonesia) -> JSON flat
 * yang dipakai lib/nusantara.js.
 *
 * Output (data/nusantara/):
 *   provinces.json  [{id, name}]
 *   regencies.json  [{id, provinceId, name}]
 *   districts.json  [{id, regencyId, name}]
 *   villages.json   [{id, districtId, name, lat, lng}]
 *
 * Catatan: parent id diturunkan dari prefix kode BPS
 * (prov 2 digit, kab 4, kec 6, desa 10).
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '..')
const SQL_FILE = path.join(ROOT, 'data', 'nusantara', 'wilayah_indonesia.sql')
const OUT_DIR = path.join(ROOT, 'data', 'nusantara')

function ekstrakInsert(sql, tabel) {
  // phpMyAdmin memecah dump menjadi banyak INSERT per tabel —
  // kumpulkan semuanya.
  const marker = `INSERT INTO \`${tabel}\``
  const bagian = []
  let pos = 0

  while (true) {
    const idx = sql.indexOf(marker, pos)
    if (idx === -1) break

    const start = sql.indexOf('VALUES', idx)
    const end = sql.indexOf(';', start)
    bagian.push(sql.slice(start + 6, end))
    pos = end + 1
  }

  if (!bagian.length) throw new Error(`Tabel ${tabel} tidak ditemukan`)
  return bagian.join(',')
}

/** Parse tuple SQL: ('id', 'nama', num, num), (...) */
function parseTuples(teks) {
  const hasil = []
  let i = 0
  const n = teks.length

  while (i < n) {
    // cari awal tuple
    while (i < n && teks[i] !== '(') i++
    if (i >= n) break
    i++ // lewati '('

    const tuple = []
    while (i < n) {
      while (i < n && /\s/.test(teks[i])) i++
      if (i >= n) break

      const ch = teks[i]

      if (ch === "'") {
        // string dengan escape ''
        i++
        let s = ''
        while (i < n) {
          if (teks[i] === "'") {
            if (teks[i + 1] === "'") { s += "'"; i += 2; continue }
            i++
            break
          }
          s += teks[i]
          i++
        }
        tuple.push(s)
      } else if (ch === ',' ) {
        i++
      } else if (ch === ')') {
        i++
        break
      } else {
        // angka / NULL / dll
        let j = i
        while (j < n && teks[j] !== ',' && teks[j] !== ')') j++
        const raw = teks.slice(i, j).trim()
        tuple.push(raw === 'NULL' ? null : Number(raw))
        i = j
      }
    }

    if (tuple.length) hasil.push(tuple)
  }

  return hasil
}

function tulisJson(nama, data) {
  const file = path.join(OUT_DIR, nama)
  fs.writeFileSync(file, JSON.stringify(data))
  console.log(`${nama}: ${data.length} data -> ${(fs.statSync(file).size / 1024).toFixed(0)} KB`)
}

function main() {
  if (!fs.existsSync(SQL_FILE)) {
    console.error(`File tidak ditemukan: ${SQL_FILE}`)
    console.error('Letakkan wilayah_indonesia.sql di folder data/nusantara/')
    process.exit(1)
  }

  const sql = fs.readFileSync(SQL_FILE, 'utf8')

  const provinsi = parseTuples(ekstrakInsert(sql, 't_provinsi'))
    .map(([id, nama]) => ({ id, name: nama }))

  const kota = parseTuples(ekstrakInsert(sql, 't_kota'))
    .map(([id, nama]) => ({
      id,
      provinceId: String(id).slice(0, 2),
      name: nama,
    }))

  const kecamatan = parseTuples(ekstrakInsert(sql, 't_kecamatan'))
    .map(([id, nama]) => ({
      id,
      regencyId: String(id).slice(0, 4),
      name: nama,
    }))

  const kelurahan = parseTuples(ekstrakInsert(sql, 't_kelurahan'))
    .map(([id, nama, lat, lng]) => ({
      id,
      districtId: String(id).slice(0, 6),
      name: nama,
      lat,
      lng,
    }))

  tulisJson('provinces.json', provinsi)
  tulisJson('regencies.json', kota)
  tulisJson('districts.json', kecamatan)
  tulisJson('villages.json', kelurahan)

  console.log('\nSelesai. File output di data/nusantara/')
}

main()
