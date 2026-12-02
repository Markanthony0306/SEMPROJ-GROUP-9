import sharp from 'sharp'
import { verifyBiometric, BiometricError } from './biometricEngine.js'
import { describeFace, verifyFaceApi } from './faceApiEngine.js'
import { readTesseractIdText } from './tesseractOcr.js'

// Python handles document geometry/PDF decoding; Tesseract.js and face-api.js run locally.
export function createIdentityEngine({ worker = verifyBiometric, ocr = readTesseractIdText, face = verifyFaceApi, portrait = describeFace } = {}) {
  return async function verifyIdentity(input) {
    if (['face', 'face-guidance'].includes(input.task)) return face(input)
    let crop
    if (input.task === 'id-guidance') {
      const geometry = await worker({ ...input, geometryOnly: true })
      if (geometry.code !== 'OCR_REQUIRED') return geometry
      crop = geometry.ocrImage
    }
    const image = crop || (input.document
      ? (await worker({ task: 'render-id', document: input.document })).image
      : input.image)
    const bytes = Buffer.from(image.split(',')[1], 'base64')
    let prepared
    try {
      prepared = await sharp(bytes, { limitInputPixels: 20_000_000, failOn: 'warning' })
        .autoOrient().resize(1700, 1700, { fit: 'inside', withoutEnlargement: true })
        .greyscale().normalise().png().toBuffer()
    } catch {
      throw new BiometricError('The ID image could not be read. Capture or upload it again.', 'INVALID_IMAGE', 400)
    }
    const recognizedText = (await ocr(prepared)).join(' ')
    if (input.task === 'id-guidance') return worker({ ...input, recognizedText })
    const checked = await worker({ ...input, task: 'id-api-check', recognizedText })
    const result = await portrait(checked.portraitImage, { portrait: true })
    return { ok: true, embedding: result.embedding, model: result.model, idType: input.idType }
  }
}

export const verifyIdentity = createIdentityEngine()
