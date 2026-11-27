// Metrik server untuk tampilan panel (.status, .ping, dsb).
// Penting di hosting panel: angka os.totalmem() adalah RAM mesin induk, bukan
// kuota container, jadi cgroup diprioritaskan lebih dulu.

import os from 'os'
import fs from 'fs'

export const bacaFile = (file) => {
  try {
    return fs.readFileSync(file, 'utf8').trim()
  } catch {
    return null
  }
}

export const bytes = (n) => {
  if (!Number.isFinite(n) || n <= 0) return '0 B'
  const unit = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = n
  while (v >= 1024 && i < unit.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${unit[i]}`
}

export const formatUptime = (detik) => {
  const d = Math.floor(detik / 86400)
  const h = Math.floor((detik % 86400) / 3600)
  const m = Math.floor((detik % 3600) / 60)
  const s = Math.floor(detik % 60)
  if (d) return `${d}d ${h}h`
  if (h) return `${h}h ${m}m`
  if (m) return `${m}m ${s}s`
  return `${s}s`
}

export function ipv4() {
  const daftar = []
  for (const isi of Object.values(os.networkInterfaces()).flat()) {
    if (isi && isi.family === 'IPv4' && !isi.internal) daftar.push(isi.address)
  }
  return daftar
}

// Batas resource dari cgroup v2 (fallback v1) — ini yang dipakai panel untuk nagih kuota
export function batasCgroup() {
  const out = { versi: null, memLimit: null, memPakai: null, cpuLimit: null, throttled: null }

  const v2max = bacaFile('/sys/fs/cgroup/memory.max')
  const v2now = bacaFile('/sys/fs/cgroup/memory.current')
  if (v2max || v2now) {
    out.versi = 'v2'
    if (v2max && v2max !== 'max') out.memLimit = Number(v2max)
    if (v2now) out.memPakai = Number(v2now)
    const [quota, period] = (bacaFile('/sys/fs/cgroup/cpu.max') || '').split(/\s+/)
    if (quota && quota !== 'max') out.cpuLimit = +(Number(quota) / Number(period)).toFixed(2)
    out.throttled = Number((bacaFile('/sys/fs/cgroup/cpu.stat') || '').match(/nr_throttled (\d+)/)?.[1] || 0)
    return out
  }

  const v1usage = bacaFile('/sys/fs/cgroup/memory/memory.usage_in_bytes')
  if (v1usage) {
    out.versi = 'v1'
    out.memPakai = Number(v1usage)
    const n = Number(bacaFile('/sys/fs/cgroup/memory/memory.limit_in_bytes'))
    if (Number.isFinite(n) && n > 0 && n < 1e15) out.memLimit = n
    const quota = Number(bacaFile('/sys/fs/cgroup/cpu/cpu.cfs_quota_us'))
    const period = Number(bacaFile('/sys/fs/cgroup/cpu/cpu.cfs_period_us'))
    if (quota > 0 && period > 0) out.cpuLimit = +(quota / period).toFixed(2)
  }
  return out
}

export function memori() {
  const cg = batasCgroup()
  const totalHost = os.totalmem()
  const pakaiHost = totalHost - os.freemem()
  const total = cg.memLimit || totalHost
  const pakai = cg.memPakai ?? pakaiHost
  return {
    total,
    pakai,
    persen: total ? Math.min(100, (pakai / total) * 100) : 0,
    sumber: cg.memLimit ? `cgroup ${cg.versi}` : 'host',
    limitCpu: cg.cpuLimit || os.cpus().length,
    throttled: cg.throttled,
  }
}

export function pakaiDisk(folder = process.cwd()) {
  try {
    const s = fs.statfsSync(folder)
    const total = Number(s.blocks) * Number(s.bsize)
    const bebas = Number(s.bavail ?? s.bfree) * Number(s.bsize)
    if (!total) return null
    return { total, bebas, pakai: total - bebas, persen: ((total - bebas) / total) * 100 }
  } catch {
    return null
  }
}

// % CPU dari delta /proc/stat. Selain Linux (atau tanpa /proc/stat) mengembalikan null.
export async function pakaiCpu(ms = 400) {
  const awal = bacaFile('/proc/stat')
  if (!awal) return null
  const bagi = (isi) => {
    const kolom = isi.split('\n')[0].trim().split(/\s+/).slice(1).map(Number)
    return { idle: kolom[3] + (kolom[4] || 0), total: kolom.reduce((a, b) => a + b, 0) }
  }
  const a = bagi(awal)
  await new Promise((r) => setTimeout(r, ms))
  const akhir = bacaFile('/proc/stat')
  if (!akhir) return null
  const b = bagi(akhir)
  const selisih = b.total - a.total
  if (selisih <= 0) return null
  return Math.max(0, Math.min(100, +(((selisih - (b.idle - a.idle)) / selisih) * 100).toFixed(1)))
}

export function identitas() {
  const cpu = os.cpus() || []
  return {
    host: os.hostname() || 'server',
    tipe: os.type(),
    os: `${os.platform()} ${os.release()}`,
    arch: os.arch(),
    node: process.version,
    pid: process.pid,
    ip: ipv4(),
    cores: cpu.length,
    cpuModel: (cpu[0]?.model || 'unknown').replace(/\s+/g, ' ').trim(),
    load: os.loadavg().map((v) => Number(v).toFixed(2)),
    uptimePanel: os.uptime(),
    uptimeBot: process.uptime(),
  }
}

export default { bacaFile, bytes, formatUptime, ipv4, batasCgroup, memori, pakaiDisk, pakaiCpu, identitas }