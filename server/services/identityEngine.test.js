import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { createIdentityEngine } from './identityEngine.js'

test('both facial operations dispatch to face-api.js without starting Python or OCR', async () => {
  const calls = []
  const engine = createIdentityEngine({
    worker: async () => assert.fail('Facial operations must not start Python'),
    ocr: async () => assert.fail('Facial operations must not call OCR'),
    face: async input => { calls.push(input.task); return { ok: true } }
  })
  await engine({ task: 'face-guidance' })
  await engine({ task: 'face' })
  assert.deepEqual(calls, ['face-guidance', 'face'])
})

test('final ID verification uses server OCR text and a face-api.js portrait descriptor', async () => {
  const image = 'data:image/png;base64,' + (await sharp({ create: { width: 320, height: 200, channels: 3, background: '#ddd' } }).png().toBuffer()).toString('base64')
  const engine = createIdentityEngine({
    ocr: async () => ['PASSPORT', 'MIA CRUZ'],
    worker: async input => {
      assert.equal(input.task, 'id-api-check')
      assert.equal(input.recognizedText, 'PASSPORT MIA CRUZ')
      return { portraitImage: image }
    },
    portrait: async () => ({ embedding: Array(128).fill(.1), model: 'face-api.js-0.22.2' })
  })
  const result = await engine({ task: 'id', image, idType: 'passport', recognizedText: 'untrusted caller text' })
  assert.equal(result.model, 'face-api.js-0.22.2')
  assert.equal(result.embedding.length, 128)
})

test('live OCR reads the detected document crop rather than background text', async () => {
  const crop = 'data:image/png;base64,' + (await sharp({ create: { width: 40, height: 20, channels: 3, background: '#ddd' } }).png().toBuffer()).toString('base64')
  let receivedCrop = false
  const engine = createIdentityEngine({
    worker: async input => input.geometryOnly ? { code: 'OCR_REQUIRED', ocrImage: crop } : { ready: true },
    ocr: async bytes => {
      const metadata = await sharp(bytes).metadata()
      assert.equal(metadata.width, 40)
      receivedCrop = true
      return ['PASSPORT', 'MIA CRUZ']
    }
  })
  const result = await engine({ task: 'id-guidance', image: 'the full frame must never reach OCR' })
  assert.equal(result.ready, true)
  assert.equal(receivedCrop, true)
})

test('PDF IDs are rendered to an image before OCR and retain the existing validation step', async () => {
  const image = 'data:image/png;base64,' + (await sharp({ create: { width: 80, height: 50, channels: 3, background: '#fff' } }).png().toBuffer()).toString('base64')
  const tasks = []
  const engine = createIdentityEngine({
    worker: async input => {
      tasks.push(input.task)
      if (input.task === 'render-id') return { image }
      assert.equal(input.document, 'pdf fixture')
      assert.equal(input.recognizedText, 'PASSPORT MIA CRUZ')
      return { portraitImage: image }
    },
    ocr: async bytes => {
      assert.equal((await sharp(bytes).metadata()).format, 'png')
      return ['PASSPORT', 'MIA', 'CRUZ']
    },
    portrait: async () => ({ embedding: Array(128).fill(.1), model: 'face-api.js-0.22.2' })
  })
  const result = await engine({ task: 'id', document: 'pdf fixture', idType: 'passport' })
  assert.deepEqual(tasks, ['render-id', 'id-api-check'])
  assert.equal(result.embedding.length, 128)
})

test('an OCR failure cannot fall back to caller text or continue to portrait verification', async () => {
  const image = 'data:image/png;base64,' + (await sharp({ create: { width: 80, height: 50, channels: 3, background: '#fff' } }).png().toBuffer()).toString('base64')
  const engine = createIdentityEngine({
    ocr: async () => { throw new Error('OCR fixture unavailable') },
    worker: async () => assert.fail('ID details must not be verified without OCR'),
    portrait: async () => assert.fail('A portrait must not be verified without OCR')
  })
  await assert.rejects(engine({ task: 'id', image, recognizedText: 'PASSPORT MIA CRUZ' }), /OCR fixture unavailable/)
})
