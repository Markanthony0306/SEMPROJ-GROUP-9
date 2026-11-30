import test from 'node:test'
import assert from 'node:assert/strict'
import { registerProfileUpdateRoutes } from './profileUpdateRoutes.js'
import { ProfileUpdateService } from '../services/ProfileUpdateService.js'

const account = { id: 'profile-1', authUserId: 'auth-1', name: 'Member', email: 'member@example.test', plan: 'Monthly', status: 'active' }

test('profile details keep the current email while accepting name and phone changes', () => {
  const service = new ProfileUpdateService({ validAccountInput: (input) => input })
  assert.equal(service.prepare(account, { name: 'New name', phone: '09123456789' }).input.name, 'New name')
  assert.throws(
    () => service.prepare(account, { email: 'new@example.test' }),
    (error) => error.status === 400 && /Change email/.test(error.message)
  )
})

function setup(authId = 'auth-1') {
  const calls = []
  const handlers = new Map()
  const authenticate = () => {}
  const app = {
    patch() {},
    post(path, ...middleware) {
      handlers.set(path, middleware)
    }
  }
  registerProfileUpdateRoutes(app, {
    authenticate, rateLimit: () => () => {}, clientUrl: 'https://fitpulse.example.test',
    emailPattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    loadAccount: async () => account,
    createAuthClient: () => ({
      auth: {
        async signInWithPassword(credentials) {
          calls.push(['reauthenticate', credentials])
          return { data: { user: { id: authId } } }
        },
        async updateUser(updates, options) {
          calls.push(['requestConfirmation', updates, options])
          return { error: null }
        }
      }
    })
  })
  async function request(body) {
    const [guard, , handle] = handlers.get('/api/profile/email-change')
    assert.equal(guard, authenticate)
    const result = { statusCode: 200 }
    await handle({ body, user: { id: account.id } }, {
      status(value) { result.statusCode = value; return this },
      set() { return this },
      json(value) { result.body = value; return this }
    })
    return result
  }
  return { calls, request }
}

test('email change reauthenticates the linked user and uses provider confirmation', async () => {
  const { calls, request } = setup()
  const result = await request({ email: ' New@Example.Test ', currentPassword: 'Exact password ' })
  assert.equal(result.statusCode, 202)
  assert.deepEqual(calls, [
    ['reauthenticate', { email: account.email, password: 'Exact password ' }],
    ['requestConfirmation', { email: 'new@example.test' }, { emailRedirectTo: 'https://fitpulse.example.test' }]
  ])
})

test('provider account mismatch cannot start an email change', async () => {
  const { calls, request } = setup('other-auth')
  const result = await request({ email: 'new@example.test', currentPassword: 'current password' })
  assert.equal(result.statusCode, 403)
  assert.equal(calls.length, 1)
})
