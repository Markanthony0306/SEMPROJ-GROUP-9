import test from 'node:test'
import assert from 'node:assert/strict'
import { issueEnrollmentTicket, readEnrollmentTicket, reserveEnrollmentTicket } from './identityProof.js'

test('a pending enrollment cannot be reused and a released attempt can be retried', () => {
  const ticket = issueEnrollmentTicket('member_enrollment', { actorId: 'fixture-admin' })
  const first = reserveEnrollmentTicket(ticket, 'member_enrollment')
  assert.throws(() => reserveEnrollmentTicket(ticket, 'member_enrollment'), { code: 'VERIFICATION_BUSY' })
  first.release()
  const retry = reserveEnrollmentTicket(ticket, 'member_enrollment')
  retry.finish()
  first.release()
  assert.throws(() => readEnrollmentTicket(ticket, 'member_enrollment'), { code: 'INVALID_VERIFICATION' })
})

test('a valid admitted write can finish even when the ticket expires during provider I/O', t => {
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  const ticket = issueEnrollmentTicket('member_enrollment', { actorId: 'fixture-admin' })
  const reservation = reserveEnrollmentTicket(ticket, 'member_enrollment')
  now += 10 * 60 * 1000
  assert.doesNotThrow(() => reservation.finish())
  assert.throws(() => readEnrollmentTicket(ticket, 'member_enrollment'), { code: 'INVALID_VERIFICATION' })
})
