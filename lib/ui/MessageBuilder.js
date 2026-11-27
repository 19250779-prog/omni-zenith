// Versi simpel: render teks/gambar biasa. Sengaja TIDAK implementasi
// embedded-HTML primitive (GenAI*Primitive) karena itu nyalahgunain
// tipe pesan internal WA yang undocumented & beresiko bikin akun kena ban.

function extractSectionText(section) {
  const prims = section?.view_model?.primitives
  if (!Array.isArray(prims)) return ''
  const parts = []
  for (const p of prims) {
    if (p.__typename === 'GenAIDividerPrimitive') { parts.push('──────────'); continue }
    if (typeof p.text === 'string') {
      parts.push(p.text.replace(/\{\{\/?[a-zA-Z0-9_]+\}\}/g, ''))
    }
  }
  return parts.join('\n').trim()
}

export class AIRich {
  constructor(conn) {
    this.conn = conn
    this.title = ''
    this.blocks = []
  }

  setTitle(title) { this.title = title; return this }
  addCompact(opts) { this.blocks.push({ kind: 'compact', ...opts }); return this }
  addSection(section) { this.blocks.push({ kind: 'section', data: section }); return this }
  _addContent(layout, meta = {}) { this.blocks.push({ kind: 'content', layout, meta }); return this }

  static newLayout(type, payload) { return { type, payload } }

  async send(chat, options = {}) {
    const lines = []
    if (this.title) lines.push(`*${this.title}*`)
    let imageUrl = null

    for (const b of this.blocks) {
      if (b.kind === 'compact') {
        if (b.title) lines.push(`*${b.title}*${b.is_verified ? ' ✅' : ''}`)
        if (b.subtitle) lines.push(b.subtitle)
        if (b.image && /^https?:\/\//.test(b.image)) imageUrl = b.image
      } else if (b.kind === 'section') {
        const text = extractSectionText(b.data)
        if (text) lines.push(text)
      } else if (b.kind === 'content') {
        // layout HTML/embed sengaja gak dirender, cuma ambil teks fallback-nya
        if (b.meta?.messageText) lines.push(b.meta.messageText)
      }
    }

    const text = lines.filter(Boolean).join('\n\n') || this.title || 'Notifikasi'
    const content = imageUrl ? { image: { url: imageUrl }, caption: text } : { text }
    return this.conn.sendMessage(chat, content, options)
  }
}

export const Typenames = {
  BOT_PROGESS_STATUS: 'GenAIBotProgressStatusPrimitive',
}

export const Toolkit = {
  async toUrl(conn, buffer) {
    const { default: uploadFile } = await import('../core/uploadFile.js')
    return uploadFile(buffer)
  },
}