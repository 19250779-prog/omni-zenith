/**
 * ⚔️ RPG BATTLE — plugin all-in-one (engine + save + UI + handler).
 * Turn-based dengan UI animasi (embedded HTML screen). PvP 1v1 & solo vs AI.
 *
 * Cara main:
 *   .rpg @tag [kelas]   → tantang lawan (warrior/mage/archer, opsional)
 *   .rpg [kelas]        → terima tantangan (yang ditantang)
 *   .rpg solo [kelas]   → battle melawan AI
 *   .rpg attack|skill|heal|defend|nyerah
 *   .rpg stats [@tag]   → statistik pemain
 *   .rpg top            → leaderboard
 *   .rpg batal          → batalkan battle
 *
 * UI ke-render lewat rich response (kaya game sonik/tetris). Tombol di UI
 * cuma deep-link wa.me yang nge-prefill command teks — jadi tetap jalan
 * tanpa server tambahan. User WA lama tetap bisa main lewat teks biasa.
 *
 * State battle in-memory per chat (hilang kalau restart); progress
 * XP/level/win-loss kesimpen permanen di SQLite bot.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { getDb } from '../../core/sqlite.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// ══════════════════════════════════════════════
//  ENGINE — battle 1v1 (PvP) & solo vs AI,
//  3 class, status effect (burn/poison)
// ══════════════════════════════════════════════

const battles = new Map()

const CRIT_PERSEN = 15
const CRIT_KALI = 1.6
const MISS_PERSEN = 10
const TAHAN = { mp: 10, potong: 0.6 }

const KELAS = {
  warrior: {
    nama: 'Warrior',
    emoji: '🛡️',
    hp: 130,
    mp: 40,
    atk: { min: 8, maks: 13, mp: 8 },
    skill: { nama: 'Pukulan Perang', min: 28, maks: 40, mp: 20, efek: null },
    heal: { min: 24, maks: 32, mp: 14 }
  },
  mage: {
    nama: 'Mage',
    emoji: '🔮',
    hp: 80,
    mp: 70,
    atk: { min: 7, maks: 12, mp: 9 },
    skill: { nama: 'Bola Api', min: 30, maks: 42, mp: 22, efek: 'burn' },
    heal: { min: 20, maks: 28, mp: 14 }
  },
  archer: {
    nama: 'Archer',
    emoji: '🏹',
    hp: 100,
    mp: 50,
    atk: { min: 11, maks: 17, mp: 8 },
    skill: { nama: 'Panah Beracun', min: 22, maks: 30, mp: 18, efek: 'poison' },
    heal: { min: 22, maks: 30, mp: 15 }
  }
}

const EFEK = {
  burn: { nama: '🔥 Burn', dmg: 4, turn: 2 },
  poison: { nama: '☠️ Racun', dmg: 3, turn: 3 }
}

export const AI_JID = 'ai@rpg'

function acak(min, maks) {
  return Math.floor(Math.random() * (maks - min + 1)) + min
}

function acakItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)]
}

export function normalisasiKelas(masukan) {
  const s = String(masukan || '').toLowerCase().trim()
  if (['warrior', 'knight', 'ksatria', 'tank', 'war'].includes(s)) return 'warrior'
  if (['mage', 'wizard', 'sihir', 'mag'].includes(s)) return 'mage'
  if (['archer', 'ranger', 'pemanah', 'arc'].includes(s)) return 'archer'
  return null
}

export function kelasAcak() {
  return acakItem(Object.keys(KELAS))
}

export function daftarKelas() {
  return Object.entries(KELAS).map(([kode, k]) => ({
    kode,
    nama: k.nama,
    emoji: k.emoji,
    hp: k.hp,
    mp: k.mp
  }))
}

export function infoKelas(kode) {
  return KELAS[kode] || KELAS.warrior
}

function pemainBaru(jid, nama, kelas = 'warrior', level = 1, isAi = false) {
  const K = infoKelas(kelas)
  return {
    jid,
    isAi,
    nama: String(nama || 'Pemain').slice(0, 20),
    kelas,
    level,
    hp: K.hp,
    maksHp: K.hp,
    mp: K.mp,
    maksMp: K.mp,
    tahan: false,
    efek: {}
  }
}

function normalisasiAksi(aksi) {
  const a = String(aksi || '').toLowerCase().trim()
  if (['attack', 'atk', 'a', 'serang', 'hajar'].includes(a)) return 'attack'
  if (['skill', 's', 'skill1'].includes(a)) return 'skill'
  if (['heal', 'h', 'obat', 'potion'].includes(a)) return 'heal'
  if (['defend', 'def', 'd', 'tahan', 'block'].includes(a)) return 'defend'
  if (['nyerah', 'surrender', 'giveup', 'menyerah'].includes(a)) return 'nyerah'
  return null
}

function musuhDari(battle, jid) {
  return battle.a.jid === jid ? battle.b : battle.a
}

function akuDari(battle, jid) {
  return battle.a.jid === jid ? battle.a : battle.b
}

function kunci(kode) {
  return String(kode || '')
}

export function ambilBattle(chat) {
  return battles.get(kunci(chat)) || null
}

export function buatBattle(chat, jidA, namaA, jidB, namaB, opts = {}) {
  const ada = battles.get(kunci(chat))
  if (ada && ada.status !== 'selesai') {
    return { error: 'Masih ada battle yang jalan di chat ini. Selesaikan dulu (.rpg nyerah buat ngosongin).' }
  }

  const battle = {
    chat: kunci(chat),
    mode: opts.mode === 'solo' ? 'solo' : 'pvp',
    a: pemainBaru(jidA, namaA, normalisasiKelas(opts.kelasA) || 'warrior', opts.levelA || 1),
    b: pemainBaru(jidB, namaB, normalisasiKelas(opts.kelasB) || 'warrior', opts.levelB || 1, opts.mode === 'solo'),
    giliran: jidA,
    status: 'menunggu',
    ronde: 0,
    log: [],
    pemenang: null,
    alasan: ''
  }

  battles.set(battle.chat, battle)
  return { ok: true, battle }
}

export function terimaBattle(chat, jid, kelasBaru) {
  const battle = battles.get(kunci(chat))
  if (!battle) return { error: 'Gak ada tantangan RPG di chat ini. Mulai: .rpg @tag-lawan' }
  if (battle.status === 'jalan') return { error: 'Battle udah jalan.' }
  if (battle.status === 'selesai') return { error: 'Battle udah selesai. Mulai lagi: .rpg @tag-lawan' }
  if (battle.b.jid !== jid) {
    return { error: battle.a.jid === jid
      ? 'Lu yang nantang — tunggu lawan lu ketik .rpg buat nerima.'
      : 'Lu bukan yang ditantang.' }
  }

  const kelas = normalisasiKelas(kelasBaru)
  if (kelas) {
    battle.b = pemainBaru(battle.b.jid, battle.b.nama, kelas, battle.b.level, battle.b.isAi)
  }

  battle.status = 'jalan'
  const KA = infoKelas(battle.a.kelas)
  const KB = infoKelas(battle.b.kelas)
  battle.log.push(`⚔️ Battle dimulai! ${KA.emoji} ${battle.a.nama} vs ${KB.emoji} ${battle.b.nama}. Giliran ${battle.a.nama}.`)
  return { ok: true, battle }
}

export function batalkanBattle(chat, jid) {
  const battle = battles.get(kunci(chat))
  if (!battle) return { error: 'Gak ada battle di chat ini.' }
  if (![battle.a.jid, battle.b.jid].includes(jid)) {
    return { error: 'Cuma yang main yang boleh batalin.' }
  }
  battles.delete(kunci(chat))
  return { ok: true }
}

function dorongLog(battle, isi) {
  battle.log.push(isi)
  if (battle.log.length > 8) battle.log = battle.log.slice(-8)
}

function selesai(battle, pemenang, alasan) {
  battle.status = 'selesai'
  battle.pemenang = pemenang
  battle.alasan = alasan
  dorongLog(battle, `🏁 ${alasan}`)
}

function prosesEfek(battle, aku, sisiAku, events) {
  for (const jenis of Object.keys(aku.efek)) {
    const def = EFEK[jenis]
    if (!def) {
      delete aku.efek[jenis]
      continue
    }
    aku.hp = Math.max(0, aku.hp - def.dmg)
    aku.efek[jenis] -= 1
    const sisa = aku.efek[jenis]
    if (sisa <= 0) delete aku.efek[jenis]
    events.push({ t: 'efek', ke: sisiAku, jenis, jml: def.dmg, sisa })
    dorongLog(battle, `${def.nama} ngerusak ${aku.nama} -${def.dmg} HP${sisa > 0 ? ` (sisa ${sisa})` : ''}`)
  }
}

export function gerakanAi(battle) {
  const aku = battle.giliran === battle.a.jid ? battle.a : battle.b
  const K = infoKelas(aku.kelas)
  const hpPersen = aku.hp / aku.maksHp

  if (hpPersen < 0.35 && aku.mp >= K.heal.mp && Math.random() < 0.7) return 'heal'
  if (aku.mp >= K.skill.mp && Math.random() < 0.75) return 'skill'
  if (hpPersen < 0.25 && Math.random() < 0.3) return 'defend'
  return 'attack'
}

export function aksiBattle(chat, jid, aksiMentah) {
  const battle = battles.get(kunci(chat))
  if (!battle) return { error: 'Gak ada battle. Mulai: .rpg @tag-lawan / .rpg solo' }

  const aku = akuDari(battle, jid)
  if (!aku) return { error: 'Lu gak ikutan battle ini.' }

  if (battle.status === 'menunggu') {
    return { error: `Battle belum dimulai — ${battle.b.nama} harus ketik .rpg buat nerima tantangan.` }
  }
  if (battle.status === 'selesai') {
    return { error: `Battle udah selesai. ${battle.alasan}` }
  }
  if (battle.giliran !== jid) {
    return { error: `Sabar, lagi giliran ${musuhDari(battle, jid).nama}.` }
  }

  const aksi = normalisasiAksi(aksiMentah)
  if (!aksi) {
    return { error: 'Aksi gak dikenal. Pake: attack, skill, heal, defend, nyerah.' }
  }

  const lawan = musuhDari(battle, jid)
  const sisiAku = battle.a.jid === jid ? 'a' : 'b'
  const sisiLawan = sisiAku === 'a' ? 'b' : 'a'
  const K = infoKelas(aku.kelas)
  const events = []
  let habis = false

  // Efek status jalan dulu di awal giliran yang kena
  prosesEfek(battle, aku, sisiAku, events)
  if (aku.hp <= 0) {
    selesai(battle, lawan, `${aku.nama} tumbang gara-gara efek status! ${lawan.nama} menang 🏆`)
    events.push({ t: 'menang', ke: sisiLawan, alasan: 'efek' })
    return { ok: true, battle, events, selesai: true }
  }

  if (aksi === 'nyerah') {
    selesai(battle, lawan, `${aku.nama} nyerah! ${lawan.nama} menang 🏆`)
    events.push({ t: 'menang', ke: sisiLawan, alasan: 'nyerah' })
    return { ok: true, battle, events, selesai: true }
  }

  if (aksi === 'attack') {
    aku.mp = Math.min(aku.mp + K.atk.mp, aku.maksMp)
    const miss = Math.random() * 100 < MISS_PERSEN
    if (miss) {
      events.push({ t: 'damage', ke: sisiLawan, jml: 0, miss: true })
      dorongLog(battle, `💨 ${aku.nama} nyerang tapi meleset!`)
    } else {
      let dmg = acak(K.atk.min, K.atk.maks)
      const crit = Math.random() * 100 < CRIT_PERSEN
      if (crit) dmg = Math.round(dmg * CRIT_KALI)
      if (lawan.tahan) dmg = Math.max(1, Math.round(dmg * (1 - TAHAN.potong)))
      lawan.hp = Math.max(0, lawan.hp - dmg)
      events.push({ t: 'damage', ke: sisiLawan, jml: dmg, crit })
      dorongLog(battle, `${crit ? '💥 CRIT! ' : '⚔️ '}${aku.nama} nyerang ${lawan.nama} -${dmg} HP`)
    }
  }

  if (aksi === 'skill') {
    if (aku.mp < K.skill.mp) {
      return { error: `MP kurang (butuh ${K.skill.mp}, lu punya ${aku.mp}). Pake attack buat nambah MP.` }
    }
    aku.mp -= K.skill.mp
    const miss = Math.random() * 100 < MISS_PERSEN
    if (miss) {
      events.push({ t: 'damage', ke: sisiLawan, jml: 0, miss: true, skill: true })
      dorongLog(battle, `💨 ${K.skill.nama} ${aku.nama} meleset!`)
    } else {
      let dmg = acak(K.skill.min, K.skill.maks)
      const crit = Math.random() * 100 < CRIT_PERSEN
      if (crit) dmg = Math.round(dmg * CRIT_KALI)
      if (lawan.tahan) dmg = Math.max(1, Math.round(dmg * (1 - TAHAN.potong)))
      lawan.hp = Math.max(0, lawan.hp - dmg)
      let efekMasuk = null
      if (K.skill.efek && lawan.hp > 0) {
        lawan.efek[K.skill.efek] = EFEK[K.skill.efek].turn
        efekMasuk = K.skill.efek
        dorongLog(battle, `${efekMasuk === 'burn' ? '🔥' : '☠️'} ${lawan.nama} kena ${EFEK[efekMasuk].nama}!`)
      }
      events.push({ t: 'damage', ke: sisiLawan, jml: dmg, crit, skill: true, efek: efekMasuk })
      dorongLog(battle, `✨ ${K.skill.nama} ${aku.nama} kena ${lawan.nama} -${dmg} HP${crit ? ' CRIT!' : ''}`)
    }
  }

  if (aksi === 'heal') {
    if (aku.mp < K.heal.mp) {
      return { error: `MP kurang (butuh ${K.heal.mp}, lu punya ${aku.mp}).` }
    }
    aku.mp -= K.heal.mp
    const jml = Math.min(acak(K.heal.min, K.heal.maks), aku.maksHp - aku.hp)
    aku.hp += jml
    events.push({ t: 'heal', ke: sisiAku, jml })
    dorongLog(battle, `💚 ${aku.nama} heal +${jml} HP`)
  }

  if (aksi === 'defend') {
    aku.tahan = true
    aku.mp = Math.min(aku.mp + TAHAN.mp, aku.maksMp)
    events.push({ t: 'defend', ke: sisiAku })
    dorongLog(battle, `🛡️ ${aku.nama} nerusin posisi defend`)
  } else {
    aku.tahan = false
  }

  if (lawan.hp <= 0) {
    selesai(battle, aku, `${lawan.nama} KO! ${aku.nama} menang 🏆`)
    events.push({ t: 'menang', ke: sisiAku, alasan: 'ko' })
    habis = true
  } else {
    battle.giliran = lawan.jid
    battle.ronde += 1
    dorongLog(battle, `➡️ Giliran ${lawan.nama} (ronde ${battle.ronde + 1})`)
  }

  return { ok: true, battle, events, selesai: habis }
}

// ══════════════════════════════════════════════
//  SAVE — XP/level/win-loss di SQLite bot
//  (table rpg_players, dibikin sendiri di sini)
// ══════════════════════════════════════════════

const XP_MENANG = 25
const XP_KALAH = 8

let koneksi = null
let dbGagal = false

function dbSave() {
  if (dbGagal) return null
  if (koneksi) return koneksi
  try {
    const d = getDb()
    d.exec(`
      CREATE TABLE IF NOT EXISTS rpg_players (
        jid TEXT PRIMARY KEY,
        nama TEXT NOT NULL DEFAULT '',
        kelasFavorit TEXT NOT NULL DEFAULT 'warrior',
        xp INTEGER NOT NULL DEFAULT 0,
        menang INTEGER NOT NULL DEFAULT 0,
        kalah INTEGER NOT NULL DEFAULT 0,
        main INTEGER NOT NULL DEFAULT 0,
        updatedAt INTEGER NOT NULL
      )
    `)
    koneksi = d
    return d
  } catch (e) {
    dbGagal = true
    console.error('[RPG-SAVE] DB gak siap:', e?.message || e)
    return null
  }
}

export function levelDariXp(xp) {
  return Math.floor(Math.sqrt(Math.max(0, Number(xp) || 0) / 25)) + 1
}

function bungkusBaris(row) {
  if (!row) return null
  return {
    jid: row.jid,
    nama: row.nama,
    kelasFavorit: row.kelasFavorit,
    xp: row.xp,
    menang: row.menang,
    kalah: row.kalah,
    main: row.main,
    level: levelDariXp(row.xp)
  }
}

export function ambilStats(jid) {
  const d = dbSave()
  if (!d) return null
  const row = d.prepare('SELECT * FROM rpg_players WHERE jid = ?').get(String(jid))
  if (!row) {
    return {
      jid: String(jid),
      nama: '',
      kelasFavorit: 'warrior',
      xp: 0,
      menang: 0,
      kalah: 0,
      main: 0,
      level: 1
    }
  }
  return bungkusBaris(row)
}

export function catatHasil(jid, nama, menang, kelas) {
  const d = dbSave()
  if (!d) return null

  const kunciJid = String(jid)
  const lama = ambilStats(kunciJid)
  const xpDidapat = menang ? XP_MENANG : XP_KALAH

  d.prepare(`
    INSERT INTO rpg_players (jid, nama, kelasFavorit, xp, menang, kalah, main, updatedAt)
    VALUES (@jid, @nama, @kelas, @xp, @menang, @kalah, 1, @now)
    ON CONFLICT(jid) DO UPDATE SET
      nama = excluded.nama,
      kelasFavorit = excluded.kelasFavorit,
      xp = xp + excluded.xp,
      menang = menang + excluded.menang,
      kalah = kalah + excluded.kalah,
      main = main + 1,
      updatedAt = excluded.updatedAt
  `).run({
    jid: kunciJid,
    nama: String(nama || 'Pemain').slice(0, 20),
    kelas: String(kelas || 'warrior'),
    xp: xpDidapat,
    menang: menang ? 1 : 0,
    kalah: menang ? 0 : 1,
    now: Date.now()
  })

  const baru = ambilStats(kunciJid)
  return {
    ...baru,
    xpDidapat,
    naikLevel: !!lama ? baru.level > lama.level : baru.level > 1
  }
}

export function papanPeringkat(batas = 10) {
  const d = dbSave()
  if (!d) return []
  const rows = d.prepare(
    'SELECT * FROM rpg_players ORDER BY xp DESC, menang DESC LIMIT ?'
  ).all(Math.max(1, Math.min(50, batas)))
  return rows.map(bungkusBaris).filter(Boolean)
}

// ══════════════════════════════════════════════
//  RICH HTML — kirim embedded-HTML screen ke WA
//  (pola sama kaya sonik.js; konstanta signature
//  diambil runtime dari sonik.js biar gak dobel)
// ══════════════════════════════════════════════

function ambilKonstantaSigned() {
  const sumber = fs.readFileSync(
    path.join(__dirname, 'sonik.js'),
    'utf8'
  )

  const ambil = nama => {
    const cocok = sumber.match(new RegExp(`const ${nama} = "([^"]+)"`))
    if (!cocok) throw new Error(`Konstanta ${nama} gak ketemu di plugins/game/sonik.js`)
    return cocok[1]
  }

  return {
    SIG: ambil('SIG'),
    CERT1: ambil('CERT1'),
    CERT2: ambil('CERT2')
  }
}

export async function kirimHtml(conn, chatId, html, judul = 'Game') {
  const { SIG, CERT1, CERT2 } = ambilKonstantaSigned()

  const data = Buffer.from(JSON.stringify({
    __typename: 'GenAIUnifiedResponse',
    response_id: randomUUID(),
    sections: [{
      __typename: 'GenAIUnifiedResponseSection',
      view_model: {
        __typename: 'GenAISingleLayoutViewModel',
        primitive: {
          __typename: 'GenAIaeacdsnwHtmlPrimitive',
          payload: html,
          trusted_sources: []
        }
      }
    }]
  })).toString('base64')

  return conn.relayMessage(chatId, {
    messageContextInfo: {
      deviceListMetadata: {},
      deviceListMetadataVersion: 2,
      botMetadata: {
        messageDisclaimerText: '',
        botResponseId: randomUUID(),
        verificationMetadata: {
          proofs: [{
            version: 1,
            useCase: 1,
            signature: SIG,
            certificateChain: [CERT1, CERT2]
          }]
        }
      }
    },
    botForwardedMessage: {
      message: {
        richResponseMessage: {
          messageType: 1,
          submessages: [{
            messageType: 2,
            messageText: judul
          }],
          unifiedResponse: { data },
          contextInfo: {
            forwardingScore: 1,
            isForwarded: true,
            forwardedAiBotMessageInfo: {
              botJid: '867051314767696@bot'
            },
            forwardOrigin: 4
          }
        }
      }
    }
  }, {})
}

// ══════════════════════════════════════════════
//  UI — kartu pemain, tombol, layar HTML
// ══════════════════════════════════════════════

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c])
}

function nomorBot(conn) {
  const mentah = String(conn?.user?.id || conn?.user?.jid || '')
  const digit = mentah.split('@')[0].replace(/\D/g, '')
  return digit || ''
}

function linkAksi(nomor, perintah) {
  if (!nomor) return ''
  return `https://wa.me/${nomor}?text=${encodeURIComponent('.rpg ' + perintah)}`
}

function cariKelas(teks) {
  for (const kata of String(teks || '').toLowerCase().split(/\s+/)) {
    const k = normalisasiKelas(kata)
    if (k) return k
  }
  return null
}

function barTeks2(nilai, maks, ukuran) {
  const isi = Math.round((nilai / maks) * ukuran)
  return '█'.repeat(Math.max(0, isi)) + '░'.repeat(Math.max(0, ukuran - isi))
}

function barTeks(hp, maksHp, mp, maksMp) {
  return `HP [${barTeks2(hp, maksHp, 10)}] ${hp}/${maksHp}\nMP [${barTeks2(mp, maksMp, 10)}] ${mp}/${maksMp}`
}

function efekTeks(efek) {
  const nama = { burn: '🔥burn', poison: '☠️poison' }
  return Object.keys(efek || {}).map(j => `${nama[j] || j}(${efek[j]})`).join(' ')
}

function namaLengkap(p) {
  const K = infoKelas(p.kelas)
  return `${K.emoji} ${p.nama} Lv${p.level || 1}`
}

function teksFallback(battle, infoXp = '') {
  const { a, b } = battle
  const baris = (p, lagi) => {
    const efek = efekTeks(p.efek)
    return `${lagi ? '▶' : ' '} ${namaLengkap(p)}${efek ? ` [${efek}]` : ''}\n${barTeks(p.hp, p.maksHp, p.mp, p.maksMp)}`
  }

  const lagiA = battle.giliran === a.jid && battle.status === 'jalan'
  const isi = [
    `⚔️ *RPG BATTLE* (ronde ${battle.ronde + 1})${battle.mode === 'solo' ? ' · SOLO vs AI' : ''}`,
    ``,
    baris(a, lagiA),
    ``,
    `VS`,
    ``,
    baris(b, !lagiA),
    ``,
    `*Log:*`,
    ...battle.log.slice(-6).map(l => `- ${l}`)
  ]

  if (battle.status === 'selesai') {
    isi.push(``, `🏁 ${battle.alasan}${infoXp ? `\n✨ ${infoXp}` : ''}`)
  } else if (battle.status === 'menunggu') {
    isi.push(``, `Menunggu ${b.nama} ketik .rpg buat nerima.`)
  } else {
    isi.push(``, `Giliran: ${lagiA ? a.nama : b.nama} → .rpg attack/skill/heal/defend`)
  }

  return isi.join('\n')
}

function teksHelp() {
  const kelas = daftarKelas()
    .map(k => `${k.emoji} *${k.nama}* — HP ${k.hp} · MP ${k.mp}`)
    .join('\n')
  return (
    `⚔️ *RPG BATTLE*\n\n` +
    `*Class:*\n${kelas}\n\n` +
    `*Main:*\n` +
    `.rpg @tag [kelas] — tantang lawan\n` +
    `.rpg solo [kelas] — lawan AI\n` +
    `.rpg [kelas] — terima tantangan\n` +
    `.rpg attack/skill/heal/defend/nyerah\n` +
    `.rpg stats [@tag] — statistik\n` +
    `.rpg top — leaderboard\n` +
    `.rpg batal\n\n` +
    `Skill: Warrior = dmg gede · Mage = 🔥burn · Archer = ☠️poison`
  )
}

function kartuPemain(p, sisi, lagi, events) {
  const keAkuKena = events.some(e => e.ke === sisi && e.t === 'damage' && e.jml > 0)
  const keAkuHeal = events.some(e => e.ke === sisi && e.t === 'heal')
  const keAkuMiss = events.some(e => e.ke === sisi && e.t === 'damage' && e.miss)
  const keAkuMenang = events.some(e => e.ke === sisi && e.t === 'menang')
  const keAkuKalah = events.some(e => e.ke !== sisi && e.t === 'menang')
  const persenHp = Math.round((p.hp / p.maksHp) * 100)
  const persenMp = Math.round((p.mp / p.maksMp) * 100)
  const kelasHp = persenHp > 50 ? 'hijau' : persenHp > 25 ? 'kuning' : 'merah'
  const K = infoKelas(p.kelas)
  const badgeEfek = Object.keys(p.efek).map(j =>
    `<span class="ebadge ${j}">${j === 'burn' ? '🔥' : '☠️'}${p.efek[j]}</span>`
  ).join('')

  return `
  <div class="kartu ${sisi} ${lagi ? 'aktif' : ''} ${keAkuKena ? 'kena' : ''} ${keAkuKalah ? 'ko' : ''}" id="kartu-${sisi}">
    <div class="efekb">${badgeEfek}</div>
    <div class="avatar">${keAkuMenang ? '🏆' : keAkuKalah ? '💀' : K.emoji}</div>
    <div class="nama">${esc(p.nama)} <span class="lv">Lv${p.level || 1}</span></div>
    <div class="bar hp ${kelasHp}"><div class="isi" style="width:${persenHp}%"></div><span>HP ${p.hp}/${p.maksHp}</span></div>
    <div class="bar mp"><div class="isi" style="width:${persenMp}%"></div><span>MP ${p.mp}/${p.maksMp}</span></div>
    <div class="floaters" id="float-${sisi}">
      ${events.filter(e => e.ke === sisi && e.t === 'damage' && e.jml > 0).map(e =>
        `<span class="float dmg ${e.crit ? 'crit' : ''}">-${e.jml}${e.crit ? ' CRIT' : ''}</span>`).join('')}
      ${keAkuMiss ? '<span class="float miss">MISS</span>' : ''}
      ${events.filter(e => e.ke === sisi && e.t === 'heal').map(e =>
        `<span class="float heal">+${e.jml}</span>`).join('')}
      ${events.filter(e => e.ke === sisi && e.t === 'efek').map(e =>
        `<span class="float ${e.jenis === 'burn' ? 'fburn' : 'fpoison'}">${e.jenis === 'burn' ? '🔥' : '☠️'} -${e.jml}</span>`).join('')}
    </div>
  </div>`
}

function tombolAksi(nomor) {
  const daftar = [
    ['attack', '⚔️ Attack'],
    ['skill', '🔮 Skill'],
    ['heal', '💚 Heal'],
    ['defend', '🛡️ Defend'],
    ['nyerah', '🏳️ Nyerah']
  ]

  return daftar.map(([perintah, label]) => {
    const href = linkAksi(nomor, perintah)
    if (!href) return `<span class="tbtn mati">${label}</span>`
    return `<a class="tbtn" href="${href}">${label}</a>`
  }).join('')
}

function bangunHtml(battle, events, nomor, infoXp = '') {
  const { a, b } = battle
  const jalan = battle.status === 'jalan'
  const lagiA = battle.giliran === a.jid
  const selesai = battle.status === 'selesai'
  const menangA = selesai && battle.pemenang === a
  const siapaGiliran = selesai ? '' : (lagiA ? a.nama : b.nama)

  const logHtml = battle.log.slice(-6).map(l => `<div>${esc(l)}</div>`).join('')

  return `<style>
*{-webkit-tap-highlight-color:transparent;box-sizing:border-box}
body{margin:0;background:radial-gradient(circle at 50% -10%,#2a1b3d 0,#160f24 45%,#0a0714 100%);font-family:'Segoe UI',Arial,sans-serif;padding:10px;color:#f0eaff;user-select:none;-webkit-user-select:none}
.arena{max-width:420px;margin:0 auto}
.jdl{text-align:center;font:900 17px 'Arial Black';letter-spacing:2px;background:linear-gradient(90deg,#ffd76e,#ff8c5a);-webkit-background-clip:text;background-clip:text;color:transparent;margin:2px 0 8px}
.rng{text-align:center;font:700 9px Arial;color:#9b8fc0;letter-spacing:1px;margin-bottom:8px}
.lawan{display:flex;gap:10px;justify-content:center;align-items:stretch}
.kartu{flex:1;background:linear-gradient(165deg,#221737,#150e26);border:2px solid #3a2a5e;border-radius:16px;padding:10px 8px;text-align:center;position:relative;overflow:hidden;transition:border-color .3s,filter .3s}
.kartu.aktif{border-color:#ffd76e;box-shadow:0 0 14px #ffd76e44;animation:glow 1.6s infinite alternate}
.kartu.kena{animation:shake .45s}
.kartu.ko{filter:grayscale(.9) brightness(.6)}
@keyframes glow{from{box-shadow:0 0 6px #ffd76e33}to{box-shadow:0 0 18px #ffd76e66}}
@keyframes shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(4px)}}
.avatar{font-size:30px;margin-bottom:2px}
.nama{font:800 11px Arial;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:6px;color:#ffeec2}
.lv{display:inline-block;font:800 8px Arial;background:#3d2b66;border:1px solid #57418c;border-radius:7px;padding:1px 4px;color:#d9c8ff;vertical-align:middle}
.efekb{position:absolute;top:5px;right:5px;display:flex;gap:3px}
.ebadge{font:800 8px Arial;background:#000c;border:1px solid #555;border-radius:7px;padding:1px 4px;animation:epulse 1s infinite alternate}
.ebadge.burn{border-color:#ff8c5a;color:#ffb27a}
.ebadge.poison{border-color:#6fdc6f;color:#a5f0a5}
@keyframes epulse{from{opacity:.7}to{opacity:1}}
.bar{position:relative;height:14px;background:#0d0918;border-radius:8px;overflow:hidden;margin-top:5px;border:1px solid #00000088}
.bar .isi{height:100%;border-radius:8px;transition:width .9s cubic-bezier(.2,.8,.2,1)}
.bar.hp.hijau .isi{background:linear-gradient(90deg,#3ddc84,#a7f3c7)}
.bar.hp.kuning .isi{background:linear-gradient(90deg,#ffb020,#ffe08a)}
.bar.hp.merah .isi{background:linear-gradient(90deg,#ff4d5e,#ff9aa5)}
.bar.mp .isi{background:linear-gradient(90deg,#3d8bff,#9cc8ff)}
.bar span{position:absolute;inset:0;font:700 8.5px/14px Arial;text-align:center;color:#fff;text-shadow:0 1px 2px #000}
.floaters{position:absolute;inset:0;pointer-events:none}
.float{position:absolute;left:50%;top:38%;transform:translateX(-50%);font:900 16px 'Arial Black';animation:naik 1.2s forwards;text-shadow:0 2px 4px #000}
.float.dmg{color:#ff6a76}
.float.dmg.crit{color:#ffd76e;font-size:20px}
.float.heal{color:#7dffb0}
.float.miss{color:#b9b0d8;font-size:13px}
.float.fburn{color:#ff9a5a}
.float.fpoison{color:#8fe08f}
@keyframes naik{0%{opacity:0;transform:translate(-50%,8px) scale(.6)}15%{opacity:1;transform:translate(-50%,0) scale(1.15)}30%{transform:translate(-50%,-6px) scale(1)}100%{opacity:0;transform:translate(-50%,-46px) scale(.95)}}
.vs{align-self:center;font:900 13px 'Arial Black';color:#ff8c5a;text-shadow:0 0 10px #ff8c5a66}
.info{text-align:center;font:700 10px Arial;color:#c9bdf0;margin:9px 0 7px;min-height:14px}
.info .gln{color:#ffd76e}
.aksi{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-bottom:9px}
.tbtn{flex:1 1 30%;min-width:90px;text-align:center;text-decoration:none;font:800 10px Arial;color:#fff;background:linear-gradient(160deg,#3d2b66,#241740);border:1px solid #57418c;border-radius:10px;padding:9px 4px;cursor:pointer}
.tbtn:active{filter:brightness(1.5);transform:translateY(1px)}
.tbtn.mati{opacity:.45}
.tbtn.nyerah{background:linear-gradient(160deg,#5e2430,#33101a);border-color:#8c4152}
.aksi-cue{text-align:center;font:700 9px Arial;color:#9b8fc0;margin-bottom:8px}
.log{background:#0d0918cc;border:1px solid #2c2048;border-radius:10px;padding:7px 9px;font:600 9px/1.7 Arial;color:#b6a9dd;max-height:110px;overflow-y:auto}
.log div{animation:muncul .4s}
@keyframes muncul{from{opacity:0;transform:translateY(3px)}to{opacity:1}}
.hasil{text-align:center;margin:9px 0 3px;font:900 14px 'Arial Black';animation:menangpop .5s}
.hasil.menang{color:#ffd76e}
@keyframes menangpop{0%{transform:scale(.5);opacity:0}70%{transform:scale(1.15)}100%{transform:scale(1);opacity:1}}
</style>
<div class="arena">
  <div class="jdl">⚔️ RPG BATTLE</div>
  <div class="rng">RONDE ${battle.ronde + 1}${battle.mode === 'solo' ? ' · SOLO vs AI' : ''}${selesai ? ' · SELESAI' : ''}</div>
  <div class="lawan">
    ${kartuPemain(a, 'a', jalan && lagiA, events)}
    <div class="vs">VS</div>
    ${kartuPemain(b, 'b', jalan && !lagiA, events)}
  </div>
  ${selesai
    ? `<div class="hasil menang">🏆 ${esc((menangA ? a : b).nama)} MENANG!<div style="font:700 9px Arial;color:#c9bdf0;margin-top:3px">${esc(battle.alasan)}${infoXp ? ` · ${esc(infoXp)}` : ''}</div></div>`
    : jalan
      ? `<div class="info">Giliran: <span class="gln">${esc(siapaGiliran)}</span></div>
         <div class="aksi">${tombolAksi(nomor)}</div>
         <div class="aksi-cue">Tombol bakal ngebuka chat ke bot dengan command keisi — tinggal kirim. Atau ketik manual: .rpg attack/skill/heal/defend/nyerah</div>`
      : `<div class="info">⏳ ${esc(b.nama)} ketik <b>.rpg</b> buat nerima tantangan</div>`}
  <div class="log">${logHtml}</div>
</div>`
}

// ══════════════════════════════════════════════
//  KIRIM
// ══════════════════════════════════════════════

async function kirimLayar(conn, m, battle, events, infoXp = '') {
  const nomor = nomorBot(conn)
  const judul = battle.status === 'selesai'
    ? `⚔️ RPG Battle — ${battle.alasan}`
    : `⚔️ RPG Battle — giliran ${battle.giliran === battle.a.jid ? battle.a.nama : battle.b.nama}`

  try {
    await kirimHtml(conn, m.chat, bangunHtml(battle, events, nomor, infoXp), judul)
  } catch (e) {
    console.error('[RPG] gagal kirim layar:', e?.message || e)
  }
}

async function kirimTeks(conn, m, teks) {
  await conn.sendMessage(m.chat, { text: teks }, { quoted: m.raw || m })
}

function catatBattle(battle) {
  try {
    if (battle.mode === 'solo') {
      const a = battle.a
      const rek = catatHasil(a.jid, a.nama, battle.pemenang === a, a.kelas)
      return rek ? `+${rek.xpDidapat} XP${rek.naikLevel ? ` · NAIK KE Lv${rek.level}! 🎉` : ` · Lv${rek.level}`}` : ''
    }
    const { a, b } = battle
    const rekA = catatHasil(a.jid, a.nama, battle.pemenang === a, a.kelas)
    catatHasil(b.jid, b.nama, battle.pemenang === b, b.kelas)
    return rekA ? `+${rekA.xpDidapat} XP${rekA.naikLevel ? ` · NAIK KE Lv${rekA.level}! 🎉` : ` · Lv${rekA.level}`}` : ''
  } catch {
    return ''
  }
}

// ══════════════════════════════════════════════
//  HANDLER
// ══════════════════════════════════════════════

const handler = async (m, { conn, text }) => {
  const chat = m.chat
  const sender = m.sender
  const mentah = (text || '').trim()
  const arg = mentah.toLowerCase()
  const kata = arg.split(/\s+/).filter(Boolean)
  const kata1 = kata[0] || ''
  const lawanDisebut = m.mentionedJid?.[0] || null
  const kelasDariTeks = cariKelas(mentah)

  // --- .rpg stats [@tag]
  if (kata1 === 'stats') {
    const target = lawanDisebut || sender
    const st = ambilStats(target)
    if (!st) return kirimTeks(conn, m, '📊 Stats gak kebaca — DB gak siap. Coba lagi nanti.')
    if (!st.main) return kirimTeks(conn, m, '📊 Belum pernah main RPG. Main dulu: .rpg solo')
    const K = infoKelas(st.kelasFavorit)
    const nama = (await conn.getName?.(target)) || st.nama || target.split('@')[0]
    return kirimTeks(conn, m,
      `📊 *RPG STATS — ${nama}*\n\n` +
      `Level: *${st.level}* (${st.xp} XP)\n` +
      `Menang: ${st.menang} · Kalah: ${st.kalah} · Total: ${st.main}\n` +
      `Kelas favorit: ${K.emoji} ${K.nama}`
    )
  }

  // --- .rpg top
  if (kata1 === 'top' || kata1 === 'leaderboard') {
    const rows = papanPeringkat(10)
    if (!rows.length) return kirimTeks(conn, m, '🏆 Belum ada yang main RPG. Jadi yang pertama: .rpg solo')
    const lines = rows.map((r, i) =>
      `${i + 1}. ${r.nama || r.jid.split('@')[0]} — Lv${r.level} · ${r.xp} XP (${r.menang}M/${r.kalah}K)`
    )
    return kirimTeks(conn, m, `🏆 *TOP RPG PLAYER*\n\n${lines.join('\n')}`)
  }

  // --- Buat tantangan: .rpg @tag [kelas]
  if (lawanDisebut) {
    if (lawanDisebut === sender) {
      return kirimTeks(conn, m, '❌ Gak bisa nantang diri sendiri. Kalo pengen sendirian: .rpg solo')
    }
    const kelasA = kelasDariTeks || kelasAcak()
    const namaA = (await conn.getName?.(sender)) || sender.split('@')[0]
    const namaB = (await conn.getName?.(lawanDisebut)) || lawanDisebut.split('@')[0]
    const stA = ambilStats(sender)
    const stB = ambilStats(lawanDisebut)
    const hasil = buatBattle(chat, sender, namaA, lawanDisebut, namaB, {
      kelasA,
      levelA: stA?.level || 1,
      levelB: stB?.level || 1
    })
    if (!hasil.ok) return kirimTeks(conn, m, `❌ ${hasil.error}`)
    const KA = infoKelas(hasil.battle.a.kelas)
    await kirimTeks(conn, m,
      `⚔️ *TANTANGAN RPG!*\n\n${KA.emoji} ${namaA} (${KA.nama}) nantang ${namaB}!\n\n` +
      `${namaB}, ketik .rpg buat nerima (kelas random) atau .rpg <kelas> (warrior/mage/archer).\n` +
      `${namaA}, ketik .rpg batal buat batalkan.`
    )
    await kirimLayar(conn, m, hasil.battle, [])
    return
  }

  // --- Solo vs AI: .rpg solo [kelas]
  if (kata1 === 'solo') {
    const pending = ambilBattle(chat)
    if (pending && pending.status !== 'selesai') {
      return kirimTeks(conn, m, '❌ Masih ada battle di chat ini. Selesaikan dulu.')
    }
    const kelasP = kelasDariTeks || kelasAcak()
    const st = ambilStats(sender)
    const nama = (await conn.getName?.(sender)) || sender.split('@')[0]
    const hasil = buatBattle(chat, sender, nama, AI_JID, 'Monster AI', {
      mode: 'solo',
      kelasA: kelasP,
      kelasB: kelasAcak(),
      levelA: st?.level || 1,
      levelB: st?.level || 1
    })
    if (!hasil.ok) return kirimTeks(conn, m, `❌ ${hasil.error}`)
    terimaBattle(chat, AI_JID)
    const KA = infoKelas(hasil.battle.a.kelas)
    const KB = infoKelas(hasil.battle.b.kelas)
    await kirimTeks(conn, m,
      `👾 *MODE SOLO!*\n\n${KA.emoji} ${nama} (${KA.nama}) vs ${KB.emoji} Monster AI (${KB.nama})!\n\nSerang: .rpg attack/skill/heal/defend`
    )
    await kirimLayar(conn, m, hasil.battle, [])
    return
  }

  // --- Batal: .rpg batal
  if (kata1 === 'batal') {
    const hasil = batalkanBattle(chat, sender)
    if (!hasil.ok) return kirimTeks(conn, m, `❌ ${hasil.error}`)
    return kirimTeks(conn, m, '🏳️ Battle dibatalin.')
  }

  // --- Terima tantangan: .rpg (kelas random) atau .rpg <kelas>
  if (!kata1 || normalisasiKelas(kata1)) {
    const battle = ambilBattle(chat)
    if (battle && battle.status === 'menunggu') {
      const st = ambilStats(sender)
      const hasil = terimaBattle(chat, sender, normalisasiKelas(kata1) || kelasAcak())
      if (!hasil.ok) return kirimTeks(conn, m, `❌ ${hasil.error}`)
      hasil.battle.b.level = st?.level || 1
      const KB = infoKelas(hasil.battle.b.kelas)
      await kirimTeks(conn, m,
        `⚔️ ${hasil.battle.b.nama} nerima! Main sebagai ${KB.emoji} ${KB.nama}.\n\n${teksFallback(hasil.battle)}`
      )
      await kirimLayar(conn, m, hasil.battle, [])
      return
    }
    if (!kata1) return kirimTeks(conn, m, teksHelp())
  }

  // --- Aksi: .rpg <aksi>
  const hasil = aksiBattle(chat, sender, arg)
  if (!hasil.ok) return kirimTeks(conn, m, `❌ ${hasil.error}`)

  const battle = hasil.battle
  let events = hasil.events || []
  let selesai = hasil.selesai

  // Solo: langsung jalanin giliran AI
  if (battle.status === 'jalan' && battle.mode === 'solo' && battle.giliran === battle.b.jid) {
    const ai = aksiBattle(chat, battle.b.jid, gerakanAi(battle))
    if (ai.ok) {
      events = events.concat(ai.events || [])
      selesai = selesai || ai.selesai
    }
  }

  let infoXp = ''
  if (battle.status === 'selesai' && !battle.telahDicatat) {
    battle.telahDicatat = true
    infoXp = catatBattle(battle)
  }

  await kirimTeks(conn, m, teksFallback(battle, infoXp))
  await kirimLayar(conn, m, battle, events, infoXp)
}

handler.help = ['rpg']
handler.tags = ['game']
handler.command = /^(rpg|rpgbattle|battle)$/i
handler.category = 'game'
handler.description = 'RPG Battle turn-based: PvP & solo vs AI, 3 class, status effect, save progress'

export default handler