// Alat ukur jaringan: latensi TCP (handshake), TTFB HTTP, dan throughput.
// Sengaja pakai koneksi TCP, bukan ICMP ping — di panel hosting ICMP sering
// diblok, sedangkan handshake ke port 443 selalu bisa diukur tanpa root.
import net from 'net'
import { performance } from 'perf_hooks'

export function hostDari(url, portDefault = 443) {
  const s = String(url || '').trim()
  if (!s) return null
  // userinfo (user:pass@) harus dibuang, kalau tidak host-nya jadi nama user DB
  const cocok = s.match(/^(?:[a-z]+:\/\/)?(?:[^/?#@]*@)?([^/?#:@]+)(?::(\d+))?/i)
  if (!cocok) return null
  return { host: cocok[1], port: Number(cocok[2]) || portDefault }
}

export function tcpSatu(host, port = 443, timeoutMs = 2500) {
  return new Promise((resolve, reject) => {
    const awal = performance.now()
    const soket = net.connect({ host, port })
    let selesai = false

    const beres = (fn, arg) => {
      if (selesai) return
      selesai = true
      clearTimeout(timer)
      soket.destroy()
      fn(arg)
    }

    const timer = setTimeout(() => beres(reject, new Error(`timeout ${timeoutMs}ms`)), timeoutMs)
    soket.once('connect', () => beres(resolve, Math.max(1, Math.round(performance.now() - awal))))
    soket.once('error', (e) => beres(reject, new Error(e.code || e.message)))
    soket.once('close', () => beres(reject, new Error('koneksi ditutup')))
  })
}

// Sampel berkali-kali → min/avg/max/jitter + packet loss
export async function tcpUji({ host, port = 443, sampel = 5, timeoutMs = 2500, jedaMs = 90 }) {
  const hasil = []
  let galat = null
  for (let i = 0; i < sampel; i++) {
    try {
      hasil.push(await tcpSatu(host, port, timeoutMs))
    } catch (e) {
      galat = e.message
    }
    if (i < sampel - 1) await new Promise((r) => setTimeout(r, jedaMs))
  }

  if (!hasil.length) return { host, port, ok: false, galat: galat || 'gagal', loss: sampel, sampel }

  const min = Math.min(...hasil)
  const max = Math.max(...hasil)
  const avg = hasil.reduce((a, b) => a + b, 0) / hasil.length
  let selisih = 0
  for (let i = 1; i < hasil.length; i++) selisih += Math.abs(hasil[i] - hasil[i - 1])
  const jitter = hasil.length > 1 ? selisih / (hasil.length - 1) : 0

  return {
    host, port, ok: true,
    min, max, avg: Math.round(avg), jitter: Math.round(jitter),
    loss: sampel - hasil.length, sampel,
    mentah: hasil,
    galat,
  }
}

export async function httpUji(url, timeoutMs = 6000) {
  const awal = performance.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: 'follow' })
    await res.text().catch(() => '')
    return { ms: Math.round(performance.now() - awal), status: res.status, ok: res.ok }
  } catch (e) {
    return { ms: Math.round(performance.now() - awal), status: 0, ok: false, galat: e.name === 'AbortError' ? 'timeout' : e.message }
  } finally {
    clearTimeout(timer)
  }
}

// Estimate bandwidth download (Mbps) dari file uji
export async function unduhUji(url = 'https://speed.cloudflare.com/__down?bytes=8000000', timeoutMs = 12000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const awal = performance.now()
  let byte = 0
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
    for await (const potongan of res.body) byte += potongan.length
    const detik = (performance.now() - awal) / 1000
    if (!detik || !byte) throw new Error('data kosong')
    return { mbps: +((byte * 8) / 1e6 / detik).toFixed(1), byte, detik: +detik.toFixed(2) }
  } catch (e) {
    return { mbps: null, byte, galat: e.name === 'AbortError' ? 'timeout' : e.message }
  } finally {
    clearTimeout(timer)
  }
}

export async function unggahUji(byte = 2_000_000, url = 'https://speed.cloudflare.com/__up', timeoutMs = 12000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const awal = performance.now()
  try {
    const res = await fetch(url, {
      method: 'POST',
      body: Buffer.alloc(byte, 0x41),
      headers: { 'content-type': 'application/octet-stream' },
      signal: controller.signal,
    })
    await res.text().catch(() => '')
    const detik = (performance.now() - awal) / 1000
    if (!detik) throw new Error('waktu nol')
    return { mbps: +((byte * 8) / 1e6 / detik).toFixed(1), byte, detik: +detik.toFixed(2), status: res.status }
  } catch (e) {
    return { mbps: null, byte, galat: e.name === 'AbortError' ? 'timeout' : e.message }
  } finally {
    clearTimeout(timer)
  }
}

export const bar = (persen, len = 10) => {
  const p = Math.max(0, Math.min(1, persen))
  const isi = Math.round(p * len)
  return '█'.repeat(isi) + '░'.repeat(len - isi)
}

// Warna/emoji menurut latensi: hijau < 60ms, kuning < 150ms, merah di atasnya
export const nilaiLatensi = (ms) => (ms == null ? '⚫' : ms < 60 ? '🟢' : ms < 150 ? '🟡' : ms < 300 ? '🟠' : '🔴')

export const mutuLatensi = (ms) =>
  ms == null ? 'tidak terukur' : ms < 40 ? 'SANGAT BAIK' : ms < 80 ? 'BAIK' : ms < 150 ? 'CUKUP' : ms < 300 ? 'TERASA LAMBAT' : 'BURUK'

export default { tcpSatu, tcpUji, httpUji, unduhUji, unggahUji, hostDari, bar, nilaiLatensi, mutuLatensi }