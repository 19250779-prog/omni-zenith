import { CONFIG } from './config.js'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** fetch + timeout. Error membawa .status supaya bisa dibedakan (404, 429, dst). */
export async function request(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(CONFIG.timing.requestTimeoutMs),
  })

  let data = null
  const text = await res.text()
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }

  return { ok: res.ok, status: res.status, data }
}
