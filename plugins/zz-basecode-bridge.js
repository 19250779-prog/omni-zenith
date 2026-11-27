import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isOwner as archiveIsOwner, getAllOwnerEntries } from '../lib/cek-akses.js'
import { getBotMode, setBotMode } from '../core/mode-bot.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const baseRoot = path.resolve(__dirname, './basebot')
const commandsDir = path.join(baseRoot, 'src', 'commands')
const BasePlugins = require(path.join(baseRoot, 'src', 'utils', 'PluginLoader.js'))
const interactive = require(path.join(baseRoot, 'src', 'utils', 'interactiveHelper.js'))
const config = require(path.join(baseRoot, 'src', 'config.js'))

// Initialize Basecode's command registry only; its index.js/socket is intentionally NOT started.
let initialized = false
function ensureInitialized() {
  if (initialized) return
  try { BasePlugins.init() } catch (e) {
    console.warn('[Basebot integration] Plugin registry init warning:', e.message)
  }
  initialized = true
}

const MODULES = {"toolsmenu": "tools", "cuaca": "tools", "quote": "tools", "kurs": "tools", "github": "tools", "ipcheck": "tools", "translate": "tools", "wiki": "tools", "tourl": "tools", "tolink": "tools", "npm": "tools", "getpp": "tools", "pp": "tools", "getbio": "tools", "cekstatus": "tools", "cekbio": "tools", "getbiz": "tools", "cekbisnis": "tools", "cekwa": "tools", "onwa": "tools", "ss": "tools", "ssweb": "tools", "screenshot": "tools", "ownermenu": "owner", "sfxtest": "owner", "tesukuran": "owner", "setpp": "owner", "setppbot": "owner", "getiduser": "owner", "iduser": "owner", "cekno": "owner", "getidch": "owner", "idch": "owner", "cekchannel": "owner", "setquote": "owner", "quotestyle": "owner", "setmode": "owner", "mode": "owner", "setprefix": "owner", "setnoprefix": "owner", "noprefix": "owner", "autotyping": "owner", "autoread": "owner", "noselfsync": "owner", "setmenu": "owner", "info": "owner", "block": "owner", "unblock": "owner", "blocklist": "owner", "privacy": "owner", "privacysettings": "owner", "setlastseen": "owner", "setonline": "owner", "setppprivacy": "owner", "setstatusprivacy": "owner", "setreadreceipt": "owner", "setreadreceipts": "owner", "setgroupadd": "owner", "setdefaultvanish": "owner", "setdefaultephemeral": "owner", "upstatus": "owner", "story": "owner", "broadcast": "owner", "bc": "owner", "bcinfo": "owner", "broadcastinfo": "owner", "setbio": "owner", "setstatus": "owner", "setname": "owner", "setprofilname": "owner", "delpp": "owner", "removepp": "owner", "mute": "owner", "unmute": "owner", "archive": "owner", "arsip": "owner", "unarchive": "owner", "pinchat": "owner", "star": "owner", "unstar": "owner", "vanish": "owner", "disappearing": "owner", "checkuser": "owner", "cekuser": "owner", "setuser": "owner", "setusername": "owner", "deluser": "owner", "deleteusername": "owner", "myuser": "owner", "myusername": "owner", "save": "owner", "sv": "owner", "listsave": "owner", "lsave": "owner", "saved": "owner", "getsave": "owner", "gs": "owner", "sendmedia": "owner", "delsave": "owner", "ds": "owner", "stickercmd": "owner", "setcmd": "owner", "delcmd": "owner", "listcmd": "owner", "lockcmd": "owner", "unlockcmd": "owner", "addmsg": "owner", "getmsg": "owner", "listmsg": "owner", "delmsg": "owner", "ffmpegmenu": "media", "sticker": "media", "s": "media", "smeme": "media", "attp": "media", "take": "media", "buatpp": "media", "ppmaker": "media", "goodbaycik": "media", "welcomecik": "media", "toimg": "media", "togif": "media", "nulis": "media", "funmenu": "fun", "dice": "fun", "coin": "fun", "random": "fun", "8ball": "fun", "joke": "fun", "fortune": "fun", "slots": "fun", "slot": "fun", "match3": "fun", "gem": "fun", "gemmatch": "fun", "blockstack": "fun", "tetris": "fun", "susunbalok": "fun", "flappy": "fun", "burung": "fun", "flappyhop": "fun", "breakout": "fun", "brickbreaker": "fun", "brick": "fun", "snake": "fun", "ular": "fun", "ularnaga": "fun", "roomraider": "fun", "fps": "fun", "tembakan": "fun", "2048": "fun", "game2048": "fun", "memory": "fun", "pasangan": "fun", "memorycard": "fun", "wordle": "fun", "katle": "fun", "whack": "fun", "tikus": "fun", "pukultikus": "fun", "dino": "fun", "trex": "fun", "dinorun": "fun", "crossy": "fun", "seberang": "fun", "penyebrang": "fun", "crossyroad": "fun", "fruitslice": "fun", "tebasbuah": "fun", "fruitninja": "fun", "tebas": "fun", "spaceshooter": "fun", "pesawat": "fun", "tembakpesawat": "fun", "shooter": "fun", "lane": "fun", "lari3": "fun", "subway": "fun", "larijalur": "fun", "pancing": "fun", "mancing": "fun", "fishing": "fun", "gualava": "fun", "lavacave": "fun", "platformer": "fun", "petualang": "fun", "katabijak": "fun", "motivasi": "fun", "fakta": "fun", "cekkhodam": "fun", "cekjodoh": "fun", "kapankah": "fun", "suit": "fun", "roast": "fun", "truth": "fun", "dare": "fun", "tod": "fun", "zodiak": "fun", "siapakah": "fun", "ship": "fun", "tebakangka": "fun", "tebak": "fun", "tebakkata": "fun", "huruf": "fun", "jawab": "fun", "pilih": "fun", "baper": "fun", "ultah": "fun", "extramenu": "extra", "afk": "extra", "gplink": "extra", "gp": "extra", "shortlink": "extra", "short": "extra", "sholat": "extra", "jadwalsholat": "extra", "penawarbux": "extra", "gempa": "extra", "infogempa": "extra", "checkupdate": "extra", "cekupdate": "extra", "qrcode": "extra", "qr": "extra", "metaai": "extra", "ai": "extra", "tanya": "extra", "imagine": "extra", "aiimg": "extra", "metaimg": "extra", "aigroupadd": "extra", "generalmenu": "general", "script": "general", "sc": "general", "donate": "general", "donasi": "general", "ping": "general", "botstatus": "general", "statusbot": "general", "about": "general", "botinfo": "general", "profile": "general", "myinfo": "general", "report": "general", "lapor": "general", "owner": "general", "balas": "sample", "kirim": "sample", "fakequoted": "sample", "react": "sample", "media": "sample", "medialokal": "sample", "video": "sample", "gif": "sample", "audio": "sample", "voice": "sample", "dokumen": "sample", "lokasi": "sample", "poll": "sample", "mention": "sample", "button": "sample", "btn_1": "sample", "btn_2": "sample", "btn_3": "sample", "interactive": "sample", "qr_hello": "sample", "qr_status": "sample", "buttonurl": "sample", "typing": "sample", "buttoncall": "sample", "buttoncopy": "sample", "requestcontact": "sample", "contact": "sample", "list": "sample", "food_1": "sample", "food_2": "sample", "food_3": "sample", "drink_1": "sample", "drink_2": "sample", "buttonmix": "sample", "buttonimage": "sample", "like": "sample", "share": "sample", "buttonimagurl": "sample", "echo": "sample", "hitung": "sample", "owneronly": "sample", "superonly": "sample", "grouponly": "sample", "countdown": "sample", "product": "sample", "productbutton": "sample", "productlist": "sample", "order": "sample", "pollresult": "sample", "payment": "sample", "event": "sample", "album": "sample", "grouplabel": "sample", "ctabuttons": "sample", "reactsent": "sample", "pin": "sample", "forward1": "sample", "forward2": "sample", "edit": "sample", "delete": "sample", "interactiveall": "sample", "paystickerbuf": "sample", "ptv": "sample", "videonote": "sample", "codeblock": "sample", "tabel": "sample", "table": "sample", "daftar": "sample", "teshtml": "sample", "sendhtml": "sample", "tesrich": "sample", "sendrich": "sample", "catalog": "sample", "selfsyncoff": "sample", "selfsyncon": "sample", "undanganch": "sample", "stickerpack": "sample", "downloadmenu": "downloader", "ytmp3": "downloader", "ytmp4": "downloader", "play": "downloader", "ytplay": "downloader", "tiktok": "downloader", "tt": "downloader", "tiktoknowm": "downloader", "tiktokaudio": "downloader", "ttaudio": "downloader", "ttmp3": "downloader", "xdl": "downloader", "twdl": "downloader", "twiter": "downloader", "instagram": "downloader", "igdl": "downloader", "fb": "downloader", "fbdl": "downloader", "facebook": "downloader", "shorts": "downloader", "ytshorts": "downloader", "gitclone": "downloader", "mediafire": "downloader", "soundcloud": "downloader", "scloud": "downloader", "pinterest": "downloader", "pindl": "downloader", "spotify": "downloader", "spotdl": "downloader", "applemusic": "downloader", "apple": "downloader", "aplmusic": "downloader", "threads": "downloader", "thread": "downloader", "iotmenu": "iot", "setmqtt": "iot", "mqttinfo": "iot", "setrelay": "iot", "relaylabel": "iot", "delrelay": "iot", "dellabel": "iot", "relaypin": "iot", "getino": "iot", "relay1": "iot", "relay2": "iot", "relay3": "iot", "relay4": "iot", "relay5": "iot", "relay6": "iot", "relay7": "iot", "relay8": "iot", "led": "iot", "iotcontrol": "iot", "relay1_on": "iot", "relay1_off": "iot", "relay2_on": "iot", "relay2_off": "iot", "relay3_on": "iot", "relay3_off": "iot", "relay4_on": "iot", "relay4_off": "iot", "relay5_on": "iot", "relay5_off": "iot", "relay6_on": "iot", "relay6_off": "iot", "relay7_on": "iot", "relay7_off": "iot", "relay8_on": "iot", "relay8_off": "iot", "led_on": "iot", "led_off": "iot", "groupmenu": "group", "tagall": "group", "hidetag": "group", "groupinfo": "group", "kick": "group", "add": "group", "promote": "group", "demote": "group", "setsubject": "group", "setdesc": "group", "setppgroup": "group", "setppgrup": "group", "setppgc": "group", "setppgcfuck": "group", "revoke": "group", "link": "group", "linkgroup": "group", "linkgc": "group", "group": "group", "grup": "group", "editinfo": "group", "welcome": "group", "goodbye": "group", "promotewelcome": "group", "demotewelcome": "group", "antilink": "group", "setgroup": "group", "setgc": "group", "leave": "group", "keluar": "group", "joingc": "group", "join": "group", "cekinvite": "group", "inspect": "group", "listrequest": "group", "listreq": "group", "approve": "group", "reject": "group", "ephemeral": "group", "disappear": "group", "addmode": "group", "listgc": "group", "listgrup": "group", "upstorygc": "group", "gstatus": "group", "storygc": "group", "groupstory": "group", "creategc": "group", "buatgrup": "group", "jadibotmenu": "jadibot", "addbot": "jadibot", "jadibot": "jadibot", "listbot": "jadibot", "stopbot": "jadibot", "menu": "menu", "menu1": "menu", "menu2": "menu", "listcommand": "menu", "allmenu": "menu"}
const COMMAND_MAP = {"tools": ["toolsmenu", "cuaca", "quote", "kurs", "github", "ipcheck", "translate", "wiki", "tourl", "tolink", "npm", "getpp", "pp", "getbio", "cekstatus", "cekbio", "getbiz", "cekbisnis", "cekwa", "onwa", "ss", "ssweb", "screenshot"], "owner": ["ownermenu", "sfxtest", "tesukuran", "setpp", "setppbot", "getiduser", "iduser", "cekno", "getidch", "idch", "cekchannel", "setquote", "quotestyle", "setmode", "mode", "setprefix", "setnoprefix", "noprefix", "autotyping", "autoread", "noselfsync", "setmenu", "info", "block", "unblock", "blocklist", "privacy", "privacysettings", "setlastseen", "setonline", "setppprivacy", "setstatusprivacy", "setreadreceipt", "setreadreceipts", "setgroupadd", "setdefaultvanish", "setdefaultephemeral", "upstatus", "story", "broadcast", "bc", "bcinfo", "broadcastinfo", "setbio", "setstatus", "setname", "setprofilname", "delpp", "removepp", "mute", "unmute", "archive", "arsip", "unarchive", "pinchat", "star", "unstar", "vanish", "disappearing", "checkuser", "cekuser", "setuser", "setusername", "deluser", "deleteusername", "myuser", "myusername", "save", "sv", "listsave", "lsave", "saved", "getsave", "gs", "sendmedia", "delsave", "ds", "stickercmd", "setcmd", "delcmd", "listcmd", "lockcmd", "unlockcmd", "addmsg", "getmsg", "listmsg", "delmsg"], "media": ["ffmpegmenu", "sticker", "s", "smeme", "attp", "take", "buatpp", "ppmaker", "goodbaycik", "welcomecik", "toimg", "togif", "nulis"], "fun": ["funmenu", "dice", "coin", "random", "8ball", "joke", "fortune", "slots", "slot", "match3", "gem", "gemmatch", "blockstack", "tetris", "susunbalok", "flappy", "burung", "flappyhop", "breakout", "brickbreaker", "brick", "snake", "ular", "ularnaga", "roomraider", "fps", "tembakan", "2048", "game2048", "memory", "pasangan", "memorycard", "wordle", "katle", "whack", "tikus", "pukultikus", "dino", "trex", "dinorun", "crossy", "seberang", "penyebrang", "crossyroad", "fruitslice", "tebasbuah", "fruitninja", "tebas", "spaceshooter", "pesawat", "tembakpesawat", "shooter", "lane", "lari3", "subway", "larijalur", "pancing", "mancing", "fishing", "gualava", "lavacave", "platformer", "petualang", "katabijak", "motivasi", "fakta", "cekkhodam", "cekjodoh", "kapankah", "suit", "roast", "truth", "dare", "tod", "zodiak", "siapakah", "ship", "tebakangka", "tebak", "tebakkata", "huruf", "jawab", "pilih", "baper", "ultah"], "extra": ["extramenu", "afk", "gplink", "gp", "shortlink", "short", "sholat", "jadwalsholat", "penawarbux", "gempa", "infogempa", "checkupdate", "cekupdate", "qrcode", "qr", "metaai", "ai", "tanya", "imagine", "aiimg", "metaimg", "aigroupadd"], "general": ["generalmenu", "script", "sc", "donate", "donasi", "ping", "botstatus", "statusbot", "about", "botinfo", "profile", "myinfo", "report", "lapor", "owner"], "sample": ["balas", "kirim", "fakequoted", "react", "media", "medialokal", "video", "gif", "audio", "voice", "dokumen", "lokasi", "poll", "mention", "button", "btn_1", "btn_2", "btn_3", "interactive", "qr_hello", "qr_status", "buttonurl", "typing", "buttoncall", "buttoncopy", "requestcontact", "contact", "list", "food_1", "food_2", "food_3", "drink_1", "drink_2", "buttonmix", "buttonimage", "like", "share", "buttonimagurl", "echo", "hitung", "owneronly", "superonly", "grouponly", "countdown", "product", "productbutton", "productlist", "order", "pollresult", "payment", "event", "album", "grouplabel", "ctabuttons", "reactsent", "pin", "forward1", "forward2", "edit", "delete", "interactiveall", "paystickerbuf", "ptv", "videonote", "codeblock", "tabel", "table", "daftar", "teshtml", "sendhtml", "tesrich", "sendrich", "catalog", "selfsyncoff", "selfsyncon", "undanganch", "stickerpack"], "downloader": ["downloadmenu", "ytmp3", "ytmp4", "play", "ytplay", "tiktok", "tt", "tiktoknowm", "tiktokaudio", "ttaudio", "ttmp3", "xdl", "twdl", "twiter", "instagram", "igdl", "fb", "fbdl", "facebook", "shorts", "ytshorts", "gitclone", "mediafire", "soundcloud", "scloud", "pinterest", "pindl", "spotify", "spotdl", "applemusic", "apple", "aplmusic", "threads", "thread"], "iot": ["iotmenu", "setmqtt", "mqttinfo", "setrelay", "relaylabel", "delrelay", "dellabel", "relaypin", "getino", "relay1", "relay2", "relay3", "relay4", "relay5", "relay6", "relay7", "relay8", "led", "iotcontrol", "relay1_on", "relay1_off", "relay2_on", "relay2_off", "relay3_on", "relay3_off", "relay4_on", "relay4_off", "relay5_on", "relay5_off", "relay6_on", "relay6_off", "relay7_on", "relay7_off", "relay8_on", "relay8_off", "led_on", "led_off"], "group": ["groupmenu", "tagall", "hidetag", "groupinfo", "kick", "add", "promote", "demote", "setsubject", "setdesc", "setppgroup", "setppgrup", "setppgc", "setppgcfuck", "revoke", "link", "linkgroup", "linkgc", "group", "grup", "editinfo", "welcome", "goodbye", "promotewelcome", "demotewelcome", "antilink", "setgroup", "setgc", "leave", "keluar", "joingc", "join", "cekinvite", "inspect", "listrequest", "listreq", "approve", "reject", "ephemeral", "disappear", "addmode", "listgc", "listgrup", "upstorygc", "gstatus", "storygc", "groupstory", "creategc", "buatgrup"], "jadibot": ["jadibotmenu", "addbot", "jadibot", "listbot", "stopbot"], "menu": ["menu", "menu1", "menu2", "listcommand", "allmenu"]}
const moduleCache = new Map()
function getModule(name) {
  if (!moduleCache.has(name)) moduleCache.set(name, require(path.join(commandsDir, `${name}.js`)))
  return moduleCache.get(name)
}

const HIDDEN_COMMANDS = new Set([
  'addbot',
  'autotyping',
  'autoread',
  'jadibot',
  'jadibotmenu',
  'listbot',
  'noprefix',
  'noselfsync',
  'quotestyle',
  'setmenu',
  'setnoprefix',
  'setquote',
  'stopbot',
])

function unwrapText(raw) {
  const m = raw?.message || {}
  return m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption ||
    m.videoMessage?.caption || m.documentMessage?.caption || ''
}

function getNumber(jid = '') { return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '') }

async function bridgeHandler(m, { conn, text = '', command = '', usedPrefix = '.' }) {
  const name = String(command || m.command || '').toLowerCase()
  const moduleName = MODULES[name]
  if (!moduleName) return
  if (HIDDEN_COMMANDS.has(name)) {
    await conn.sendMessage(
      m.chat,
      { text: `Command *${name}* belum tersedia di integrasi Omni Zenith, jadi tidak ditampilkan di menu.` },
      { quoted: m.raw }
    )
    return
  }
  ensureInitialized()

  const raw = m.raw || {}
  const chat = m.chat || raw.key?.remoteJid
  const sender = m.sender || raw.key?.participant || raw.key?.remoteJid
  const senderNumber = getNumber(sender)
  const args = String(text || m.text || '').trim().split(/\s+/).filter(Boolean)
  const fullArgs = String(text || m.text || '').trim()
  const cmd = { name, args, fullArgs }
  const isGroup = String(chat || '').endsWith('@g.us')
  const isOwner = await archiveIsOwner(sender, conn)
  const ownerNumbers = getAllOwnerEntries().map(item => item.number)
  const isSuperOwner = ownerNumbers.includes(senderNumber) && senderNumber === String(config.superOwner || '').replace(/\D/g, '')
  const fakePay = raw
  const Hanz = new Proxy(conn, { get(target, prop) {
    if (prop === 'sendInteractive') return content => interactive.sendInteractiveMessage(target, chat, { ...content, quoted: content?.quoted || raw })
    if (prop === 'sendButtons') return content => interactive.sendButtons(target, chat, { ...content, quoted: content?.quoted || raw })
    if (prop === 'sendList') return content => interactive.sendListMessage(target, chat, { ...content, quoted: content?.quoted || raw })
    if (prop === 'sendButtonWithImage') return content => interactive.sendButtonWithImage(target, chat, { ...content, quoted: content?.quoted || raw })
    if (prop === 'sendInteractiveWithImage') return content => interactive.sendInteractiveWithImage(target, chat, { ...content, quoted: content?.quoted || raw })
    if (prop === 'instanceKey') return 'archive-main'
    if (prop === 'isMain') return true
    const value = Reflect.get(target, prop, target)
    return typeof value === 'function' ? value.bind(target) : value
  } })

  const context = {
    Hanz, msg: raw, chat, sender, senderNumber,
    pushname: m.pushName || raw.pushName || 'Kak',
    isGroup, isOwner, isSuperOwner, isCoOwner: isOwner && !isSuperOwner,
    command: cmd, text: fullArgs, prefix: m.prefix || usedPrefix || '.',
    mess: config.mess || {}, fakePay,
    quotePay: raw, quoteMeta: raw, quoteStatus: raw, isMain: true,
    reply: content => conn.sendMessage(chat, typeof content === 'string' ? { text: content } : content, { quoted: raw }),
    replyFake: content => conn.sendMessage(chat, typeof content === 'string' ? { text: content } : content, { quoted: raw }),
    send: content => conn.sendMessage(chat, content, {}),
    sendButtons: content => interactive.sendButtons(conn, chat, { ...content, quoted: content?.quoted || raw }),
    sendList: content => interactive.sendListMessage(conn, chat, { ...content, quoted: content?.quoted || raw }),
    sendInteractive: content => interactive.sendInteractiveMessage(conn, chat, { ...content, quoted: content?.quoted || raw }),
    sendButtonWithImage: content => interactive.sendButtonWithImage(conn, chat, { ...content, quoted: content?.quoted || raw }),
    sendInteractiveWithImage: content => interactive.sendInteractiveWithImage(conn, chat, { ...content, quoted: content?.quoted || raw }),
    react: emoji => conn.sendMessage(chat, { react: { text: emoji, key: raw.key } }),
    sendStyledReply: content => conn.sendMessage(chat, typeof content === 'string' ? { text: content } : content, { quoted: raw }),
    // compatibility aliases expected by legacy Basecode commands
    get prefixValue() { return this.prefix }
  }
  context.reply = content => conn.sendMessage(chat, typeof content === 'string' ? { text: content } : content, { quoted: raw })
  context.fakePay = raw
  context.quotePay = raw
  context.quoteMeta = raw
  context.quoteStatus = raw
  context.msg = raw
  context.pushname = context.pushname || 'Kak'

  if (name === 'setmode') {
    if (!isSuperOwner) {
      await context.reply(config.mess?.superOwner || 'Perintah ini khusus untuk super owner.')
      return
    }

    const mode = fullArgs.toLowerCase()
    if (mode !== 'public' && mode !== 'self') {
      await context.reply(
        `Mode bot saat ini: *${getBotMode().toUpperCase()}*\n\n` +
        `Gunakan *${usedPrefix}setmode public* atau *${usedPrefix}setmode self*.`
      )
      return
    }

    setBotMode(mode)
    await context.reply(
      mode === 'self'
        ? 'Mode *Self* aktif. Hanya owner yang bisa menggunakan bot.'
        : 'Mode *Public* aktif. Semua orang bisa menggunakan bot.'
    )
    return
  }

  // Basecode handlers expect the original message wrapper for quoted media helpers.
  context.msg = raw
  context.msg.pushName = context.pushname
  context.msg.chat = chat
  context.msg.sender = sender
  context.msg.from = chat
  context.msg.isGroup = isGroup

  try {
    await getModule(moduleName)(context)
  } catch (error) {
    console.error(`[Basebot integration] ${name}:`, error?.stack || error)
    await conn.sendMessage(chat, { text: `❌ Command ${name} gagal: ${error?.message || error}` }, { quoted: raw })
  }
}

bridgeHandler.command = new RegExp('^(?:' + Object.keys(MODULES).join('|') + ')$', 'i')
bridgeHandler.commandCategories = MODULES
bridgeHandler.hiddenCommands = HIDDEN_COMMANDS
bridgeHandler.help = Object.keys(MODULES)
bridgeHandler.tags = ['basecode']
bridgeHandler.description = 'Bridge kompatibilitas fitur Basecode ke Omni Zenith'
export default bridgeHandler
