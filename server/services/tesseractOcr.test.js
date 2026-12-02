import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createTesseractReader } from './tesseractOcr.js'

function fakeWorker(reply) {
  const child = new EventEmitter()
  child.connected = true
  child.send = message => reply(message, child)
  child.kill = () => { child.connected = false; child.emit('exit', 0) }
  return child
}

test('local OCR accepts image bytes and filters uncertain words without an HTTP provider', async () => {
  let launches = 0
  const read = createTesseractReader({ fork: (_script, _args, options) => {
    launches++
    assert.deepEqual(options.stdio, ['ignore', 'ignore', 'ignore', 'ipc'])
    return fakeWorker((message, child) => {
      assert.equal(message.image, Buffer.from('prepared image').toString('base64'))
      queueMicrotask(() => child.emit('message', { words: [
        { text: 'PASSPORT', confidence: 98 }, { text: 'MIA', confidence: 95 },
        { text: 'noise', confidence: 24 }, { text: 'CRUZ', confidence: 91 }
      ] }))
    })
  } })
  try {
    assert.deepEqual(await read(Buffer.from('prepared image')), ['PASSPORT', 'MIA', 'CRUZ'])
    await read(Buffer.from('prepared image'))
    assert.equal(launches, 1, 'live scans should reuse the loaded English model')
    await assert.rejects(read('https://example.com/private-id.png'), { code: 'INVALID_IMAGE' })
  } finally { read.close() }
})

test('concurrent scans are serialized and excess scans are rejected instead of growing the queue', async () => {
  const sent = []
  const child = fakeWorker(message => sent.push(message))
  const read = createTesseractReader({ fork: () => child })
  try {
    const scans = Array.from({ length: 4 }, () => read(Buffer.from('image')))
    await assert.rejects(read(Buffer.from('image')), { code: 'ID_READER_BUSY', status: 503 })
    for (let index = 0; index < scans.length; index++) {
      await new Promise(resolve => setImmediate(resolve))
      assert.equal(sent.length, index + 1)
      child.emit('message', { words: [{ text: 'PASSPORT', confidence: 99 }] })
      assert.deepEqual(await scans[index], ['PASSPORT'])
    }
  } finally { read.close() }
})

test('failed, malformed and timed-out workers fail closed and can be restarted', async () => {
  for (const reply of [
    (_message, child) => child.emit('exit', 1),
    (_message, child) => child.emit('error', new Error('private document details')),
    (_message, child) => child.emit('message', { error: true }),
    (_message, child) => child.emit('message', { words: [{ text: 'PASSPORT', confidence: NaN }] }),
    () => {}
  ]) {
    let launches = 0
    const children = []
    const read = createTesseractReader({ timeoutMs: 20, fork: () => {
      const child = fakeWorker(launches++ === 0 ? reply : (_message, worker) => worker.emit('message', { words: [] }))
      children.push(child)
      return child
    } })
    try {
      await assert.rejects(read(Buffer.from('image')), error => error.code === 'ID_READER_UNAVAILABLE' && error.status === 503 && !error.message.includes('private'))
      assert.equal(children[0].connected, false)
      assert.deepEqual(await read(Buffer.from('retry')), [])
      assert.equal(launches, 2)
    } finally { read.close() }
  }
})

test('an idle OCR worker is stopped and a later scan starts a fresh worker', async () => {
  const children = []
  const read = createTesseractReader({ idleMs: 10, fork: () => {
    const child = fakeWorker((_message, worker) => worker.emit('message', { words: [] }))
    children.push(child)
    return child
  } })
  try {
    await read(Buffer.from('image'))
    await new Promise(resolve => setTimeout(resolve, 30))
    assert.equal(children[0].connected, false)
    await read(Buffer.from('image'))
    assert.equal(children.length, 2)
  } finally { read.close() }
})
