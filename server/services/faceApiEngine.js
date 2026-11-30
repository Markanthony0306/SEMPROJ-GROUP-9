import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import { BiometricError } from './biometricEngine.js'
import { FACE_API_MODEL } from './faceTemplate.js'

export { FACE_API_MODEL } from './faceTemplate.js'
const modelDirectory = fileURLToPath(new URL('../../vendor/face-api.js/weights/', import.meta.url))
let modelPromise

export function loadFaceModels() {
  modelPromise ||= import('face-api.js').then(async ({ default: api }) => {
    await Promise.all([
      api.nets.tinyFaceDetector.loadFromDisk(modelDirectory),
      api.nets.faceLandmark68TinyNet.loadFromDisk(modelDirectory),
      api.nets.faceRecognitionNet.loadFromDisk(modelDirectory)
    ])
    return api
  }).catch(() => {
    modelPromise = undefined
    throw new BiometricError('Face recognition models are unavailable. Check the face-api.js installation.', 'FACE_API_UNAVAILABLE', 503)
  })
  return modelPromise
}

export function faceDistance(left, right) {
  const valid = values => Array.isArray(values) && values.length === 128 && values.every(Number.isFinite)
  if (!valid(left) || !valid(right)) return Infinity
  return Math.sqrt(left.reduce((sum, value, index) => sum + (value - right[index]) ** 2, 0))
}

export async function describeFace(image, { portrait = false, descriptor = true } = {}) {
  const bytes = Buffer.isBuffer(image) ? image : Buffer.from(image.split(',')[1], 'base64')
  let decoded
  try {
    decoded = await sharp(bytes, { limitInputPixels: 20_000_000, failOn: 'warning' })
      .autoOrient().resize(portrait ? 1400 : 640, portrait ? 1400 : 640, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#fff' }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true })
  } catch {
    throw new BiometricError('The image could not be read. Capture it again.', 'INVALID_IMAGE', 400)
  }
  const api = await loadFaceModels()
  const { data, info: { width, height } } = decoded
  const tensor = api.tf.tensor3d(new Uint8Array(data), [height, width, 3], 'int32')
  let crop
  let aligned
  try {
    const options = new api.TinyFaceDetectorOptions({ inputSize: portrait ? 608 : 320, scoreThreshold: .55 })
    const faces = await api.nets.tinyFaceDetector.locateFaces(tensor, options)
    if (faces.length !== 1)
      throw new BiometricError(faces.length ? 'Only one face should be visible.' : 'No clear face found. Adjust the lighting and move closer.', 'FACE_NOT_FOUND')
    const face = faces[0]
    const { x, y, width: faceWidth, height: faceHeight } = face.box
    if (x < 1 || y < 1 || x + faceWidth > width - 1 || y + faceHeight > height - 1 || Math.min(faceWidth, faceHeight) < (portrait ? 35 : 65))
      throw new BiometricError('Keep the entire face visible and move closer.', 'FACE_POSITION')
    ;[crop] = await api.extractFaceTensors(tensor, [face])
    const relative = await api.nets.faceLandmark68TinyNet.detectLandmarks(crop)
    const landmarks = relative.shiftBy(x, y)
    const meanX = points => points.reduce((sum, point) => sum + point.x, 0) / points.length
    const eyes = [meanX(landmarks.getLeftEye()), meanX(landmarks.getRightEye())].sort((a, b) => a - b)
    const separation = eyes[1] - eyes[0]
    if (separation < 5) throw new BiometricError('Both eyes must be visible.', 'FACE_POSITION')
    const yaw = (landmarks.positions[30].x - (eyes[0] + eyes[1]) / 2) / separation
    let embedding
    if (descriptor) {
      ;[aligned] = await api.extractFaceTensors(tensor, [landmarks.align(null, { useDlibAlignment: true })])
      embedding = Array.from(await api.nets.faceRecognitionNet.computeFaceDescriptor(aligned))
    }
    return { yaw, embedding, model: FACE_API_MODEL }
  } finally {
    aligned?.dispose()
    crop?.dispose()
    tensor.dispose()
  }
}

// All comparisons run on the server; browser descriptors are never accepted as proof.
export function createFaceApiEngine({ describe = describeFace } = {}) {
  return async function verifyFace(input) {
    if (input.task === 'face-guidance') {
      try {
        const result = await describe(input.image, { descriptor: false })
        return { ok: true, found: true, yaw: result.yaw, message: 'Face detected.' }
      } catch (error) {
        if (error instanceof BiometricError && error.status === 422)
          return { ok: true, found: false, message: error.message }
        throw error
      }
    }
    const captures = {}
    for (const stage of ['right', 'left', 'front']) captures[stage] = await describe(input.frames?.[stage])
    if (captures.right.yaw * captures.left.yaw >= 0 || Math.abs(captures.right.yaw) < .18 || Math.abs(captures.left.yaw) < .18)
      throw new BiometricError('Turn clearly in opposite directions for the two head-turn steps.', 'HEAD_TURN_FAILED')
    if (Math.abs(captures.front.yaw) > .25)
      throw new BiometricError('Face the camera directly for the final scan.', 'FRONT_FACE_REQUIRED')
    for (const stage of ['right', 'left']) {
      if (!input.motion?.[stage]) throw new BiometricError('Complete the live head-turn check.', 'MOTION_REQUIRED', 400)
      const neutral = await describe(input.motion[stage].neutral)
      const turned = await describe(input.motion[stage].turned)
      if (Math.abs(neutral.yaw) > .17 || Math.abs(turned.yaw) < .18 || Math.abs(turned.yaw - neutral.yaw) < .19 || turned.yaw * captures[stage].yaw <= 0 || Math.abs(turned.yaw - captures[stage].yaw) > .18)
        throw new BiometricError('Look forward, then turn your head as instructed.', 'MOTION_FAILED')
      if ([captures[stage], neutral, turned].some(face => faceDistance(face.embedding, captures.front.embedding) > .5))
        throw new BiometricError('The same person must complete every face scan.', 'LIVENESS_FACE_MISMATCH')
    }
    if (faceDistance(input.embedding, captures.front.embedding) > .5)
      throw new BiometricError('The face does not match the ID portrait or registered member.', 'FACE_MISMATCH')
    return { ok: true, embedding: captures.front.embedding, model: FACE_API_MODEL }
  }
}

export const verifyFaceApi = createFaceApiEngine()
