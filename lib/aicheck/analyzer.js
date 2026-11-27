/**
 * Text / AI-like pattern analyzer
 *
 * NOTE: hasilnya hanya heuristic. Bukan bukti bahwa teks dibuat AI.
 */

import { CONFIG } from './config.js'

export function getWords(text) {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
}

export function getSentences(text) {
  return text
    .replace(/\n+/g, ' ')
    .split(/[.!?]+/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 10)
}

export function getParagraphs(text) {
  return text
    .split(/\n\s*\n+/)
    .map((x) => x.trim())
    .filter(Boolean)
}

export function lexicalDiversity(words) {
  if (!words.length) return 0
  return new Set(words).size / words.length
}

export function sentenceVariation(sentences) {
  if (sentences.length < 2) return 0

  const lengths = sentences.map((x) => getWords(x).length)
  const average = lengths.reduce((a, b) => a + b, 0) / lengths.length
  if (!average) return 0

  const variance = lengths.reduce((sum, n) => sum + Math.pow(n - average, 2), 0) / lengths.length
  return Math.sqrt(variance) / average
}

export function repeatedPhrases(text) {
  const words = getWords(text)
  const size = CONFIG.analysis.repeatedPhraseLength
  const map = new Map()

  for (let i = 0; i <= words.length - size; i++) {
    const phrase = words.slice(i, i + size).join(' ')
    map.set(phrase, (map.get(phrase) || 0) + 1)
  }

  return [...map.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, CONFIG.analysis.maxRepeatedPhrases)
    .map(([phrase, count]) => ({ phrase, count }))
}

function calculateSignal({ words, paragraphs, diversity, variation, repeated }) {
  if (words.length < CONFIG.analysis.minimumWords) {
    return {
      score: null,
      confidence: 'LOW',
      reasons: ['Teks terlalu pendek untuk dianalisis secara stabil.'],
    }
  }

  let score = 0.5
  const reasons = []

  if (variation < 0.25) {
    score += 0.1
    reasons.push('Variasi panjang kalimat relatif rendah.')
  }

  if (diversity < 0.35) {
    score += 0.05
    reasons.push('Kosakata relatif repetitif.')
  }

  if (repeated.length >= 5) {
    score += 0.08
    reasons.push('Terdapat beberapa pola frasa yang berulang.')
  }

  if (paragraphs.length >= 5) {
    const lengths = paragraphs.map((p) => getWords(p).length)
    const average = lengths.reduce((a, b) => a + b, 0) / lengths.length
    const similar = lengths.filter((n) => Math.abs(n - average) / Math.max(average, 1) < 0.25).length

    if (similar / lengths.length > 0.75) {
      score += 0.08
      reasons.push('Panjang paragraf cukup seragam.')
    }
  }

  score = Math.max(0.05, Math.min(0.95, score))

  return {
    score,
    confidence: words.length >= 500 ? 'HIGH' : 'MEDIUM',
    reasons: reasons.length
      ? reasons
      : ['Tidak ditemukan indikator kuat dari heuristic yang digunakan.'],
  }
}

export function analyzeText(text) {
  const words = getWords(text)
  const sentences = getSentences(text)
  const paragraphs = getParagraphs(text)

  const diversity = lexicalDiversity(words)
  const variation = sentenceVariation(sentences)
  const repeated = repeatedPhrases(text)

  return {
    words: words.length,
    sentences: sentences.length,
    paragraphs: paragraphs.length,
    lexicalDiversity: diversity,
    sentenceVariation: variation,
    repeatedPhrases: repeated,
    signal: calculateSignal({ words, paragraphs, diversity, variation, repeated }),
  }
}
