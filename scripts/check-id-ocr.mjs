import assert from 'node:assert/strict'
import sharp from 'sharp'
import { readTesseractIdText } from '../server/services/tesseractOcr.js'

const sample = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="400">
  <rect width="1000" height="400" fill="white"/>
  <g fill="black" font-family="Arial, sans-serif" font-size="64">
    <text x="60" y="130">PASSPORT</text>
    <text x="60" y="260">MIA CRUZ</text>
  </g>
</svg>`)

try {
  const image = await sharp(sample).png().toBuffer()
  const text = (await readTesseractIdText(image)).join(' ').toUpperCase()
  assert.match(text, /\bPASSPORT\b/, 'OCR must read the sample ID type')
  assert.match(text, /\bMIA CRUZ\b/, 'OCR must read the sample name')

  const blank = await sharp({ create: { width: 1000, height: 400, channels: 3, background: '#fff' } }).png().toBuffer()
  assert.deepEqual(await readTesseractIdText(blank), [], 'A blank image must not produce ID text')
  console.log('Real Tesseract.js OCR passed: sample ID type/name recognized; blank image returned no text.')
} catch (error) {
  console.error('ID OCR check failed:', error.code || error.name)
  process.exitCode = 1
} finally {
  readTesseractIdText.close()
}
