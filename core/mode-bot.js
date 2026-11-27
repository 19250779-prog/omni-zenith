import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { settings } from '../config/settings.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const FILE = path.join(__dirname, '..', 'data', 'mode.json')

function normalize(value) {
  return String(value || '').toLowerCase() === 'self' ? 'self' : 'public'
}

function label(mode) {
  return mode === 'self' ? 'Self' : 'Public'
}

function load() {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'))
    return normalize(data?.mode)
  } catch {
    return normalize(settings.botMode)
  }
}

let current = load()
settings.botMode = label(current)

export function getBotMode() {
  return current
}

export function isSelfMode() {
  return current === 'self'
}

export function setBotMode(mode) {
  current = normalize(mode)
  settings.botMode = label(current)
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true })
    fs.writeFileSync(FILE, JSON.stringify({ mode: current }, null, 2))
  } catch (err) {
    console.log(`  \x1b[33m⚠\x1b[0m  Gagal simpan mode bot: ${err.message}`)
  }
  return current
}