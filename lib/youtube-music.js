const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3'
const REQUEST_TIMEOUT_MS = 15 * 1000

const COUNTRIES = {
  id: { code: 'ID', name: 'Indonesia', language: 'id' },
  eng: { code: 'US', name: 'Amerika Serikat (chart English)', language: 'en' },
  us: { code: 'US', name: 'Amerika Serikat', language: 'en' },
  gb: { code: 'GB', name: 'Britania Raya', language: 'en' },
  au: { code: 'AU', name: 'Australia', language: 'en' },
  ca: { code: 'CA', name: 'Kanada', language: 'en' },
  jp: { code: 'JP', name: 'Jepang', language: 'ja' },
  kr: { code: 'KR', name: 'Korea Selatan', language: 'ko' },
}

function getApiKey() {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY belum diisi di .env atau environment panel.')
  }
  return apiKey
}

async function youtubeRequest(endpoint, params) {
  const url = new URL(`${YOUTUBE_API_BASE}/${endpoint}`)
  url.search = new URLSearchParams({ ...params, key: getApiKey() }).toString()

  const response = await fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { Accept: 'application/json' }
  })

  let data
  try {
    data = await response.json()
  } catch {
    throw new Error(`Respons YouTube API tidak valid (HTTP ${response.status}).`)
  }

  if (!response.ok) {
    const reason = data.error?.errors?.[0]?.reason
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
      throw new Error('Kuota YouTube API hari ini habis. Coba lagi besok.')
    }
    throw new Error(
      `YouTube API gagal (HTTP ${response.status}): ${data.error?.message || response.statusText}`
    )
  }

  return data
}

function videoIdList(items) {
  return [...new Set((items || [])
    .map(item => item.id?.videoId || item.id)
    .filter(id => typeof id === 'string' && id))]
}

function parseDuration(value = '') {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value)
  if (!match) return '-'
  const hours = Number(match[1] || 0)
  const minutes = Number(match[2] || 0)
  const seconds = Number(match[3] || 0)
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`
}

function mapVideo(video) {
  const publishedAt = video.snippet?.publishedAt || ''
  return {
    id: video.id,
    title: video.snippet?.title || 'Judul tidak tersedia',
    artist: video.snippet?.channelTitle || 'Kanal tidak diketahui',
    publishedYear: publishedAt.slice(0, 4) || '-',
    likes: video.statistics?.likeCount ?? null,
    views: video.statistics?.viewCount ?? null,
    duration: parseDuration(video.contentDetails?.duration),
    url: `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`
  }
}

export async function searchMusic(query) {
  const cleanQuery = String(query || '').trim()
  if (!cleanQuery) throw new Error('Masukkan judul lagu atau nama artis.')

  const search = await youtubeRequest('search', {
    part: 'snippet',
    type: 'video',
    videoCategoryId: '10',
    maxResults: '5',
    order: 'relevance',
    q: `${cleanQuery} official music`,
    regionCode: 'ID',
    relevanceLanguage: 'id'
  })
  const ids = videoIdList(search.items)
  if (!ids.length) return []

  const details = await youtubeRequest('videos', {
    part: 'snippet,statistics,contentDetails',
    id: ids.join(',')
  })
  const byId = new Map((details.items || []).map(video => [video.id, video]))
  return ids.map(id => byId.get(id)).filter(Boolean).map(mapVideo)
}

export async function getTopMusic(country = 'id') {
  const requestedCountry = String(country || 'id').toLowerCase()
  const config = COUNTRIES[requestedCountry]
  if (!config) {
    throw new Error(
      `Kode negara tidak didukung. Gunakan ${Object.keys(COUNTRIES).join(', ')}.`
    )
  }

  const result = await youtubeRequest('videos', {
    part: 'snippet,statistics,contentDetails',
    chart: 'mostPopular',
    regionCode: config.code,
    videoCategoryId: '10',
    maxResults: '10'
  })

  return {
    country: config.name,
    videos: (result.items || []).map(mapVideo)
  }
}

export function formatMusicDetails(video) {
  return [
    `🎵 *${video.title}*`,
    '',
    `🎤 Artis/kanal: ${video.artist}`,
    `👍 Likes: ${video.likes == null ? 'Tidak tersedia' : Number(video.likes).toLocaleString('id-ID')}`,
    `👀 Views: ${video.views == null ? 'Tidak tersedia' : Number(video.views).toLocaleString('id-ID')}`,
    `📅 Tahun publikasi YouTube: ${video.publishedYear}`,
    `⏱️ Durasi: ${video.duration}`,
    `▶️ Dengarkan di YouTube: ${video.url}`,
  ].join('\n')
}

export function formatTopMusic(country, videos) {
  if (!videos.length) return `Belum ada chart musik untuk ${country} saat ini.`

  return [
    `🎧 *TOP MUSIC — ${country.toUpperCase()}*`,
    '_Chart populer YouTube Music · 10 video_',
    '',
    ...videos.map((video, index) => [
      `*${index + 1}. ${video.title}*`,
      `🎤 ${video.artist} · 👍 ${video.likes == null ? '-' : Number(video.likes).toLocaleString('id-ID')}`,
      `📅 ${video.publishedYear} · ▶️ ${video.url}`
    ].join('\n')),
    '',
    '_Tahun menunjukkan waktu publikasi video, bukan selalu tanggal pertama lagu dirilis._'
  ].join('\n')
}

export function supportedMusicCountries() {
  return Object.keys(COUNTRIES)
}
