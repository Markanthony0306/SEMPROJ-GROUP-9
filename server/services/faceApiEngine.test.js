import test from 'node:test'
import assert from 'node:assert/strict'
import { createFaceApiEngine, faceDistance } from './faceApiEngine.js'

const embedding = Array.from({ length: 128 }, (_, i) => i === 0 ? 1 : 0)
const sample = (yaw = 0, descriptor = embedding) => ({ yaw, embedding: descriptor })
const frames = { right: 'right', left: 'left', front: 'front' }
const motion = {
  right: { neutral: 'neutral', turned: 'right' },
  left: { neutral: 'neutral', turned: 'left' }
}
const describe = async image => sample(image === 'right' ? .3 : image === 'left' ? -.3 : 0)

test('face-api descriptors use Euclidean distance and reject invalid vectors', () => {
  assert.equal(faceDistance(embedding, embedding), 0)
  assert.equal(faceDistance(embedding, []), Infinity)
  assert.equal(faceDistance(embedding, embedding.map(() => NaN)), Infinity)
})

test('face guidance uses the JavaScript detector without calling OCR', async () => {
  const engine = createFaceApiEngine({ describe })
  const result = await engine({ task: 'face-guidance', image: 'right' })
  assert.equal(result.found, true)
  assert.equal(result.yaw, .3)
})

test('the server checks the same face throughout neutral, turned and final frames', async () => {
  const engine = createFaceApiEngine({ describe })
  const result = await engine({ task: 'face', frames, motion, embedding })
  assert.deepEqual(result.embedding, embedding)
  await assert.rejects(engine({ task: 'face', frames, motion: null, embedding }), { code: 'MOTION_REQUIRED' })
  await assert.rejects(engine({ task: 'face', frames, motion, embedding: embedding.map(() => 0) }), { code: 'FACE_MISMATCH' })
})

test('similar frontal images cannot stand in for opposite head turns', async () => {
  const engine = createFaceApiEngine({ describe: async () => sample() })
  await assert.rejects(engine({ task: 'face', frames, motion, embedding }), { code: 'HEAD_TURN_FAILED' })
})

test('neutral and turned samples must show a meaningful change in pose', async () => {
  const engine = createFaceApiEngine({ describe: async image => sample(image === 'neutral' ? .169 : image === 'right' ? .181 : image === 'left' ? -.181 : 0) })
  await assert.rejects(engine({ task: 'face', frames, motion, embedding }), { code: 'MOTION_FAILED' })
})
