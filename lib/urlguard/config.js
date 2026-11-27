export const CONFIG = {
  maxUrlLength: 4096,

  suspiciousKeywords: [
    'login', 'signin', 'verify', 'verification', 'account', 'secure', 'security',
    'password', 'credential', 'wallet', 'payment', 'invoice', 'otp', 'update',
    'confirm', 'recover', 'unlock',
  ],

  suspiciousTlds: ['.tk', '.ml', '.ga', '.cf', '.gq', '.top', '.click', '.buzz', '.monster'],

  // platform hosting gratis: sering dipakai phishing (bukan berarti semua situs di sini jahat)
  freeHosting: [
    'vercel.app', 'netlify.app', 'pages.dev', 'workers.dev', 'web.app', 'firebaseapp.com',
    'github.io', 'blogspot.com', 'wixsite.com', 'weebly.com', 'herokuapp.com', 'glitch.me',
    'onrender.com', 'repl.co', 'replit.app', 'surge.sh', '000webhostapp.com', 'webflow.io', 'carrd.co',
  ],

  // kata umpan khas penipuan (dicocokkan sebagai kata utuh di domain/path)
  lureKeywords: [
    'kaget', 'hadiah', 'gratis', 'saldo', 'klaim', 'claim', 'bonus', 'cair',
    'undian', 'giveaway', 'voucher', 'reward',
  ],

  timing: {
    requestTimeoutMs: 10000,
    vtPollMs: 4000,
    vtMaxMs: 25000,
    urlscanFirstWaitMs: 6000,
    urlscanPollMs: 4000,
    urlscanMaxMs: 40000,
  },

  // mode otomatis di grup
  auto: {
    deepScore: 20,     // skor segitu (hasil cek ringan) -> lanjut cek mendalam (urlscan, kirim ke VT, AI)
    warnScore: 40,     // >= ini: kirim peringatan saja
    deleteScore: 60,   // >= ini: hapus pesan + peringatan
    maxUrlsPerMessage: 3,
    maxConcurrent: 4,
    perSenderPerMinute: 5,
  },

  cooldownMs: 10000,
  cacheMs: 10 * 60 * 1000,
  maxConcurrent: 3,

  shorteners: ['bit.ly', 'tinyurl.com', 't.co', 'is.gd', 'cutt.ly', 'shorturl.at', 'ow.ly'],
}
