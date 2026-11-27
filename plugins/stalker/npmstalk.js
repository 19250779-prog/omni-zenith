// npm Stalker — info package dari registry resmi npm
import axios from 'axios'

const handler = async (m, { text, usedPrefix, command }) => {
  const pkg = (text || '').trim().replace(/^npm:\/\//i, '')
  if (!pkg) return m.reply(`📦 *npm Stalker*\n\nKetik: *${usedPrefix + command}* <nama-package>\nContoh: *${usedPrefix + command}* baileys`)

  try {
    const { data: p } = await axios.get(`https://registry.npmjs.org/${encodeURIComponent(pkg)}`, { timeout: 15000 })

    const latest = p['dist-tags']?.latest || '?'
    const info = p.versions?.[latest] || {}
    const modified = p.time?.modified ? new Date(p.time.modified).toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' }) : '?'

    await m.reply(
      `📦 *INFO PACKAGE NPM*\n\n` +
      `🏷️ *Nama*        : ${p.name}\n` +
      `🔖 *Versi*       : ${latest}\n` +
      (p.description ? `📄 *Deskripsi*   : ${p.description}\n` : '') +
      (info.keywords?.length ? `🔑 *Keywords*    : ${info.keywords.slice(0, 8).join(', ')}\n` : '') +
      `👨‍💻 *Maintainers*  : ${(p.maintainers || []).map((x) => x.name || x.email).slice(0, 5).join(', ') || '?'}\n` +
      (info.dependencies ? `🧩 *Dependencies*: ${Object.keys(info.dependencies).length} paket\n` : '') +
      (info.license ? `⚖️  *License*      : ${info.license}\n` : '') +
      `🕘 *Update*       : ${modified}\n` +
      (p.homepage ? `🔗 *Homepage*     : ${p.homepage}\n` : '') +
      `🔗 *NPM*          : https://www.npmjs.com/package/${p.name}`
    )
  } catch (err) {
    if (err?.response?.status === 404) return m.reply(`🙈 Package *${pkg}* nggak ada di registry npm.`)
    await m.reply(`❌ Gagal: ${err.message}`)
  }
}

handler.command = /^(npmstalk|npminfo|cekpackage)$/i
handler.help = ['npmstalk <package>']
handler.tags = ['stalker']
handler.category = 'stalker'
handler.description = 'Cek info package npm'

export default handler