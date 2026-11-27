const MAX_HISTORY_GROUPS = 100
const MAX_HISTORY_MESSAGES_PER_GROUP = 100
const groupMessageHistory = new Map()

function unwrapMessage(message) {
  let current = message
  for (let i = 0; i < 6; i++) {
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

function extractText(message) {
  message = unwrapMessage(message)
  const nativeFlowResponse = message?.interactiveResponseMessage?.nativeFlowResponseMessage

  if (nativeFlowResponse?.paramsJson) {
    try {
      const params = JSON.parse(nativeFlowResponse.paramsJson)
      if (params?.id) return params.id
    } catch {
    }
  }

  return (
    message?.conversation ||
    message?.extendedTextMessage?.text ||
    message?.imageMessage?.caption ||
    message?.videoMessage?.caption ||
    message?.documentMessage?.caption ||
    message?.documentWithCaptionMessage?.message?.documentMessage?.caption ||
    message?.buttonsResponseMessage?.selectedButtonId ||
    message?.listResponseMessage?.singleSelectReply?.selectedRowId ||
    message?.templateButtonReplyMessage?.selectedId ||
    ''
  )
}

export function rememberGroupMessage(raw) {
  const chat = raw.key?.remoteJid
  if (!chat?.endsWith('@g.us') || !raw.message) return

  const text = extractText(raw.message).trim()
  if (!text) return

  let history = groupMessageHistory.get(chat)
  if (!history) {
    if (groupMessageHistory.size >= MAX_HISTORY_GROUPS) {
      const oldestChat = groupMessageHistory.keys().next().value
      groupMessageHistory.delete(oldestChat)
    }
    history = []
    groupMessageHistory.set(chat, history)
  }

  const id = raw.key.id
  if (id && history.some(message => message.id === id)) return

  history.push({
    id,
    sender: raw.pushName || (raw.key.fromMe ? 'Bot' : 'User'),
    text
  })

  if (history.length > MAX_HISTORY_MESSAGES_PER_GROUP) {
    history.splice(0, history.length - MAX_HISTORY_MESSAGES_PER_GROUP)
  }
}

export function getRecentGroupMessages(chat, limit = 50, excludeMessageId = '') {
  if (!chat?.endsWith('@g.us')) return []
  const history = groupMessageHistory.get(chat) || []
  const count = Math.max(0, Math.floor(Number(limit) || 0))
  if (!count) return []

  return history
    .filter(message => !excludeMessageId || message.id !== excludeMessageId)
    .slice(-count)
    .map(({ sender, text }) => ({ sender, text }))
}
