import test from 'node:test'
import assert from 'node:assert/strict'
import { faceTemplateMetadata, isCurrentFaceTemplate } from './faceTemplate.js'

test('the server model marker is bound to the exact stored face template', () => {
  const embedding = Array(128).fill(.1)
  const metadata = faceTemplateMetadata(embedding)
  assert.equal(isCurrentFaceTemplate(metadata, embedding), true)
  assert.equal(isCurrentFaceTemplate({}, embedding), false)
  assert.equal(isCurrentFaceTemplate(metadata, Array(128).fill(.2)), false)
  assert.equal(Object.values(metadata).some(Array.isArray), false)
  const previous = Array(128).fill(.2)
  const staged = faceTemplateMetadata(embedding, previous)
  assert.equal(isCurrentFaceTemplate(staged, embedding), true)
  assert.equal(isCurrentFaceTemplate(staged, previous), true)
  assert.equal(isCurrentFaceTemplate(staged, Array(128).fill(.3)), false)
})
