import { createGoogleDriveAuthorizationUrl } from '../../lib/google-drive-oauth.js'

const handler = async (m, { conn }) => {
  let authorizationUrl

  try {
    authorizationUrl = createGoogleDriveAuthorizationUrl()
  } catch (error) {
    return m.reply(`❌ ${error.message}`)
  }

  try {
    await conn.sendMessage(m.sender, {
      text:
        '🔐 *Sambungkan Google Drive*\n\n' +
        'Buka link ini secara pribadi, pilih akun Google yang akan menyimpan backup, lalu izinkan akses Drive:\n\n' +
        authorizationUrl +
        '\n\nLink berlaku 10 menit. Jangan bagikan link ini.'
    })

    if (m.isGroup) {
      return m.reply('Link otorisasi sudah dikirim ke chat pribadi owner.')
    }
  } catch (error) {
    console.error('[GOOGLE DRIVE AUTH LINK]', error)
    return m.reply('❌ Gagal mengirim link otorisasi ke chat pribadi. Buka chat pribadi bot lalu kirim .driveauth.')
  }
}

handler.command = /^(driveauth|googledriveauth)$/i
handler.help = ['driveauth']
handler.tags = ['owner']
handler.description = 'Menghubungkan akun Google Drive untuk backup'
handler.ownerOnly = true

export default handler
