import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { Membership } from '../models/Membership.js'

const QR_LIFETIME_SECONDS = 120
const QR_AUDIENCE = 'fitpulse-scanner'
const QR_ISSUER = 'fitpulse-member-pass'
const qrIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

export class AttendanceError extends Error {
  constructor(code, message, status = 403) {
    super(message)
    this.name = 'AttendanceError'
    this.code = code
    this.status = status
  }
}

// Preserve the existing exported membership helper.
export function membershipFailure(member, now = Date.now()) {
  if (!member) return 'MEMBER_NOT_FOUND'
  if (member.mustChangePassword) return 'PASSWORD_CHANGE_REQUIRED'

  return new Membership(member).getCheckInFailure(now)
}

export class AttendanceService {
  constructor({ qrSecret }) {
    this.qrSecret = qrSecret
  }

  issueQr(member, now = Date.now()) {
    const code = membershipFailure(member, now)
    if (code) {
      throw new AttendanceError(code, 'An active membership is required. Please contact the front desk.')
    }

    const issuedAt = Math.floor(now / 1000)
    const membershipStart = Date.parse(member.membershipStart || member.joined)
    const membershipEnd = Date.parse(member.membershipEnd)
    const expiresAt = Math.min(issuedAt + QR_LIFETIME_SECONDS, Math.floor(membershipEnd / 1000))
    if (expiresAt <= issuedAt) {
      throw new AttendanceError('MEMBERSHIP_EXPIRED', 'Your membership has expired. Please renew it before generating a QR code.')
    }

    const token = jwt.sign({
      iat: issuedAt,
      exp: expiresAt,
      ms: membershipStart,
      me: membershipEnd,
      av: member.authVersion ?? 0
    }, this.qrSecret, {
      algorithm: 'HS256',
      subject: member.id,
      jwtid: randomUUID(),
      issuer: QR_ISSUER,
      audience: QR_AUDIENCE
    })
    return { token, expiresAt: expiresAt * 1000 }
  }

  // STEP 1: Validate the request from the scanner.
  validateScan({ qrToken, requestId, deviceId }) {
    if (
      !deviceId ||
      typeof requestId !== 'string' ||
      !/^[a-zA-Z0-9-]{16,80}$/.test(requestId) ||
      typeof qrToken !== 'string' ||
      qrToken.length > 2048
    ) {
      throw new AttendanceError(
        'INVALID_SCAN',
        'Invalid scan request.',
        400
      )
    }
  }

  // STEP 2: Verify the signed QR token.
  verifyQr(qrToken, now = Date.now()) {
    let claims
    const currentTime = Math.floor(now / 1000)

    try {
      claims = jwt.verify(qrToken, this.qrSecret, {
        algorithms: ['HS256'],
        issuer: QR_ISSUER,
        audience: QR_AUDIENCE,
        clockTimestamp: currentTime
      })

      if (
        typeof claims.sub !== 'string' ||
        typeof claims.jti !== 'string' || !qrIdPattern.test(claims.jti) ||
        !Number.isInteger(claims.iat) || !Number.isInteger(claims.exp) ||
        claims.iat > currentTime || claims.exp <= claims.iat ||
        claims.exp - claims.iat > QR_LIFETIME_SECONDS ||
        !Number.isInteger(claims.ms) || !Number.isInteger(claims.me) ||
        !Number.isInteger(claims.av)
      ) {
        throw new Error('Invalid QR claims')
      }
    } catch (cause) {
      // Keep the public response stable while recording the verified expiry separately.
      const error = new AttendanceError('QR_INVALID_OR_EXPIRED', 'Refresh the member QR code and scan again.')
      error.scanOutcome = cause.name === 'TokenExpiredError' ? 'expired' : 'invalid'
      throw error
    }

    return claims
  }

  // STEP 3: Check membership validity and QR dates.
  validateMembership(member, claims) {
    const code = membershipFailure(member)

    if (code) {
      throw new AttendanceError(
        code,
        'Membership could not be verified. Please contact the front desk.'
      )
    }

    if (
      claims.ms !== Date.parse(member.membershipStart || member.joined) ||
      claims.me !== Date.parse(member.membershipEnd) ||
      claims.av !== (member.authVersion ?? 0)
    ) {
      throw new AttendanceError(
        'QR_INVALID_OR_EXPIRED',
        'The membership changed. Refresh the member QR and scan again.'
      )
    }

    return member
  }

  // STEP 4: Interpret the database attendance result.
  formatResult(result, member, expiresAt) {

    if (result.result_code === 'MEMBERSHIP_INACTIVE') {
      throw new AttendanceError(
        'MEMBERSHIP_INACTIVE',
        'This member account is inactive. Attendance is not allowed.',
        403
      )
    }

    if (result.result_code === 'REQUEST_CONFLICT') {
      throw new AttendanceError(
        'REQUEST_CONFLICT',
        'Use a new request ID for each scan.',
        409
      )
    }

    if (result.result_code === 'QR_ALREADY_USED') {
      throw new AttendanceError('QR_ALREADY_USED', 'This pass was already scanned. Refresh the member QR code.', 409)
    }

    if (result.result_code === 'QR_INVALID_OR_EXPIRED') {
      const error = new AttendanceError('QR_INVALID_OR_EXPIRED', 'Refresh the member QR code and scan again.')
      // The pass can expire between signature verification and the database commit.
      error.scanOutcome = expiresAt <= Date.now() ? 'expired' : 'invalid'
      throw error
    }

    if (result.result_code === 'CHECK_IN_COOLDOWN') {
      throw new AttendanceError(
        'CHECK_IN_COOLDOWN',
        'A check-in was just recorded for this member.',
        409
      )
    }

    if (!['CHECK_IN_RECORDED', 'ALREADY_RECORDED'].includes(result.result_code) || !result.attendance_id) {
      throw new AttendanceError(
        'CHECK_IN_UNAVAILABLE',
        'Attendance could not be confirmed. Please try again.',
        503
      )
    }

    return {
      status: result.result_code === 'CHECK_IN_RECORDED'
        ? 201
        : 200,

      body: {
        allowed: true,
        code: result.result_code,
        attendanceId: result.attendance_id,
        memberName: member.name
      }
    }
  }
}
