import test from 'node:test'
import assert from 'node:assert/strict'
import { PasswordRecoveryService, PasswordRecoveryWorkflowError } from './PasswordRecoveryService.js'
import { PasswordRecoveryWorkflow } from './PasswordRecoveryWorkflow.js'
import { PasswordRecoveryRepository } from '../repositories/PasswordRecoveryRepository.js'

function setup({
  profile = { email: 'member@example.com', status: 'active' },
  lookupError, sendError, authError,
  authUser = { id: 'auth-1', email: 'member@example.com' },
  linkedProfile = { id: 'member-1', auth_user_id: 'auth-1', email: 'member@example.com' },
  linkedError, updateError, stateError
} = {}) {
  const calls = []
  const repository = {
    async findProfileByEmail(email) {
      calls.push(['findProfileByEmail', email])
      return { data: profile, error: lookupError }
    },
    async sendResetLink(email, redirectTo) {
      calls.push(['sendResetLink', email, redirectTo])
      return { error: sendError }
    },
    async verifyRecovery(tokenHash) {
      calls.push(['verifyRecovery', tokenHash])
      return { data: { user: authUser }, error: authError }
    },
    async findLinkedProfile(authId) {
      calls.push(['findLinkedProfile', authId])
      return { data: linkedProfile, error: linkedError }
    },
    async setAuthPassword(authId, password) {
      calls.push(['setAuthPassword', authId, password])
      return { error: updateError }
    },
    async updatePasswordState(state) {
      calls.push(['updatePasswordState', state.id])
      return { data: stateError ? null : { id: state.id }, error: stateError }
    }
  }
  const workflow = new PasswordRecoveryWorkflow({
    service: new PasswordRecoveryService({
      emailPattern: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
      passwordPolicy: value => typeof value === 'string' && value.length >= 8,
      passwordPolicyMessage: 'Invalid password'
    }),
    repository,
    clientUrl: 'http://localhost:5173'
  })
  return { workflow, calls }
}
const generic = { message: 'If that email exists, a reset link was sent.' }
const resetArgs = { password: 'newpassword123', tokenHash: 'fixture-recovery-otp-hash' }
const expired = 'Your reset link is invalid or expired. Request a new one.'
const requestNewLink = 'Unable to reset your password. Request a new link and try again.'

async function checkRejection(thunk, status, message) {
  await assert.rejects(thunk, err =>
    err instanceof PasswordRecoveryWorkflowError && err.status === status && err.message === message
  )
}

test('forgot-password never reveals invalid, missing, or inactive email accounts', async () => {
  const invalid = setup()
  assert.deepEqual(await invalid.workflow.forgotPassword({ email: 'invalid' }), generic)
  assert.deepEqual(invalid.calls, [])
  const missing = setup({ profile: null })
  assert.deepEqual(await missing.workflow.forgotPassword({ email: 'missing@example.com' }), generic)
  const inactive = setup({ profile: { email: 'member@example.com', status: 'inactive' } })
  assert.deepEqual(await inactive.workflow.forgotPassword({ email: 'member@example.com' }), generic)
  assert.ok(!inactive.calls.some(call => call[0] === 'sendResetLink'))
})

test('forgot-password sends the same Supabase reset link for active profiles', async () => {
  const { workflow, calls } = setup()
  assert.deepEqual(await workflow.forgotPassword({ email: ' Member@Example.com ' }), generic)
  assert.deepEqual(calls, [
    ['findProfileByEmail', 'member@example.com'],
    ['sendResetLink', 'member@example.com', 'http://localhost:5173/?route=reset-password']
  ])
})

test('forgot-password retains its database-lookup error response', async () => {
  const { workflow } = setup({ lookupError: { code: 'lookup_failed' } })
  await checkRejection(
    () => workflow.forgotPassword({ email: 'member@example.com' }),
    500,
    'Unable to process your request. Please try again.'
  )
})

test('forgot-password keeps provider delivery errors private', async () => {
  const { workflow } = setup({ sendError: { code: 'over_email_send_rate_limit' } })
  assert.deepEqual(await workflow.forgotPassword({ email: 'member@example.com' }), generic)
})

test('reset rejects an invalid password or unusable recovery proof before updates', async () => {
  const bad = setup()
  await checkRejection(() => bad.workflow.resetPassword({ password: 'short' }), 400, 'Invalid password')
  await checkRejection(() => bad.workflow.resetPassword({ password: resetArgs.password }), 401, expired)
  assert.deepEqual(bad.calls, [])
  const auth = setup({ authError: { code: 'otp_expired' } })
  await checkRejection(() => auth.workflow.resetPassword(resetArgs), 401, expired)
  assert.deepEqual(auth.calls, [['verifyRecovery', resetArgs.tokenHash]])
})

test('reset rejects missing linked user before updating password', async () => {
  const { workflow, calls } = setup({ linkedProfile: null })
  await checkRejection(() => workflow.resetPassword(resetArgs), 401, expired)
  assert.ok(!calls.some(x => x[0] === 'setAuthPassword'))
})

test('repository asks Supabase to verify the hash for recovery', async () => {
  const repository = new PasswordRecoveryRepository({
    createAuthClient: () => ({
      auth: { verifyOtp: async (params) => params }
    })
  })
  assert.deepEqual(await repository.verifyRecovery(resetArgs.tokenHash), {
    type: 'recovery',
    token_hash: resetArgs.tokenHash
  })
})

test('reset verifies the recovery hash before changing the linked password', async () => {
  const { workflow, calls } = setup()
  assert.deepEqual(await workflow.resetPassword(resetArgs), {
    message: 'Password reset successfully. Please log in with your new password.'
  })
  assert.deepEqual(calls, [
    ['verifyRecovery', resetArgs.tokenHash],
    ['findLinkedProfile', 'auth-1'],
    ['setAuthPassword', 'auth-1', 'newpassword123'],
    ['updatePasswordState', 'member-1']
  ])
})

test('reset keeps the profile state when Auth rejects the password update', async () => {
  const { workflow, calls } = setup({ updateError: { code: 'update_failed' } })
  await checkRejection(() => workflow.resetPassword(resetArgs), 500, requestNewLink)
  assert.ok(!calls.some(call => call[0] === 'updatePasswordState'))
})

test('reset reports a partial result if clearing the setup flag fails after Auth changed', async () => {
  const { workflow, calls } = setup({ stateError: { code: 'write_failed' } })
  await checkRejection(() => workflow.resetPassword(resetArgs), 503,
    'Your password changed, but FitPulse could not clear your password setup requirement. Contact the front desk.')
  assert.ok(calls.some(call => call[0] === 'setAuthPassword'))
})
