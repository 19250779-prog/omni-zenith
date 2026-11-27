/**
 * Omni Zenith — alat jaringan & teknis.
 * Pakai modul bawaan Node (dns, tls, net) jadi nggak perlu dependency baru.
 *
 * PENTING (keamanan): request keluar (httpheaders/latency/tlscheck) cuma boleh
 * ke host publik. Bot jalan di panel hosting, jadi alamat privat/loopback
 * (10.x, 192.168.x, 127.x, ::1, metadata cloud 169.254.x) diblok biar nggak
 * dipakai ngintip jaringan internal server.
 */

import dns from 'node:dns/promises'
import net from 'node:net'
import tls from 'node:tls'

const MONO = (s) => '```' + s + '```'
const BATAS = 3500
const TIME_OUT = 12000

function potong(s) {
  return s.length > BATAS ? `${s.slice(0, BATAS)}\n… _(dipotong)_` : s
}

const IPv4 = (s) => /^(?:\d{1,3}\.){3}\d{1,3}$/.test(s) && s.split('.').every((b) => Number(b) <= 255)

function ipv4KeAngka(ip) {
  return ip.split('.').reduce((acc, b) => acc * 256 + Number(b), 0)
}
function angkaKeIpv4(n) {
  return [24, 16, 8, 0].map((geser) => Math.floor(n / 2 ** geser) % 256).join('.')
}

export function kelasPrivat(ip) {
  if (IPv4(ip)) {
    const oktet = ip.split('.').map(Number)
    if (oktet[0] === 10) return ' privat kelas A (RFC 1918)'
    if (oktet[0] === 172 && oktet[1] >= 16 && oktet[1] <= 31) return ' privat (RFC 1918)'
    if (oktet[0] === 192 && oktet[1] === 168) return ' privat (RFC 1918)'
    if (oktet[0] === 127) return ' loopback (alamat itu sendiri)'
    if (oktet[0] === 169 && oktet[1] === 254) return ' link-local / metadata cloud (APIPA)'
    if (oktet[0] === 100 && oktet[1] >= 64 && oktet[1] <= 127) return ' CGNAT (shared operator)'
    if (oktet[0] >= 224 && oktet[0] <= 239) return ' multicast'
    if (oktet[0] >= 240) return ' reserved (eksperimen/broadcast)'
    if (oktet[0] === 0) return ' reserved (network ini)'
    return ''
  }
  const c = ip.toLowerCase()
  if (c === '::1') return ' loopback IPv6'
  if (c.startsWith('fe80')) return ' link-local IPv6'
  if (c.startsWith('fc') || c.startsWith('fd')) return ' privat IPv6 (ULA)'
  if (c.startsWith('ff')) return ' multicast IPv6'
  return ''
}

// Semua nama host dicek resolusinya sebelum konek (anti DNS rebound ke intranet)
export async function tujuanAman(host) {
  const bersihin = host.replace(/^\[|\]$/g, '')
  if (IPv4(bersihin) || /^\d+/.test(bersihin)) {
    const alasan = kelasPrivat(bersihin)
    if (alasan) throw new Error(`Alamat ${bersihin}${alasan} nggak boleh dicek dari bot.`)
    return { host: bersihin, ip: [bersihin] }
  }
  if (!/^[a-z0-9.-]+$/i.test(bersihin)) throw new Error('Nama host nggak valid.')
  const ip = await dns.resolve4(bersihin).catch(() => [])
  const ipv6 = ip.length ? [] : await dns.resolve6(bersihin).catch(() => [])
  const semua = [...ip, ...ipv6]
  if (!semua.length) throw new Error(`Domain ${bersihin} nggak resolve ke IP apa pun (_typo_ atau DNS-nya mati).`)
  const privat = semua.find((a) => kelasPrivat(a))
  if (privat) throw new Error(`Domain ${bersihin} resolve ke alamat${kelasPrivat(privat)} — diblok buat proteksi server bot.`)
  return { host: bersihin, ip: semua }
}

function normalUrl(input) {
  const mentah = (input || '').trim()
  if (!mentah) throw new Error('URL/domainnya mana?')
  const denganProtokol = /^https?:\/\//i.test(mentah) ? mentah : `https://${mentah}`
  let u
  try {
    u = new URL(denganProtokol)
  } catch {
    throw new Error('URL/domainnya nggak valid.')
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Cuma http/https yang boleh dicek.')
  return { url: u.toString(), host: u.hostname, port: u.port ? Number(u.port) : u.protocol === 'http:' ? 80 : 443 }
}

// dipakai plugin lain (linkinfo, riset) biar satu jalan buat ambil HTML/bytes dengan aman.
// Redirect diikuti manual (maks 5 lompatan) dan tiap host baru dicek dulu —
// kalau ikut `redirect: 'follow'` milik undici, situs luar bisa ngarahin bot ke intranet.
export async function unduhAman(input, { timeout = TIME_OUT, headers = {}, maksByte = 3_000_000, lompatan = 5 } = {}) {
  const kerangka = {
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36',
    accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    ...headers,
  }
  let url = normalUrl(input).url
  const lompatanCatat = []
  const mulai = Date.now()
  let res
  for (let i = 0; i <= lompatan; i++) {
    await tujuanAman(new URL(url).hostname)
    res = await fetch(url, { method: 'GET', redirect: 'manual', headers: kerangka, signal: AbortSignal.timeout(timeout) })
    const kode = res.status
    if (kode >= 300 && kode < 400) {
      const arah = res.headers.get('location')
      res.body?.cancel?.().catch(() => {})
      if (!arah) break
      const berikutnya = new URL(arah, url)
      if (berikutnya.hostname === new URL(url).hostname && berikutnya.href === url) break
      lompatanCatat.push(`${new URL(url).pathname} → ${berikutnya.href}`)
      url = berikutnya.href
      continue
    }
    break
  }
  const byte = Buffer.from(await res.arrayBuffer())
  if (byte.length > maksByte) {
    res.body?.cancel?.().catch(() => {})
    throw new Error(`Halaman terlalu besar (${Math.round(byte.length / 1024 / 1024)} MB), maks ${Math.round(maksByte / 1024 / 1024)} MB.`)
  }
  return {
    res,
    byte,
    teks: byte.toString('utf8'),
    urlAkhir: url,
    status: res.status,
    ms: Date.now() - mulai,
    header: Object.fromEntries(res.headers),
    lompatan: lompatanCatat,
  }
}

/* ================= data statis ================= */
const STATUS_HTTP = {
  100: 'Continue — server siap menerima lanjutan request',
  101: 'Switching Protocols — naik ke WebSocket/protokol lain',
  200: 'OK — request berhasil',
  201: 'Created — resource baru berhasil dibuat',
  202: 'Accepted — diterima tapi belum diproses selesai (async)',
  204: 'No Content — sukses tapi isi kosong',
  206: 'Partial Content — server dukung resume/range download',
  301: 'Moved Permanently — URL pindah permanen (cek header Location)',
  302: 'Found — redirect sementara',
  303: 'See Other — ambil hasil di URL lain (habis POST)',
  304: 'Not Modified — cache masih valid, nggak dikasih isi baru',
  307: 'Temporary Redirect — method (mis. POST) tetap dipakai',
  308: 'Permanent Redirect — pindah permanen, method dipertahankan',
  400: 'Bad Request — request nggak ngerti server (payload rusak)',
  401: 'Unauthorized — butuh login/API key',
  403: 'Forbidden — jelas-jelas ditolak, walau sudah login',
  404: 'Not Found — path/resource nggak ada',
  405: 'Method Not Allowed — method (GET/POST) nggak didukung path itu',
  406: 'Not Acceptable — server nggak punya versi konten yang diminta',
  408: 'Request Timeout — server capek nunggu',
  409: 'Conflict — tabrakan state (mis. duplikat data)',
  410: 'Gone — resource dihapus permanen',
  413: 'Payload Too Large — kirim file kegedean',
  415: 'Unsupported Media Type — format body nggak diterima',
  429: 'Too Many Requests — kena rate limit, tunggu lalu retry',
  500: 'Internal Server Error — bug di sisi server',
  501: 'Not Implemented — server nggak support fitur yang diminta',
  502: 'Bad Gateway — respons dari upstream nggak valid (proxy ngambek)',
  503: 'Service Unavailable — server penuh/maintenance',
  504: 'Gateway Timeout — upstream terlalu lama, proxy mutusin',
  505: 'HTTP Version Not Supported',
}

const MIME_BAWAAN = {
  html: 'text/html; charset=utf-8', htm: 'text/html', txt: 'text/plain', md: 'text/markdown',
  css: 'text/css', csv: 'text/csv', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  xml: 'application/xml', yaml: 'application/x-yaml', yml: 'application/x-yaml',
  pdf: 'application/pdf', zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar', gz: 'application/gzip', epub: 'application/epub+zip',
  apk: 'application/vnd.android.package-archive', exe: 'application/x-msdownload',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif', bmp: 'image/bmp',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav', aac: 'audio/aac', opus: 'audio/ogg',
  mp4: 'video/mp4', m4v: 'video/mp4', mkv: 'video/x-matroska', webm: 'video/webm', mov: 'video/quicktime', avi: 'video/x-msvideo',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
}

/* ================= handler per command ================= */
async function httpHeaders(input) {
  const { url, host } = normalUrl(input)
  await tujuanAman(host)
  const mulai = Date.now()
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36' },
    signal: AbortSignal.timeout(TIME_OUT),
  })
  const baris = [`HTTP/${res.status} ${res.statusText}`, `⏱️ ${Date.now() - mulai} ms`, `🔗 ${res.url}`]
  for (const [k, v] of res.headers) baris.push(`${k}: ${v.length > 160 ? `${v.slice(0, 160)}…` : v}`)
  res.body?.cancel?.().catch(() => {})
  return baris.join('\n')
}

const PENYELESAI_DNS = {
  a: (h) => dns.resolve4(h).then((r) => r.map((ip) => `A      ${ip}`)),
  aaaa: (h) => dns.resolve6(h).then((r) => r.map((ip) => `AAAA   ${ip}`)),
  mx: (h) => dns.resolveMx(h).then((r) => r.map((x) => `MX     prio ${x.priority} → ${x.exchange}`)),
  txt: (h) => dns.resolveTxt(h).then((r) => r.map((x) => `TXT    ${x.join('')}`)),
  ns: (h) => dns.resolveNs(h).then((r) => r.map((x) => `NS     ${x}`)),
  cname: (h) => dns.resolveCname(h).then((r) => r.map((x) => `CNAME  ${x}`)),
  soa: (h) => dns.resolveSoa(h).then((r) => [
    `SOA master=${r.primary} email=${r.serial ? r.email : '-'} serial=${r.serial} refresh=${r.refresh}s retry=${r.retry}s expire=${r.expire}s min=${r.minimum}s`,
  ]),
  srv: (h) => dns.resolveSrv(h).then((r) => r.map((x) => `SRV    ${x.priority}/${x.weight} → ${x.name}:${x.port}`)),
  caa: (h) => dns.resolveCaa(h).then((r) => r.map((x) => `CAA    flags=${x.flags} ${x.property}="${x.value}"`)),
  ptr: (h) => dns.reverse(h).then((r) => r.map((x) => `PTR    ${x}`)),
}

async function dnsRecord(input) {
  const [nama, jenis = 'a'] = (input || '').trim().split(/\s+/)
  if (!nama) throw new Error('Contoh: `.dnsrecord example.com mx`')
  const penutup = nama.replace(/\.+$/, '')
  const resolver = PENYELESAI_DNS[jenis.toLowerCase()]
  if (!resolver) throw new Error(`Jenis "${jenis}" nggak dikenal. Pilihan: ${Object.keys(PENYELESAI_DNS).join(', ')}`)
  const hasil = await resolver(['a', 'aaaa', 'mx', 'txt', 'ns', 'cname', 'soa', 'srv', 'caa'].includes(jenis.toLowerCase()) ? penutup : nama)
  if (!hasil.length) return `Nggak ada record ${jenis.toUpperCase()} buat ${penutup}.`
  return `🌐 ${penutup} • ${jenis.toUpperCase()}\n\n${hasil.join('\n')}`
}

function tanyaiSocket(host, port, payload) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port })
    let data = ''
    socket.setTimeout(15000)
    socket.on('data', (c) => { data += c.toString('utf8') })
    socket.on('timeout', () => { socket.destroy(); resolve(data) })
    socket.on('error', reject)
    socket.on('close', () => resolve(data))
    socket.write(payload)
  })
}

async function whois(input) {
  const domain = (input || '').trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0].toLowerCase()
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) throw new Error('Format domainnya mana? Contoh: `.whois example.com`')
  const tld = domain.split('.').pop()
  const iana = await tanyaiSocket('whois.iana.org', 43, `${domain}\r\n`)
  const server = /refer\s*:\s*(\S+)/i.exec(iana)?.[1]
  if (!server) return potong(iana || `Whois nggak ngasih referral buat .${tld} (mungkin TLD-nya nggak dibuka ke publik).`)
  const isi = await tanyaiSocket(server.replace(/^whois:/, '').replace(/^\/\//, '') || `whois.nic.${tld}`, 43, `${domain}\r\n`)
  const ambil = (pola) => isi.match(pola)?.[1]?.trim()
  const ringkas = [
    `🔎 *${domain}*`,
    `Registrar   : ${ambil(/Registrar(?:\s*Name)?\s*:\s*(.+)/i) || '-'}`,
    `Dibuat      : ${ambil(/(?:Create[dD]|Creation Date|Registered)\s*:\s*(.+)/i) || '-'}`,
    `Kadaluarsa  : ${ambil(/(?:Registry )?(?:Expir\w*|Expiration Date|Expires|Expires On)\s*:\s*(.+)/i) || '-'}`,
    `Diperbarui  : ${ambil(/Updated(?: Date)?\s*:\s*(.+)/i) || '-'}`,
    `Status      : ${ambil(/Domain Status\s*:\s*(.+)/i) || ambil(/Status\s*:\s*(.+)/i) || '-'}`,
    `Nameserver  : ${[...isi.matchAll(/(?:Name Server|nserver)\s*:\s*(\S+)/gi)].slice(0, 4).map((m) => m[1]).join(', ') || '-'}`,
    `DNSSEC      : ${ambil(/DNSSEC\s*:\s*(.+)/i) || '-'}`,
  ].join('\n')
  return `${ringkas}\n\n_Sumber: whois ${server} (data registrant disensor oleh registry)._`
}

function ipClass(input) {
  const alamat = (input || '').trim().split(/\s+/)[0]
  const v6 = alamat.includes(':')
  if (!v6 && !IPv4(alamat)) throw new Error('Itu bukan IP. Contoh: `.ipclass 8.8.8.8` atau `.ipclass 2001:4860:4860::8888`')
  const oktet = IPv4(alamat) ? alamat.split('.').map(Number) : null
  const kelas = oktet ? (oktet[0] < 128 ? 'A' : oktet[0] < 192 ? 'B' : oktet[0] < 224 ? 'C' : oktet[0] < 240 ? 'D (multicast)' : 'E (eksperimen)') : '-'
  const bagian = IPv4(alamat) ? `${oktet[0]}.${oktet[1]}.${oktet[2]}.x` : `${alamat.split(':').slice(0, 3).join(':')}:… (prefix)`
  return [
    `📮 *${alamat}*`,
    `Versi       : ${v6 ? 'IPv6 (128-bit)' : 'IPv4 (32-bit)'}`,
    `Kelas       : ${kelas}${kelas === 'A' ? ' (catatan: kelas A/B/C udah usang, sekarang cuma CIDR yang ngaruh)' : ''}`,
    `Prefix      : ${bagian}`,
    `Desimal     : ${v6 ? '-' : ipv4KeAngka(alamat)}`,
    `Jangkauan   : ${v6 ? 'global' : IPv4(alamat) && oktet[0] < 224 ? (kelasPrivat(alamat) ? 'lokal/privat — nggak bisa diakses dari internet' : 'global/publik') : 'sesuai golongan'}`,
    `Sifat       : ${kelasPrivat(alamat).trim() || 'publik (bisa diroute di internet)'}`,
  ].join('\n')
}

function hitungSubnet(input) {
  const bagian = (input || '').trim().split(/\s+/)
  if (!bagian.length) throw new Error('Contoh: `.subnet 192.168.1.10/24` atau `.subnet 192.168.1.10 255.255.255.0`')

  let ip = bagian[0]
  let prefix

  if (ip.includes('/')) {
    const [alamat, p] = ip.split('/')
    ip = alamat
    prefix = Number(p)
  } else if (bagian[1] && IPv4(bagian[1])) {
    // netmask klasik → prefix: hitung bit 1 dari kiri, sisanya harus 0
    const angka = ipv4KeAngka(bagian[1])
    prefix = 0
    while (prefix < 32 && ((angka >>> (31 - prefix)) & 1) === 1) prefix++
    const sisa = prefix === 32 ? 0 : (angka << prefix) >>> 0
    if (sisa !== 0) throw new Error('Netmask-nya nggak kontigu (mis. 255.0.255.0). Pakai CIDR aja: 192.168.1.0/24')
  } else {
    prefix = 24
  }
  if (!IPv4(ip)) throw new Error('IP-nya belum bener. Contoh: `.subnet 192.168.1.10/24`')
  if (!(prefix >= 0 && prefix <= 32)) throw new Error('Prefix CIDR harus 0–32.')

  const angka = ipv4KeAngka(ip)
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0
  const network = (angka & mask) >>> 0
  const broadcast = (network | (~mask >>> 0)) >>> 0
  const total = 2 ** (32 - prefix)
  const bisaDipakai = prefix >= 31 ? total : Math.max(total - 2, 0)

  return [
    `🧮 *Perhitungan subnet ${ip}/${prefix}*`,
    `Network     : ${angkaKeIpv4(network)}/${prefix}`,
    `Netmask     : ${angkaKeIpv4(mask)}  (wildcard ${angkaKeIpv4(~mask >>> 0)})`,
    `Host pertama: ${prefix >= 31 ? angkaKeIpv4(network) : angkaKeIpv4(network + 1)}`,
    `Host terakhir: ${prefix >= 31 ? angkaKeIpv4(broadcast) : angkaKeIpv4(broadcast - 1)}`,
    `Broadcast   : ${angkaKeIpv4(broadcast)}`,
    `Total IP    : ${total.toLocaleString('id-ID')}  (yang bisa dipakai ${bisaDipakai.toLocaleString('id-ID')})`,
    `Alamat lu   : ${ip} → ${ip === angkaKeIpv4(network) ? 'network address' : ip === angkaKeIpv4(broadcast) ? 'broadcast address' : 'host di dalam rentang ini'}`,
    `Catatan     : ${kelasPrivat(ip).trim() || 'range publik'}`,
  ].join('\n')
}

function mimeInfo(input) {
  const mentah = (input || '').trim().split(/\s+/)[0].replace(/^\.?/, '').toLowerCase()
  const ekstensi = mentah.includes('.') ? mentah.split('.').pop() : mentah
  const tipe = MIME_BAWAAN[ekstensi]
  if (!tipe) return `Ekstensi .${ekstensi} nggak ada di tabel bot.\n\nContoh yang dikenal: ${Object.keys(MIME_BAWAAN).slice(0, 18).join(', ')}…`
  const [utama, sub] = tipe.split(';')[0].split('/')
  return `📎 .${ekstensi} → ${tipe}\n\nKelompok   : ${utama}/${sub}\nKirim aman ke WA: ${utama === 'image' || utama === 'video' || utama === 'audio' ? 'ya' : 'lewat dokumen'}`
}

async function ujiLatensi(input) {
  const mentah = (input || '').trim()
  if (!mentah) throw new Error('Contoh: `.latency google.com` atau `.latency https://api.example.com`')
  const { host, url, port } = normalUrl(mentah.split(/\s+/)[0])
  await tujuanAman(host)

  const mulai = Date.now()
  const tcp = await new Promise((resolve, reject) => {
    const s = net.connect({ host, port, timeout: 8000 })
    s.on('connect', () => { const ms = Date.now() - mulai; s.destroy(); resolve(ms) })
    s.on('timeout', () => { s.destroy(); reject(new Error('TCP timeout 8 detik')) })
    s.on('error', (e) => reject(new Error(`TCP gagal: ${e.code || e.message}`)))
  })

  const garis = [`📡 *${host}:${port}*`, `TCP connect : ${tcp} ms ${tcp < 50 ? '🟢' : tcp < 200 ? '🟡' : '🔴'}`]
  try {
    const awal = Date.now()
    const res = await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(TIME_OUT) })
    garis.push(`HTTPS status: ${res.status}`)
    garis.push(`Total RTT   : ${Date.now() - awal} ms`)
    res.body?.cancel?.().catch(() => {})
  } catch (e) {
    garis.push(`HTTPS       : gagal (${String(e?.message).slice(0, 60)})`)
  }
  return garis.join('\n')
}

function cekTls(input) {
  const [host, port = '443'] = (input || '').trim().replace(/^https:\/\//i, '').split(/[\s:]/)
  if (!host) throw new Error('Contoh: `.tlscheck example.com`')
  return tujuanAman(host).then(() => new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port: Number(port) || 443, servername: host, timeout: 12000, rejectUnauthorized: false })
    socket.on('error', (e) => reject(new Error(`TLS gagal: ${e.code || e.message}`)))
    socket.setTimeout(12000, () => { socket.destroy(); reject(new Error('TLS timeout 12 detik')) })
    socket.on('secureConnect', () => {
      const cert = socket.getPeerCertificate()
      const sisa = Math.floor((new Date(cert.valid_to).getTime() - Date.now()) / 86400000)
      const info = [
        `🔐 *${host}:${port}*`,
        `Protokol    : ${socket.getProtocol()}`,
        `Cipher      : ${socket.getCipher()?.name} (${socket.getCipher()?.version})`,
        `Issued to   : ${cert.subject?.CN || cert.subject?.O || '-'}`,
        `Issuer      : ${cert.issuer?.CN || cert.issuer?.O || '-'}`,
        `Berlaku     : ${cert.valid_from} → ${cert.valid_to}`,
        `Sisa        : ${sisa} hari ${sisa < 0 ? '⛔ udah kadaluarsa' : sisa < 21 ? '🟡 mending renew' : '🟢 aman'}`,
        `SAN         : ${(cert.subjectaltname || '-').split(', ').slice(0, 6).join(', ')}`,
        `Serial      : ${cert.serialNumber || '-'}`,
        `Fingerprint : ${cert.sha256 || cert.fingerprint || '-'}`,
        `Terverifikasi CA publik: ${socket.authorized ? 'ya ✅' : `nggak ⚠️ (${socket.authorizationError})`}`,
      ].join('\n')
      socket.destroy()
      resolve(info)
    })
  }))
}

/* ================= webtech (tebak teknologi situs) ================= */
const ATURAN_HEADER = [
  ['server', /cloudflare/i, 'Cloudflare', 'CDN / proxy'],
  ['server', /nginx/i, 'Nginx', 'Web server'],
  ['server', /apache|openresty/i, 'Apache / OpenResty', 'Web server'],
  ['server', /litespeed/i, 'LiteSpeed', 'Web server'],
  ['server', /caddy/i, 'Caddy', 'Web server'],
  ['server', /microsoft-iis|httpsrv/i, 'Microsoft IIS', 'Web server'],
  ['server', /gunicorn|uvicorn|waitress|werkzeug/i, 'Python (WSGI/ASGI)', 'Backend'],
  ['server', /traefik/i, 'Traefik', 'Reverse proxy'],
  ['server', /squid|varnish|ats/i, 'Cache reverse proxy', 'Infra'],
  ['x-powered-by', /.+/, null, 'Backend'],
  ['cf-ray', /.+/, 'Cloudflare', 'CDN / DNS'],
  ['cf-cache-status', /.+/, 'Cloudflare', 'CDN cache'],
  ['x-vercel-id', /.+/, 'Vercel', 'Hosting'],
  ['x-vercel-cache', /.+/, 'Vercel', 'Edge cache'],
  ['x-nextjs-cache', /.+/, 'Next.js', 'Framework'],
  ['x-nf-request-id', /.+/, 'Netlify', 'Hosting'],
  ['x-gae-request-id', /.+/, 'Google App Engine', 'Hosting'],
  ['x-amz-cf-id', /.+/, 'AWS CloudFront', 'CDN'],
  ['x-amz-request-id', /.+/, 'Amazon S3', 'Hosting'],
  ['x-served-by', /.+/, 'Fastly', 'CDN'],
  ['x-nitro-prerender', /.+/, 'Nuxt Nitro', 'Framework'],
  ['platform-host', /.+/, 'Cloudflare Pages', 'Hosting'],
  ['set-cookie', /wordpress|wp-settings|woocommerce/i, 'WordPress', 'CMS'],
  ['set-cookie', /PHPSESSID/i, 'PHP (session)', 'Backend'],
  ['set-cookie', /laravel_session|xsrf-token/i, 'Laravel', 'Backend framework'],
  ['set-cookie', /ci_session|codeigniter_/i, 'CodeIgniter', 'Backend framework'],
  ['set-cookie', /jsessionid|jolicious/i, 'Java (Servlet/JSP)', 'Backend'],
  ['set-cookie', /_shopify|secure_customer_sig|_servlet_container/i, 'Shopify', 'E-commerce'],
  ['set-cookie', /_django|django_/i, 'Django', 'Backend framework'],
  ['set-cookie', /express|railsgreet/i, 'Node / Rails (kemungkinan)', 'Backend'],
  ['x-drupal-cache', /.+/, 'Drupal', 'CMS'],
  ['x-generator', /.+/, null, 'CMS / builder'],
  ['content-generator', /.+/, null, 'Static site generator'],
  ['x-aspnet-version', /.+/, 'ASP.NET', 'Backend'],
  ['x-payload-host', /.+/, null, 'Hosting'],
  ['host', /^i0\.wpcomstaged\.com$/i, 'WordPress.com', 'Hosting'],
]

const ATURAN_HTML = [
  [/wp-content|wp-includes|\/wp-json|wp-super-cache/i, 'WordPress', 'CMS'],
  [/<meta[^>]+generator[^>]+wordpress/i, 'WordPress', 'CMS'],
  [/elementor/i, 'Elementor', 'Page builder'],
  [/woocommerce/i, 'WooCommerce', 'E-commerce'],
  [/\bjoomla|\/media\/jui\/|com_content/i, 'Joomla', 'CMS'],
  [/<meta[^>]+generator[^>]+drupal|drupal-settings/i, 'Drupal', 'CMS'],
  [/generator"[^>]+wix\.com|wixstatic|wix\.com\/_partials/i, 'Wix', 'Website builder'],
  [/squarespace|static1\.squarespace\.com/i, 'Squarespace', 'Website builder'],
  [/(?:blogspot|generator"[^>]+blogger)/i, 'Blogger', 'CMS'],
  [/\bghost(?:-\w+)?\.js|\/content\/themes\//i, 'Ghost', 'CMS / blog'],
  [/_next\/static|__NEXT_DATA__|next\/head/i, 'Next.js', 'Framework frontend'],
  [/_nuxt|__NUXT__|nuxt/i, 'Nuxt / Vue', 'Framework frontend'],
  [/ng-version="([\d.]+)"/i, 'Angular', 'Framework frontend'],
  [/(?:data-reactroot|react\.(?:production|dev)|react@\d)/i, 'React', 'Framework frontend'],
  [/(?:vue(?:\.-)?(?:runtime-)?(?:global|prod|min)|v-cloak|__VUE__)/i, 'Vue.js', 'Framework frontend'],
  [/(?:svelte|astro)/i, 'Svelte / Astro', 'Framework frontend'],
  [/(?:jquery[\w.-]*?(\d+\.\d+\.\d+))/i, 'jQuery', 'Library JS'],
  [/(?:bootstrap[\w.-]*?(\d+\.\d+\.\d+)|bootstrap\.min\.css)/i, 'Bootstrap', 'CSS framework'],
  [/tailwindcss|tailwind\.(?:min\.)?css/i, 'Tailwind CSS', 'CSS framework'],
  [/(?:materialize\.min\.css|mdl)/i, 'Materialize / MDL', 'CSS framework'],
  [/font-?awesome|fa-.*\.woff/i, 'Font Awesome', 'Ikon'],
  [/fonts\.googleapis\.com|fonts\.gstatic\.com/i, 'Google Fonts', 'Tipografi'],
  [/googletagmanager\.com|gtag\(|google-analytics\.com\/analytics\.js/i, 'Google Analytics / Tag Manager', 'Analitik'],
  [/(?:fbq\(|connect\.facebook\.net\/.*fbevents|facebook pixel)/i, 'Meta (Facebook) Pixel', 'Tracking iklan'],
  [/(?:tiktagw|analytics\.tiktok\.com|ttq\.)/i, 'TikTok Pixel', 'Tracking iklan'],
  [/hotjar\.com/i, 'Hotjar', 'Heatmap / UX analitik'],
  [/(?:matomo|piwik)\.js/i, 'Matomo / Piwik', 'Analitik'],
  [/plausible\.io/i, 'Plausible', 'Analitik ringan'],
  [/(?:@sentry|sentry\.browser|cdn\.segment\.com)/i, 'Sentry / Segment', 'Monitoring'],
  [/google\.com\/recaptcha|grecaptcha/i, 'Google reCAPTCHA', 'Anti-bot'],
  [/(?:cdn-cgi\/challenge-platform|turnstile|hcaptcha)/i, 'Cloudflare Turnstile / hCaptcha', 'Anti-bot'],
  [/(?:js\.stripe\.com|stripe\.js)/i, 'Stripe', 'Pembayaran'],
  [/(?:paypalobjects|paypal\.com\/checkout)/i, 'PayPal', 'Pembayaran'],
  [/(?:midtrans|xendit|snap\.veritrans|i paying|xendit)/i, 'Gateway lokal (Midtrans/Xendit)', 'Pembayaran'],
  [/(?:tawk\.to|crisp\.chat|intercom\.io|livechatinc|zendesk)/i, 'Live chat widget', 'Customer support'],
  [/(?:cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com)/i, 'CDN publik (JS/CSS)', 'Aset'],
  [/(?:application\/ld\+json|schema\.org)/i, 'Structured data (Schema.org)', 'SEO'],
  [/rel="canonical"/i, 'Canonical link', 'SEO'],
  [/manifest(?:\.json|\.webmanifest)|apple-mobile-web-app/i, 'PWA / manifest', 'Mobile'],
  [/(?:sw\.js|serviceWorker\.register)/i, 'Service worker', 'Offline / caching'],
  [/(?:<noscript>)/i, 'Fallback noscript', 'Aksesibilitas'],
]

// judul/description sering datang dengan entity HTML (&amp;, &#8211;)
function bersihinTeks(s) {
  return String(s || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(nbsp|amp|lt|gt|quot|apos);/gi, (c) => ({ nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[c.slice(1, -1).toLowerCase()])
    .replace(/\s+/g, ' ')
    .trim()
}

async function tebakTeknologi(input) {
  const { url, host } = normalUrl(String(input || '').trim().split(/\s+/)[0])
  await tujuanAman(host)
  const mulai = Date.now()
  const res = await fetch(url, {
    redirect: 'follow',
    headers: {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36',
      accept: 'text/html,application/xhtml+xml',
      'accept-language': 'id,en;q=0.8',
    },
    signal: AbortSignal.timeout(TIME_OUT),
  })
  const html = (await res.text().catch(() => '')).slice(0, 500000)
  if (!html) throw new Error(`Halaman ${res.url} kosong / nggak bisa dibaca bot.`)

  const temuan = new Map()
  const catat = (nama, kategori, bukti) => {
    if (!nama) return
    const kunci = nama.toLowerCase()
    if (!temuan.has(kunci)) temuan.set(kunci, { nama, kategori, bukti })
  }

  for (const [header, pola, tetap, kategori] of ATURAN_HEADER) {
    const nilai = res.headers.get(header)
    if (!nilai || !pola.test(nilai)) continue
    catat(tetap || `${header}: ${nilai.slice(0, 45)}`, kategori, `${header}: ${nilai.slice(0, 70)}`)
  }

  for (const [pola, nama, kategori] of ATURAN_HTML) {
    const cocok = pola.exec(html)
    if (!cocok) continue
    // grup tangkapan pertama = versi, kalau polanya emang nyantumin
    catat(cocok[1] ? `${nama} ${cocok[1]}` : nama, kategori, 'pola di HTML')
  }

  const generatorMeta = /<meta[^>]+name=["']generator["'][^>]+content=["']([^"']{1,70})["']/i.exec(html)?.[1]
  if (generatorMeta) catat(`Generator: ${generatorMeta}`, 'CMS / builder', 'meta generator')

  const judul = /<title[^>]*>([\s\S]{1,180}?)<\/title>/i.exec(html)?.[1]?.trim()
  const bahasa = /<html[^>]+lang=["']([^"']{2,12})["']/i.exec(html)?.[1]
  const deskripsi = /<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,160})["']/i.exec(html)?.[1]
  const charset = /<meta[^>]+charset=["']?([\w-]+)/i.exec(html)?.[1]
  const jumlahScript = (html.match(/<script/gi) || []).length
  const jumlahLink = (html.match(/<link/gi) || []).length
  const jumlahImg = (html.match(/<img/gi) || []).length
  const amp = /<html[^>]+amp|amp-bind|ampproject/i.test(html)
  const lazy = /loading=["']lazy/i.test(html)

  const perKategori = new Map()
  for (const t of temuan.values()) {
    const k = t.kategori || 'Lainnya'
    if (!perKategori.has(k)) perKategori.set(k, [])
    perKategori.get(k).push(t.nama)
  }

  const garis = [
    `🖥️ *webtech — ${host}*`,
    `URL aktif   : ${res.url}`,
    `Status      : ${res.status} ${res.statusText}`,
    `Waktu       : ${Date.now() - mulai} ms · HTML ${Math.round(html.length / 1024)} KB`,
    judul ? `Judul       : ${bersihinTeks(judul).slice(0, 140)}` : '',
    bahasa ? `Bahasa      : ${bahasa}` : '',
    charset ? `Encoding    : ${charset}` : '',
    deskripsi ? `Deskripsi   : ${bersihinTeks(deskripsi).slice(0, 140)}` : '',
    `Tag         : ${jumlahScript} script · ${jumlahLink} link · ${jumlahImg} img${amp ? ' · AMP' : ''}${lazy ? ' · lazy-load' : ''}`,
    '',
    temuan.size ? '*Terdeteksi:*' : '*Belum ada tanda yang kebaca* (mungkin situs JS-only / diblok bot).',
    ...[...perKategori.entries()].map(([k, daftar]) => `▪️ ${k}: ${daftar.join(', ')}`),
    '',
    '_Tebakan dari header + pola HTML. Tidak 100% akurat — CDN/custom build bisa nggak keliatan._',
  ].filter(Boolean)
  return garis.join('\n')
}

/* ================= statuslayanan (cek banyak target sekaligus) ================= */
const LAYANAN_BAWAAN = [
  ['WhatsApp', 'https://web.whatsapp.com'],
  ['Google', 'https://www.google.com'],
  ['YouTube', 'https://www.youtube.com'],
  ['Instagram', 'https://www.instagram.com'],
  ['TikTok', 'https://www.tiktok.com'],
  ['GitHub', 'https://github.com'],
  ['Cloudflare', 'https://one.one.one.one'],
  ['Telegram', 'https://telegram.org'],
  ['Discord', 'https://discord.com'],
  ['OpenAI', 'https://openai.com'],
  ['Gemini', 'https://gemini.google.com'],
  ['Play Store', 'https://play.google.com'],
]

async function cekSatuTarget(nama, target) {
  const awal = Date.now()
  try {
    const { url, host } = normalUrl(target)
    await tujuanAman(host)
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36' },
      signal: AbortSignal.timeout(10000),
    })
    res.body?.cancel?.().catch(() => {})
    const ms = Date.now() - awal
    const ikon = res.status < 400 ? '🟢' : res.status < 500 ? '🟡' : '🔴'
    return `${ikon} ${nama} — ${res.status} (${ms} ms)`
  } catch (err) {
    const pesan = String(err?.cause?.code || err?.cause?.message || err?.message || err?.name || err).slice(0, 50)
    return `🔴 ${nama} — nggak nyambung (${pesan}, ${Date.now() - awal} ms)`
  }
}

async function statusLayanan(input) {
  let target = []
  const mentah = (input || '').trim()
  if (!mentah) {
    target = LAYANAN_BAWAAN
  } else {
    for (const bagian of mentah.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)) {
      const [nama, ...sisa] = bagian.split('=')
      if (sisa.length) {
        target.push([nama.trim(), sisa.join('=').trim()])
        continue
      }
      // nama pendek ("github") boleh, dicari dulu di daftar bawaan
      const known = LAYANAN_BAWAAN.find((x) => x[0].toLowerCase() === bagian.toLowerCase() || x[1].toLowerCase().includes(bagian.toLowerCase()))
      target.push(known || [bagian.replace(/^https?:\/\//i, '').split('/')[0], bagian])
    }
  }
  if (!target.length) throw new Error('Nggak ada target yang kebaca.')
  target = target.slice(0, 25)

  const hasil = []
  // paralelas tapi sopan: 4 bersamaan biar nggak dianggap DDoS
  for (let i = 0; i < target.length; i += 4) {
    const rombongan = target.slice(i, i + 4)
    hasil.push(...await Promise.all(rombongan.map(([nama, u]) => cekSatuTarget(nama, u))))
  }

  const hidup = hasil.filter((h) => h.startsWith('🟢') || h.startsWith('🟡')).length
  const judul = mentah ? `📶 *Status layanan (custom)* — ${target.length} target` : `📶 *Status layanan populer* — ${target.length} target`
  return `${judul}\n\n${hasil.join('\n')}\n\n_${hidup} reachable, ${hasil.length - hidup} nggak_ · 🟡 = nyambung tapi nolak bot (4xx), 🔴 = timeout/DNS/TCP mati.`
}

const PENANGAN = {
  httpheaders: { fn: httpHeaders, contoh: 'httpheaders https://example.com', kira: 'Header HTTP sebuah URL' },
  dnsrecord: { fn: dnsRecord, contoh: 'dnsrecord example.com mx', kira: 'Record DNS: a, aaaa, mx, txt, ns, cname, soa, srv, caa, ptr' },
  whois: { fn: whois, contoh: 'whois example.com', kira: 'Registrasi domain (registrar, expiry, nameserver)' },
  ipclass: { fn: (s) => Promise.resolve(ipClass(s)), contoh: 'ipclass 8.8.8.8', kira: 'Jenis & sifat alamat IP' },
  subnet: { fn: (s) => Promise.resolve(hitungSubnet(s)), contoh: 'subnet 192.168.1.10/24', kira: 'Hitung network, broadcast, rentang host' },
  cidr: { fn: (s) => Promise.resolve(hitungSubnet(s)), contoh: 'cidr 10.0.0.0/8', kira: 'Conversi CIDR ke rentang alamat' },
  mime: { fn: (s) => Promise.resolve(mimeInfo(s)), contoh: 'mime file.pdf', kira: 'Tipe MIME sebuah ekstensi file' },
  httpstatus: { fn: httpStatus, contoh: 'httpstatus 429', kira: 'Arti kode status HTTP' },
  latency: { fn: ujiLatensi, contoh: 'latency google.com', kira: 'Uji waktu respons TCP/HTTPS' },
  tlscheck: { fn: cekTls, contoh: 'tlscheck example.com', kira: 'Informasi sertifikat TLS sebuah domain' },
  webtech: { fn: tebakTeknologi, contoh: 'webtech tokopedia.com', kira: 'Tebak teknologi sebuah website (server, CMS, framework, tracking)' },
  statuslayanan: { fn: statusLayanan, contoh: 'statuslayanan  |  statuslayanan Google, github.com, https://status.x.co', kira: 'Cek status banyak layanan/URL sekaligus', bolehKosong: true },
}

function httpStatus(input) {
  const kode = Number((input || '').trim().split(/\s+/)[0])
  if (!kode) throw new Error('Contoh: `.httpstatus 502`')
  const arti = STATUS_HTTP[kode]
  const kelompok = `${kode}`[0]
  if (arti) return `HTTP ${kode}\n${arti}\n\nKelompok: ${'1xx informasi · 2xx sukses · 3xx redirect · 4xx salah request · 5xx server error'.split('·')[Number(kelompok) - 1]}`
  return `Kode ${kode} nggak ada di tabel bot.\n\n${Object.keys(STATUS_HTTP).filter((k) => `${k}`[0] === kelompok).map((k) => `${k} — ${STATUS_HTTP[k]}`).join('\n')}`
}

const handler = async (m, { text, command, usedPrefix }) => {
  const cmd = (command || '').toLowerCase()
  const alat = PENANGAN[cmd]
  if (!alat) return m.reply(`Command *${cmd}* belum terdaftar di modul jaringan.`)
  const argumen = (text || m.quoted?.text || '').trim()
  if (!argumen && !alat.bolehKosong) {
    return m.reply(`🌐 *${alat.kira}*\n\nContoh:\n*${usedPrefix}${alat.contoh}*`)
  }

  await m.reply('⏳ Ngecek…')
  try {
    const hasil = await alat.fn(argumen)
    return m.reply(potong(typeof hasil === 'string' ? hasil : JSON.stringify(hasil, null, 2)))
  } catch (err) {
    return m.reply(`❌ ${err?.message || err}`)
  }
}

handler.command = /^(httpheaders|dnsrecord|whois|ipclass|subnet|cidr|mime|httpstatus|latency|tlscheck|webtech|statuslayanan)$/i
handler.help = Object.values(PENANGAN).map((a) => a.contoh)
handler.menuHelp = handler.help
handler.tags = ['tools']
handler.category = 'tools'
handler.description = 'Alat jaringan: header HTTP, DNS, whois, subnet, TLS, latensi, webtech, status layanan'

export default handler