import net from 'net'
import tls from 'tls'
import http from 'http'
import https from 'https'
import dns from 'dns/promises'

// ============ WHOIS (protokol port 43, tanpa API/key) ============

const WHOIS_SERVERS = {
  com: 'whois.verisign-grs.com', net: 'whois.verisign-grs.com',
  org: 'whois.pir.org', id: 'whois.id', co: 'whois.nic.co',
  io: 'whois.nic.io', dev: 'whois.nic.google', app: 'whois.nic.google',
  xyz: 'whois.nic.xyz', info: 'whois.afilias.net', biz: 'whois.nic.biz',
  me: 'whois.nic.me', tv: 'whois.nic.tv', cc: 'whois.nic.cc',
}

function queryRaw(server, query, port = 43, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: server, port }, () => {
      socket.write(query + '\r\n')
    })
    let data = ''
    socket.setTimeout(timeout, () => {
      socket.destroy()
      reject(new Error(`Timeout menghubungi ${server}`))
    })
    socket.on('data', (chunk) => { data += chunk.toString('utf8') })
    socket.on('end', () => resolve(data))
    socket.on('error', reject)
  })
}

async function whoisLookup(domain) {
  const tld = domain.split('.').pop().toLowerCase()
  let server = WHOIS_SERVERS[tld] || 'whois.iana.org'

  let raw = await queryRaw(server, domain)

  // Kalau dari IANA, ikuti referral ke whois server asli TLD-nya
  const refer = raw.match(/refer:\s*(\S+)/i)
  if (refer && server === 'whois.iana.org') {
    server = refer[1]
    raw = await queryRaw(server, domain)
  }

  return { server, raw }
}

function parseWhois(raw) {
  const grab = (labels) => {
    for (const label of labels) {
      const re = new RegExp(`^${label}\\s*:\\s*(.+)$`, 'im')
      const m = raw.match(re)
      if (m && m[1].trim()) return m[1].trim()
    }
    return null
  }
  const nameServers = [...new Set(
    [...raw.matchAll(/Name Server:\s*(\S+)/gi)].map((m) => m[1].toLowerCase())
  )]

  return {
    registrar: grab(['Registrar', 'registrar']),
    created: grab(['Creation Date', 'created', 'Domain Registration Date', 'Registered on']),
    expires: grab(['Registry Expiry Date', 'Expiry Date', 'paid-till', 'Registrar Registration Expiration Date']),
    updated: grab(['Updated Date', 'last-updated', 'changed']),
    status: grab(['Domain Status', 'status']),
    nameServers,
  }
}

// ============ DNS (modul dns bawaan Node, langsung ke resolver) ============

async function safeResolve(fn, ...args) {
  try {
    return await fn(...args)
  } catch {
    return null
  }
}

async function dnsRecords(domain) {
  const [a, aaaa, mx, ns, txt, soa, cname] = await Promise.all([
    safeResolve(dns.resolve4, domain),
    safeResolve(dns.resolve6, domain),
    safeResolve(dns.resolveMx, domain),
    safeResolve(dns.resolveNs, domain),
    safeResolve(dns.resolveTxt, domain),
    safeResolve(dns.resolveSoa, domain),
    safeResolve(dns.resolveCname, domain),
  ])
  return { a, aaaa, mx, ns, txt, soa, cname }
}

function formatDNS({ a, aaaa, mx, ns, txt, soa, cname }) {
  const parts = []
  if (a?.length) parts.push(`*A*\n${a.join('\n')}`)
  if (aaaa?.length) parts.push(`*AAAA*\n${aaaa.join('\n')}`)
  if (cname?.length) parts.push(`*CNAME*\n${cname.join('\n')}`)
  if (mx?.length) parts.push(`*MX*\n${mx.map((r) => `${r.priority} ${r.exchange}`).join('\n')}`)
  if (ns?.length) parts.push(`*NS*\n${ns.join('\n')}`)
  if (txt?.length) parts.push(`*TXT*\n${txt.map((t) => t.join('')).join('\n')}`)
  if (soa) parts.push(`*SOA*\n${soa.nsname} (serial: ${soa.serial})`)
  return parts.length ? parts.join('\n\n') : '-'
}

// ============ IP (reverse DNS + ASN via whois.cymru.com, protokol WHOIS) ============

function isPrivateIP(ip) {
  return /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:)/i.test(ip)
}

async function ipInfo(ip) {
  const reverse = await safeResolve(dns.reverse, ip)
  const priv = isPrivateIP(ip)

  let asn = null
  if (!priv) {
    try {
      const raw = await queryRaw('whois.cymru.com', ` -v ${ip}`)
      const line = raw.trim().split('\n').filter((l) => !l.startsWith('AS')).pop()
      if (line) {
        const cols = line.split('|').map((c) => c.trim())
        asn = { asn: cols[0], bgpPrefix: cols[2], country: cols[3], registry: cols[4], org: cols[6] }
      }
    } catch { /* whois cymru gagal, skip ASN */ }
  }

  return { reverse, private: priv, asn }
}

// ============ URL / HTTP header scraping (modul https/http bawaan) ============

function fetchHead(target) {
  return new Promise((resolve, reject) => {
    let parsed
    try {
      parsed = new URL(target)
    } catch {
      return reject(new Error('URL tidak valid'))
    }
    const mod = parsed.protocol === 'http:' ? http : https
    const req = mod.request(
      parsed,
      { method: 'GET', timeout: 8000, headers: { 'User-Agent': 'Mozilla/5.0 (OSINT-Bot)' } },
      (res) => {
        let body = ''
        res.on('data', (chunk) => {
          body += chunk.toString('utf8')
          if (body.length > 20000) res.destroy()
        })
        res.on('end', () => resolve({ res, body }))
        res.on('close', () => resolve({ res, body }))
      }
    )
    req.on('timeout', () => req.destroy(new Error('Timeout mengakses target')))
    req.on('error', reject)
    req.end()
  })
}

async function urlInfo(target) {
  const url = target.match(/^https?:\/\//i) ? target : `https://${target}`
  const { res, body } = await fetchHead(url)
  const titleMatch = body.match(/<title[^>]*>([^<]*)<\/title>/i)
  return {
    status: res.statusCode,
    statusText: res.statusMessage,
    contentType: res.headers['content-type'],
    server: res.headers['server'],
    location: res.headers['location'],
    title: titleMatch ? titleMatch[1].trim() : null,
  }
}

// ============ SSL / TLS certificate (modul tls bawaan, handshake langsung) ============

function sslInfo(host, port = 443) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      { host, port, servername: host, timeout: 8000, rejectUnauthorized: false },
      () => {
        const cert = socket.getPeerCertificate()
        socket.end()
        if (!cert || !Object.keys(cert).length) return reject(new Error('Tidak ada sertifikat'))
        resolve({
          subject: cert.subject?.CN,
          issuer: cert.issuer?.CN,
          validFrom: cert.valid_from,
          validTo: cert.valid_to,
          sans: cert.subjectaltname,
        })
      }
    )
    socket.on('timeout', () => socket.destroy(new Error('Timeout handshake TLS')))
    socket.on('error', reject)
  })
}

// ============ Handler ============

const handler = async (m) => {
  const args = m.args || []
  const type = String(args[0] || '').toLowerCase()
  const target = args.slice(1).join(' ').trim()
  const allowed = ['domain', 'dns', 'ip', 'url', 'ssl', 'leak']

  if (!type || !allowed.includes(type)) {
    return m.reply(`╭─〔 OSINT 〕
│
│ Cek informasi publik target
│ (murni protokol DNS/WHOIS/TLS, tanpa API/key)
│
│ Contoh:
│ .osint domain example.com
│ .osint dns example.com
│ .osint ip 8.8.8.8
│ .osint url https://example.com
│ .osint ssl example.com
│ .osint leak email@contoh.com
│
╰────────────`)
  }

  if (!target) {
    const example =
      type === 'ip' ? '8.8.8.8' :
      type === 'url' ? 'https://example.com' :
      type === 'leak' ? 'email@contoh.com' : 'example.com'
    return m.reply(`❌ Target belum diisi.\n\nContoh:\n.osint ${type} ${example}`)
  }

  if (type === 'leak') {
    const enc = encodeURIComponent(target)
    return m.reply(`╭─〔 CEK KEBOCORAN DATA 〕
│ Target: ${target}
│
│ Nggak ada cara otomatis yang aman & gratis
│ buat cek ini (layanan resmi kayak HIBP udah
│ nutup API gratisnya, dan situs "cek gratis"
│ lain kebanyakan reseller data curian).
│
│ Cek manual di 3 tempat ini:
│
├─ 1) Have I Been Pwned
│    https://haveibeenpwned.com/account/${enc}
│
├─ 2) Firefox Monitor
│    https://monitor.firefox.com
│
├─ 3) Google Password Checkup
│    https://passwords.google.com/checkup
│
│ Kalau kebukti bocor: ganti password
│ akun terkait + aktifin 2FA.
╰────────────`)
  }

  try {
    let text

    if (type === 'domain') {
      const { server, raw } = await whoisLookup(target)
      const w = parseWhois(raw)
      text = `╭─〔 OSINT DOMAIN 〕
│ Target: ${target}
│ Whois server: ${server}
│
├─ Registrar: ${w.registrar || '-'}
├─ Dibuat: ${w.created || '-'}
├─ Expired: ${w.expires || '-'}
├─ Update terakhir: ${w.updated || '-'}
├─ Status: ${w.status || '-'}
│
├─ Name Servers
${w.nameServers.length ? w.nameServers.join('\n') : '-'}
╰────────────`
    }

    else if (type === 'dns') {
      const records = await dnsRecords(target)
      text = `╭─〔 OSINT DNS 〕
│ Target: ${target}
│
${formatDNS(records)}
╰────────────`
    }

    else if (type === 'ip') {
      const info = await ipInfo(target)
      text = `╭─〔 OSINT IP 〕
│ Target: ${target}
│ Private: ${info.private ? 'Yes' : 'No'}
│
├─ Reverse DNS
${info.reverse?.length ? info.reverse.join('\n') : '-'}
│
├─ ASN / Organisasi
${info.asn ? `AS${info.asn.asn} — ${info.asn.org}\nCountry: ${info.asn.country}\nRegistry: ${info.asn.registry}` : '-'}
╰────────────`
    }

    else if (type === 'ssl') {
      const host = target.replace(/^https?:\/\//i, '').split('/')[0]
      const info = await sslInfo(host)
      text = `╭─〔 OSINT SSL 〕
│ Target: ${host}
│
├─ Subject: ${info.subject || '-'}
├─ Issuer: ${info.issuer || '-'}
├─ Valid From: ${info.validFrom || '-'}
├─ Valid To: ${info.validTo || '-'}
╰────────────`
    }

    else {
      const info = await urlInfo(target)
      text = `╭─〔 OSINT URL 〕
│ Target: ${target}
│
├─ Status: ${info.status} ${info.statusText || ''}
├─ Content-Type: ${info.contentType || '-'}
├─ Server: ${info.server || '-'}
├─ Location: ${info.location || '-'}
├─ Title: ${info.title || '-'}
╰────────────`
    }

    return m.reply(text)
  } catch (error) {
    return m.reply(`❌ OSINT gagal\n\n${error?.message || 'Terjadi kesalahan'}`)
  }
}

handler.command = /^osint$/i

export default handler
