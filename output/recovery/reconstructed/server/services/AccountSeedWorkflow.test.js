import test from 'node:test'
import assert from 'node:assert/strict'
import { AccountSeedWorkflow } from './AccountSeedWorkflow.js'
import { passwordPolicy, passwordPolicyMessage } from '../../shared/passwordPolicy.js'

function makeFakeRepository() {
  const state = {
    accounts: [],
    membershipPlans: [
      { plan_id: 2, plan_name: 'Monthly - Student', duration_days: 30, is_active: true }
    ],
    attendance: [],
    payments: []
  }
  const authUsers = []
  let saves = 0
  const repository = {
    load: async () => state,
    save: async () => { saves += 1 },
    findAuthUsersPage: async () => ({ data: { users: authUsers }, error: null }),
    createAuthUser: async ({ email, name }) => {
      const user = { id: `auth-${authUsers.length + 1}`, email, user_metadata: { name } }
      authUsers.push(user)
      return { data: { user }, error: null }
    }
  }
  return { state, authUsers, repository, getSaves: () => saves }
}

function makeWorkflow(repository) {
  return new AccountSeedWorkflow({
    repository,
    passwordPolicy,
    passwordPolicyMessage
  })
}

const bootstrap = {
  enabled: true,
  email: ' Admin@Example.Test ',
  password: 'FitFixture-123!'
}

test('explicit bootstrap creates the linked admin without demo activity', async () => {
  const { state, authUsers, repository } = makeFakeRepository()
  await makeWorkflow(repository).run(bootstrap)
  assert.equal(state.accounts.length, 1)
  assert.deepEqual(state.accounts.map((x) => x.role), ['admin'])
  assert.equal(state.accounts[0].email, 'admin@example.test')
  assert.equal(authUsers.length, 1)
  assert.equal(state.attendance.length, 0)
  assert.equal(state.payments.length, 0)
})

test('repeated explicit bootstrap keeps the existing admin', async () => {
  const { state, authUsers, repository } = makeFakeRepository()
  const workflow = makeWorkflow(repository)
  await workflow.run(bootstrap)
  const accountsBefore = state.accounts.map((x) => x.id)
  await workflow.run(bootstrap)
  assert.deepEqual(state.accounts.map((x) => x.id), accountsBefore)
  assert.equal(authUsers.length, 1)
  assert.equal(state.attendance.length, 0)
  assert.equal(state.payments.length, 0)
})

test('bootstrap requires explicit compliant credentials', async () => {
  const { state, authUsers, repository } = makeFakeRepository()
  const workflow = makeWorkflow(repository)
  await assert.rejects(() => workflow.run({ ...bootstrap, email: '' }), /ADMIN_EMAIL/)
  await assert.rejects(() => workflow.run({ ...bootstrap, password: 'weak' }), /ADMIN_PASSWORD/)
  assert.equal(state.accounts.length, 0)
  assert.equal(authUsers.length, 0)
})

test('ordinary startup never provisions an administrator', async () => {
  const { state, authUsers, repository } = makeFakeRepository()
  await makeWorkflow(repository).run({ enabled: false })
  assert.equal(state.accounts.length, 0)
  assert.equal(authUsers.length, 0)
})

test('bootstrap refuses to promote a provider account that is already present', async () => {
  const { state, authUsers, repository } = makeFakeRepository()
  authUsers.push({ id: 'previous-auth', email: 'existing@example.test' })
  await assert.rejects(
    () => makeWorkflow(repository).run({ ...bootstrap, email: 'existing@example.test' }),
    /already exists/
  )
  assert.equal(state.accounts.length, 0)
})
