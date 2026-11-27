/**
 * Omni Zenith - AI Checker Config
 */

export const CONFIG = {
  maxFileSize: 15 * 1024 * 1024,
  maxTextLength: 150_000,

  supportedExtensions: {
    '.pdf': 'PDF',
    '.docx': 'DOCX',
    '.txt': 'TXT',
    '.md': 'Markdown',
  },

  mimeToExtension: {
    'application/pdf': '.pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'text/plain': '.txt',
    'text/markdown': '.md',
  },

  analysis: {
    minimumWords: 80,
    repeatedPhraseLength: 4,
    maxRepeatedPhrases: 10,
  },
}
