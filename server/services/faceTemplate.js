import { createHash } from 'node:crypto'

export const FACE_API_MODEL = 'face-api.js-0.22.2'

export function faceTemplateMetadata(embedding, previous) {
  return {
    fitpulse_face_model: FACE_API_MODEL,
    fitpulse_face_fingerprint: createHash('sha256').update(JSON.stringify(embedding)).digest('hex'),
    fitpulse_previous_face_fingerprint: previous
      ? createHash('sha256').update(JSON.stringify(previous)).digest('hex') : null
  }
}

export function isCurrentFaceTemplate(metadata, embedding) {
  if (!Array.isArray(embedding) || embedding.length !== 128 || !embedding.every(Number.isFinite)) return false
  const expected = faceTemplateMetadata(embedding)
  return metadata?.fitpulse_face_model === expected.fitpulse_face_model &&
    [metadata?.fitpulse_face_fingerprint, metadata?.fitpulse_previous_face_fingerprint].includes(expected.fitpulse_face_fingerprint)
}
