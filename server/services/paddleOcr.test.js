import test from 'node:test'
import assert from 'node:assert/strict'
import { createPaddleReader } from './paddleOcr.js'

test('ID OCR sends only the image to the configured Paddle API and validates its response', async () => {
  const read = createPaddleReader({ endpoint: 'http://127.0.0.1:18080/ocr', fetch: async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:18080/ocr')
    const body = JSON.parse(options.body)
    assert.equal(body.file, Buffer.from('fixture-image').toString('base64'))
    assert.equal(body.fileType, 1)
    assert.equal(body.visualize, false)
    return { ok: true, json: async () => ({ result: { ocrResults: [{ prunedResult: {
      rec_texts: ['PASSPORT', 'MIA CRUZ'], rec_scores: [.98, .99], rec_polys: []
    } }] } }) }
  } })
  assert.deepEqual(await read(Buffer.from('fixture-image')), ['PASSPORT', 'MIA CRUZ'])
})

test('unavailable and malformed OCR responses fail closed with an OCR-specific error', async () => {
  for (const fetch of [async () => { throw new Error('private endpoint details') }, async () => ({ ok: true, json: async () => ({}) })]) {
    const read = createPaddleReader({ endpoint: 'http://127.0.0.1:18080/ocr', fetch })
    await assert.rejects(read(Buffer.from('fixture')), error => error.code === 'ID_READER_UNAVAILABLE' && !error.message.includes('private'))
  }
})
