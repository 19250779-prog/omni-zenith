/**
 * lib/target-user.js — ambil JID target dari mention atau reply pesan.
 * Dipakai bareng plugin moderasi grup (kick/promote/demote).
 */

function unwrapMessage(message) {
  let current = message || {}
  for (let i = 0; i < 8; i++) {
    const next =
      current?.ephemeralMessage?.message ||
      current?.viewOnceMessage?.message ||
      current?.viewOnceMessageV2?.message ||
      current?.viewOnceMessageV2Extension?.message ||
      current?.documentWithCaptionMessage?.message
    if (!next || next === current) break
    current = next
  }
  return current || {}
}

function getContextInfo(message) {
  const current = unwrapMessage(message)
  return (
    current?.extendedTextMessage?.contextInfo ||
    current?.imageMessage?.contextInfo ||
    current?.videoMessage?.contextInfo ||
    current?.documentMessage?.contextInfo ||
    current?.documentWithCaptionMessage?.message?.contextInfo ||
    current?.contextInfo ||
    null
  )
}

/**
 * Balikin array JID target: dari @mention (bisa lebih dari satu),
 * atau dari participant pesan yang direply. Kosong kalau nggak ada.
 */
export function getTargetJids(m) {
  const context = getContextInfo(m.raw?.message)
  const mentioned = Array.isArray(context?.mentionedJid) ? context.mentionedJid.filter(Boolean) : []
  if (mentioned.length) return [...new Set(mentioned)]
  if (context?.participant) return [context.participant]
  return []
}
