'use strict'

import { createMusicToken } from '../../core/music-api.js'

const PUBLIC_API =
  process.env.MUSIC_PUBLIC_URL ||
  'https://portal.jack-ai.my.id'

const escapeHtml = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')

function buildHtml(token) {
  const cfg = JSON.stringify({
    api: PUBLIC_API.replace(/\/$/, ''),
    token,
  }).replace(/</g, '\\u003c')

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1, user-scalable=no">
<title>YT Music x Spotify</title>
<style>
:root {
  --bg-base: #000000;
  --bg-surface: #121212;
  --bg-elevated: #181818;
  --bg-highlight: #282828;
  --text-main: #ffffff;
  --text-sub: #b3b3b3;
  --accent-green: #1ed760;
  --border-color: #242424;
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}

::-webkit-scrollbar { width: 8px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: #3e3e3e; border-radius: 4px; }
::-webkit-scrollbar-thumb:hover { background: #555; }

html {
  height: 100%;
}

body {
  background-color: var(--bg-base);
  color: var(--text-main);
  height: 100%;
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

header {
  height: 56px;
  background-color: var(--bg-base);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  border-bottom: 1px solid var(--border-color);
  z-index: 10;
  gap: 10px;
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.icon-btn {
  background: none;
  border: none;
  color: var(--text-sub);
  font-size: 1.05rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  transition: all 0.2s;
  flex-shrink: 0;
}

.icon-btn:hover { color: var(--text-main); background-color: var(--bg-highlight); }

.brand {
  font-weight: 700;
  font-size: 1rem;
  letter-spacing: -0.5px;
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.brand span { color: var(--accent-green); }

.searchbox {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.searchbox input {
  flex: 1;
  min-width: 0;
  background-color: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 20px;
  padding: 8px 14px;
  color: var(--text-main);
  font-size: 0.82rem;
  outline: none;
}

.searchbox input:focus { border-color: #4f4f4f; }

.searchbox button {
  background-color: var(--accent-green);
  color: #000;
  border: none;
  padding: 8px 14px;
  border-radius: 20px;
  font-weight: 700;
  font-size: 0.78rem;
  cursor: pointer;
  flex-shrink: 0;
}

.app-container {
  flex: 1;
  display: flex;
  position: relative;
  overflow: hidden;
}

aside {
  width: 200px;
  background-color: var(--bg-base);
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  padding: 12px 8px;
  gap: 4px;
  transition: width 0.2s cubic-bezier(0.4, 0, 0.2, 1), padding 0.2s;
  z-index: 20;
  overflow: hidden;
  white-space: nowrap;
  flex-shrink: 0;
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  box-shadow: 10px 0 20px rgba(0,0,0,0.8);
}

aside.collapsed { width: 0; padding: 0; border: none; }

.nav-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 14px;
  color: var(--text-sub);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.83rem;
  border-radius: 6px;
  transition: 0.2s;
  cursor: pointer;
  background: none;
  border: none;
  width: 100%;
  text-align: left;
}

.nav-item:hover, .nav-item.active { color: var(--text-main); background-color: var(--bg-surface); }

main {
  flex: 1;
  background: linear-gradient(to bottom, #1e1e1e 0%, var(--bg-surface) 300px);
  overflow-y: auto;
  padding: 18px;
  min-width: 0;
}

.section-title {
  font-size: 1.2rem;
  font-weight: 700;
  margin-bottom: 16px;
  letter-spacing: -0.5px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 16px;
}

.card {
  background-color: var(--bg-elevated);
  padding: 12px;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 0.3s ease;
}

.card:hover { background-color: var(--bg-highlight); }

.card-img-wrapper {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  margin-bottom: 10px;
  border-radius: 6px;
  overflow: hidden;
  background: #1a1a1a;
}

.card-img-wrapper img { width: 100%; height: 100%; object-fit: cover; display: block; }

.play-btn-overlay {
  position: absolute;
  right: 8px;
  bottom: 8px;
  width: 38px;
  height: 38px;
  background-color: var(--accent-green);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #000;
  font-size: 0.95rem;
  box-shadow: 0 4px 12px rgba(0,0,0,0.4);
  border: none;
}

.card-title {
  font-size: 0.85rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-desc {
  font-size: 0.75rem;
  color: var(--text-sub);
  margin-top: 3px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.empty-hint {
  color: var(--text-sub);
  font-size: 0.85rem;
  padding: 30px 10px;
  text-align: center;
  border: 1px dashed var(--border-color);
  border-radius: 12px;
}

.chat-panel {
  width: 280px;
  background-color: var(--bg-base);
  border-left: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  transition: width 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  z-index: 20;
  flex-shrink: 0;
  position: absolute;
  top: 0;
  bottom: 0;
  right: 0;
  box-shadow: -10px 0 20px rgba(0,0,0,0.8);
}

.chat-panel.hidden { width: 0; border: none; }

.chat-header {
  padding: 16px;
  font-size: 0.85rem;
  font-weight: 700;
  border-bottom: 1px solid var(--border-color);
  white-space: nowrap;
}

.chat-messages {
  flex: 1;
  padding: 14px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  white-space: normal;
}

.msg-item {
  font-size: 0.78rem;
  background-color: var(--bg-surface);
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid var(--border-color);
}

.msg-user { font-weight: 600; color: var(--text-sub); margin-bottom: 3px; font-size: 0.72rem; }
.msg-text { color: var(--text-main); line-height: 1.35; }

.btn-listen {
  background: none;
  border: none;
  color: var(--accent-green);
  font-size: 0.7rem;
  font-weight: 600;
  cursor: pointer;
  margin-top: 7px;
  padding: 0;
}

.chat-form {
  padding: 12px;
  border-top: 1px solid var(--border-color);
  display: flex;
  gap: 8px;
}

.chat-form input {
  flex: 1;
  background-color: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 20px;
  padding: 8px 14px;
  color: var(--text-main);
  font-size: 0.78rem;
  outline: none;
  min-width: 0;
}

.chat-form button {
  background-color: var(--accent-green);
  color: #000;
  border: none;
  padding: 8px 15px;
  border-radius: 20px;
  font-weight: 700;
  font-size: 0.78rem;
  cursor: pointer;
}

footer {
  height: 76px;
  background-color: var(--bg-base);
  border-top: 1px solid var(--border-color);
  display: grid;
  grid-template-columns: 1fr 2fr 1fr;
  align-items: center;
  padding: 0 14px;
  z-index: 30;
  gap: 8px;
  flex-shrink: 0;
}

.track-info { display: flex; align-items: center; gap: 10px; min-width: 0; }
.track-info img { width: 44px; height: 44px; border-radius: 4px; object-fit: cover; background: #1a1a1a; flex-shrink: 0; }
.track-info .meta { min-width: 0; }
.track-info .card-title, .track-info .card-desc { max-width: 140px; }

.player-center { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 0; }
.controls { display: flex; gap: 14px; align-items: center; }

.progress-bar-container {
  width: 100%;
  max-width: 420px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.68rem;
  color: var(--text-sub);
}

.progress-bar { flex: 1; height: 4px; background-color: #4f4f4f; border-radius: 2px; overflow: hidden; }
.progress-fill { width: 0%; height: 100%; background-color: var(--text-main); border-radius: 2px; transition: width 0.3s linear; }

.player-right { display: flex; justify-content: flex-end; align-items: center; gap: 10px; }

.videoFrame {
  position: fixed;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
  bottom: 0;
  right: 0;
  border: 0;
}

@media (max-width: 768px) {
  .brand span:last-child { display: none; }
  footer { grid-template-columns: 1fr 1fr; }
  .player-right { display: none; }
  .player-center { display: none; }
}
</style>
</head>
<body>

<header>
  <div class="header-left">
    <button class="icon-btn" id="toggleSidebar" title="Menu">☰</button>
    <div class="brand">YT Music <span>x Omni Zenith</span></div>
  </div>
  <div class="searchbox">
    <input id="q" placeholder="Cari lagu, artist...">
    <button id="go">Cari</button>
  </div>
  <button class="icon-btn" id="toggleChat" title="Live Chat">💬</button>
</header>

<div class="app-container">
  <aside id="sidebar">
    <button class="nav-item active" data-tab="home"><span>🏠</span> Home</button>
    <button class="nav-item" data-tab="favorites"><span>❤️</span> Favorite</button>
    <button class="nav-item" data-tab="history"><span>🕘</span> History</button>
  </aside>

  <main>
    <div class="section-title" id="sectionTitle">Cari musik buat mulai</div>
    <div class="grid" id="grid">
      <div class="empty-hint">Ketik judul lagu di kolom pencarian ya 🎧</div>
    </div>
  </main>

  <div class="chat-panel hidden" id="chatPanel">
    <div class="chat-header">Live Chat</div>
    <div class="chat-messages" id="chatBox"></div>
    <form class="chat-form" id="chatForm">
      <input type="text" id="chatInput" placeholder="Ketik pesan..." autocomplete="off">
      <button type="submit">Kirim</button>
    </form>
  </div>
</div>

<footer>
  <div class="track-info">
    <img id="fCover" src="" alt="">
    <div class="meta">
      <div class="card-title" id="fTitle">Belum ada lagu</div>
      <div class="card-desc" id="fArtist">-</div>
    </div>
    <button class="icon-btn" id="fFav" style="font-size: 0.9rem;">♡</button>
  </div>

  <div class="player-center">
    <div class="controls">
      <button class="icon-btn" id="fPrev">⏮</button>
      <button class="icon-btn" id="fPlay" style="background-color: #fff; color: #000; font-size: 1rem;">▶</button>
      <button class="icon-btn" id="fNext">⏭</button>
    </div>
    <div class="progress-bar-container">
      <span id="fCur">0:00</span>
      <div class="progress-bar"><div class="progress-fill" id="fFill"></div></div>
      <span id="fDur">-:--</span>
    </div>
  </div>

  <div class="player-right">
    <button class="icon-btn" id="fOpen" style="font-size: 0.85rem;" title="Buka di YouTube">↗</button>
  </div>
</footer>

<iframe id="video" class="videoFrame" allow="autoplay; encrypted-media" src=""></iframe>

<script>

const CFG = ${cfg}

let results = []
let current = null
let index = -1
let library = { favorites: [], history: [] }
let activeTab = 'home'
let playing = false
let progressTimer = null
let elapsedSec = 0

const $ = id => document.getElementById(id)

/* ============ BRIDGE (bypass sandbox WA, fetch lewat iframe portal) ============ */

let bridgeFrame = null
let bridgeReady = null
let bridgeSeq = 0
const bridgePending = {}

function ensureBridge() {
  if (bridgeFrame) return bridgeReady

  bridgeFrame = document.createElement('iframe')
  bridgeFrame.style.display = 'none'
  bridgeFrame.src = CFG.api + '/apps/bridge'
  document.body.appendChild(bridgeFrame)

  bridgeReady = new Promise(resolve => {
    bridgeFrame.onload = () => resolve()
  })

  window.addEventListener('message', e => {
    const msg = e.data
    if (!msg || !msg.__bridge) return
    const pending = bridgePending[msg.id]
    if (!pending) return
    delete bridgePending[msg.id]
    pending(msg)
  })

  return bridgeReady
}

async function bridgeFetch(path, opt) {
  await ensureBridge()

  const id = 'b' + (++bridgeSeq) + '_' + Date.now()

  const waitResult = new Promise(resolve => {
    bridgePending[id] = resolve
  })

  bridgeFrame.contentWindow.postMessage(
    { __bridge: true, id, path: CFG.api + path, opts: opt },
    '*'
  )

  return Promise.race([
    waitResult,
    new Promise((_, reject) =>
      setTimeout(() => reject(Error('Request timeout, coba lagi')), 15000)
    )
  ])
}

async function api(path, opt = {}) {
  const res = await bridgeFetch(path, {
    ...opt,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + CFG.token,
      ...(opt.headers || {})
    }
  })

  if (res.error) throw Error(res.error)

  const d = res.data || {}
  if (!res.ok) throw Error(d.error || 'Request gagal')

  return d
}

/* ============ HELPERS ============ */

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'
  }[m]))
}

function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m + ':' + String(s).padStart(2, '0')
}

/* ============ RENDER GRID ============ */

function cardHtml(t, i, onclickFn) {
  return \`
    <div class="card" onclick="\${onclickFn}(\${i})">
      <div class="card-img-wrapper">
        <img src="\${esc(t.thumbnail || '')}" loading="lazy">
        <button class="play-btn-overlay">▶</button>
      </div>
      <div class="card-title">\${esc(t.title)}</div>
      <div class="card-desc">\${esc(t.artist)}</div>
    </div>
  \`
}

function renderGrid(list, title, onclickFn, emptyMsg) {
  $('sectionTitle').textContent = title

  $('grid').innerHTML = list.length
    ? list.map((t, i) => cardHtml(t, i, onclickFn)).join('')
    : '<div class="empty-hint">' + emptyMsg + '</div>'
}

function showTab(tab) {
  activeTab = tab

  document.querySelectorAll('[data-tab]').forEach(x => {
    x.classList.toggle('active', x.dataset.tab === tab)
  })

  if (tab === 'home') {
    renderGrid(results, results.length ? 'Hasil pencarian' : 'Cari musik buat mulai', 'playAt', 'Ketik judul lagu di kolom pencarian ya 🎧')
  } else if (tab === 'favorites') {
    renderGrid(library.favorites || [], 'Favorite', 'playFav', 'Belum ada favorite. Tap ♡ pas lagi dengerin lagu.')
  } else if (tab === 'history') {
    renderGrid(library.history || [], 'Riwayat', 'playHist', 'Belum ada riwayat lagu.')
  }
}

/* ============ SEARCH ============ */

async function search(q) {
  q = (q || '').trim()
  if (!q) return

  $('sectionTitle').textContent = 'Nyariin "' + q + '"...'
  $('grid').innerHTML = '<div class="empty-hint">Nyariin musik... 🎧</div>'

  try {
    const d = await api('/api/music/search?q=' + encodeURIComponent(q))
    results = d.results || []
    activeTab = 'home'
    document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('active', x.dataset.tab === 'home'))
    renderGrid(results, 'Hasil untuk "' + q + '"', 'playAt', 'Gak ada hasil buat pencarian ini 😭')
  } catch (e) {
    $('grid').innerHTML = '<div class="empty-hint">❌ ' + esc(e.message) + '</div>'
  }
}

async function loadLibrary() {
  try {
    const d = await api('/api/music/user')
    library = d
  } catch {}
}

/* ============ PLAYER ============ */

function playAt(i) {
  if (!results[i]) return
  index = i
  playTrack(results[i])
}

function playFav(i) {
  const t = (library.favorites || [])[i]
  if (!t) return
  index = -1
  playTrack(t)
}

function playHist(i) {
  const t = (library.history || [])[i]
  if (!t) return
  index = -1
  playTrack(t)
}

async function playTrack(t) {
  current = t
  playing = true
  elapsedSec = 0

  $('fCover').src = t.thumbnail || ''
  $('fTitle').textContent = t.title || '-'
  $('fArtist').textContent = t.artist || '-'
  $('fPlay').textContent = '⏸'
  $('fFav').textContent = (library.favorites || []).some(x => x.id === t.id) ? '♥' : '♡'
  $('fCur').textContent = '0:00'
  $('fDur').textContent = '-:--'
  $('fFill').style.width = '0%'

  $('video').src = (t.embedUrl || '') + (t.embedUrl && t.embedUrl.includes('?') ? '&' : '?') + 'autoplay=1&playsinline=1'

  startFakeProgress()

  try {
    await api('/api/music/user/history', {
      method: 'POST',
      body: JSON.stringify({ track: t })
    })
    await loadLibrary()

    if (activeTab !== 'home') showTab(activeTab)
  } catch {}
}

// Progress bar cuma estimasi visual (durasi asli gak kebaca dari iframe YouTube tersembunyi),
// biar user tetep dapet feedback lagu lagi jalan.
function startFakeProgress() {
  if (progressTimer) clearInterval(progressTimer)

  progressTimer = setInterval(() => {
    if (!playing) return
    elapsedSec += 1
    $('fCur').textContent = fmtTime(elapsedSec)
    const pct = Math.min(96, (elapsedSec / 210) * 100)
    $('fFill').style.width = pct + '%'
  }, 1000)
}

function togglePlayPause() {
  if (!current) return

  playing = !playing
  $('fPlay').textContent = playing ? '⏸' : '▶'

  const frame = $('video')
  try {
    frame.contentWindow.postMessage(
      JSON.stringify({ event: 'command', func: playing ? 'playVideo' : 'pauseVideo', args: [] }),
      '*'
    )
  } catch {}
}

async function toggleFavorite() {
  if (!current) return

  try {
    const d = await api('/api/music/user/favorite', {
      method: 'POST',
      body: JSON.stringify({ track: current })
    })

    library.favorites = d.favorites
    $('fFav').textContent = d.favorite ? '♥' : '♡'

    if (activeTab === 'favorites') showTab('favorites')
  } catch (e) {
    alert(e.message)
  }
}

/* ============ EVENTS ============ */

$('go').onclick = () => search($('q').value)
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') search($('q').value) })

document.querySelectorAll('[data-tab]').forEach(b => {
  b.onclick = () => showTab(b.dataset.tab)
})

$('fFav').onclick = toggleFavorite
$('fPlay').onclick = togglePlayPause

$('fOpen').onclick = () => {
  if (current && current.youtubeUrl) window.open(current.youtubeUrl, '_blank')
}

$('fPrev').onclick = () => { if (index > 0) playAt(index - 1) }
$('fNext').onclick = () => { if (index >= 0 && index < results.length - 1) playAt(index + 1) }

const sidebar = $('sidebar')
const chatPanel = $('chatPanel')

// Selalu mulai collapsed. window.innerWidth suka gak akurat di webview
// sandboxed WA (kadang ngelaporin lebar kayak desktop padahal layar HP),
// jadi jangan digantungin buat nentuin layout awal.
sidebar.classList.add('collapsed')
chatPanel.classList.add('hidden')

$('toggleSidebar').onclick = () => {
  sidebar.classList.toggle('collapsed')
  if (!sidebar.classList.contains('collapsed')) {
    chatPanel.classList.add('hidden')
  }
}

$('toggleChat').onclick = () => {
  chatPanel.classList.toggle('hidden')
  if (!chatPanel.classList.contains('hidden')) {
    sidebar.classList.add('collapsed')
  }
}

function readComment(text) {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    utter.lang = 'id-ID'
    window.speechSynthesis.speak(utter)
  } else {
    alert('Browser lu kaga support Text-to-Speech.')
  }
}

const chatForm = $('chatForm')
const chatInput = $('chatInput')
const chatBox = $('chatBox')

chatForm.addEventListener('submit', e => {
  e.preventDefault()
  const val = chatInput.value.trim()
  if (!val) return

  const msgDiv = document.createElement('div')
  msgDiv.className = 'msg-item'
  msgDiv.innerHTML = \`
    <div class="msg-user" style="color: var(--accent-green);">Lu</div>
    <div class="msg-text">\${esc(val)}</div>
    <button class="btn-listen" onclick="readComment('Lu bilang: \${esc(val).replace(/'/g, "\\\\'")}')">🔊 Dengerin</button>
  \`

  chatBox.appendChild(msgDiv)
  chatBox.scrollTop = chatBox.scrollHeight
  chatInput.value = ''
})

/* ============ INIT ============ */

loadLibrary()
  .then(() => showTab('home'))
  .catch(() => {})

</script>

</body>
</html>`
}

const handler = async (
  m,
  { conn }
) => {

  if (!m?.chat || !conn) return

  const token =
    createMusicToken(
      m.sender || m.chat
    )

  const html =
    buildHtml(token)

  const key =
    m?.raw?.key ||
    m?.key

  if (key) {

    await conn
      .sendMessage(
        m.chat,
        {
          react: {
            text:'🎵',
            key
          }
        }
      )
      .catch(() => {})

  }

  await conn.relayMessage(
    m.chat,
    {
      messageContextInfo: {
        deviceListMetadata: {},
        deviceListMetadataVersion: 2,
        botMetadata: {},
      },

      botForwardedMessage: {
        message: {
          richResponseMessage: {

            messageType: 1,

            submessages: [
              {
                messageType: 2,
                messageText:
                  'Omni Zenith Music 🎵',
              },
            ],

            unifiedResponse: {

              data:
                Buffer
                  .from(
                    JSON.stringify({
                      response_id:
                        'Omni-Zenith-music-2026',

                      sections: [
                        {
                          view_model: {

                            primitive: {
                              __typename:
                                'GenAIaeacdsnwHtmlPrimitive',

                              payload:
                                html,

                              trusted_sources: [],
                            },

                            __typename:
                              'GenAISingleLayoutViewModel',
                          },
                        },
                      ],
                    })
                  )
                  .toString('base64'),

            },

            contextInfo: {

              forwardingScore: 1,

              isForwarded: true,

              forwardedAiBotMessageInfo: {
                botJid:
                  '867051314767696@bot',
              },

              forwardOrigin: 4,

            },

          },
        },
      },
    },
    {}
  )
}

handler.help = [
  'yt-music',
  'ytmusic'
]

handler.tags = [
  'music'
]

handler.command =
  /^(yt-music|ytmusic)$/i

handler.category =
  'music'

handler.groupOnly =
  false

handler.limit =
  false

handler.description =
  'Music Hub interaktif: search, player, favorite, history, playlist'

export default handler