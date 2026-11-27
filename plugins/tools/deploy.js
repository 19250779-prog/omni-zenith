import axios from 'axios'
import AdmZip from 'adm-zip'
import crypto from 'crypto'
import FormData from 'form-data'
import { getDb } from '../../core/sqlite.js'
import { isOwner } from '../../lib/cek-akses.js'

const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID
const API_TOKEN = process.env.CLOUDFLARE_API_TOKEN
const BASE_DOMAIN = process.env.CLOUDFLARE_BASE_DOMAIN || 'jack-ai.my.id'

let handler = async (m, { conn, usedPrefix, command, args }) => {
  const name = (args[0] || '').toLowerCase().replace(/[^a-z0-9-]/g, '')
  if (!name) {
    return m.reply(
`🚀 *DEPLOY TO CLOUDFLARE PAGES*

> Masukkan nama subdomain website
> Reply kode HTML, file .html, atau file .zip

Contoh:
${usedPrefix + command} mysite`
    )
  }

  if (!m.quoted) {
    return m.reply(
`❌ *KONTEN TIDAK DITEMUKAN*

> Reply pesan berisi HTML
> atau reply file .html / .zip`
    )
  }

  if (!ACCOUNT_ID || !API_TOKEN) {
    return m.reply('❌ *CLOUDFLARE_ACCOUNT_ID atau CLOUDFLARE_API_TOKEN belum diisi di environment panel.*')
  }

  // Rate Limiting Logic
  const db = getDb()
  db.exec(`CREATE TABLE IF NOT EXISTS deploy_limits (
    jid TEXT PRIMARY KEY,
    lastDeploy INTEGER NOT NULL
  )`)

  const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000

  // Owner / akun bot sendiri tidak kena batas 7 hari (unlimited)
  const unlimited = m.isSelf || (await isOwner(m.sender, conn))

  const row = db.prepare('SELECT lastDeploy FROM deploy_limits WHERE jid = ?').get(m.sender)
  if (!unlimited && row) {
    const timePassed = Date.now() - row.lastDeploy
    if (timePassed < SEVEN_DAYS) {
      const timeLeft = SEVEN_DAYS - timePassed
      const days = Math.floor(timeLeft / (1000 * 60 * 60 * 24))
      const hours = Math.floor((timeLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
      return m.reply(`⏳ *LIMIT TERCAPAI*\n\nKamu sudah menggunakan kuota deploy gratis minggu ini.\nSilakan tunggu *${days} hari ${hours} jam* lagi untuk deploy website baru.`)
    }
  }

  await m.react('🚀')

  let files = []

  try {
    const qFilename = (m.quoted.filename || '').toLowerCase()
    const qMimetype = (m.quoted.mimetype || '').toLowerCase()

    const isZip =
      qMimetype === 'application/zip' ||
      qMimetype === 'application/x-zip-compressed' ||
      qFilename.endsWith('.zip')

    const isHtmlFile =
      qMimetype === 'text/html' ||
      qFilename.endsWith('.html') ||
      qFilename.endsWith('.htm')

    if (isZip) {
      const buffer = await m.quoted.download()
      const zip = new AdmZip(buffer)
      const entries = zip.getEntries()

      if (!entries.length) {
        await m.react('❌')
        return m.reply('❌ *ZIP kosong*')
      }

      const skipDirs = ['node_modules/', '.git/', '__MACOSX/']

      for (const entry of entries) {
        if (entry.isDirectory) continue
        if (skipDirs.some(d => entry.entryName.startsWith(d))) continue

        const data = entry.getData()
        const cleanPath = '/' + entry.entryName.replace(/^\/+/, '')

        files.push({
          path: cleanPath,
          data
        })
      }

      // Kalau semua file ada di dalam SATU folder root (mis. zip hasil compress
      // folder "testing/"), folder itu di-flatten supaya index.html ada di root.
      const topDirs = new Set(files.map(f => f.path.split('/').filter(Boolean)[0]))
      if (files.length && topDirs.size === 1 && !files.some(f => f.path === '/index.html')) {
        const root = [...topDirs][0]
        files = files.map(f => ({ ...f, path: f.path.replace(new RegExp(`^/${root}`), '') }))
      }

      const hasIndex = files.some(f => f.path === '/index.html')
      if (!hasIndex) {
        await m.react('❌')
        return m.reply(
`❌ *index.html TIDAK DITEMUKAN*

> ZIP harus punya index.html di root folder`
        )
      }

    } else if (isHtmlFile) {
      const buffer = await m.quoted.download()
      files.push({ path: '/index.html', data: buffer })

    } else if (m.quoted.text) {
      const htmlContent = m.quoted.text

      if (!/<html|<!doctype html|<head|<body/i.test(htmlContent)) {
        await m.react('❌')
        return m.reply(
`❌ *BUKAN HTML VALID*

> Pastikan pesan berisi struktur HTML valid`
        )
      }

      files.push({ path: '/index.html', data: Buffer.from(htmlContent, 'utf-8') })

    } else {
      await m.react('❌')
      return m.reply(
`❌ *FORMAT TIDAK DIDUKUNG*

> Reply teks HTML, file .html, atau file .zip`
      )
    }

    const cfHeaders = {
      Authorization: `Bearer ${API_TOKEN}`,
      'Content-Type': 'application/json'
    }

    // Nama project bisa beda dari yang diminta (CF menambah suffix kalau sudah
    // dipakai global, mis. "test" -> "test-u9w"), jadi selalu pakai hasil API.
    let actualName = name
    let pagesSubdomain = ''
    let projectExists = false
    try {
      const projectRes = await axios.get(
        `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/pages/projects/${name}`,
        { headers: cfHeaders }
      )
      projectExists = true
      actualName = projectRes.data?.result?.name || name
      pagesSubdomain = projectRes.data?.result?.subdomain || ''
    } catch (e) {
      if (e.response?.status !== 404) {
        throw new Error(e.response?.data?.errors?.[0]?.message || e.message)
      }
    }

    if (!projectExists) {
      const createRes = await axios.post(
        `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/pages/projects`,
        {
          name,
          production_branch: 'main'
        },
        { headers: cfHeaders }
      )
      actualName = createRes.data?.result?.name || name
      pagesSubdomain = createRes.data?.result?.subdomain || ''
    }

    if (!pagesSubdomain) {
      try {
        const infoRes = await axios.get(
          `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/pages/projects/${actualName}`,
          { headers: cfHeaders }
        )
        pagesSubdomain = infoRes.data?.result?.subdomain || `${actualName}.pages.dev`
      } catch {
        pagesSubdomain = `${actualName}.pages.dev`
      }
    }

    const tokenRes = await axios.get(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/pages/projects/${actualName}/upload-token`,
      { headers: cfHeaders }
    )
    const jwt = tokenRes.data.result.jwt

    const manifest = {}
    const fileBuckets = []

    for (const file of files) {
      const hash = crypto.createHash('sha256').update(file.data).digest('hex')
      manifest[file.path] = hash
      fileBuckets.push({
        key: hash,
        value: file.data.toString('base64'),
        metadata: { contentType: getMimeType(file.path) },
        base64: true
      })
    }

    await axios.post(
      'https://api.cloudflare.com/client/v4/pages/assets/upload',
      fileBuckets,
      {
        headers: {
          Authorization: `Bearer ${jwt}`,
          'Content-Type': 'application/json'
        }
      }
    )

    const form = new FormData()
    form.append('manifest', JSON.stringify(manifest))
    // Tanpa branch, deployment bisa masuk sebagai preview dan production URL
    // tetap deployment kosong awal (penyebab HTTP 500).
    form.append('branch', 'main')

    const deployRes = await axios.post(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/pages/projects/${actualName}/deployments`,
      form,
      {
        headers: {
          Authorization: `Bearer ${API_TOKEN}`,
          ...form.getHeaders()
        }
      }
    )

    const deploymentUrl = deployRes.data?.result?.url || ''
    const deploymentId = deployRes.data?.result?.id || ''

    // Pantau status deployment sampai selesai (maks ~90 detik).
    // Catatan: API CF tidak pernah mengembalikan stage "success" — deployment
    // selesai ditandai stage = null / kosong, dan untuk direct upload ada
    // history_items dengan status "success"/"failure".
    let deployState = deployRes.data?.result?.stage || 'queued'
    let deployError = ''
    if (deploymentId) {
      for (let i = 0; i < 18 && deployState !== 'success' && deployState !== 'failed'; i++) {
        await new Promise((r) => setTimeout(r, 5000))
        try {
          const statusRes = await axios.get(
            `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/pages/projects/${actualName}/deployments/${deploymentId}`,
            { headers: cfHeaders }
          )
          const res = statusRes.data?.result || {}
          const history = Array.isArray(res.history_items) ? res.history_items : []
          const gagal = history.find((h) => h.status === 'failure')
          const sukses = history.find((h) => h.status === 'success')
          const errs = res.errors
          if (errs && (!Array.isArray(errs) || errs.length)) {
            deployError = Array.isArray(errs) ? errs.join('; ') : JSON.stringify(errs)
          }
          if (gagal) {
            deployState = 'failed'
            deployError = gagal.message || deployError
          } else if (sukses) {
            deployState = 'success'
          } else if (res.stage == null) {
            // stage hilang = deployment sudah selesai tanpa error
            deployState = 'success'
          } else {
            deployState = res.stage
          }
        } catch {
          // error sesaat (mis. deployment belum terbaca), lanjut retry
          continue
        }
      }
    }

    const customSubdomain = `${name}.${BASE_DOMAIN}`
    let domainStatus = ''
    try {
      await axios.post(
        `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/pages/projects/${actualName}/domains`,
        { name: customSubdomain },
        { headers: cfHeaders }
      )
      domainStatus = `✅ https://${customSubdomain}\n│ (DNS aktif, bisa butuh beberapa menit)`
    } catch (e) {
      const reason = e.response?.data?.errors?.[0]?.message || e.message
      domainStatus = `⚠️ Custom domain gagal: ${reason}\n│ Gunakan URL Pages di bawah.`
    }

    // Simpan history deploy sukses untuk limit (1 minggu) — kecuali owner/bot (unlimited)
    if (!unlimited) {
      db.prepare('INSERT INTO deploy_limits (jid, lastDeploy) VALUES (?, ?) ON CONFLICT(jid) DO UPDATE SET lastDeploy = ?')
        .run(m.sender, Date.now(), Date.now())
    }

    await m.react('✅')

    await conn.sendMessage(
      m.chat,
      {
        text:
`╭──「 *DEPLOY SUCCESS* 」
│
│ 🌐 Nama     : ${actualName}${actualName !== name ? ' (auto-rename, "' + name + '" sudah dipakai)' : ''}
│ ☁️ Platform : Cloudflare Pages
│ 📄 Type     : ${files.length > 1 ? 'ZIP (' + files.length + ' files)' : 'Static HTML'}
│ ⚙️ Status   : ${deployState === 'failed' ? '❌ FAILED' : deployState === 'success' || deployState === 'initialized' ? '✅ Success / Production' : '⏳ ' + deployState}
${deployError ? '│ Error     : ' + deployError + '\n' : ''}│
│ 🔗 URL Production
│ https://${pagesSubdomain}
│
│ 🔗 URL Deployment
│ ${deploymentUrl || 'https://' + pagesSubdomain}
│
│ 🔗 Custom Domain
│ ${domainStatus}
│
│ ⏳ Tunggu 1-2 menit kalau masih error 500
│
╰────────────────`
      },
      { quoted: m.raw }
    )

  } catch (error) {
    await m.react('❌')

    const err =
      error.response?.data?.errors?.[0]?.message ||
      error.response?.data?.error?.message ||
      error.response?.data?.message ||
      error.message

    await conn.sendMessage(
      m.chat,
      {
        text:
`╭──「 *SYSTEM ERROR* 」
│
│ ❌ Gagal memproses permintaan:
│ ${err}
│
╰────────────────`
      },
      { quoted: m.raw }
    )
  }
}

function getMimeType(filename) {
  if (filename.endsWith('.html')) return 'text/html'
  if (filename.endsWith('.css')) return 'text/css'
  if (filename.endsWith('.js')) return 'application/javascript'
  if (filename.endsWith('.json')) return 'application/json'
  if (filename.endsWith('.png')) return 'image/png'
  if (filename.endsWith('.jpg') || filename.endsWith('.jpeg')) return 'image/jpeg'
  if (filename.endsWith('.gif')) return 'image/gif'
  if (filename.endsWith('.svg')) return 'image/svg+xml'
  if (filename.endsWith('.webp')) return 'image/webp'
  if (filename.endsWith('.ico')) return 'image/x-icon'
  return 'application/octet-stream'
}

handler.help = ['deploy <subdomain>']
handler.tags = ['tools']
handler.category = 'tools'
handler.command = /^(deploy|cf|cloudflare)$/i
handler.ownerOnly = false

export default handler