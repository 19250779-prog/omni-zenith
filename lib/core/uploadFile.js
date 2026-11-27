// Upload file sementara — coba beberapa host bergantian sampai salah satu berhasil.
// Catbox kadang limit / kena block IP server, jadi butuh cadangan.
import axios from 'axios'
import FormData from 'form-data'

const HOST = [
  {
    nama: 'catbox',
    async kirim(buffer, filename) {
      const form = new FormData()
      form.append('reqtype', 'fileupload')
      form.append('fileToUpload', buffer, filename)
      const { data } = await axios.post('https://catbox.moe/user/api.php', form, {
        headers: form.getHeaders(),
        timeout: 30000,
      })
      const url = String(data).trim()
      if (!url.startsWith('http')) throw new Error(url.slice(0, 60) || 'respon kosong')
      return url
    },
  },
  {
    nama: 'uguu',
    async kirim(buffer, filename) {
      const form = new FormData()
      form.append('files[]', buffer, filename)
      const { data } = await axios.post('https://uguu.se/upload', form, {
        headers: form.getHeaders(),
        timeout: 30000,
      })
      const json = typeof data === 'string' ? JSON.parse(data) : data
      const url = json?.files?.[0]?.url
      if (!url) throw new Error('uguu: tidak ada url')
      return url
    },
  },
  {
    nama: 'litterbox',
    async kirim(buffer, filename) {
      const form = new FormData()
      form.append('reqtype', 'fileupload')
      form.append('time', '72h')
      form.append('fileToUpload', buffer, filename)
      const { data } = await axios.post('https://litterbox.catbox.moe/resources/internals/api.php', form, {
        headers: form.getHeaders(),
        timeout: 30000,
      })
      const url = String(data).trim()
      if (!url.startsWith('http')) throw new Error(url.slice(0, 60) || 'respon kosong')
      return url
    },
  },
  {
    nama: 'tmpfiles',
    async kirim(buffer, filename) {
      const form = new FormData()
      form.append('file', buffer, filename)
      const { data } = await axios.post('https://tmpfiles.org/api/v1/upload', form, {
        headers: form.getHeaders(),
        timeout: 30000,
      })
      const url = data?.data?.url
      if (!url) throw new Error('tmpfiles: tidak ada url')
      return url.replace('tmpfiles.org/', 'tmpfiles.org/dl/')
    },
  },
]

export default async function uploadFile(buffer, filename = 'file.bin') {
  const errors = []
  for (const host of HOST) {
    try {
      return await host.kirim(buffer, filename)
    } catch (err) {
      errors.push(`${host.nama}: ${err?.response?.status || err.message}`)
    }
  }
  throw new Error(`Semua host upload gagal — ${errors.join(' | ')}`)
}