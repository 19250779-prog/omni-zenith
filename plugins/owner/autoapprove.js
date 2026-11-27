/**
 * ╔══════════════
 * ║  ------ Omni Zenith --------
 * ║ WA Bot • auto-approve join request
 * ╚══════════════
 */
import { isAutoApproveActive, setAutoApprove, sinkronkan } from '../../core/auto-approve.js'

const handler = async (m, { conn, rawConn, usedPrefix, args, command }) => {
  const aksi = String(args?.[0] || '').toLowerCase()
  const pakai = `${usedPrefix}${command}`

  if (!aksi || aksi === 'status') {
    const status = isAutoApproveActive()
    return m.reply(
      [
        `Auto-Approve Join Request: *${status ? 'AKTIF ✅' : 'NONAKTIF ⛔'}*`,
        '',
        'Gunakan:',
        `• *${pakai} on* — aktifkan`,
        `• *${pakai} off* — nonaktifkan`,
        `• *${pakai} status* — cek saja`,
        '',
        'Catatan:',
        '• Auto-approve aktif otomatis secara default.',
        '• Group harus memakai mode *Approve new participants* (approve member).',
        '• Bot wajib jadi *admin/superadmin* di group itu, kalau bukan WA menolak approve.',
        '• Setelah aktif, request masuk langsung disetujui lewat event + sapuan tiap 60 detik.',
      ].join('\n')
    )
  }

  if (aksi === 'on') {
    setAutoApprove(true)
    const disetujui = await sinkronkan(rawConn || conn, { paksa: true }).catch(() => 0)
    return m.reply(
      [
        '✅ Auto-Approve Join Request *AKTIF*.',
        '',
        disetujui
          ? `• ${disetujui} request yang sudah tertahan langsung disetujui.`
          : '• Belum ada request tertahan; anggota baru akan langsung masuk setelah merequest.',
        '• Pastikan bot sudah jadi admin di group yang memakai mode approve member.',
      ].join('\n')
    )
  }

  if (aksi === 'off') {
    setAutoApprove(false)
    return m.reply('✅ Auto-Approve Join Request *NONAKTIF*. Anggota baru harus diapprove manual oleh admin.')
  }

  return m.reply(`Pilihan tidak valid. Gunakan *${pakai} on* / *${pakai} off* / *${pakai} status*.`)
}

handler.command = /^(autoapprove|approvejoin|joinapprove)$/i
handler.help = ['autoapprove <on|off|status>']
handler.tags = ['owner']
handler.category = 'owner'
handler.ownerOnly = true
handler.description = 'Aktif/nonaktifkan persetujuan otomatis untuk request masuk group'

export default handler