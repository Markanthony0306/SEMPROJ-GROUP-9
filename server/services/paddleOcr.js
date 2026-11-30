import { BiometricError } from './biometricEngine.js'

export function createPaddleReader({ endpoint, fetch = globalThis.fetch } = {}) {
  return async function readIdText(image) {
    try {
      const url = new URL(endpoint || process.env.ID_PADDLE_OCR_URL || 'http://127.0.0.1:18080/ocr')
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid OCR protocol')
      const response = await fetch(url.href, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: image.toString('base64'), fileType: 1,
          useDocOrientationClassify: false, useDocUnwarping: false,
          useTextlineOrientation: false, visualize: false })
      })
      if (!response.ok) throw new Error('OCR request failed')
      const payload = await response.json()
      const result = payload?.result?.ocrResults?.[0]?.prunedResult
      const texts = result?.rec_texts
      const scores = result?.rec_scores
      if (!Array.isArray(texts) || texts.length > 1000 || !Array.isArray(scores) || texts.length !== scores.length ||
          !texts.every((text, index) => typeof text === 'string' && text.length <= 2000 && Number.isFinite(scores[index]) && scores[index] >= 0 && scores[index] <= 1))
        throw new Error('Invalid OCR response')
      return texts.filter((_text, index) => scores[index] >= .5)
    } catch {
      throw new BiometricError('The ID OCR API is unavailable. Start PaddleOCR or check ID_PADDLE_OCR_URL.', 'ID_READER_UNAVAILABLE', 503)
    }
  }
}

export const readPaddleIdText = createPaddleReader()
