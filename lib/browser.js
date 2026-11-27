/**
 * lib/browser.js — shared headless Chromium launcher (dipakai ssweb.js & converter.js).
 * Pakai @sparticuz/chromium: build statis, jalan tanpa perlu apt install apa pun.
 */

import puppeteer from 'puppeteer-core'
import chromium from '@sparticuz/chromium'
import path from 'path'
import fs from 'fs/promises'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const CHROMIUM_CACHE_DIR = path.join(process.cwd(), '.chromium-cache')

let browserPromise = null

function versionInfo() {
  let chromiumVersion = '?'
  let puppeteerVersion = '?'
  try { chromiumVersion = require('@sparticuz/chromium/package.json').version } catch { /* ignore */ }
  try { puppeteerVersion = require('puppeteer-core/package.json').version } catch { /* ignore */ }
  return `@sparticuz/chromium@${chromiumVersion} + puppeteer-core@${puppeteerVersion}`
}

export function getBrowser() {
  if (!browserPromise) {
    browserPromise = (async () => {
      await fs.mkdir(CHROMIUM_CACHE_DIR, { recursive: true })
      // /tmp di banyak container jatahnya kecil (terpisah dari disk utama).
      // os.tmpdir() Node baca env var TMPDIR, jadi extract Chromium diarahin
      // ke folder di dalam project yang jelas-jelas lega.
      process.env.TMPDIR = CHROMIUM_CACHE_DIR

      console.log(`[browser] resolving executablePath — ${versionInfo()}`)
      let executablePath
      try {
        executablePath = await chromium.executablePath()
        console.log(`[browser] executablePath OK: ${executablePath}`)
      } catch (err) {
        console.error('[browser] executablePath GAGAL:', err)
        const detail = err?.stack || err?.message || String(err)
        throw new Error(`Gagal resolve path Chromium (${versionInfo()}).\n${detail.slice(0, 500)}`)
      }

      try {
        const browser = await puppeteer.launch({
          args: chromium.args,
          defaultViewport: chromium.defaultViewport,
          executablePath,
          headless: true,
        })
        console.log('[browser] launch OK')
        return browser
      } catch (err) {
        console.error('[browser] launch GAGAL:', err)
        const detail = err?.stack || err?.message || String(err)
        throw new Error(`Gagal launch Chromium (${versionInfo()}).\nexecutablePath: ${executablePath}\n${detail.slice(0, 500)}`)
      }
    })()
    browserPromise.catch(() => { browserPromise = null })
  }
  return browserPromise
}

export async function withPage(fn) {
  const browser = await getBrowser()
  const page = await browser.newPage()
  try {
    return await fn(page)
  } finally {
    await page.close().catch(() => {})
  }
}
