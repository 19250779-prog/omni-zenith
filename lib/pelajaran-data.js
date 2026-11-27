/**
 * Data pohon kategori fitur Pelajaran.
 * Key dipakai sebagai token di command (mis. .pelajaran umum mtk smp 8)
 */

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i)

export const JENJANG = {
  sd: { label: 'SD', kelas: range(1, 6) },
  smp: { label: 'SMP', kelas: range(7, 9) },
  sma: { label: 'SMA', kelas: range(10, 12) },
}

export const LEVEL = {
  beginner: { label: 'Beginner', desc: 'Baru mulai dari nol' },
  basic: { label: 'Basic', desc: 'Udah kenal dasar-dasarnya' },
  intermediate: { label: 'Intermediate', desc: 'Udah biasa, naik level' },
  advanced: { label: 'Advanced', desc: 'Tingkat lanjut / mendalam' },
}

const SD_SMP_SMA = ['sd', 'smp', 'sma']
const SD_SMP = ['sd', 'smp']
const SMP_SMA = ['smp', 'sma']

export const KATEGORI = {
  umum: {
    emoji: '🎓',
    label: 'UMUM',
    desc: 'Pelajaran sekolah SD sampai SMA',
    mapel: {
      mtk: { emoji: '🧮', label: 'Matematika', jenjang: SD_SMP_SMA },
      indo: { emoji: '🇮🇩', label: 'Bahasa Indonesia', jenjang: SD_SMP_SMA },
      ing: { emoji: '🇬🇧', label: 'Bahasa Inggris', jenjang: SD_SMP_SMA },
      ipa: { emoji: '🔬', label: 'IPA', jenjang: SD_SMP },
      ips: { emoji: '🌎', label: 'IPS', jenjang: SD_SMP },
      sejarah: { emoji: '📜', label: 'Sejarah', jenjang: SD_SMP_SMA },
      geo: { emoji: '🌍', label: 'Geografi', jenjang: SMP_SMA },
      ppkn: { emoji: '🏛️', label: 'PPKn', jenjang: SD_SMP_SMA },
      bio: { emoji: '🧬', label: 'Biologi', jenjang: SMP_SMA },
      fisika: { emoji: '⚛️', label: 'Fisika', jenjang: SMP_SMA },
      kimia: { emoji: '🧪', label: 'Kimia', jenjang: ['sma'] },
      logika: { emoji: '🧠', label: 'Logika', jenjang: SD_SMP_SMA },
    },
  },

  tek: {
    emoji: '💻',
    label: 'TEKNOLOGI',
    desc: 'Coding, database, security, dan lainnya',
    mapel: {
      coding: { emoji: '🧱', label: 'Fundamental Coding' },
      db: { emoji: '🗄️', label: 'Database' },
      sec: { emoji: '🔐', label: 'Cyber Security' },
      net: { emoji: '🌐', label: 'Networking' },
      uiux: { emoji: '🎨', label: 'UI/UX' },
      algo: { emoji: '🧠', label: 'Algoritma' },
      ai: { emoji: '🤖', label: 'AI' },
      git: { emoji: '🛠️', label: 'Git & GitHub' },
    },
  },
}

export default { KATEGORI, JENJANG, LEVEL }
