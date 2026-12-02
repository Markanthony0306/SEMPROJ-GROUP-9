import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createWorker } from 'tesseract.js'

const cachePath = fileURLToPath(new URL('../biometrics/ocr-cache/', import.meta.url))
let worker

process.on('message', async ({ image }) => {
  try {
    if (!worker) {
      await mkdir(cachePath, { recursive: true })
      worker = await createWorker('eng', 1, {
        cachePath,
        logger: () => {},
        errorHandler: () => process.exit(1)
      })
    }
    const { data } = await worker.recognize(Buffer.from(image, 'base64'), {
      tessedit_pageseg_mode: '11'
    }, { text: true, blocks: true })
    const words = (data.blocks ?? []).flatMap(block => block.paragraphs)
      .flatMap(paragraph => paragraph.lines).flatMap(line => line.words)
      .map(({ text, confidence }) => ({ text, confidence }))
    process.send({ words })
  } catch {
    // Only status crosses the error boundary; never log ID text or images.
    process.send({ error: true })
  }
})

process.on('disconnect', () => process.exit(0))
