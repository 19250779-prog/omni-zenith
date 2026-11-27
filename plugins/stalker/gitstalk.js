// GitHub Stalker — API resmi GitHub, tanpa key
import axios from 'axios'

const handler = async (m, { text, usedPrefix, command }) => {
  const user = (text || '').replace(/https?:\/\/github\.com\//i, '').replace(/[/\s]/g, '')
  if (!user) return m.reply(`🐙 *GitHub Stalker*\n\nKetik: *${usedPrefix + command}* <username>\nContoh: *${usedPrefix + command}* torvalds`)

  try {
    const { data: u } = await axios.get(`https://api.github.com/users/${encodeURIComponent(user)}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'OmniZenithBot' },
      timeout: 15000,
    })

    let repoTop = []
    try {
      const { data: repos } = await axios.get(`https://api.github.com/users/${encodeURIComponent(user)}/repos?sort=stars&per_page=5`, {
        headers: { 'User-Agent': 'OmniZenithBot' },
        timeout: 15000,
      })
      repoTop = repos || []
    } catch {
    }

    const tanggal = u.created_at ? new Date(u.created_at).toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' }) : '?'

    await m.reply(
      `🐙 *HASIL STALK GITHUB*\n\n` +
      `👤 *Nama*          : ${u.name || u.login}\n` +
      `🏷️ *Username*      : @${u.login}\n` +
      (u.bio ? `📄 *Bio*           : ${u.bio}\n` : '') +
      (u.company ? `🏢 *Perusahaan*   : ${u.company}\n` : '') +
      (u.location ? `📍 *Lokasi*        : ${u.location}\n` : '') +
      (u.blog || u.twitter_username ? `🔗 *Website*       : ${u.blog || 'https://x.com/' + u.twitter_username}\n` : '') +
      `⭐ *Repos*         : ${u.public_repos} publik\n` +
      `👥 *Followers*     : ${u.followers.toLocaleString('id-ID')} • Following ${u.following.toLocaleString('id-ID')}\n` +
      `📅 *Gabung*        : ${tanggal}\n` +
      `👑 *Tipe*          : ${u.type === 'Organization' ? 'Organisasi' : 'User'}${u.verified ? ' • Verified ✅' : ''}\n\n` +
      (repoTop.length ? `🔥 *Repo paling banyak dibintang:*\n${repoTop.map((r) => `• *${r.name}* ⭐${r.stargazers_count} ${r.description ? '— ' + r.description.slice(0, 60) : ''}`).join('\n')}\n\n_` : '') +
      `🔗 Profil: ${u.html_url}`
    )
  } catch (err) {
    if (err?.response?.status === 404) return m.reply(`🙈 User *@${user}* nggak ditemukan di GitHub.`)
    await m.reply(`❌ Gagal: ${err.message}`)
  }
}

handler.command = /^(gitstalk|ghstalk|stalkgit)$/i
handler.help = ['gitstalk <username>']
handler.tags = ['stalker']
handler.category = 'stalker'
handler.description = 'Lihat profil & repo GitHub user'

export default handler