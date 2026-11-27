import { getHariBesarSettings, setHariBesarOption } from '../../core/haribesar.js'

const LABELS = {
  nasional: 'Nasional',
  agama: 'Agama',
  internasional: 'Internasional',
}

function statusText(state) {
  const status = (enabled) => enabled ? '🟢 ON' : '🔴 OFF'
  return [
    '📅 *PENGINGAT HARI BESAR*',
    '',
    `Semua kategori: *${status(state.enabled)}*`,
    ...Object.entries(LABELS).map(([key, label]) => `${label}: *${status(state.categories[key])}*`),
    '',
    'Atur:',
    '• `.haribesar on` / `.haribesar off` — semua kategori',
    '• `.haribesar nasional on|off`',
    '• `.haribesar agama on|off`',
    '• `.haribesar internasional on|off`',
    '',
    'Ucapan dikirim ke nomor owner pukul *05.00 WIB* saat ada hari besar.',
  ].join('\n')
}

const handler = async (m, { args = [] }) => {
  const [target = '', action = ''] = args.map((value) => String(value).trim().toLowerCase())
  if (!target) return m.reply(statusText(await getHariBesarSettings()))

  const category = target === 'on' || target === 'off' ? 'semua' : target
  const normalizedAction = category === 'semua' ? target : action
  if (!['semua', ...Object.keys(LABELS)].includes(category) || !['on', 'off'].includes(normalizedAction)) {
    return m.reply(
      'Format:\n' +
        '• `.haribesar on|off`\n' +
        '• `.haribesar nasional on|off`\n' +
        '• `.haribesar agama on|off`\n' +
        '• `.haribesar internasional on|off`'
    )
  }

  const state = await setHariBesarOption(category, normalizedAction === 'on')
  return m.reply(
    `${statusText(state)}\n\n✅ ${category === 'semua' ? 'Semua kategori' : `Kategori ${LABELS[category]}`} sekarang *${normalizedAction.toUpperCase()}*.`
  )
}

handler.command = /^haribesar$/i
handler.help = ['haribesar', 'haribesar on|off', 'haribesar nasional|agama|internasional on|off']
handler.menuHelp = handler.help
handler.tags = ['owner']
handler.category = 'owner'
handler.description = 'Atur pengingat hari besar nasional, agama, dan internasional'
handler.ownerOnly = true

export default handler