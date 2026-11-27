/**
 * Omni Zenith — Track Data Indonesia (website handler).
 *
 * Halaman : /kategori/{provinsi|kabupaten|wilayah|kodepos}?{param}=query
 * API    : /api/nusantara/{kategori}?q=query
 *
 * Data wilayah diambil lewat lib/nusantara.js (dataset lengkap BPS-style,
 * tanpa API key). Handler ini tidak membuat server baru — ia menumpang
 * pada req/res/url milik gateway.
 */

import { cariNusantara, NUSANTARA_KATEGORI } from '../lib/nusantara.js'

const CATEGORIES = Object.fromEntries(
  Object.entries(NUSANTARA_KATEGORI).map(([key, value]) => [
    key,
    { ...value, parameter: key },
  ])
)

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c])
}

function renderItem(item) {
  if (item === null || typeof item !== 'object') {
    return `<article class="result"><div class="result-value">${esc(item)}</div></article>`
  }

  return `
    <article class="result">
      ${Object.entries(item).map(([key, value]) => {
        const formatted =
          typeof value === 'object' && value !== null
            ? JSON.stringify(value)
            : String(value ?? '')

        return `
          <div class="field">
            <div class="field-label">${esc(key)}</div>
            <div class="field-value">${esc(formatted)}</div>
          </div>
        `
      }).join('')}
    </article>
  `
}

function renderResults(data) {
  if (data === null || data === undefined) return ''
  if (Array.isArray(data)) {
    if (!data.length) {
      return '<div class="empty">Data tidak ditemukan. Coba kata kunci lain.</div>'
    }
    return data.map(renderItem).join('')
  }
  return renderItem(data)
}

function renderPage(category, query, data, error) {
  const config = CATEGORIES[category]

  const navigation = Object.entries(CATEGORIES).map(([key, value]) => `
    <a href="/kategori/${key}" class="${key === category ? 'active' : ''}">
      ${esc(value.label)}
    </a>
  `).join('')

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Track Data Indonesia - ${esc(config.label)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{
  margin:0;
  background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);
  color:#e5e7eb;
  font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
  min-height:100vh;
}
.container{max-width:1100px;margin:auto;padding:40px 20px}
.hero{
  background:rgba(255,255,255,.1);
  backdrop-filter:blur(20px);
  border:1px solid rgba(255,255,255,.2);
  padding:40px;
  border-radius:24px;
  margin-bottom:30px;
  text-align:center;
}
.hero h1{
  margin:0 0 10px 0;
  font-size:clamp(28px,5vw,42px);
  font-weight:800;
  background:linear-gradient(135deg,#fff 0%,#f0f0f0 100%);
  -webkit-background-clip:text;
  -webkit-text-fill-color:transparent;
  background-clip:text;
}
.hero p{color:rgba(255,255,255,.8);font-size:16px;margin:0}
.navigation{display:flex;gap:12px;flex-wrap:wrap;justify-content:center;margin-bottom:30px}
.navigation a{
  padding:14px 24px;
  background:rgba(255,255,255,.15);
  backdrop-filter:blur(10px);
  border:1px solid rgba(255,255,255,.2);
  border-radius:99px;
  color:#fff;
  text-decoration:none;
  font-weight:600;
  font-size:14px;
  transition:.3s;
}
.navigation a:hover{background:rgba(255,255,255,.25);transform:translateY(-2px)}
.navigation a.active{background:#fff;color:#667eea;box-shadow:0 8px 25px rgba(0,0,0,.2)}
.search{display:flex;gap:12px;margin-bottom:30px;max-width:700px;margin-left:auto;margin-right:auto}
.search input{
  flex:1;
  min-width:0;
  padding:16px 20px;
  background:rgba(255,255,255,.1);
  backdrop-filter:blur(10px);
  color:#fff;
  border:1px solid rgba(255,255,255,.2);
  border-radius:99px;
  outline:none;
  font-size:15px;
  transition:.3s;
}
.search input::placeholder{color:rgba(255,255,255,.6)}
.search input:focus{background:rgba(255,255,255,.15);border-color:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.1)}
.search button{
  padding:16px 32px;
  background:#fff;
  color:#667eea;
  border:0;
  border-radius:99px;
  cursor:pointer;
  font-weight:700;
  font-size:15px;
  transition:.3s;
  box-shadow:0 4px 15px rgba(0,0,0,.1);
}
.search button:hover{transform:translateY(-2px);box-shadow:0 6px 20px rgba(0,0,0,.15)}
.results{margin-top:30px}
.result{
  background:rgba(255,255,255,.1);
  backdrop-filter:blur(20px);
  border:1px solid rgba(255,255,255,.2);
  border-radius:20px;
  padding:25px;
  margin-bottom:20px;
  transition:.3s;
}
.result:hover{background:rgba(255,255,255,.15);transform:translateY(-3px);box-shadow:0 10px 40px rgba(0,0,0,.2)}
.field{border-bottom:1px solid rgba(255,255,255,.1);padding:14px 0}
.field:last-child{border-bottom:none}
.field-label{
  font-size:12px;
  color:rgba(255,255,255,.6);
  margin-bottom:8px;
  text-transform:uppercase;
  letter-spacing:1px;
  font-weight:600;
}
.field-value{overflow-wrap:anywhere;white-space:pre-wrap;color:#fff;font-size:15px;line-height:1.6}
.empty{
  padding:40px;
  background:rgba(255,255,255,.1);
  backdrop-filter:blur(20px);
  border:1px solid rgba(255,255,255,.2);
  border-radius:20px;
  color:rgba(255,255,255,.7);
  text-align:center;
  font-size:16px;
}
.error{
  padding:20px;
  background:rgba(239,68,68,.2);
  border:1px solid rgba(239,68,68,.3);
  border-radius:16px;
  color:#fecaca;
  text-align:center;
  margin-bottom:20px;
}
.footer{margin-top:50px;color:rgba(255,255,255,.5);font-size:13px;text-align:center}
@media(max-width:600px){
  .search{flex-direction:column}
  .search input,.search button{width:100%}
  .hero{padding:30px 20px}
  .hero h1{font-size:28px}
}
</style>
</head>

<body>
<div class="container">

<header class="hero">
  <h1>🌏 Track Data Indonesia</h1>
  <p>Jelajahi data wilayah Indonesia — 38 provinsi, 514 kabupaten/kota, 7.285 kecamatan, 83.762 desa/kelurahan &amp; kode pos</p>
</header>

<nav class="navigation">
  ${navigation}
</nav>

<h2 style="text-align:center;margin-bottom:20px;color:#fff;">${esc(config.label)}</h2>

<form class="search" method="GET" action="/kategori/${category}">
  <input
    type="text"
    name="${config.parameter}"
    value="${esc(query)}"
    placeholder="Cari ${esc(config.label)}..."
    autocomplete="off"
  >
  <button type="submit">🔍 Cari</button>
</form>

${error ? `<div class="error">${esc(error)}</div>` : ''}

<div class="results">
  ${query ? renderResults(data) : '<div class="empty">✨ Mulai dengan mencari data di atas untuk melihat hasil</div>'}
</div>

<footer class="footer">
  Track Data Indonesia · Omni Zenith · Data: BPS-style wilayah Indonesia
</footer>

</div>
</body>
</html>`
}

function send(res, status, body, contentType) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  })
  res.end(body)
}

export async function handleNusantara(req, res, url) {
  const pathname = url.pathname

  const isCategory = pathname.startsWith('/kategori/')
  const isAPI = pathname.startsWith('/api/nusantara/')

  if (!isCategory && !isAPI) return false

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, JSON.stringify({ success: false, message: 'Method not allowed' }), 'application/json; charset=utf-8')
    return true
  }

  const category = pathname.split('/').pop()
  const config = CATEGORIES[category]

  if (!config) {
    send(res, 404, JSON.stringify({ success: false, message: 'Kategori tidak tersedia' }), 'application/json; charset=utf-8')
    return true
  }

  let query = ''
  if (isCategory) {
    // Halaman web menerima parameter per kategori (?provinsi=jawa) atau ?q=
    query = String(
      url.searchParams.get(config.parameter) ||
      url.searchParams.get('q') ||
      ''
    ).trim()
  } else {
    query = String(url.searchParams.get('q') || '').trim()
  }

  if (query.length > 200) {
    send(res, 400, JSON.stringify({ success: false, message: 'Pencarian terlalu panjang' }), 'application/json; charset=utf-8')
    return true
  }

  let data = null
  let error = ''

  if (query) {
    try {
      data = await cariNusantara(category, query)
    } catch (err) {
      error = err.message || 'Gagal mengambil data'
    }
  }

  if (isAPI) {
    send(
      res,
      error ? 502 : 200,
      JSON.stringify({
        success: !error,
        category,
        label: config.label,
        query,
        total: Array.isArray(data) ? data.length : 0,
        data,
        error: error || null
      }),
      'application/json; charset=utf-8'
    )
    return true
  }

  send(
    res,
    error ? 502 : 200,
    renderPage(category, query, data, error),
    'text/html; charset=utf-8'
  )

  return true
}
