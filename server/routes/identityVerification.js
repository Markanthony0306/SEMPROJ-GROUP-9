import { Router } from 'express'
import { BiometricError } from '../services/biometricEngine.js'
import { verifyIdentity } from '../services/identityEngine.js'
import { FACE_API_MODEL, faceTemplateMetadata, isCurrentFaceTemplate } from '../services/faceTemplate.js'
import { withMemberAccountLock } from '../lib/memberAccountLock.js'
import { ensurePhoto, ensureIdPdf, ensureFrames, ensureMotion, issueProof, readProof, issueEnrollmentTicket, readEnrollmentTicket, reserveEnrollmentTicket, consumeFaceChallenge, validEmbedding, normalizeIdentity } from '../services/identityProof.js'
import { composeMemberName, normalizeNamePart } from '../../shared/memberName.js'
import { MEMBER_TERMS_VERSION } from '../../shared/memberTerms.js'

const TYPE_SET = new Set(['philid', 'ephilid', 'drivers_license', 'passport', 'umid'])

function respondFailure(res, error) {
  if (error instanceof BiometricError)
    return res.status(error.status).json({ message: error.message, code: error.code })
  console.error('Identity verification failed:', error?.name || 'UnknownError')
  return res.status(503).json({ message: 'Verification is temporarily unavailable.', code: 'BIOMETRIC_UNAVAILABLE' })
}

/** All evidence is ephemeral. Only a normalized face embedding is stored after registration. */
export function identityVerificationRoutes({ authenticate, requireRole, rateLimit, jwtSecret, supabase, loadAccount, createSession, createAuthClient, engine = verifyIdentity }) {
  const router = Router()
  const emailAttempts = new Map()
  function readMemberFaceProof(challenge, purpose = 'face_login') {
    const proof = readProof(challenge, purpose, jwtSecret)
    if (proof.termsVersion !== MEMBER_TERMS_VERSION)
      throw new BiometricError('Accept the current member terms before facial verification.', 'TERMS_REQUIRED', 403)
    return proof
  }
  async function loadFaceLoginAccount(proof) {
    const account = await loadAccount(proof.memberId)
    if (!account || account.status !== 'active' || account.role !== 'user' ||
        (account.authVersion || 0) !== proof.authVersion || !account.email || !account.authUserId)
      throw new BiometricError('The member account is no longer available.', 'ACCOUNT_UNAVAILABLE', 403)
    return account
  }
  // Live previews run in memory; they do not enroll members or write camera images.
  router.post('/admin/identity/id-guidance', authenticate, requireRole('admin'), rateLimit({ max: 400 }), async (req, res) => {
    try {
      const result = await engine({
        task: 'id-guidance',
        image: ensurePhoto(req.body?.image),
        idType: req.body?.idType,
        side: req.body?.side,
        firstName: req.body?.firstName,
        lastName: req.body?.lastName ?? req.body?.surname
      })
      res.set('Cache-Control', 'no-store')
      return res.json(result)
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/admin/identity/face-guidance', authenticate, requireRole('admin'), rateLimit({ max: 400 }), async (req, res) => {
    try {
      const proof = readEnrollmentTicket(req.body?.ticket, 'id_verified')
      if (proof.actorId !== req.user.id) return res.status(403).json({ message: 'ID check does not belong to this admin.' })
      const result = await engine({ task: 'face-guidance', image: ensurePhoto(req.body?.image) })
      res.set('Cache-Control', 'no-store')
      return res.json(result)
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/auth/face-guidance', rateLimit({ max: 400 }), async (req, res) => {
    try {
      readMemberFaceProof(req.body?.challenge)
      const result = await engine({ task: 'face-guidance', image: ensurePhoto(req.body?.image) })
      res.set('Cache-Control', 'no-store')
      return res.json(result)
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/admin/identity/verify-id', authenticate, requireRole('admin'), rateLimit({ max: 20 }), async (req, res) => {
    try {
      const { name: submittedName, firstName: submittedFirstName, email, idType, consent, image, backImage, document } = req.body || {}
      const submittedLastName = req.body?.lastName ?? req.body?.surname
      const hasSplitName = submittedFirstName !== undefined || submittedLastName !== undefined
      const firstName = normalizeNamePart(submittedFirstName)
      const lastName = normalizeNamePart(submittedLastName)
      const name = hasSplitName
        ? composeMemberName(firstName, lastName)
        : normalizeNamePart(submittedName)
      const nameParts = hasSplitName ? { firstName, lastName } : {}
      if (consent !== true) return res.status(400).json({ message: 'Member consent is required before capturing their ID.' })
      if (!TYPE_SET.has(idType)) return res.status(400).json({ message: 'Choose a supported ID type.' })
      if (hasSplitName && !firstName) return res.status(400).json({ message: "Enter the member's first name." })
      if (hasSplitName && !lastName) return res.status(400).json({ message: "Enter the member's last name." })
      if (typeof name !== 'string' || name.trim().length < 3 || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email))
        return res.status(400).json({ message: 'Enter the member details first.' })
      if (name.length > 100) return res.status(400).json({ message: 'First name and last name must total 100 characters or fewer.' })
      // Card photos require two separately uploaded/captured sides; passports only
      // require the photo/details page. A PDF is a single submitted document and
      // may contain one or two pages, decoded locally by the biometric worker.
      const source = document
        ? { document: ensureIdPdf(document) }
        : { image: ensurePhoto(image), ...(idType === 'passport' ? {} : { backImage: ensurePhoto(backImage) }) }
      const result = await engine({ task: 'id', ...source, name, ...nameParts, idType })
      if (!validEmbedding(result.embedding)) throw new BiometricError('ID portrait verification could not finish.')
      const ticket = issueEnrollmentTicket('id_verified', { actorId: req.user.id, name, ...nameParts, email: email.trim().toLowerCase(), idType, embedding: result.embedding, model: result.model })
      res.set('Cache-Control', 'no-store')
      return res.json({ ticket, message: 'ID type, first name, last name and portrait checked.' })
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/admin/identity/verify-face', authenticate, requireRole('admin'), rateLimit({ max: 20 }), async (req, res) => {
    try {
      const { ticket, frames, motion } = req.body || {}
      const proof = readEnrollmentTicket(ticket, 'id_verified')
      if (proof.actorId !== req.user.id || proof.model !== FACE_API_MODEL || !validEmbedding(proof.embedding))
        return res.status(403).json({ message: 'ID verification does not belong to this admin.' })
      const result = await engine({ task: 'face', frames: ensureFrames(frames), motion: ensureMotion(motion), embedding: proof.embedding })
      if (!validEmbedding(result.embedding)) throw new BiometricError('Face enrollment could not finish.')
      const enrollmentProof = issueEnrollmentTicket('member_enrollment', {
        actorId: req.user.id,
        name: proof.name,
        ...(proof.firstName ? { firstName: proof.firstName } : {}),
        ...((proof.lastName ?? proof.surname) ? { lastName: proof.lastName ?? proof.surname } : {}),
        email: proof.email,
        idType: proof.idType,
        embedding: result.embedding,
        model: result.model
      })
      res.set('Cache-Control', 'no-store')
      return res.json({ enrollmentProof, message: 'The captured face matches the ID portrait.' })
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/admin/members/:memberId/face-enrollment', authenticate, requireRole('admin'), rateLimit({ max: 10 }), async (req, res) => {
    try {
      const proof = readEnrollmentTicket(req.body?.enrollmentProof, 'member_enrollment')
      if (proof.actorId !== req.user.id || proof.model !== FACE_API_MODEL || !validEmbedding(proof.embedding))
        throw new BiometricError('Complete a new ID and face check first.', 'INVALID_VERIFICATION', 403)
      await withMemberAccountLock(req.params.memberId, async () => {
        const reservation = reserveEnrollmentTicket(req.body.enrollmentProof, 'member_enrollment')
        try {
          const proof = reservation.claims
          const account = await loadAccount(req.params.memberId)
          if (!account || account.role !== 'user' || account.status !== 'active' || !account.authUserId)
            throw new BiometricError('The member account is unavailable.', 'ACCOUNT_UNAVAILABLE', 404)
          if (normalizeIdentity(account.name) !== normalizeIdentity(proof.name) || normalizeIdentity(account.email) !== normalizeIdentity(proof.email))
            throw new BiometricError('The verified ID details must match this member account.', 'ID_DETAILS_MISMATCH', 422)
          const authRecord = await supabase.auth.admin.getUserById(account.authUserId)
          if (authRecord.error || !authRecord.data?.user) throw new Error('Auth account unavailable')
          const current = await supabase.from('fitpulse_face_templates').select('embedding').eq('user_id', account.id).maybeSingle()
          if (current.error) throw current.error
          const previous = isCurrentFaceTemplate(authRecord.data.user.app_metadata, current.data?.embedding)
            ? current.data.embedding : undefined
          // Stage both verified fingerprints first so either committed database state remains usable.
          const updated = await supabase.auth.admin.updateUserById(account.authUserId, {
            app_metadata: faceTemplateMetadata(proof.embedding, previous)
          })
          if (updated.error) throw updated.error
          const { error } = await supabase.from('fitpulse_face_templates').upsert({
            user_id: account.id, embedding: proof.embedding, id_type: proof.idType,
            created_at: new Date().toISOString()
          }, { onConflict: 'user_id' })
          if (error) throw error
          reservation.finish()
        } finally {
          reservation.release()
        }
      })
      res.set('Cache-Control', 'no-store')
      return res.json({ message: 'Face re-enrolled with face-api.js. The member can sign in again.' })
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/auth/face-login', rateLimit({ max: 10 }), async (req, res) => {
    try {
      const { challenge, frames, motion } = req.body || {}
      const proof = readMemberFaceProof(challenge)
      const account = await loadFaceLoginAccount(proof)
      const { data: enrollment, error } = await supabase.from('fitpulse_face_templates').select('embedding').eq('user_id', account.id).maybeSingle()
      if (error || !validEmbedding(enrollment?.embedding))
        return res.status(503).json({ message: 'Registered face unavailable. Contact the gym administrator.' })
      const authRecord = await supabase.auth.admin.getUserById(account.authUserId)
      if (authRecord.error) throw authRecord.error
      if (!isCurrentFaceTemplate(authRecord.data?.user?.app_metadata, enrollment.embedding))
        return res.status(403).json({ code: 'FACE_REENROLL_REQUIRED', message: 'Your face verification needs updating. Ask the gym administrator to re-enroll your face with face-api.js.' })
      await engine({ task: 'face', frames: ensureFrames(frames), motion: ensureMotion(motion), embedding: enrollment.embedding })
      consumeFaceChallenge(proof.nonce, proof.exp)
      res.set('Cache-Control', 'no-store')
      // Face matching alone cannot establish live presence. Confirm mailbox
      // possession separately before issuing a FitPulse session.
      const { error: deliveryError } = await createAuthClient().auth.signInWithOtp({
        email: account.email,
        options: { shouldCreateUser: false }
      })
      if (deliveryError)
        return res.status(deliveryError.status === 429 ? 429 : 503).json({
          code: 'FACE_EMAIL_UNAVAILABLE',
          message: 'We couldn’t send a sign-in code. Wait a minute, then sign in again.'
        })
      return res.json({
        emailChallenge: issueProof({
          purpose: 'face_login_email',
          memberId: account.id,
          authVersion: account.authVersion || 0,
          termsVersion: proof.termsVersion
        }, jwtSecret, '3m')
      })
    } catch (error) { return respondFailure(res, error) }
  })
  router.post('/auth/face-email/verify', rateLimit({ windowMs: 60_000, max: 60 }), async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      const proof = readMemberFaceProof(req.body?.challenge, 'face_login_email')
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : ''
      if (!/^\d{6,8}$/.test(code))
        return res.status(400).json({ message: 'Enter the verification code from your email.' })
      const attempt = emailAttempts.get(proof.nonce)
      if (attempt?.count >= 5)
        return res.status(429).json({ message: 'Too many code attempts. Restart sign-in.' })
      if (emailAttempts.size >= 5000) {
        const now = Date.now()
        for (const [nonce, entry] of emailAttempts) {
          if (entry.expiresAt <= now) emailAttempts.delete(nonce)
        }
        if (!attempt && emailAttempts.size >= 5000)
          return res.status(503).json({ message: 'Email verification is temporarily busy. Try again shortly.' })
      }
      emailAttempts.set(proof.nonce, { count: (attempt?.count || 0) + 1, expiresAt: proof.exp * 1000 })
      const account = await loadFaceLoginAccount(proof)
      const { data, error } = await createAuthClient().auth.verifyOtp({
        email: account.email,
        token: code,
        type: 'email'
      })
      if (error && (error.status === 0 || error.status >= 500))
        return res.status(503).json({ message: 'Email verification is temporarily unavailable.' })
      if (error || data?.user?.id !== account.authUserId)
        return res.status(error?.status === 429 ? 429 : 403).json({
          message: 'The code is invalid or expired. Try again or restart sign-in.'
        })
      // Recheck in case account access changed during the provider request.
      const currentAccount = await loadFaceLoginAccount(proof)
      if (currentAccount.email !== account.email || currentAccount.authUserId !== account.authUserId)
        return res.status(403).json({ message: 'The member account changed. Sign in again.' })
      consumeFaceChallenge(proof.nonce, proof.exp)
      emailAttempts.delete(proof.nonce)
      return res.json(createSession(currentAccount, proof.termsVersion))
    } catch (error) { return respondFailure(res, error) }
  })
  return router
}
