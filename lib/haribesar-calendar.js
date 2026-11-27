import { fetchBuffer } from './http.js'

const GOOGLE_HOLIDAY_CALENDAR =
  'https://calendar.google.com/calendar/ical/id.indonesian%23holiday%40group.v.calendar.google.com/public/basic.ics'
const MAX_CALENDAR_BYTES = 4 * 1024 * 1024
const calendarCache = new Map()

const ANNUAL_OBSERVANCES = [
  ['01-10', 'Hari Gerakan Satu Juta Pohon', ['nasional']],
  ['01-25', 'Hari Gizi Nasional', ['nasional']],
  ['02-09', 'Hari Pers Nasional', ['nasional']],
  ['02-20', 'Hari Pekerja Nasional', ['nasional']],
  ['03-08', 'Hari Perempuan Internasional', ['internasional']],
  ['03-09', 'Hari Musik Nasional', ['nasional']],
  ['03-22', 'Hari Air Sedunia', ['internasional']],
  ['04-07', 'Hari Kesehatan Sedunia', ['internasional']],
  ['04-21', 'Hari Kartini', ['nasional']],
  ['04-22', 'Hari Bumi', ['internasional']],
  ['05-02', 'Hari Pendidikan Nasional', ['nasional']],
  ['05-20', 'Hari Kebangkitan Nasional', ['nasional']],
  ['06-01', 'Hari Lahir Pancasila', ['nasional']],
  ['06-05', 'Hari Lingkungan Hidup Sedunia', ['internasional']],
  ['06-08', 'Hari Laut Sedunia', ['internasional']],
  ['06-29', 'Hari Keluarga Nasional', ['nasional']],
  ['07-12', 'Hari Koperasi Indonesia', ['nasional']],
  ['08-10', 'Hari Veteran Nasional', ['nasional']],
  ['08-12', 'Hari Pemuda Internasional', ['internasional']],
  ['08-17', 'Hari Kemerdekaan Republik Indonesia', ['nasional']],
  ['09-09', 'Hari Olahraga Nasional', ['nasional']],
  ['09-17', 'Hari Palang Merah Indonesia', ['nasional']],
  ['09-21', 'Hari Perdamaian Internasional', ['internasional']],
  ['09-24', 'Hari Tani Nasional', ['nasional']],
  ['10-01', 'Hari Kesaktian Pancasila', ['nasional']],
  ['10-02', 'Hari Batik Nasional', ['nasional']],
  ['10-05', 'Hari Guru Sedunia', ['internasional']],
  ['10-05', 'Hari Tentara Nasional Indonesia', ['nasional']],
  ['10-16', 'Hari Pangan Sedunia', ['internasional']],
  ['10-22', 'Hari Santri Nasional', ['nasional']],
  ['10-24', 'Hari Perserikatan Bangsa-Bangsa', ['internasional']],
  ['10-28', 'Hari Sumpah Pemuda', ['nasional']],
  ['11-10', 'Hari Pahlawan', ['nasional']],
  ['11-12', 'Hari Kesehatan Nasional', ['nasional']],
  ['11-20', 'Hari Anak Sedunia', ['internasional']],
  ['11-25', 'Hari Guru Nasional', ['nasional']],
  ['12-01', 'Hari AIDS Sedunia', ['internasional']],
  ['12-10', 'Hari Hak Asasi Manusia Sedunia', ['internasional']],
  ['12-22', 'Hari Ibu', ['nasional']],
]

const RELIGIOUS_NAME =
  /\b(idul|eid|fitri|adha|kurban|muharram|hijriah|islam|ramadan|ramadhan|nuzulul|isra|mikraj|mi'raj|maulid|nabi|nyepi|saka|waisak|vesak|natal|christmas|paskah|easter|wafat isa|kenaikan isa|ascension|good friday|imlek|diwali|deepavali|hanukkah|vesak)\b/i
const NATIONAL_NAME =
  /\b(indonesia|pancasila|kemerdekaan|independence|sumpah pemuda|pemuda nasional|kartini|pendidikan nasional|national education|kebangkitan nasional|hari pahlawan|heroes day|batik nasional|hari buruh|labour day|pekerja nasional|koperasi|guru nasional|hari tani|kesaktian|tentara nasional|palang merah|keluarga nasional|gerakan satu juta pohon|gizi nasional|pers nasional|musik nasional|hari olahraga)\b/i
const INTERNATIONAL_NAME =
  /\b(internasional|international|sedunia|world|earth day|united nations|perserikatan bangsa|hak asasi manusia)\b/i

function decodeIcsText(value) {
  return String(value || '')
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .replace(/\s+/g, ' ')
    .trim()
}

export function categoriesForHoliday(name) {
  const categories = new Set()
  if (RELIGIOUS_NAME.test(name)) categories.add('agama')
  if (NATIONAL_NAME.test(name)) categories.add('nasional')
  if (INTERNATIONAL_NAME.test(name)) categories.add('internasional')
  return [...categories]
}

export function parseHolidayCalendar(ics, year) {
  const unfolded = String(ics || '').replace(/\r?\n[ \t]/g, '')
  const events = []

  for (const match of unfolded.matchAll(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/g)) {
    const block = match[1]
    const start = block.match(/^DTSTART(?:;[^:]*)?:(\d{8})/m)?.[1]
    const summary = block.match(/^SUMMARY(?:;[^:]*)?:(.*)$/m)?.[1]
    if (!start || !summary || start.slice(0, 4) !== String(year)) continue

    const name = decodeIcsText(summary)
    const categories = categoriesForHoliday(name)
    if (!categories.length) continue
    events.push({
      date: `${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6, 8)}`,
      name,
      categories,
      source: 'Google Calendar Hari Libur Indonesia',
    })
  }

  return events
}

function recurringObservances(year) {
  return ANNUAL_OBSERVANCES.map(([monthDay, name, categories]) => ({
    date: `${year}-${monthDay}`,
    name,
    categories,
    source: 'Kalender peringatan tahunan',
  }))
}

export async function holidaysForYear(year) {
  if (calendarCache.has(year)) return calendarCache.get(year)

  let calendarEvents = []
  try {
    const { buffer } = await fetchBuffer(GOOGLE_HOLIDAY_CALENDAR, {
      timeout: 20_000,
      maxBytes: MAX_CALENDAR_BYTES,
      headers: { accept: 'text/calendar' },
    })
    calendarEvents = parseHolidayCalendar(buffer.toString('utf8'), year)
    if (!calendarEvents.length) {
      throw new Error(`Kalender hari libur tidak memuat data ${year}.`)
    }
  } catch (error) {
    console.error(`[Hari Besar] Kalender libur dinamis gagal diambil untuk ${year}:`, error)
  }

  const unique = new Map()
  for (const event of [...calendarEvents, ...recurringObservances(year)]) {
    const key = `${event.date}|${event.name.toLocaleLowerCase('id-ID')}`
    const previous = unique.get(key)
    if (previous) {
      previous.categories = [...new Set([...previous.categories, ...event.categories])]
    } else {
      unique.set(key, event)
    }
  }

  const result = [...unique.values()].sort((a, b) => a.date.localeCompare(b.date))
  calendarCache.set(year, result)
  return result
}

export function holidaysOnDate(events, date, enabledCategories) {
  return events.filter(
    (event) =>
      event.date === date &&
      event.categories.some((category) => enabledCategories[category])
  )
}

export function greetingForHoliday(event) {
  if (event.categories.includes('agama')) {
    return `🙏 Selamat memperingati *${event.name}*. Semoga harinya membawa damai dan kebaikan buat lo dan keluarga.`
  }
  if (event.categories.includes('nasional')) {
    return `🇮🇩 Selamat memperingati *${event.name}*. Jangan cuma hafal tanggalnya—maknanya juga dijaga, ya!`
  }
  return `🌍 Hari ini *${event.name}*. Yuk ikut bawa semangat baiknya; jangan cuma jadi status doang.`
}

export default {
  categoriesForHoliday,
  parseHolidayCalendar,
  holidaysForYear,
  holidaysOnDate,
  greetingForHoliday,
}