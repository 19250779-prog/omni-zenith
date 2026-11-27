import { getAntiLinkStatus, setAntiLinkStatus } from '../../core/antilink.js'
import { isWelcomeEnabled, setWelcomeEnabled } from '../../core/welcome.js'
import {
  isDailyMarketReportEnabled,
  setDailyMarketReportEnabled
} from '../../core/market-report.js'
import { sendInteractive } from '../../lib/tombol.js'

const PAGE_SIZE = 8

function truncate(value, length) {
  const text = String(value || '').trim()
  return text.length > length ? `${text.slice(0, length - 1)}…` : text
}

function parsePage(value) {
  const page = Number(value || 1)
  if (!Number.isInteger(page) || page < 1) {
    throw new Error('Nomor halaman harus berupa angka positif.')
  }
  return page
}

async function getGroups(conn) {
  if (typeof conn.groupFetchAllParticipating !== 'function') {
    throw new Error('Socket tidak mendukung pengambilan daftar grup.')
  }

  const groups = await conn.groupFetchAllParticipating()
  return Object.entries(groups || {})
    .map(([id, metadata]) => ({ ...metadata, id: metadata.id || id }))
    .filter((group) => group.id.endsWith('@g.us'))
    .sort((a, b) => String(a.subject || '').localeCompare(String(b.subject || '')))
}

async function sendGroupList(m, conn, usedPrefix, page = 1) {
  const groups = await getGroups(conn)
  if (!groups.length) {
    await m.reply('Bot belum tergabung di grup mana pun.')
    return
  }

  const pageCount = Math.ceil(groups.length / PAGE_SIZE)
  if (page > pageCount) {
    await m.reply(`Halaman tidak tersedia. Daftar grup memiliki ${pageCount} halaman.`)
    return
  }

  const start = (page - 1) * PAGE_SIZE
  const rows = groups.slice(start, start + PAGE_SIZE).map((group) => ({
    title: truncate(group.subject || 'Grup tanpa nama', 30),
    description: `${group.participants?.length || 0} anggota`,
    command: `${usedPrefix}grup pilih ${group.id}`,
  }))

  if (page > 1) {
    rows.push({
      title: '← Halaman sebelumnya',
      description: `Halaman ${page - 1}`,
      command: `${usedPrefix}grup halaman ${page - 1}`,
    })
  }
  if (page < pageCount) {
    rows.push({
      title: 'Halaman berikutnya →',
      description: `Halaman ${page + 1}`,
      command: `${usedPrefix}grup halaman ${page + 1}`,
    })
  }

  await sendInteractive(
    conn,
    m.chat,
    {
      title: 'Pengaturan Grup',
      subtitle: `${groups.length} grup · halaman ${page}/${pageCount}`,
      body: 'Pilih grup untuk membuka panel pengaturan.',
      footer: 'Khusus owner bot',
      list: {
        listTitle: 'Pilih grup',
        sections: [{ title: 'GRUP BOT', rows }],
      },
    },
    { quoted: m.raw }
  )
}

async function sendGroupSettings(m, conn, usedPrefix, groupId, page = 1) {
  const metadata = await conn.groupMetadata(groupId)
  const antilink = getAntiLinkStatus(groupId)
  const welcome = isWelcomeEnabled(groupId)
  const marketReport = isDailyMarketReportEnabled(groupId)
  const isClosed = Boolean(metadata.announce)

  const rows = [
    {
      title: `${isClosed ? 'Buka' : 'Tutup'} grup`,
      description: `Saat ini ${isClosed ? 'tertutup' : 'terbuka'}`,
      command: `${usedPrefix}grup atur ${groupId} ${isClosed ? 'buka' : 'tutup'}`,
    },
    {
      title: `Anti-link: ${antilink.gc ? 'ON' : 'OFF'}`,
      description: 'Moderasi tautan undangan grup',
      command: `${usedPrefix}grup atur ${groupId} antilink_${antilink.gc ? 'off' : 'on'}`,
    },
    {
      title: `Anti-link saluran: ${antilink.ch ? 'ON' : 'OFF'}`,
      description: 'Moderasi tautan saluran WhatsApp',
      command: `${usedPrefix}grup atur ${groupId} antilinkch_${antilink.ch ? 'off' : 'on'}`,
    },
    {
      title: `Welcome: ${welcome ? 'ON' : 'OFF'}`,
      description: 'Sambutan member baru dan pesan goodbye',
      command: `${usedPrefix}grup atur ${groupId} welcome_${welcome ? 'off' : 'on'}`,
    },
    {
      title: `Briefing market 05.00: ${marketReport ? 'ON' : 'OFF'}`,
      description: 'Kirim ringkasan market otomatis setiap pagi',
      command: `${usedPrefix}grup atur ${groupId} market_${marketReport ? 'off' : 'on'}`,
    },
    {
      title: '← Kembali ke daftar grup',
      description: `Halaman ${page}`,
      command: `${usedPrefix}grup halaman ${page}`,
    },
  ]

  await sendInteractive(
    conn,
    m.chat,
    {
      title: truncate(metadata.subject || 'Pengaturan Grup', 60),
      subtitle: 'Panel pengaturan grup',
      body: [
        `Status grup: ${isClosed ? 'tertutup' : 'terbuka'}`,
        `Anti-link grup: ${antilink.gc ? 'aktif' : 'nonaktif'}`,
        `Anti-link saluran: ${antilink.ch ? 'aktif' : 'nonaktif'}`,
        `Welcome: ${welcome ? 'aktif' : 'nonaktif'}`,
        `Briefing market 05.00: ${marketReport ? 'aktif' : 'nonaktif'}`,
      ].join('\n'),
      footer: 'Pilih pengaturan yang ingin diubah.',
      list: {
        listTitle: 'Pengaturan',
        sections: [{ title: 'KONTROL GRUP', rows }],
      },
    },
    { quoted: m.raw }
  )
}

const handler = async (m, { conn, usedPrefix, args, command }) => {
  if (String(command).toLowerCase() === 'grub') {
    if (!m.isGroup) {
      return m.reply(
        `Perintah ini harus dikirim di grup yang ingin diatur.\n\n` +
        `Aktifkan: ${usedPrefix}grub on\n` +
        `Nonaktifkan: ${usedPrefix}grub off\n` +
        `Lihat status: ${usedPrefix}grub status`
      )
    }

    const action = String(args[0] || 'status').toLowerCase()
    if (action === 'on' || action === 'aktif') {
      setDailyMarketReportEnabled(m.chat, true)
      return m.reply('✅ Briefing market harian pukul 05.00 aktif untuk grup ini.')
    }

    if (action === 'off' || action === 'nonaktif') {
      setDailyMarketReportEnabled(m.chat, false)
      return m.reply('✅ Briefing market harian dinonaktifkan untuk grup ini.')
    }

    if (action === 'status' || action === 'cek') {
      const enabled = isDailyMarketReportEnabled(m.chat)
      return m.reply(
        `📊 Briefing market 05.00: *${enabled ? 'AKTIF' : 'NONAKTIF'}*\n\n` +
        `Aktifkan: ${usedPrefix}grub on\n` +
        `Nonaktifkan: ${usedPrefix}grub off`
      )
    }

    return m.reply(`Gunakan ${usedPrefix}grub on, ${usedPrefix}grub off, atau ${usedPrefix}grub status.`)
  }

  const action = String(args[0] || '').toLowerCase()

  if (action === 'halaman') {
    await sendGroupList(m, conn, usedPrefix, parsePage(args[1]))
    return
  }

  if (action === 'pilih') {
    const groupId = args[1]
    if (!groupId?.endsWith('@g.us')) {
      await m.reply('Grup yang dipilih tidak valid.')
      return
    }
    await sendGroupSettings(m, conn, usedPrefix, groupId)
    return
  }

  if (action === 'atur') {
    const groupId = args[1]
    const setting = String(args[2] || '').toLowerCase()
    if (!groupId?.endsWith('@g.us')) {
      await m.reply('Grup yang dipilih tidak valid.')
      return
    }

    if (setting === 'tutup' || setting === 'buka') {
      await conn.groupSettingUpdate(
        groupId,
        setting === 'tutup' ? 'announcement' : 'not_announcement'
      )
    } else if (setting === 'antilink_on' || setting === 'antilink_off') {
      setAntiLinkStatus(groupId, 'gc', setting === 'antilink_on')
    } else if (setting === 'antilinkch_on' || setting === 'antilinkch_off') {
      setAntiLinkStatus(groupId, 'ch', setting === 'antilinkch_on')
    } else if (setting === 'welcome_on' || setting === 'welcome_off') {
      setWelcomeEnabled(groupId, setting === 'welcome_on')
    } else if (setting === 'market_on' || setting === 'market_off') {
      setDailyMarketReportEnabled(groupId, setting === 'market_on')
    } else {
      await m.reply('Pengaturan tidak dikenal.')
      return
    }

    await sendGroupSettings(m, conn, usedPrefix, groupId)
    return
  }

  await sendGroupList(m, conn, usedPrefix)
}

handler.command = /^(grup|grub)$/i
handler.help = ['grup', 'grub']
handler.tags = ['owner']
handler.category = 'owner'
handler.description = 'Mengatur grup, termasuk briefing market harian'
handler.ownerOnly = true

export default handler
