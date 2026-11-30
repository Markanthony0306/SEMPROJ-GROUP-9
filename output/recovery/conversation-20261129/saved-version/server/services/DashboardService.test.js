import test from 'node:test'
import assert from 'node:assert/strict'
import { AttendanceService } from './AttendanceService.js'
import { DashboardService, growthSeries, monthlyPayments } from './DashboardService.js'
import { dailyQuote } from '../../src/components/admin/dashboard/motivation.js'
import { checkSessionDatabase } from '../bootstrap/checkSessionDatabase.js'

test('Manila growth counts the first registration separately from later subscriptions', () => {
  const now = new Date('2026-01-01T00:00:00+08:00')
  const first = { user_id: 'member', created_at: '2025-01-01T00:00:00Z' }
  const renewal = { user_id: 'member', created_at: '2025-12-31T16:00:00Z' }
  const { months } = growthSeries([{ created_at: renewal.created_at }], [renewal, first], now)
  assert.equal(months.length, 6)
  assert.deepEqual(months.at(-1), { month: '2026-01', label: 'Jan', newMembers: 1, renewals: 1 })
})
test('monthly shares use successful payment amounts, with counts and zero-cent rounding', () => {
  const rows = [
    [1, '10.01', 'paid'],
    [1, '10.01', 'paid'],
    [2, '60.06', 'success'],
    [1, 100, 'pending']
  ].map(([method_id, amount_paid, payment_status]) => ({ method_id, amount_paid, payment_status }))
  const result = monthlyPayments(rows, [
    { method_id: 1, method_name: 'GCash' },
    { method_id: 2, method_name: 'Cash' }
  ])
  assert.equal(result.totalAmount, 80.08)
  assert.deepEqual(result.methods[0], { label: 'GCash', count: 2, amount: 20.02, percent: 25 })
})
test('quote day changes at midnight Manila and includes leap day', () => {
  assert.equal(dailyQuote(new Date('2024-02-29T15:59:59Z')).number, 1)
  assert.equal(dailyQuote(new Date('2024-02-29T16:00:00Z')).number, 2)
})
test('startup checks the same RPC without an account ID and explains a missing migration', async () => {
  const client = {
    rpc(name, args) {
      assert.equal(name, 'read_fitpulse_session_account')
      assert.deepEqual(args, { p_user_id: null, p_session_id: null })
      return { abortSignal: () => ({ error: { code: 'PGRST202' } }) }
    }
  }
  await assert.rejects(checkSessionDatabase(client), /033_revoke_fitpulse_sessions/)
})

test('an expired signed pass and an unreadable scan keep distinct reporting outcomes', () => {
  const service = new AttendanceService({ qrSecret: 'unit-test-only' })
  const now = Date.parse('2026-11-27T00:00:00Z')
  const member = {
    id: 'member-1',
    role: 'member',
    status: 'active',
    membershipStart: new Date(now - 60000).toISOString(),
    membershipEnd: new Date(now + 600000).toISOString()
  }
  const { token, expiresAt } = service.issueQr(member, now)
  assert.throws(
    () => service.verifyQr(token, expiresAt),
    (e) => e.scanOutcome === 'expired'
  )
  assert.throws(
    () => service.verifyQr('', now),
    (e) => e.scanOutcome === 'invalid'
  )
})

test('timeline keeps available source events, newest first, and caps the day at 50', async () => {
  const now = new Date('2026-11-27T08:00:00Z')
  const service = new DashboardService(null, () => now)
  service.repository.memberships = async () => ({ members: [], subscriptions: [] })
  service.rejections = async () => null
  service.period = async (table) => {
    if (table === 'payments') throw new Error('Test source unavailable')
    if (table !== 'attendance_logs') return []
    return Array.from({ length: 53 }, (_, i) => ({
      attendance_id: i,
      member_name: 'Test',
      check_in_time: new Date(+now - i * 60000).toISOString()
    }))
  }
  const { events, warnings } = await service.timeline()
  assert.deepEqual(warnings, ['Payments'])
  assert.equal(events.length, 50)
  assert.equal(events[0].at, now.toISOString())
  assert.equal(events.at(-1).id, 'valid-49')
})
