import test from 'node:test'
import assert from 'node:assert/strict'
import { identityVerificationRoutes } from './identityVerification.js'
import { issueProof } from '../services/identityProof.js'
import { MEMBER_TERMS_VERSION } from '../../shared/memberTerms.js'
import { FACE_API_MODEL, faceTemplateMetadata, isCurrentFaceTemplate } from '../services/faceTemplate.js'

const secret = 'test-only-secret-with-good-entropy'
const actorId = 'admin-test'
const memberId = 'member-test'
const image = 'data:image/jpeg;base64,' + Buffer.from('test image bytes').toString('base64')
const embedding = Array.from({ length: 128 }, (_, n) => n === 0 ? 1 : 0)
const frames = { right: image, left: image, front: image }
const motion = { right: { neutral: image, turned: image }, left: { neutral: image, turned: image } }

function setup({ faceTemplate = embedding, role = 'admin', legacyTemplate = false, failAuthUpdateOnce = false, failTemplateWriteOnce = false } = {}) {
  const called = []
  const saved = []
  let metadata = legacyTemplate ? {} : faceTemplateMetadata(faceTemplate || embedding)
  const dependencies = {
    jwtSecret: secret,
    authenticate(req, res, next) { req.user = { id: actorId, role }; next() },
    requireRole: (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'Forbidden' }),
    rateLimit: () => (_req, _res, next) => next(),
    loadAccount: async id => id === memberId ? {
      id, role: 'user', status: 'active', authVersion: 0,
      name: 'Mia Cruz', email: 'member@example.test', authUserId: 'provider-member'
    } : null,
    createSession: () => ({ user: { id: memberId }, token: 'session-token' }),
    createAuthClient: () => ({
      auth: {
        async signInWithOtp({ email, options }) {
          assert.equal(email, 'member@example.test')
          assert.equal(options.shouldCreateUser, false)
          return { error: null }
        },
        async verifyOtp({ email, token, type }) {
          assert.equal(email, 'member@example.test')
          assert.equal(type, 'email')
          return token === '123456'
            ? { data: { user: { id: 'provider-member' } }, error: null }
            : { data: null, error: { status: 403 } }
        }
      }
    }),
    supabase: { auth: { admin: {
      getUserById: async () => ({ data: { user: { app_metadata: metadata } }, error: null }),
      updateUserById: async (_id, input) => {
        if (failAuthUpdateOnce) { failAuthUpdateOnce = false; return { error: new Error('Fixture Auth unavailable') } }
        metadata = { ...metadata, ...input.app_metadata }
        return { error: null }
      }
    } }, from: table => {
      assert.equal(table, 'fitpulse_face_templates')
      return { upsert: async row => {
        if (failTemplateWriteOnce) { failTemplateWriteOnce = false; return { error: new Error('Fixture database unavailable') } }
        saved.push(row); return { error: null }
      }, select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: faceTemplate ? { embedding: faceTemplate } : null, error: null }) }) }) }
    } },
    async engine(input) { called.push(input); return { ok: true, embedding, model: FACE_API_MODEL } }
  }
  return { app: identityVerificationRoutes(dependencies), called, saved, metadata: () => metadata }
}

function post(app, endpoint, body) {
  // Dispatch through the real router with in-memory inputs and provider stubs.
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      set() { return this },
      status(code) { this.statusCode = code; return this },
      json(data) { resolve({ status: this.statusCode, data }); return this }
    }
    app.handle({ method: 'POST', url: endpoint, body }, res, (error) => {
      reject(error || new Error(`No handler for ${endpoint}`))
    })
  })
}

test('ID scan requires explicit member consent before opening the engine', async () => {
  const { app, called } = setup()
  const result = await post(app, '/admin/identity/verify-id', { name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', image })
  assert.equal(result.status, 400)
  assert.equal(called.length, 0)
})

test('legacy Python templates require re-enrollment before any face comparison', async () => {
  const { app, called } = setup({ legacyTemplate: true })
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const result = await post(app, '/auth/face-login', { challenge, frames, motion })
  assert.equal(result.status, 403)
  assert.equal(result.data.code, 'FACE_REENROLL_REQUIRED')
  assert.equal(called.length, 0)
})

test('admin re-enrollment updates only a matching existing member and consumes its proof', async () => {
  const { app, saved } = setup()
  const id = await post(app, '/admin/identity/verify-id', { name: 'Mia Cruz', email: 'member@example.test', idType: 'passport', consent: true, image })
  const face = await post(app, '/admin/identity/verify-face', { ticket: id.data.ticket, frames, motion })
  const body = { enrollmentProof: face.data.enrollmentProof }
  const result = await post(app, `/admin/members/${memberId}/face-enrollment`, body)
  assert.equal(result.status, 200)
  assert.equal(saved.length, 1)
  assert.equal(saved[0].user_id, memberId)
  assert.deepEqual(saved[0].embedding, embedding)
  const replay = await post(app, `/admin/members/${memberId}/face-enrollment`, body)
  assert.equal(replay.status, 403)
  assert.equal(saved.length, 1)
})

test('re-enrollment cannot replace a different member using a valid face proof', async () => {
  const { app, saved } = setup()
  const id = await post(app, '/admin/identity/verify-id', { name: 'Other Person', email: 'other@example.test', idType: 'passport', consent: true, image })
  const face = await post(app, '/admin/identity/verify-face', { ticket: id.data.ticket, frames, motion })
  const result = await post(app, `/admin/members/${memberId}/face-enrollment`, { enrollmentProof: face.data.enrollmentProof })
  assert.equal(result.status, 422)
  assert.equal(saved.length, 0)
})

test('an Auth failure preserves the stored template and keeps re-enrollment retryable', async () => {
  const { app, saved } = setup({ failAuthUpdateOnce: true })
  const id = await post(app, '/admin/identity/verify-id', { name: 'Mia Cruz', email: 'member@example.test', idType: 'passport', consent: true, image })
  const face = await post(app, '/admin/identity/verify-face', { ticket: id.data.ticket, frames, motion })
  const body = { enrollmentProof: face.data.enrollmentProof }
  assert.equal((await post(app, `/admin/members/${memberId}/face-enrollment`, body)).status, 503)
  assert.equal(saved.length, 0)
  assert.equal((await post(app, `/admin/members/${memberId}/face-enrollment`, body)).status, 200)
  assert.equal(saved.length, 1)
})

test('overlapping re-enrollment requests cannot reuse the same proof', async () => {
  const { app, saved } = setup()
  const id = await post(app, '/admin/identity/verify-id', { name: 'Mia Cruz', email: 'member@example.test', idType: 'passport', consent: true, image })
  const face = await post(app, '/admin/identity/verify-face', { ticket: id.data.ticket, frames, motion })
  const body = { enrollmentProof: face.data.enrollmentProof }
  const results = await Promise.all([post(app, `/admin/members/${memberId}/face-enrollment`, body), post(app, `/admin/members/${memberId}/face-enrollment`, body)])
  assert.equal(results.filter(result => result.status === 200).length, 1)
  assert.equal(results.filter(result => [403, 409].includes(result.status)).length, 1)
  assert.equal(saved.length, 1)
})

test('a database failure after staging keeps the previous template valid and the proof retryable', async () => {
  const previous = Array(128).fill(.1)
  const { app, saved, metadata } = setup({ faceTemplate: previous, failTemplateWriteOnce: true })
  const id = await post(app, '/admin/identity/verify-id', { name: 'Mia Cruz', email: 'member@example.test', idType: 'passport', consent: true, image })
  const face = await post(app, '/admin/identity/verify-face', { ticket: id.data.ticket, frames, motion })
  const body = { enrollmentProof: face.data.enrollmentProof }
  assert.equal((await post(app, `/admin/members/${memberId}/face-enrollment`, body)).status, 503)
  assert.equal(saved.length, 0)
  assert.equal(isCurrentFaceTemplate(metadata(), previous), true)
  assert.equal((await post(app, `/admin/members/${memberId}/face-enrollment`, body)).status, 200)
  assert.equal(saved.length, 1)
})

test('ID and facial scans issue verified enrollment proof tied to member details', async () => {
  const { app, called } = setup()
  const first = await post(app, '/admin/identity/verify-id', { name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true, image, backImage: 'data:image/jpeg;base64,' + Buffer.from('different back image bytes').toString('base64') })
  assert.equal(first.status, 200)
  const second = await post(app, '/admin/identity/verify-face', { ticket: first.data.ticket, frames, motion })
  assert.equal(second.status, 200)
  assert.equal(called.length, 2)
  assert.ok(called[0].backImage, 'Card ID verification forwards the separately captured back')
  assert.ok(second.data.enrollmentProof)
  assert.equal(second.data.enrollmentProof.split('.').length, 1, 'Enrollment evidence must be an opaque ticket, never a readable JWT')
})

test('member face-login challenge is required for a session, not a caller-supplied flag', async () => {
  const { app, called } = setup()
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const noFrames = await post(app, '/auth/face-login', { challenge, frames: {} })
  assert.equal(noFrames.status, 400)
  assert.equal(called.length, 0)
  const valid = await post(app, '/auth/face-login', { challenge, frames, motion })
  assert.equal(valid.status, 200)
  assert.equal(valid.data.token, undefined)
  assert.equal(typeof valid.data.emailChallenge, 'string')
  assert.equal(called.length, 1)
  const verified = await post(app, '/auth/face-email/verify', {
    challenge: valid.data.emailChallenge, code: '123456'
  })
  assert.equal(verified.status, 200)
  assert.equal(verified.data.token, 'session-token')
  const replay = await post(app, '/auth/face-login', { challenge, frames, motion })
  assert.equal(replay.status, 403)
})

test('face login refuses accounts without an enrolled template', async () => {
  const { app, called } = setup({ faceTemplate: null })
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const result = await post(app, '/auth/face-login', { challenge, frames, motion })
  assert.equal(result.status, 503)
  assert.equal(called.length, 0)
})

test('card ID verification requires an explicitly captured back-side image', async () => {
  const { app, called } = setup()
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true, image
  })
  assert.equal(result.status, 400)
  assert.equal(result.data.code, 'INVALID_IMAGE')
  assert.equal(called.length, 0, 'Biometrics must not run without the second capture')
})

test('passport accepts its photo page without an ID-card back', async () => {
  const { app, called } = setup()
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'passport', consent: true, image
  })
  assert.equal(result.status, 200)
  assert.equal(called.length, 1)
  assert.equal(called[0].backImage, undefined)
})

test('live preview requires authenticated admin and only supplies transient guidance', async () => {
  const { app, called } = setup()
  const response = await post(app, '/admin/identity/id-guidance', { image })
  assert.equal(response.status, 200)
  assert.equal(called[0].task, 'id-guidance')
  assert.equal(called[0].image, image)
})

test('facial login rejects static three-photo submission without motion evidence', async () => {
  const { app, called } = setup()
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const response = await post(app, '/auth/face-login', { challenge, frames })
  assert.equal(response.status, 400)
  assert.equal(response.data.code, 'MOTION_REQUIRED')
  assert.equal(called.length, 0)
})

test('face preview requires signed login challenge before calling the model', async () => {
  const { app, called } = setup()
  const blocked = await post(app, '/auth/face-guidance', { image, challenge: 'fake' })
  assert.equal(blocked.status, 403)
  assert.equal(called.length, 0)
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const result = await post(app, '/auth/face-guidance', { image, challenge })
  assert.equal(result.status, 200)
  assert.equal(called[0].task, 'face-guidance')
})

test('a single PDF document is accepted without a separate back image', async () => {
  const { app, called } = setup()
  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7\nmock PDF').toString('base64')
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true, document: pdf
  })
  assert.equal(result.status, 200)
  assert.equal(called[0].document, pdf)
  assert.equal(called[0].backImage, undefined)
  assert.equal(called[0].image, undefined)
})

test('PDF uploads reject non-PDF data and do not reach biometrics', async () => {
  const { app, called } = setup()
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true, document: image
  })
  assert.equal(result.status, 400)
  assert.equal(result.data.code, 'INVALID_PDF')
  assert.equal(called.length, 0)
})

test('uploaded image IDs still require both front and back', async () => {
  const { app, called } = setup()
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true, image
  })
  assert.equal(result.status, 400)
  assert.equal(called.length, 0)
})
