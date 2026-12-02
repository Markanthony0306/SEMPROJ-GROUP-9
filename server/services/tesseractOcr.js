import { fork as forkProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { BiometricError } from './biometricEngine.js'

const script = fileURLToPath(new URL('./tesseractOcrWorker.js', import.meta.url))
const unavailable = () => new BiometricError('The ID reader is unavailable. Check the Tesseract.js installation and English language data, then retry.', 'ID_READER_UNAVAILABLE', 503)

export function createTesseractReader({ fork = forkProcess, timeoutMs = 120_000, idleMs = 30_000 } = {}) {
  let child
  let idleTimer
  let pending = 0
  let queue = Promise.resolve()

  function stopWorker(worker = child) {
    if (child === worker) child = undefined
    worker?.kill()
  }

  function recognize(image, remainingMs) {
    return new Promise((resolve, reject) => {
      let worker
      try {
        if (!child?.connected) {
          // Isolation lets a timeout stop OCR even while its model is loading.
          child = fork(script, [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true })
          child.on('error', () => {})
        }
        worker = child
      } catch { reject(unavailable()); return }

      const timer = setTimeout(() => finish(unavailable()), remainingMs)
      let settled = false
      function finish(error, words) {
        if (settled) return
        settled = true
        clearTimeout(timer)
        worker.off('message', onMessage)
        worker.off('error', onFailure)
        worker.off('exit', onFailure)
        if (error) { stopWorker(worker); reject(error) }
        else resolve(words)
      }
      function onFailure() { finish(unavailable()) }
      function onMessage(payload) {
        const words = payload?.words
        if (!Array.isArray(words) || words.length > 1000 || !words.every(word =>
          typeof word?.text === 'string' && word.text.length <= 2000 &&
          Number.isFinite(word.confidence) && word.confidence >= 0 && word.confidence <= 100)) {
          onFailure()
          return
        }
        finish(null, words.filter(word => word.confidence >= 50).map(word => word.text.trim()).filter(Boolean))
      }
      worker.once('message', onMessage)
      worker.once('error', onFailure)
      worker.once('exit', onFailure)
      try { worker.send({ image: image.toString('base64') }, error => { if (error) onFailure() }) }
      catch { onFailure() }
    })
  }

  async function readIdText(image) {
    if (!Buffer.isBuffer(image) || !image.length)
      throw new BiometricError('The ID image could not be read. Capture or upload it again.', 'INVALID_IMAGE', 400)
    if (pending >= 4)
      throw new BiometricError('The ID reader is busy. Please retry shortly.', 'ID_READER_BUSY', 503)
    clearTimeout(idleTimer)
    pending++
    const deadline = Date.now() + timeoutMs
    const job = queue.then(() => {
      const remainingMs = deadline - Date.now()
      if (remainingMs <= 0) throw unavailable()
      return recognize(image, remainingMs)
    })
    queue = job.catch(() => {})
    try { return await job }
    finally {
      pending--
      if (!pending) {
        idleTimer = setTimeout(() => stopWorker(), idleMs)
        idleTimer.unref()
      }
    }
  }

  readIdText.close = () => { clearTimeout(idleTimer); stopWorker() }
  return readIdText
}

export const readTesseractIdText = createTesseractReader()
