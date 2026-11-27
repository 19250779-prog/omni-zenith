/**
 * ╔═════════════════════════════════════════════╗
 * ║                 OMNI ZENITH                  ║
 * ║       Beyond Knowledge, Beyond Limits.        ║
 * ╠═════════════════════════════════════════════╣
 * ║  Intelligent Automation Engine               ║
 * ║  WhatsApp AI • Plugins • Commands            ║
 * ╚═════════════════════════════════════════════╝
 *
 * @name       Omni Zenith
 * @version    2.0.0
 * @runtime    Node.js
 * @platform   WhatsApp
 * @modules    AI, Plugins, Commands & Automation
 * @license    See LICENSE file
 */

export const settings = {
  // ------------------------------------------
  
  botName: 'Omni Zenith',
  botAlias: 'Omni',
  
  // ------------------------------------------
  
  ownerName: 'Jaack',

  ownerNumbers: [
    '62895404147521',
  ],

  // Nomor yang dikreditin sebagai developer di halaman gateway (.gateway).
  developerNumber: '62895404147521',

  // ------------------------------------------

  links: {
    groupLink: 'https://chat.whatsapp.com/KnkESJgEUKT5PEki4SpDD0',
    groupId: '',
    channelLink: '',
    channelId: '',
    githubLink: 'https://github.com/19250779-prog/omni-zenith',
  },

  // ------------------------------------------

  defaultPrefix: '.',
  timezone: 'Asia/Jakarta',
  footerText: 'Muhammad Rizki Sumantri',
  footerYear: '2026',
  botVersion: '2.0.0',
  botMode: 'Public',

  sticker: {
    pack: 'Omni Zenith',
    author: 'Jack',
  },

  messageRouting: {
    respondToSelf: true,
  },

  loginMethod: 'qr', // Pilihan: 'qr' atau 'pairing'.
  pairingNumber: '6289531526042', // Dipakai jika loginMethod = 'pairing'.

  // ------------------------------------------

  menuImage: 'omni-zenith-banner.png',

  replyVariant: 1,

  // ------------------------------------------

  donation: {
    danaNumber: '0895404147521',
    danaName: 'Muhammad Rizki Sumantri',
    qrisImage: 'qris.jpg',
  },

  // ------------------------------------------
  
  menuGreeting: (name) => `Hai, ${name}!`,
  menuDescription: [
    `${'{{botName}}'} adalah assistant virtual berbasis`,
    'WhatsApp, yang dirancang khusus untuk',
    'menemani dan membantu anda mencari',
  ],
  menuFeatures: [
    'edukasi pelajaran',
    'mengunduh media',
    'bermain game',
    'menjaga group',
    'dan masih banyak lagi!!',
  ],
}

export default settings