import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WIDTH = 1600
const HEIGHT = 900
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const MAX_ART_SIZE = 12 * 1024 * 1024
const ART_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp']
const REMOTE_ART_HOSTS = new Set(['mlbbdex.com', 'wsrv.nl'])
const PROFILE_DATA_PATH = path.join(ROOT, 'data', 'mlbb-profile.json')
const PROFILE_DATA = JSON.parse(fs.readFileSync(PROFILE_DATA_PATH, 'utf8'))
const COORDS = {
  profile_picture: { x: 261, y: 98, w: 87, h: 87, radius: 8 },
  rank_high_icon: { x: 489, y: 292, w: 82, h: 78 },
  rank_high_cover: { x: 485, y: 286, w: 90, h: 90 },
  ...JSON.parse(fs.readFileSync(path.join(ROOT, 'coords.json'), 'utf8')).slots,
}
const TEMPLATE_PATHS = [
  path.join(ROOT, 'assets', 'image', 'mlbb-profile-template.jpg'),
  path.join(ROOT, 'templet-profile', 'bde62aca-8b5f-48a0-8609-23da9e89860d.jpg'),
]

function normalizeCatalogValue(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function txt(ctx, value, slot) {
  ctx.font = `${slot.bold ? '600 ' : ''}${slot.size}px sans-serif`
  ctx.fillStyle = slot.color || '#fff'
  ctx.textAlign = slot.align || 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(String(value), slot.x, slot.y, slot.maxWidth)
}

const rankByAlias = new Map(
  PROFILE_DATA.ranks.flatMap(rank =>
    [rank.name, ...rank.aliases].map(alias => [normalizeCatalogValue(alias), rank])
  )
)
const heroByName = new Map(
  PROFILE_DATA.heroes.map(hero => [normalizeCatalogValue(hero.name), hero])
)

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function starPath(ctx, x, y, outerRadius, innerRadius) {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 ? innerRadius : outerRadius
    const angle = -Math.PI / 2 + i * Math.PI / 5
    const px = x + Math.cos(angle) * radius
    const py = y + Math.sin(angle) * radius
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
}

function fitText(ctx, value, maxWidth, maxSize, minSize = 18) {
  let size = maxSize
  while (size > minSize) {
    ctx.font = `600 ${size}px sans-serif`
    if (ctx.measureText(value).width <= maxWidth) break
    size -= 2
  }
  return size
}

function maskPlayerId(value) {
  const chars = [...value]
  const positions = chars
    .map((char, index) => (/[a-z0-9]/i.test(char) ? index : -1))
    .filter(index => index >= 0)
  const visibleFrom = Math.max(0, positions.length - 4)

  if (positions.length <= 4) {
    for (const index of positions) chars[index] = '•'
    return chars.join('')
  }

  positions.slice(0, visibleFrom).forEach(index => { chars[index] = '•' })
  return chars.join('')
}

function drawCover(ctx, image, x, y, width, height) {
  const scale = Math.max(width / image.width, height / image.height)
  const drawWidth = image.width * scale
  const drawHeight = image.height * scale
  ctx.drawImage(
    image,
    x + (width - drawWidth) / 2,
    y + (height - drawHeight) / 2,
    drawWidth,
    drawHeight
  )
}

function drawFallbackHero(ctx) {
  const glow = ctx.createRadialGradient(1170, 365, 20, 1170, 365, 460)
  glow.addColorStop(0, 'rgba(114, 91, 246, .8)')
  glow.addColorStop(0.52, 'rgba(47, 111, 208, .24)')
  glow.addColorStop(1, 'rgba(16, 25, 55, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(610, 70, 990, 780)

  ctx.save()
  ctx.translate(1190, 490)
  ctx.shadowColor = 'rgba(92, 171, 255, .85)'
  ctx.shadowBlur = 85

  ctx.fillStyle = '#321d70'
  ctx.beginPath()
  ctx.moveTo(-230, 390)
  ctx.lineTo(-185, 80)
  ctx.lineTo(-75, -55)
  ctx.lineTo(-160, -250)
  ctx.lineTo(-20, -180)
  ctx.lineTo(35, -390)
  ctx.lineTo(120, -185)
  ctx.lineTo(270, -290)
  ctx.lineTo(200, -65)
  ctx.lineTo(305, 100)
  ctx.lineTo(256, 390)
  ctx.closePath()
  ctx.fill()

  ctx.shadowBlur = 0
  ctx.fillStyle = '#a7b9ff'
  ctx.beginPath()
  ctx.moveTo(-120, 365)
  ctx.lineTo(-76, 98)
  ctx.lineTo(-25, 5)
  ctx.lineTo(78, 5)
  ctx.lineTo(150, 125)
  ctx.lineTo(190, 365)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#dcae8b'
  ctx.beginPath()
  ctx.ellipse(22, -75, 78, 103, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#28214f'
  ctx.beginPath()
  ctx.moveTo(-70, -110)
  ctx.lineTo(-60, -215)
  ctx.lineTo(8, -260)
  ctx.lineTo(101, -205)
  ctx.lineTo(130, -104)
  ctx.lineTo(65, -139)
  ctx.lineTo(4, -158)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(228, 234, 255, .78)'
  ctx.font = '700 18px sans-serif'
  ctx.fillText('KIRIM GAMBAR HERO ML UNTUK MEMAKAI ART ASLI', 1180, 830)
  ctx.textAlign = 'left'
}

function drawRankEmblem(ctx, x, y, rankArt) {
  if (rankArt) {
    ctx.save()
    ctx.shadowColor = 'rgba(255, 183, 64, .35)'
    ctx.shadowBlur = 24
    ctx.drawImage(rankArt, x - 58, y - 58, 116, 116)
    ctx.restore()
    return
  }

  ctx.save()
  ctx.translate(x, y)
  ctx.shadowColor = 'rgba(255, 183, 64, .35)'
  ctx.shadowBlur = 24
  ctx.beginPath()
  ctx.moveTo(0, -82)
  ctx.lineTo(72, -47)
  ctx.lineTo(58, 34)
  ctx.lineTo(0, 91)
  ctx.lineTo(-58, 34)
  ctx.lineTo(-72, -47)
  ctx.closePath()
  const metal = ctx.createLinearGradient(-70, -82, 70, 91)
  metal.addColorStop(0, '#fff0a5')
  metal.addColorStop(0.48, '#e0a646')
  metal.addColorStop(1, '#7c4ec1')
  ctx.fillStyle = metal
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 244, 198, .85)'
  ctx.lineWidth = 3
  ctx.stroke()

  ctx.shadowBlur = 0
  ctx.beginPath()
  ctx.moveTo(0, -60)
  ctx.lineTo(49, -36)
  ctx.lineTo(40, 28)
  ctx.lineTo(0, 66)
  ctx.lineTo(-40, 28)
  ctx.lineTo(-49, -36)
  ctx.closePath()
  ctx.fillStyle = '#342767'
  ctx.fill()
  starPath(ctx, 0, -2, 28, 12)
  ctx.fillStyle = '#fff0ac'
  ctx.fill()
  ctx.restore()
}

function drawPanel(ctx, x, y, width, height, alpha = 0.82) {
  roundedRect(ctx, x, y, width, height, 20)
  ctx.fillStyle = `rgba(12, 18, 38, ${alpha})`
  ctx.fill()
  ctx.strokeStyle = 'rgba(190, 209, 255, .16)'
  ctx.lineWidth = 1.5
  ctx.stroke()
}

function drawCountryFlag(ctx, country, x, y) {
  const normalized = country.toLowerCase()
  roundedRect(ctx, x, y, 34, 22, 4)
  ctx.save()
  ctx.clip()
  if (normalized === 'indonesia') {
    ctx.fillStyle = '#e31b23'
    ctx.fillRect(x, y, 34, 11)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x, y + 11, 34, 11)
  } else {
    ctx.fillStyle = 'rgba(191, 205, 236, .24)'
    ctx.fillRect(x, y, 34, 22)
    ctx.fillStyle = '#eef1ff'
    ctx.textAlign = 'center'
    ctx.font = '700 10px sans-serif'
    ctx.fillText(country.trim().slice(0, 3).toUpperCase(), x + 17, y + 15)
    ctx.textAlign = 'left'
  }
  ctx.restore()
  roundedRect(ctx, x, y, 34, 22, 4)
  ctx.strokeStyle = 'rgba(255, 255, 255, .35)'
  ctx.lineWidth = 1
  ctx.stroke()
}

function drawProfile({ name, playerId, rank, stars, country, heroes, likes }, createCanvas, heroArts, rankArt) {
  const canvas = createCanvas(WIDTH, HEIGHT)
  const ctx = canvas.getContext('2d')
  const heroArt = heroArts.find(entry => entry.hero === heroes[0])?.image

  const background = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT)
  background.addColorStop(0, '#10182d')
  background.addColorStop(0.55, '#1a2140')
  background.addColorStop(1, '#2d2252')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  if (heroArt && heroArt.width >= 400 && heroArt.height >= 400) {
    ctx.save()
    ctx.globalAlpha = 0.92
    drawCover(ctx, heroArt, 540, 70, 1060, 780)
    ctx.restore()
  } else {
    drawFallbackHero(ctx)
  }

  const shade = ctx.createLinearGradient(300, 0, 1080, 0)
  shade.addColorStop(0, 'rgba(10, 16, 34, .98)')
  shade.addColorStop(0.58, 'rgba(10, 16, 34, .72)')
  shade.addColorStop(1, 'rgba(10, 16, 34, .08)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  const bottomShade = ctx.createLinearGradient(0, 620, 0, HEIGHT)
  bottomShade.addColorStop(0, 'rgba(9, 13, 29, 0)')
  bottomShade.addColorStop(1, 'rgba(9, 13, 29, .96)')
  ctx.fillStyle = bottomShade
  ctx.fillRect(0, 620, WIDTH, HEIGHT - 620)

  ctx.fillStyle = 'rgba(235, 241, 255, .7)'
  ctx.font = '700 17px sans-serif'
  ctx.fillText('‹', 42, 49)
  ctx.fillStyle = '#fff'
  ctx.font = '700 14px sans-serif'
  ctx.fillText('PLAYER PROFILE', 70, 47)
  ctx.fillStyle = '#ffdc87'
  ctx.textAlign = 'right'
  ctx.font = '700 12px sans-serif'
  ctx.fillText('FAN-MADE MOCKUP', WIDTH - 42, 47)
  ctx.textAlign = 'left'

  drawPanel(ctx, 40, 82, 530, 228, 0.88)
  ctx.beginPath()
  ctx.arc(128, 185, 63, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(191, 176, 255, .18)'
  ctx.fill()
  ctx.strokeStyle = '#a58cff'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(128, 185, 51, 0, Math.PI * 2)
  const avatar = ctx.createLinearGradient(78, 135, 179, 235)
  avatar.addColorStop(0, '#ffd17b')
  avatar.addColorStop(1, '#9669e8')
  ctx.fillStyle = avatar
  ctx.fill()
  ctx.fillStyle = '#211c43'
  ctx.textAlign = 'center'
  ctx.font = '700 34px sans-serif'
  ctx.fillText(name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase(), 128, 197)
  ctx.textAlign = 'left'

  ctx.fillStyle = '#9caed7'
  ctx.font = '700 12px sans-serif'
  ctx.fillText('NICKNAME', 220, 132)
  const nameSize = fitText(ctx, name, 318, 29, 18)
  ctx.fillStyle = '#fff'
  ctx.font = `700 ${nameSize}px sans-serif`
  ctx.fillText(name, 220, 168)
  ctx.fillStyle = '#9caed7'
  ctx.font = '700 12px sans-serif'
  ctx.fillText('ID PEMAIN', 220, 201)
  ctx.fillStyle = '#e9edff'
  ctx.font = '600 19px sans-serif'
  ctx.fillText(maskPlayerId(playerId), 220, 229)

  drawCountryFlag(ctx, country, 220, 248)
  ctx.fillStyle = '#9caed7'
  ctx.font = '700 11px sans-serif'
  ctx.fillText('NEGARA', 265, 258)
  ctx.fillStyle = '#fff'
  ctx.font = `700 ${fitText(ctx, country, 225, 14, 11)}px sans-serif`
  ctx.fillText(country, 265, 275)

  drawPanel(ctx, 40, 328, 530, 248, 0.88)
  ctx.fillStyle = '#aab9dc'
  ctx.font = '700 13px sans-serif'
  ctx.fillText('RANK SAAT INI', 70, 365)
  drawRankEmblem(ctx, 139, 462, rankArt)
  ctx.fillStyle = '#fff'
  const rankSize = fitText(ctx, rank, 355, 30, 18)
  ctx.font = `700 ${rankSize}px sans-serif`
  ctx.fillText(rank, 244, 434)
  ctx.fillStyle = '#9caed7'
  ctx.font = '600 12px sans-serif'
  ctx.fillText('BINTANG', 244, 464)
  const visibleStars = Math.min(stars, 6)
  for (let i = 0; i < visibleStars; i++) {
    starPath(ctx, 259 + i * 34, 501, 12, 5)
    ctx.fillStyle = '#ffcf70'
    ctx.fill()
  }
  ctx.fillStyle = '#ffe5a5'
  ctx.font = '700 15px sans-serif'
  ctx.fillText(`${stars.toLocaleString('id-ID')}★`, 244, 542)
  ctx.fillStyle = '#8996b9'
  ctx.font = '600 12px sans-serif'
  ctx.fillText('RANK TERTINGGI', 70, 560)
  ctx.fillStyle = '#d7def4'
  ctx.textAlign = 'right'
  ctx.font = '700 13px sans-serif'
  ctx.fillText(rank, 540, 560)
  ctx.textAlign = 'left'

  drawPanel(ctx, 40, 594, 530, 248, 0.88)
  ctx.fillStyle = '#aab9dc'
  ctx.font = '700 13px sans-serif'
  ctx.fillText('HERO FAVORIT', 70, 632)
  heroes.slice(0, 3).forEach((hero, index) => {
    const y = 656 + index * 54
    roundedRect(ctx, 62, y, 486, 44, 13)
    ctx.fillStyle = index === 0 ? 'rgba(130, 110, 237, .28)' : 'rgba(255, 255, 255, .055)'
    ctx.fill()
    const heroArt = heroArts.find(entry => entry.hero === hero)?.image
    if (heroArt) {
      ctx.save()
      roundedRect(ctx, 68, y + 3, 38, 38, 10)
      ctx.clip()
      drawCover(ctx, heroArt, 68, y + 3, 38, 38)
      ctx.restore()
    } else {
      ctx.beginPath()
      ctx.arc(87, y + 22, 16, 0, Math.PI * 2)
      ctx.fillStyle = index === 0 ? '#917aff' : '#5b6c93'
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.textAlign = 'center'
      ctx.font = '700 12px sans-serif'
      ctx.fillText(String(index + 1), 87, y + 26)
      ctx.textAlign = 'left'
    }
    ctx.fillStyle = '#eef1ff'
    ctx.font = `600 ${fitText(ctx, hero, 405, 17, 12)}px sans-serif`
    ctx.fillText(hero, 117, y + 27)
  })

  roundedRect(ctx, 615, 786, 940, 58, 15)
  ctx.fillStyle = 'rgba(10, 15, 31, .82)'
  ctx.fill()
  ctx.fillStyle = '#aab9dc'
  ctx.font = '700 12px sans-serif'
  ctx.fillText('SEASON', 643, 810)
  ctx.fillStyle = '#fff'
  ctx.font = '700 15px sans-serif'
  ctx.fillText('S35', 643, 831)
  ctx.fillStyle = '#7381a7'
  ctx.fillRect(735, 802, 1, 28)
  ctx.fillStyle = '#aab9dc'
  ctx.font = '700 12px sans-serif'
  ctx.fillText('MODE', 760, 810)
  ctx.fillStyle = '#fff'
  ctx.font = '700 15px sans-serif'
  ctx.fillText('RANKED', 760, 831)

  if (likes !== undefined && likes !== null && Number.isFinite(Number(likes))) {
    const likeValue = Number(likes)
    ctx.fillStyle = '#7381a7'
    ctx.fillRect(920, 802, 1, 28)
    ctx.fillStyle = '#aab9dc'
    ctx.font = '700 12px sans-serif'
    ctx.fillText('LIKE', 947, 810)
    ctx.fillStyle = '#fff'
    ctx.font = '700 15px sans-serif'
    ctx.fillText(likeValue.toLocaleString('id-ID'), 947, 831)
  }

  ctx.textAlign = 'right'
  ctx.fillStyle = '#d6def8'
  ctx.font = '600 13px sans-serif'
  ctx.fillText('SIMULASI • BUKAN PROFIL RESMI', 1528, 821)
  ctx.textAlign = 'left'

  return canvas.toBuffer('image/png')
}

function drawTemplateProfile(profile, createCanvas, template, profilePicture, heroArts, rankArt) {
  const canvas = createCanvas(1600, 720)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(template, 0, 0, 1600, 720)

  if (profilePicture) {
    const slot = COORDS.profile_picture
    ctx.save()
    roundedRect(ctx, slot.x, slot.y, slot.w, slot.h, slot.radius)
    ctx.clip()
    drawCover(ctx, profilePicture, slot.x, slot.y, slot.w, slot.h)
    ctx.restore()
  }

  const coverColors = {
    name_cover: '#314b6e',
    id_cover: '#304b6d',
    location_cover: '#324d6e',
    rank_now_cover: '#3b536f',
    rank_high_cover: '#3b536f',
    rank_high_stars_cover: '#3f536d',
    total_match_cover: '#393b47',
    like_cover: '#48424c',
  }

  for (const [key, color] of Object.entries(coverColors)) {
    const box = COORDS[key]
    ctx.fillStyle = color
    ctx.fillRect(box.x, box.y, box.w, box.h)
  }

  const textValues = {
    name: profile.name,
    id: profile.zone ? `ID: ${profile.playerId} (${profile.zone})` : `ID: ${profile.playerId}`,
    location: profile.country,
    rank_high_stars: String(profile.stars),
    total_match: profile.totalMatch,
    like: profile.likes ?? '-',
  }

  for (const [key, value] of Object.entries(textValues)) {
    txt(ctx, value, COORDS[key])
  }

  if (rankArt) {
    for (const key of ['rank_now_icon', 'rank_high_icon']) {
      const slot = COORDS[key]
      ctx.drawImage(rankArt, slot.x, slot.y, slot.w, slot.h)
    }
  }

  COORDS.hero_icons.forEach((slot, index) => {
    ctx.beginPath()
    ctx.arc(slot.x + slot.w / 2, slot.y + slot.h / 2, Math.min(slot.w, slot.h) / 2, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(31, 58, 83, .95)'
    ctx.fill()

    const hero = profile.heroes[index]
    if (!hero) return
    const art = heroArts.find(entry => entry.hero === hero)?.image
    if (!art) return
    ctx.save()
    ctx.beginPath()
    ctx.arc(slot.x + slot.w / 2, slot.y + slot.h / 2, Math.min(slot.w, slot.h) / 2, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(art, slot.x, slot.y, slot.w, slot.h)
    ctx.restore()
  })

  return canvas.toBuffer('image/png')
}

function slugify(value) {
  return String(value).normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

async function loadHeroArt(loadImage, heroes) {
  const artwork = []
  for (const hero of heroes) {
    const heroData = heroByName.get(normalizeCatalogValue(hero))
    if (heroData?.imageUrl) {
      try {
        artwork.push({ hero, image: await loadImage(await fetchRemoteImage(heroData.imageUrl)) })
        continue
      } catch (error) {
        console.warn(`[fakeprofileml] Gagal memuat artwork hero ${hero}: ${error.message}`)
      }
    }

    const slug = slugify(hero)
    if (slug) {
      for (const extension of ART_EXTENSIONS) {
        const assetPath = path.join(ROOT, 'assets', 'mlbb', 'heroes', `${slug}.${extension}`)
        if (!fs.existsSync(assetPath)) continue
        artwork.push({ hero, image: await loadImage(fs.readFileSync(assetPath)) })
        break
      }
    }
  }

  return artwork
}

async function loadProfilePicture(m, loadImage) {
  const quoted = m.quoted
  const quotedMime = quoted?.mimetype || quoted?.msg?.mimetype || ''
  const messageMime = m.mimetype || m.msg?.mimetype || ''
  const imageMessage = /^image\//i.test(quotedMime) && typeof quoted?.download === 'function'
    ? quoted
    : /^image\//i.test(messageMime) && typeof m.download === 'function'
      ? m
      : null
  if (!imageMessage) return null

  const downloadedImage = await imageMessage.download()
  if (!downloadedImage?.length) throw new Error('Gagal mengunduh foto profil dari WhatsApp.')
  const imageBuffer = Buffer.from(downloadedImage)
  if (imageBuffer.length > MAX_ART_SIZE) {
    throw new Error('Foto profil terlalu besar. Maksimum ukuran gambar 12 MB.')
  }
  return loadImage(imageBuffer)
}

function loadTemplate(loadImage) {
  const templatePath = TEMPLATE_PATHS.find(filePath => fs.existsSync(filePath))
  if (!templatePath) {
    throw new Error(
      `Template profil tidak ditemukan. Upload assets/image/mlbb-profile-template.jpg ke folder bot: ${ROOT}`
    )
  }
  return loadImage(fs.readFileSync(templatePath))
}

async function loadRankArt(rank, loadImage) {
  const rankData = PROFILE_DATA.ranks.find(entry => entry.name === rank)
  if (!rankData?.imageUrl) return null
  try {
    return await loadImage(await fetchRemoteImage(rankData.imageUrl))
  } catch (error) {
    console.warn(`[fakeprofileml] Gagal memuat emblem rank ${rank}: ${error.message}`)
    return null
  }
}

async function fetchRemoteImage(imageUrl) {
  const url = new URL(imageUrl)
  if (url.protocol !== 'https:' || !REMOTE_ART_HOSTS.has(url.hostname)) {
    throw new Error('URL artwork harus memakai HTTPS dari sumber dataset yang diizinkan.')
  }

  const response = await fetch(url, { signal: AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error(`server gambar merespons HTTP ${response.status}`)
  if (!response.headers.get('content-type')?.startsWith('image/')) {
    throw new Error('server tidak mengembalikan file gambar')
  }

  const contentLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(contentLength) && contentLength > MAX_ART_SIZE) {
    throw new Error('gambar lebih besar dari batas 12 MB')
  }

  const imageBuffer = Buffer.from(await response.arrayBuffer())
  if (!imageBuffer.length || imageBuffer.length > MAX_ART_SIZE) {
    throw new Error('ukuran gambar kosong atau melebihi batas 12 MB')
  }
  return imageBuffer
}

const usage = (usedPrefix, command) =>
  `Format:\n${usedPrefix}${command} Nama|ID (zone)|Lokasi|Rank|Bintang|Hero1, Hero2, Hero3|TotalMatch|Like (opsional)\n\n` +
  `Contoh:\n${usedPrefix}${command} SoulBreaker|12345678 (1234)|Indonesia/Jawa Barat|Mytick Immortal|57|Atlas, Mathilda|2602|1174\n\n` +
  'Data ikon rank dan hero beserta URL artwork ada di data/mlbb-profile.json.\n' +
  'Reply foto profil dengan command atau kirim foto dengan caption command. Template harus tersedia di assets/image/.'

const handler = async (m, { conn, text, usedPrefix = '.', command = 'fakeprofileml' }) => {
  const fields = String(text || '').split('|').map(value => value.trim())
  if (fields.length < 7 || fields.length > 8 || fields.slice(0, 7).some(value => !value)) {
    return m.reply(usage(usedPrefix, command))
  }

  const [name, idAndZone, country, rank, starsText, heroesText, totalMatchText, likesText] = fields
  const idMatch = idAndZone.match(/^(\d+)\s*(?:\((\d+)\))?$/)
  if (!idMatch) return m.reply('Format ID harus berupa angka, contoh: 12345678 (1234).\n\n' + usage(usedPrefix, command))

  const rankData = rankByAlias.get(normalizeCatalogValue(rank))
  if (!rankData) {
    const rankNames = PROFILE_DATA.ranks.map(({ name }) => name).join(', ')
    return m.reply(`Rank tidak ditemukan di dataset. Pilihan: ${rankNames}.\n\n${usage(usedPrefix, command)}`)
  }

  const stars = Number(starsText)
  if (!/^\d{1,6}$/.test(starsText) || !Number.isInteger(stars) || stars > 999999) {
    return m.reply('Jumlah bintang harus berupa angka 0–999999.\n\n' + usage(usedPrefix, command))
  }

  const requestedHeroes = (heroesText || '').split(',').map(hero => hero.trim()).filter(Boolean)
  if (requestedHeroes.length > 3) {
    return m.reply('Maksimal 3 hero favorit.\n\n' + usage(usedPrefix, command))
  }
  const unknownHeroes = requestedHeroes.filter(hero => !heroByName.has(normalizeCatalogValue(hero)))
  if (unknownHeroes.length) {
    const matches = PROFILE_DATA.heroes.filter(({ name }) =>
      unknownHeroes.some(input => normalizeCatalogValue(name).includes(normalizeCatalogValue(input)))
    )
    const suggestion = matches.length ? ` Mungkin maksudmu: ${matches.map(({ name }) => name).join(', ')}.` : ''
    return m.reply(`Hero tidak ditemukan di dataset: ${unknownHeroes.join(', ')}.${suggestion} Tambahkan nama hero ke data/mlbb-profile.json jika belum terdaftar.`)
  }
  const heroes = requestedHeroes.map(hero => heroByName.get(normalizeCatalogValue(hero)).name)
  if (!heroes.length) return m.reply(usage(usedPrefix, command))

  const totalMatch = Number(totalMatchText)
  if (!/^\d{1,9}$/.test(totalMatchText) || !Number.isSafeInteger(totalMatch)) {
    return m.reply('Total pertandingan harus berupa angka 0–999999999.\n\n' + usage(usedPrefix, command))
  }
  const likes = likesText === undefined ? undefined : Number(likesText)
  if (likesText !== undefined && (!/^\d{1,9}$/.test(likesText) || !Number.isSafeInteger(likes))) {
    return m.reply('Jumlah like harus berupa angka 0–999999999.\n\n' + usage(usedPrefix, command))
  }

  const profile = {
    name: name.slice(0, 28),
    playerId: idMatch[1],
    zone: idMatch[2] || '',
    rank: rankData.name.slice(0, 28),
    stars,
    country: (country || 'Indonesia').slice(0, 32),
    heroes: heroes.map(hero => hero.slice(0, 24)),
    totalMatch: totalMatch.toLocaleString('id-ID'),
    likes: likes === undefined ? undefined : likes.toLocaleString('id-ID'),
  }

  let createCanvas
  let loadImage
  try {
    ({ createCanvas, loadImage } = await import('@napi-rs/canvas'))
  } catch (error) {
    console.error('[fakeprofileml] Gagal memuat @napi-rs/canvas:', error)
    return m.reply('Fitur `.fakeprofileml` belum siap karena dependensi canvas tidak tersedia. Jalankan `npm install` di folder bot lalu restart bot.')
  }

  try {
    const template = await loadTemplate(loadImage)
    const profilePicture = await loadProfilePicture(m, loadImage)
    const heroArt = await loadHeroArt(loadImage, profile.heroes)
    const rankArt = await loadRankArt(profile.rank, loadImage)
    const image = drawTemplateProfile(profile, createCanvas, template, profilePicture, heroArt, rankArt)
    await conn.sendMessage(m.chat, {
      image,
      caption: '🪄 Mockup profil pemain — hanya untuk hiburan, bukan profil resmi.',
    }, { quoted: m.raw })
  } catch (error) {
    console.error('[fakeprofileml] Gagal membuat mockup profil:', error)
    return m.reply(`Gagal membuat gambar profil: ${error.message}`)
  }
}

handler.command = /^(fakeprofileml|fakeprofile|fakemlprofile)$/i
handler.help = ['fakeprofileml Nama|ID (zone)|Lokasi|Rank|Bintang|Hero1, Hero2, Hero3|TotalMatch|Like']
handler.tags = ['tools']
handler.description = 'Buat mockup profil MLBB dari template'

export default handler
