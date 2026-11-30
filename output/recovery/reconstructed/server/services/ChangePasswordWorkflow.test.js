import test from 'node:test'
import assert from 'node:assert/strict'

import { ChangePasswordService, ChangePasswordError } from './ChangePasswordService.js'
import { ChangePasswordWorkflow } from './ChangePasswordWorkflow.js'
import { ChangePasswordRepository } from '../repositories/ChangePasswordRepository.js'

function setup({ profile = { auth_user_id: 'auth-1', email: 'member@example.com', auth_version: 3 }, profileError = null, authId = 'auth-1', updateError = null, saveError = null, confirmedVersion = 5, latestRole = 'user' } = {}) {
  const calls = []
  const latestAccount = {
    id: 'member-1', authUserId: 'auth-1', authVersion: 5, mustChangePassword: false,
    email: 'confirmed@example.com', role: latestRole, status: 'active'
  }
  const repository = {
    async findLinkedProfile(id) {
      calls.push(['findLinkedProfile', id])
      return { data: id === latestAccount.id ? profile : null, error: profileError }
    },
    async updateAuthPassword(id, password) {
      calls.push(['updateAuthPassword', id, password])
      return { error: updateError }
    },
    async completePasswordChange(id, authUserId, previousVersion) {
      calls.push(['completePasswordChange', id, authUserId, previousVersion])
      return {
        data: confirmedVersion === null ? null : { auth_version: confirmedVersion },
        error: saveError
      }
    },
    async loadAccount(id) {
      calls.push(['loadAccount', id])
      return latestAccount
    }
  }
  const workflow = new ChangePasswordWorkflow({
    service: new ChangePasswordService({
      passwordPolicy: (value) => typeof value === 'string' && value.length >= 8,
      passwordPolicyMessage: 'Password policy message'
    }),
    repository,
    authenticatePassword: async ({ email, password, createAuthClient }) => {
      calls.push(['authenticatePassword', email, password, createAuthClient()])
      return { id: authId }
    },
    createAuthClient: () => 'auth-client'
  })
  return { workflow, latestAccount, calls }
}
const valid = { currentPassword: 'oldpass99', password: 'newpass99', confirmPassword: 'newpass99' }
const change = (workflow, body = valid, actorId = 'member-1') => workflow.execute({ actorId, actorRole: 'user', body })

async function expectRejection(body, message) {
  const { workflow, calls } = setup()
  await assert.rejects(
    change(workflow, body),
    (err) => err instanceof ChangePasswordError && err.status === 400 && err.message === message
  )
  assert.deepEqual(calls, [], 'input checks should run before database access')
}

test('rejects missing or oversized current passwords before database access', async () => {
  await expectRejection({ ...valid, currentPassword: '' }, 'Enter your current password (up to 72 bytes).')
  await expectRejection({ ...valid, currentPassword: 'a'.repeat(73) }, 'Enter your current password (up to 72 bytes).')
})

test('rejects an invalid, mismatched or unchanged new password', async () => {
  await expectRejection({ ...valid, password: 'short', confirmPassword: 'short' }, 'Password policy message')
  await expectRejection({ ...valid, confirmPassword: 'different' }, 'The new passwords do not match.')
  await expectRejection({ ...valid, password: valid.currentPassword, confirmPassword: valid.currentPassword }, 'Choose a password different from your current password.')
})

test('returns 404 when the authenticated account is absent', async () => {
  const { workflow } = setup()
  await assert.rejects(
    change(workflow, valid, 'unknown-id'),
    (err) => err instanceof ChangePasswordError && err.status === 404 && err.message === 'Account not found.'
  )
})

test('rejects an unlinked login profile before updating Auth', async () => {
  const { workflow, calls } = setup({ profile: { auth_user_id: null, email: '' } })
  await assert.rejects(
    change(workflow),
    (err) => err instanceof ChangePasswordError && err.status === 500 && err.message === 'Unable to verify your account. Please try again.'
  )
  assert.ok(!calls.some(x => Array.isArray(x) && x[0] === 'updateAuthPassword'))
})

test('rejects a mismatched authenticated user ID', async () => {
  const { workflow, calls } = setup({ authId: 'someone-else' })
  await assert.rejects(
    change(workflow),
    (err) => err instanceof ChangePasswordError && err.status === 400 && err.message === 'Current password is incorrect.'
  )
  assert.ok(!calls.some(x => Array.isArray(x) && x[0] === 'updateAuthPassword'))
})

test('leaves the profile unchanged if the Auth password update fails', async () => {
  const { workflow, calls } = setup({ updateError: { message: 'Auth unavailable' } })
  await assert.rejects(
    change(workflow),
    (err) => err instanceof ChangePasswordError && err.status === 500 && err.message === 'Unable to update your password. Please try again.'
  )
  assert.ok(!calls.some(([operation]) => ['completePasswordChange', 'loadAccount'].includes(operation)))
})

test('uses the committed profile and version after finishing the password change', async () => {
  const { workflow, calls, latestAccount } = setup()
  const result = await change(workflow)
  assert.equal(result, latestAccount)
  assert.equal(result.email, 'confirmed@example.com')
  assert.equal(result.authVersion, 5)
  assert.equal(result.mustChangePassword, false)
  assert.deepEqual(calls, [
    ['findLinkedProfile', 'member-1'],
    ['authenticatePassword', 'member@example.com', 'oldpass99', 'auth-client'],
    ['updateAuthPassword', 'auth-1', 'newpass99'],
    ['completePasswordChange', 'member-1', 'auth-1', 3],
    ['loadAccount', 'member-1']
  ])
})

test('reports the Auth password changed when the profile write fails afterward', async () => {
  const { workflow, calls } = setup({ saveError: new Error('Database unavailable') })
  await assert.rejects(
    change(workflow),
    (err) => err instanceof ChangePasswordError && err.status === 503 && /password was updated/i.test(err.message)
  )
  assert.ok(calls.some(x => Array.isArray(x) && x[0] === 'updateAuthPassword'))
})

test('requires a new sign-in if the authoritative account changed after password update', async () => {
  for (const options of [{ confirmedVersion: null }, { confirmedVersion: 4 }, { latestRole: 'admin' }]) {
    const { workflow } = setup(options)
    await assert.rejects(
      change(workflow),
      (err) => err instanceof ChangePasswordError && err.status === 409 && /sign in again/i.test(err.message)
    )
  }
})

test('password completion writes only the flag for the active linked account at an advanced version', async () => {
  const calls = []
  const query = Object.fromEntries(['from', 'update', 'eq', 'gt', 'select'].map((method) => [
    method, (...args) => { calls.push([method, ...args]); return query }
  ]))
  query.maybeSingle = async () => ({ data: { auth_version: 5 }, error: null })
  const repository = new ChangePasswordRepository({ supabase: query })

  const result = await repository.completePasswordChange('member-1', 'auth-1', 3)

  assert.equal(result.data.auth_version, 5)
  assert.deepEqual(calls, [
    ['from', 'users'],
    ['update', { must_change_password: false }],
    ['eq', 'id', 'member-1'],
    ['eq', 'auth_user_id', 'auth-1'],
    ['eq', 'status', 'active'],
    ['gt', 'auth_version', 3],
    ['select', 'auth_version']
  ])
})
