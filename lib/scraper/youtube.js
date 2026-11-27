import axios from 'axios';

export async function searchYoutube(query) {
  if (!query || !String(query).trim()) {
    throw new Error('Query YouTube kosong.');
  }

  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    String(query).trim()
  )}`;

  const response = await axios.get(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/154.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9'
    },
    timeout: 15000
  });

  const html = response.data;

  const match = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);

  if (!match) {
    throw new Error('Video YouTube tidak ditemukan.');
  }

  return `https://www.youtube.com/watch?v=${match[1]}`;
}

export async function getYoutubeDirectUrl(youtubeUrl, quality = '360') {
  if (!youtubeUrl) {
    throw new Error('URL YouTube kosong.');
  }

  const oembed = await axios.get(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(youtubeUrl)}&format=json`,
    {
      timeout: 15000,
      headers: {
        'User-Agent': 'Mozilla/5.0'
      }
    }
  );

  const data = oembed.data || {};

  return {
    url: '',
    title: data.title || 'YouTube Video',
    author: data.author_name || 'YouTube',
    duration: 0,
    thumb: data.thumbnail_url || ''
  };
}

export default {
  searchYoutube,
  getYoutubeDirectUrl
};