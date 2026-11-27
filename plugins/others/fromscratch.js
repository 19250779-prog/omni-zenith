/**
 * FromScratch APIs — integrasi semua endpoint https://api.fromscratch.web.id
 * Sumber fitur: dashboard FromScratch (AI, downloader, generate, search, tools, utility).
 * Command-nya dibuat unik (awalan fs di beberapa) biar gak tabrakan sama plugin bawaan.
 */

import axios from 'axios';

const BASE = 'https://api.fromscratch.web.id/v1/api';

const JEDA_429 = 1600;
const MAKS_MEDIA = 10;

async function fetchApi(path, params = {}, timeout = 60000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data } = await axios.get(BASE + path, { params, timeout });
      if (data && typeof data === 'object' && data.status && data.status !== 200) {
        throw new Error(data.message || `API error ${data.status}`);
      }
      return data;
    } catch (e) {
      const status = e?.response?.status;
      if (status === 429 && attempt === 0) {
        await new Promise(r => setTimeout(r, JEDA_429));
        continue;
      }
      if (e?.response?.data?.message) throw new Error(e.response.data.message);
      throw e;
    }
  }
}

async function kirimTeks(conn, m, teks) {
  await conn.sendMessage(m.chat, { text: teks }, { quoted: m });
}

function teksPutih(value, fallback = '-') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

// Ambil semua URL media dari respons downloader yang bentuknya beda-beda.
// prefer = tipe fallback kalau URL gak ada ekstensi file (video/audio/image).
function kumpulMedia(data, prefer = '') {
  const hasil = [];
  const lihat = new Set();

  const tebakTipe = (url) => {
    const u = url.split('?')[0].toLowerCase();
    if (/\.(mp3|m4a|aac|opus|ogg|wav|flac)$/.test(u)) return 'audio';
    if (/\.(mp4|webm|mov|mkv|avi)$/.test(u)) return 'video';
    if (/\.(jpe?g|png|gif|webp|bmp)$/.test(u)) return 'image';
    return prefer || 'dokumen';
  };

  const dorong = (u, tipe) => {
    if (typeof u !== 'string' || !/^https?:\/\//i.test(u)) return;
    if (lihat.has(u)) return;
    lihat.add(u);
    hasil.push({ url: u, type: tipe || tebakTipe(u) });
  };

  const jalan = (node) => {
    if (!node) return;
    if (Array.isArray(node)) { node.forEach(jalan); return; }
    if (typeof node !== 'object') return;

    dorong(node.url || node.link);
    dorong(node.download_url || node.downloadUrl);
    dorong(node.video_url || node.videoUrl, 'video');
    dorong(node.audio_url || node.audioUrl, 'audio');
    dorong(node.image_url || node.imageUrl, 'image');
    dorong(node.media_url, node.tipe || node.type);
    dorong(node.video, 'video');
    dorong(node.audio, 'audio');
    dorong(node.image, 'image');
    dorong(node.img, 'image');
    dorong(node.photo, 'image');
    dorong(node.mp3, 'audio');

    for (const kunci of ['media', 'result', 'results', 'data', 'downloads', 'links']) {
      if (node[kunci] && typeof node[kunci] === 'object') jalan(node[kunci]);
    }
  };

  jalan(data);
  return hasil.slice(0, MAKS_MEDIA);
}

async function kirimMedia(conn, m, daftar, caption = '') {
  if (!daftar.length) return false;
  for (const media of daftar) {
    if (media.type === 'audio') {
      await conn.sendMessage(m.chat, { audio: { url: media.url }, mimetype: 'audio/mpeg' }, { quoted: m });
    } else if (media.type === 'video') {
      await conn.sendMessage(m.chat, { video: { url: media.url }, caption }, { quoted: m });
    } else if (media.type === 'image') {
      await conn.sendMessage(m.chat, { image: { url: media.url }, caption }, { quoted: m });
    } else {
      const namaFile = String(caption || 'file').replace(/\n+/g, ' — ').slice(0, 80);
      await conn.sendMessage(m.chat, { document: { url: media.url }, fileName: namaFile }, { quoted: m });
    }
  }
  return true;
}

function potong(teks, maks = 3500) {
  const s = String(teks ?? '');
  return s.length > maks ? s.slice(0, maks) + '\n\n...(kepotong, terlalu panjang)' : s;
}

function ambilInfo(data) {
  const d = data?.data ?? data;
  const judul = teksPutih(d?.title || d?.song_name || d?.songName || d?.track || d?.filename || d?.fileName);
  const artis = teksPutih(d?.artist || d?.artists || d?.channel || d?.author || d?.uploader);
  const durasi = teksPutih(d?.duration || d?.duration_formatted);
  const kualitas = teksPutih(d?.quality || d?.format);
  const bagian = [];
  if (judul !== '-') bagian.push(`*${judul}*`);
  if (artis !== '-') bagian.push(artis);
  if (durasi !== '-') bagian.push(durasi);
  if (kualitas !== '-') bagian.push(kualitas);
  return bagian.join(' • ');
}

// ---------- Handler per fitur ----------

async function fiturStatus(conn, m) {
  const res = await fetchApi('/stats', {}, 30000);
  const d = res?.data || {};
  const endpoint = Object.entries(d.endpoints || {})
    .map(([nama, jml]) => `• ${nama}: ${jml}`)
    .join('\n');
  await kirimTeks(conn, m,
    `*FROMSCRATCH API — SERVER STATUS*\n\n` +
    `Total request: ${d.total ?? '-'}\n\n` +
    `*Pemakaian per endpoint:*\n${endpoint || '-'}\n\n` +
    `Sumber: api.fromscratch.web.id`
  );
}

async function fiturAi4Chat(conn, m, text) {
  if (!text) throw new Error('Kasih pertanyaan dulu.\nContoh: .ai4chat halo');
  const res = await fetchApi('/ai/ai4chat', { chat: text }, 60000);
  await kirimTeks(conn, m, potong(res?.data?.result || res?.data?.response || 'Respons kosong.'));
}

async function fiturGrammar(conn, m, text) {
  if (!text) throw new Error('Kasih teks yang mau dicek (10-5000 karakter).\nContoh: .grammar She go to school');
  const res = await fetchApi('/ai/grammar', { text }, 90000);
  const lapor = res?.data?.raw?.report_data || res?.data?.analysis || {};
  const diperbaiki = teksPutih(lapor.corrected_text || res?.data?.correctedText, '');
  const errors = Array.isArray(lapor.errors) ? lapor.errors : [];
  const rincian = errors.map(e =>
    `• "${e.source}" → "${e.replacement}" (${e.error_type})`
  ).join('\n');
  await kirimTeks(conn, m,
    `*GRAMMAR CHECK*\n\n` +
    `Teks asli:\n${text}\n\n` +
    (diperbaiki ? `Teks perbaikan:\n${diperbaiki}\n\n` : '') +
    (rincian ? `*Masalah ditemukan:*\n${rincian}` : 'Tidak ada masalah grammar.')
  );
}

async function fiturHumanize(conn, m, text) {
  if (!text) throw new Error('Kasih teks yang mau dihumanisasi (maks 3000 karakter).\nContoh: .humanize teks lu --lang id --level enhanced');
  const lang = /--lang\s+(\S+)/.exec(text)?.[1];
  const level = /--level\s+(\S+)/.exec(text)?.[1];
  const teksBersih = text.replace(/--lang\s+\S+/g, '').replace(/--level\s+\S+/g, '').trim();
  if (!teksBersih) throw new Error('Teksnya kosong setelah flag dihapus.');
  const res = await fetchApi('/ai/humanize', {
    text: teksBersih,
    ...(lang ? { language: lang } : {}),
    ...(level ? { level } : {})
  }, 90000);
  await kirimTeks(conn, m, potong(res?.data?.result || res?.data?.humanized || res?.data?.output || 'Respons kosong.'));
}

async function fiturIshChat(conn, m, text) {
  if (!text) throw new Error('Kasih pertanyaan dulu.\nContoh: .ishchat halo --model grok-4-fast-reasoning');
  const model = /--model\s+(\S+)/.exec(text)?.[1];
  const query = text.replace(/--model\s+\S+/g, '').trim();
  if (!query) throw new Error('Pertanyaannya kosong setelah flag dihapus.');
  const res = await fetchApi('/ai/ishchat', {
    query,
    ...(model ? { model } : {})
  }, 90000);
  await kirimTeks(conn, m,
    potong(res?.data?.response || 'Respons kosong.') +
    (res?.data?.model_used ? `\n\n_Model: ${res.data.model_used}_` : '')
  );
}

async function fiturMuslimAi(conn, m, text) {
  if (!text) throw new Error('Kasih pertanyaan seputar Islam/Quran.\nContoh: .muslimai apa itu shalat');
  const res = await fetchApi('/ai/muslimai', { q: text }, 90000);
  await kirimTeks(conn, m, potong(res?.data?.answer || res?.data?.result || 'Respons kosong.'));
}

async function fiturPublicAi(conn, m, text) {
  if (!text) throw new Error('Kasih pertanyaan dulu (maks 2000 karakter).\nContoh: .publicai siapa presiden indonesia');
  const res = await fetchApi('/ai/publicai', { query: text }, 90000);
  await kirimTeks(conn, m, potong(res?.data?.response || res?.data?.result || 'Respons kosong.'));
}

async function fiturWebpilot(conn, m, text, sederhana) {
  if (!text) throw new Error(`Kasih pertanyaan dulu.\nContoh: .${sederhana ? 'wpsimple' : 'webpilot'} resep nasi goreng`);
  const res = await fetchApi(sederhana ? '/ai/webpilot/simple' : '/ai/webpilot/details', { query: text }, 90000);
  await kirimTeks(conn, m, potong(res?.data?.response || res?.data?.result || 'Respons kosong.'));
}

// ----- Downloader -----

function wajibUrl(text, contoh) {
  const url = (text || '').trim();
  if (!url) throw new Error(`Kirim link-nya dong.\nContoh: ${contoh}`);
  if (!/^https?:\/\//i.test(url)) throw new Error('Itu bukan link yang valid (harus mulai http/https).');
  return url;
}

async function fiturDownloader(conn, m, path, url, caption = '', timeout = 90000, prefer = '') {
  const res = await fetchApi(path, { url }, timeout);
  const daftar = kumpulMedia(res, prefer);
  const info = ambilInfo(res);
  const cap = [caption, info].filter(Boolean).join('\n');
  const terkirim = await kirimMedia(conn, m, daftar, cap);
  if (!terkirim) {
    const d = res?.data;
    if (d && typeof d === 'object') {
      const daftarLink = [];
      const jalan = (node, nama) => {
        if (typeof node === 'string' && /^https?:\/\//i.test(node)) daftarLink.push(`• ${nama || node}`);
        else if (Array.isArray(node)) node.forEach((n, i) => jalan(n, `${nama}[${i}]`));
        else if (node && typeof node === 'object') {
          for (const [k, v] of Object.entries(node)) jalan(v, nama ? `${nama}.${k}` : k);
        }
      };
      jalan(d, 'data');
      if (daftarLink.length) {
        await kirimTeks(conn, m, `*DOWNLOAD BERHASIL — daftar link:*\n${daftarLink.slice(0, 20).join('\n')}`);
        return;
      }
    }
    throw new Error('API gak ngasih link download yang kebaca.');
  }
}

async function fiturYoutube(conn, m, text) {
  const pecah = (text || '').trim().split(/\s+/).filter(Boolean);
  if (!pecah.length) throw new Error('Kirim link YouTube + opsi.\nContoh: .fsyt https://youtu.be/xxx mp4 720\natau .fsyt https://youtu.be/xxx mp3 128');
  const url = pecah[0];
  if (!/^https?:\/\//i.test(url)) throw new Error('Token pertama harus link YouTube.');
  const type = /^(mp3|mp4)$/i.test(pecah[1] || '') ? pecah[1].toLowerCase() : 'mp4';
  const format = /^[0-9]{2,4}$/.test(pecah[2] || '') ? pecah[2] : (type === 'mp3' ? '128' : '360');
  await fiturDownloader(conn, m, '/down/youtube', url, `YouTube ${type.toUpperCase()} ${format}`, 120000, type === 'mp3' ? 'audio' : 'video');
}

// ----- Generate -----

async function fiturBrat(conn, m, text) {
  if (!text) throw new Error('Kasih teks buat gambar brat.\nContoh: .fsbrat hai sayang');
  const res = await fetchApi('/generate/brat', { text }, 60000);
  const url = res?.data?.imageUrl;
  if (!url) throw new Error('Gagal generate gambar brat.');
  await conn.sendMessage(m.chat, { image: { url }, caption: text }, { quoted: m });
}

// ----- Search -----

async function fiturBaRandom(conn, m) {
  const res = await fetchApi('/search/bluearchive/random', {}, 30000);
  const url = res?.data?.imageUrl;
  if (!url) throw new Error('Gagal ambil gambar Blue Archive.');
  await conn.sendMessage(m.chat, { image: { url } }, { quoted: m });
}

async function fiturBaChar(conn, m, text) {
  if (!text) throw new Error('Kasih nama karakter Blue Archive.\nContoh: .fsbainfo hoshino');
  const res = await fetchApi('/search/bluearchive/char', { name: text }, 30000);
  const d = res?.data || {};
  if (!d.name && !d.bio) throw new Error(`Karakter "${text}" gak ketemu.`);
  const profil = d.profile && typeof d.profile === 'object'
    ? Object.entries(d.profile).map(([k, v]) => `• ${k}: ${v}`).join('\n')
    : '';
  const info = [
    d.imgSmall ? { type: 'image', url: d.imgSmall } : null
  ].filter(Boolean);
  await kirimTeks(conn, m,
    `*BLUE ARCHIVE — ${d.name || text}*\n\n` +
    `${d.bio ? d.bio + '\n\n' : ''}` +
    `Type: ${d.type || '-'}\nRole: ${d.role || '-'}\nPosition: ${d.position || '-'}` +
    (profil ? `\n\n*Profil:*\n${profil}` : '')
  );
  await kirimMedia(conn, m, info);
}

async function fiturJadwalSholat(conn, m, text) {
  if (!text) throw new Error('Kasih nama kota.\nContoh: .fssholat jakarta');
  const res = await fetchApi('/search/jadwalsholat', { city: text }, 30000);
  const d = res?.data || {};
  const j = d.schedule || {};
  await kirimTeks(conn, m,
    `*JADWAL SHOLAT — ${d.city_name || text}*\n` +
    `${d.date_info ? `${d.date_info.day_name}, ${d.date_info.date} ${d.date_info.month} ${d.date_info.year}` : ''}\n\n` +
    `Imsyak: ${j.imsyak || '-'}\n` +
    `Shubuh: ${j.shubuh || '-'}\n` +
    `Terbit: ${j.terbit || '-'}\n` +
    `Dhuha: ${j.dhuha || '-'}\n` +
    `Dzuhur: ${j.dzuhur || '-'}\n` +
    `Ashar: ${j.ashr || '-'}\n` +
    `Maghrib: ${j.maghrib || '-'}\n` +
    `Isya: ${j.isya || '-'}`
  );
}

async function fiturWaifu(conn, m, text) {
  const tipe = (text || '').trim().toLowerCase();
  const res = await fetchApi('/search/waifu/random', tipe ? { type: tipe } : {}, 30000);
  const url = res?.data?.imageUrl || res?.data?.url;
  if (!url) throw new Error(res?.message || 'Gagal ambil gambar waifu.');
  await conn.sendMessage(m.chat, { image: { url } }, { quoted: m });
}

// ----- Tools -----

async function fiturBase64(conn, m, text, mode) {
  if (!text) throw new Error(mode === 'encode'
    ? 'Kasih teks yang mau di-encode.\nContoh: .fsb64e halo dunia'
    : mode === 'decode'
      ? 'Kasih base64 yang mau di-decode.\nContoh: .fsb64d aGFsbw=='
      : 'Kasih teks atau base64.\nContoh: .fsb64 aGFsbw==');
  const params = mode === 'decode' ? { encoded: text } : mode === 'auto' ? { input: text } : { text };
  const res = await fetchApi(`/tools/base64/${mode}`, params, 30000);
  const d = res?.data || {};
  const hasil = mode === 'decode' ? d.decoded : (d.encoded || d.output);
  const keterangan = d.operation ? `(terdeteksi: ${d.operation})` : '';
  await kirimTeks(conn, m, `*BASE64 ${mode.toUpperCase()}* ${keterangan}\n\nInput:\n${text}\n\nHasil:\n${hasil ?? '(kosong)'}`);
}

async function fiturUuid(conn, m, text) {
  const pecah = (text || '').trim().split(/\s+/).filter(Boolean);
  const jumlah = Math.min(Math.max(parseInt(pecah[0], 10) || 1, 1), 100);
  const format = ['default', 'uppercase', 'no-dashes', 'braces', 'urn'].includes((pecah[1] || '').toLowerCase())
    ? pecah[1].toLowerCase() : 'default';
  if (jumlah === 1) {
    const res = await fetchApi('/tools/uuid/single', {}, 30000);
    await kirimTeks(conn, m, `*UUID v4*\n\n${res?.data?.uuid || '-'}`);
  } else {
    const res = await fetchApi('/tools/uuid/multiple', { count: jumlah }, 30000);
    const daftar = res?.data?.uuids || [];
    await kirimTeks(conn, m, `*UUID v4 (${daftar.length} pcs${format !== 'default' ? `, ${format}` : ''})*\n\n${daftar.join('\n')}`);
  }
}

// ---------- Dispatch ----------

const handler = async (m, { conn, command, text }) => {
  const cmd = (command || '').toLowerCase();
  await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

  try {
    switch (cmd) {
      // Utility
      case 'fsstatus': await fiturStatus(conn, m); break;

      // AI
      case 'ai4chat': await fiturAi4Chat(conn, m, text); break;
      case 'grammar': await fiturGrammar(conn, m, text); break;
      case 'humanize': await fiturHumanize(conn, m, text); break;
      case 'ishchat': await fiturIshChat(conn, m, text); break;
      case 'muslimai': await fiturMuslimAi(conn, m, text); break;
      case 'publicai': await fiturPublicAi(conn, m, text); break;
      case 'webpilot': await fiturWebpilot(conn, m, text, false); break;
      case 'wpsimple': await fiturWebpilot(conn, m, text, true); break;

      // Downloader
      case 'fsig': await fiturDownloader(conn, m, '/down/instagram', wajibUrl(text, '.fsig https://www.instagram.com/p/xxx'), 'Instagram'); break;
      case 'fsmediafire': await fiturDownloader(conn, m, '/down/mediafire', wajibUrl(text, '.fsmediafire https://www.mediafire.com/file/xxx'), 'Mediafire'); break;
      case 'fstt': await fiturDownloader(conn, m, '/down/tiktok', wajibUrl(text, '.fstt https://www.tiktok.com/@user/video/xxx'), 'TikTok', 90000, 'video'); break;
      case 'fsspotify': await fiturDownloader(conn, m, '/down/spotify', wajibUrl(text, '.fsspotify https://open.spotify.com/track/xxx'), 'Spotify', 90000, 'audio'); break;
      case 'fstwitter': await fiturDownloader(conn, m, '/down/twitter', wajibUrl(text, '.fstwitter https://x.com/user/status/xxx'), 'Twitter/X', 90000, 'video'); break;
      case 'fsyt': await fiturYoutube(conn, m, text); break;

      // Generate
      case 'fsbrat': await fiturBrat(conn, m, text); break;

      // Search
      case 'fsba': await fiturBaRandom(conn, m); break;
      case 'fsbainfo': await fiturBaChar(conn, m, text); break;
      case 'fssholat': await fiturJadwalSholat(conn, m, text); break;
      case 'fswaifu': await fiturWaifu(conn, m, text); break;

      // Tools
      case 'fsb64': await fiturBase64(conn, m, text, 'auto'); break;
      case 'fsb64e': await fiturBase64(conn, m, text, 'encode'); break;
      case 'fsb64d': await fiturBase64(conn, m, text, 'decode'); break;
      case 'fsuuid': await fiturUuid(conn, m, text); break;

      default:
        await kirimTeks(conn, m, 'Command FromScratch gak dikenal. Cek .menu kategori others.');
    }

    await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } });
  } catch (e) {
    await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } });
    await kirimTeks(conn, m, `❌ ${e.message || e}`);
  }
};

handler.help = [
  'fsstatus',
  'ai4chat', 'grammar', 'humanize', 'ishchat', 'muslimai', 'publicai', 'webpilot', 'wpsimple',
  'fsig', 'fsmediafire', 'fstt', 'fsspotify', 'fstwitter', 'fsyt',
  'fsbrat',
  'fsba', 'fsbainfo', 'fssholat', 'fswaifu',
  'fsb64', 'fsb64e', 'fsb64d', 'fsuuid'
];
handler.tags = ['fromscratch'];
handler.command = /^(fsstatus|ai4chat|grammar|humanize|ishchat|muslimai|publicai|webpilot|wpsimple|fsig|fsmediafire|fstt|fsspotify|fstwitter|fsyt|fsbrat|fsba|fsbainfo|fssholat|fswaifu|fsb64|fsb64e|fsb64d|fsuuid)$/i;
handler.limit = true;
handler.description = 'Semua fitur FromScratch APIs (AI, downloader, generate, search, tools)';

export default handler;