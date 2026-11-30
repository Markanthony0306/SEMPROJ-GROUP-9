import assert from 'node:assert/strict'
import test from 'node:test'
import { AttendanceService } from './AttendanceService.js'
import { AttendanceWorkflow } from './AttendanceWorkflow.js'
import { AttendanceRepository } from '../repositories/AttendanceRepository.js'
import { MemberDeletionWorkflow } from './MemberDeletionWorkflow.js'
import { MemberDeletionService } from './MemberDeletionService.js'
import { accountRoutes } from '../routes/accounts.js'

test('attendance only succeeds when storage confirms a record', () => {
  const service = new AttendanceService({ qrSecret: 'test' })
  assert.equal(service.formatResult({ result_code: 'CHECK_IN_RECORDED', attendance_id: 'one' }, { name: 'Member' }).status, 201)
  assert.throws(() => service.formatResult({ result_code: 'UNKNOWN' }, { name: 'Member' }), { code: 'CHECK_IN_UNAVAILABLE' })
  assert.throws(() => service.formatResult({ result_code: 'CHECK_IN_RECORDED' }, { name: 'Member' }), { code: 'CHECK_IN_UNAVAILABLE' })
})

test('member QR codes use a fresh ID and expire within two minutes or at membership end', () => {
  const service = new AttendanceService({ qrSecret: 'fixture-only' })
  const now = Date.parse('2026-11-27T08:00:00.000Z')
  const member = {
    id: 'member-fixture', role: 'user', status: 'active', authVersion: 2,
    membershipStart: '2026-11-01T08:00:00.000Z', membershipEnd: '2026-11-30T08:00:00.000Z'
  }
  const first = service.issueQr(member, now)
  const second = service.issueQr(member, now)
  const firstClaims = service.verifyQr(first.token, now)
  const secondClaims = service.verifyQr(second.token, now)
  assert.equal(first.expiresAt, now + 120_000)
  assert.equal(firstClaims.sub, member.id)
  assert.equal(firstClaims.av, member.authVersion)
  assert.notEqual(firstClaims.jti, secondClaims.jti)
  assert.throws(() => service.verifyQr(first.token, first.expiresAt), { code: 'QR_INVALID_OR_EXPIRED' })

  const membershipEnd = now + 32_000
  const lastPass = service.issueQr({ ...member, membershipEnd: new Date(membershipEnd).toISOString() }, now)
  assert.equal(lastPass.expiresAt, membershipEnd)
})

test('attendance submits redemption and the original retry key through the same storage operation', async () => {
  const service = new AttendanceService({ qrSecret: 'fixture-only' })
  const now = Date.now()
  const member = {
    id: 'member-fixture', name: 'FitPulse Member', role: 'user', status: 'active', authVersion: 3,
    membershipStart: new Date(now - 86_400_000).toISOString(),
    membershipEnd: new Date(now + 86_400_000).toISOString()
  }
  const pass = service.issueQr(member, now)
  const recorded = []
  const calls = []
  const repository = new AttendanceRepository({
    loadAccount: async () => member,
    supabase: {
      async rpc(name, params) {
        calls.push({ name, params })
        return { data: [{
          result_code: calls.length === 1 ? 'CHECK_IN_RECORDED' : 'ALREADY_RECORDED',
          attendance_id: 'record-fixture'
        }] }
      }
    }
  })
  const workflow = new AttendanceWorkflow({ service, repository, onRecorded: () => recorded.push(member.id) })
  const scan = { qrToken: pass.token, requestId: 'request-id-fixture-1', deviceId: 'device-fixture', source: 'Staff' }
  const first = await workflow.execute(scan)
  const retry = await workflow.execute(scan)
  assert.equal(first.status, 201)
  assert.equal(retry.status, 200)
  assert.equal(retry.body.attendanceId, first.body.attendanceId)
  assert.deepEqual(recorded, [member.id])
  assert.deepEqual(calls[0], calls[1])
  assert.equal(calls[0].name, 'record_fitpulse_single_use_checkin')
  assert.equal(calls[0].params.p_qr_expires_at, new Date(pass.expiresAt).toISOString())
  assert.equal(calls[0].params.p_membership_end, member.membershipEnd)
  assert.equal(calls[0].params.p_auth_version, member.authVersion)
  assert.throws(() => service.formatResult({ result_code: 'QR_ALREADY_USED' }, member), { code: 'QR_ALREADY_USED', status: 409 })
})

test('a notification failure cannot hide a saved attendance record', async () => {
  const workflow = new AttendanceWorkflow({
    service: { validateScan() {}, verifyQr: () => ({ sub: 'member', jti: 'qr' }),
      validateMembership() {}, formatResult: () => ({ status: 201, body: { allowed: true } }) },
    repository: { findMember: async () => ({ id: 'member' }), recordCheckIn: async () => ({}) },
    onRecorded() { throw new Error('notification failed') }
  })
  assert.equal((await workflow.execute({})).body.allowed, true)
})

test('manual deletion validates the target while automatic deletion stays disabled', async () => {
  const calls = []
  const workflow = new MemberDeletionWorkflow({ service: new MemberDeletionService(), repository: {
    checkDeletionReady: async () => calls.push('ready'), listAvatarPaths: async () => [],
    deleteAuthUser: async (id) => calls.push(id)
  } })
  const member = { id: 'member', authUserId: 'auth-member', role: 'user' }
  await assert.rejects(workflow.execute({ account: member }), { code: 'PERMANENT_MEMBER_DELETION_DISABLED' })
  await assert.rejects(workflow.execute({ account: { ...member, role: 'admin' }, manual: true }), { status: 403 })
  await workflow.execute({ account: member, manual: true })
  assert.deepEqual(calls, ['ready', 'auth-member'])
})

test('admin deletion requires confirmation and password before deleting a member', async () => {
  const admin = { id: 'admin', role: 'admin', status: 'active', email: 'admin@test.local', authUserId: 'auth-admin' }
  const member = { id: 'member', role: 'user', authUserId: 'auth-member' }
  const removed = []
  const supabase = {
    rpc: async () => ({ data: true }),
    storage: { from: () => ({ list: async () => ({ data: [] }) }) },
    auth: { admin: { deleteUser: async (id) => { removed.push(id); return {} } } }
  }
  const createAuthClient = () => ({ auth: { signInWithPassword: async ({ password }) =>
    password === 'correct' ? { data: { user: { id: 'auth-admin' } } } : { error: { code: 'invalid_credentials' } } } })
  const router = accountRoutes({ authenticate() {}, requireRole: () => () => {}, rateLimit: () => () => {},
    loadAccount: async (id) => id === admin.id ? admin : member, supabase, createAuthClient })
  const handler = router.stack.find((layer) => layer.route?.path === '/admin/members/:id').route.stack.at(-1).handle
  const run = async (body) => {
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this },
      json(value) { this.body = value; return this } }
    await handler({ body, params: { id: member.id }, user: { id: admin.id } }, response)
    return response.statusCode
  }
  assert.equal(await run({ confirmation: 'wrong', currentPassword: 'correct' }), 400)
  assert.equal(await run({ confirmation: 'DELETE', currentPassword: 'wrong' }), 401)
  assert.deepEqual(removed, [])
  assert.equal(await run({ confirmation: 'DELETE', currentPassword: 'correct' }), 200)
  assert.deepEqual(removed, ['auth-member'])
})
