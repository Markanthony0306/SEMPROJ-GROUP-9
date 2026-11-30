import test from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import { createSessionAuth } from './sessionAuth.js'
import { MEMBER_TERMS_VERSION } from '../../shared/memberTerms.js'
import { registerCurrentUserRoutes } from '../routes/currentUserRoutes.js'

const makeAccount = (overrides = {}) => ({
  id: 'test-user', name: 'Test User', email: 'member@example.test', role: 'member',
  plan: 'Monthly', status: 'active', authVersion: 2,
  phone: '', joined: null, avatarId: '', membershipStart: null,
  membershipEnd: null, mustChangePassword: false, ...overrides
})
const response = () => ({
  statusCode: 200, data: undefined,
  status(code) { this.statusCode = code; return this },
  json(value) { this.data = value; return this },
  set() { return this },
  sendStatus(code) { return this.status(code) }
})
const jwtSecret = 'test-key-used-only-for-unit-tests'
const sessionStore = (account) => {
  const revoked = new Set()
  return {
    readAccount: async (_accountId, sessionId) => revoked.has(sessionId) ? null : account,
    revoke: async (id) => { revoked.add(id) }
  }
}
const middleware = (account, sessionStoreOverride = sessionStore(account)) => createSessionAuth({
  jwtSecret,
  membershipStatus: () => 'active',
  sessionStore: sessionStoreOverride
})
const request = (token, path = '/api/me', method = 'GET') => ({
  headers: { authorization: token ? `Bearer ${token}` : '' }, path, method,
  ip: '127.0.0.1', baseUrl: '', route: { path }
})

function logoutHandler(auth, disconnectSession) {
  let logout
  registerCurrentUserRoutes({
    get() {},
    post(path, authenticate, handler) {
      assert.equal(path, '/api/auth/logout')
      logout = (req, res) => authenticate(req, res, () => handler(req, res))
    }
  }, { ...auth, events: { disconnectSession } })
  return logout
}

test('session middleware rejects missing credentials', async () => {
  const auth=middleware(makeAccount()), req=request(null), res=response()
  let nextCount=0
  await auth.authenticate(req,res,()=>nextCount++)
  assert.equal(res.statusCode,401)
  assert.equal(nextCount,0)
})

test('active member token continues with current role', async () => {
  const account=makeAccount(), auth=middleware(account), req=request(auth.createSession(account, MEMBER_TERMS_VERSION).token), res=response()
  let called=false
  await auth.authenticate(req,res,()=>{called=true})
  assert.equal(called,true)
  assert.equal(req.user.role,'member')
  assert.equal(res.statusCode,200)
})

test('session invalidated when account version increments or account deactivates', async () => {
  const account=makeAccount(), auth=middleware(account), token=auth.createSession(account, MEMBER_TERMS_VERSION).token
  account.authVersion=3
  const res=response()
  await auth.authenticate(request(token),res,()=>{})
  assert.equal(res.statusCode,401)
  account.authVersion=2
  account.status='inactive'
  const res2=response()
  await auth.authenticate(request(token),res2,()=>{})
  assert.equal(res2.statusCode,401)
})

test('temporary password permits only current-user and change-password endpoints', async () => {
  const account=makeAccount({mustChangePassword:true}), auth=middleware(account), token=auth.createSession(account, MEMBER_TERMS_VERSION).token
  const cases=[['GET','/api/me',true],['POST','/api/profile/change-password',true],['POST','/api/auth/logout',true],['GET','/api/payments',false]]
  for(const [method,path,allowed] of cases){
    let called=false
    const res=response()
    await auth.authenticate(request(token,path,method),res,()=>{called=true})
    assert.equal(called,allowed)
    if(!allowed){assert.equal(res.statusCode,403);assert.equal(res.data.code,'PASSWORD_CHANGE_REQUIRED')}
  }
})

test('sign-out revokes one session across API instances', async () => {
  const account = makeAccount()
  const store = sessionStore(account)
  const auth = middleware(account, store)
  const session = auth.createSession(account, MEMBER_TERMS_VERSION)
  const other = auth.createSession(account, MEMBER_TERMS_VERSION)
  const logoutRequest = request(session.token, '/api/auth/logout', 'POST')
  const logoutResponse = response()
  const disconnected = []
  const logout = logoutHandler(auth, (id) => disconnected.push(id))
  await logout(logoutRequest, logoutResponse)
  assert.equal(logoutResponse.statusCode, 204)
  assert.ok(logoutRequest.user.jti, 'The authenticated session needs an individual ID')
  assert.notEqual(logoutRequest.user.jti, jwt.decode(other.token).jti)
  assert.deepEqual(disconnected, [logoutRequest.user.jti])

  const anotherInstance = middleware(account, store)
  const signedOut = response()
  await anotherInstance.authenticate(request(session.token), signedOut, () => {})
  assert.equal(signedOut.statusCode, 401)

  let allowed = false
  await anotherInstance.authenticate(request(other.token), response(), () => { allowed = true })
  assert.equal(allowed, true)
})

test('sign-out can be retried if the revocation could not be saved', async (t) => {
  t.mock.method(console, 'error', () => {})
  const account = makeAccount()
  const store = sessionStore(account)
  const auth = middleware(account, {
    ...store,
    revoke: async () => { throw new Error('Database unavailable') }
  })
  const { token } = auth.createSession(account, MEMBER_TERMS_VERSION)
  const disconnect = t.mock.fn()
  const logout = logoutHandler(auth, disconnect)
  const res = response()

  await logout(request(token, '/api/auth/logout', 'POST'), res)

  assert.equal(res.statusCode, 503)
  assert.equal(disconnect.mock.callCount(), 0)
})

test('sessions from before individual IDs require a fresh sign-in', async () => {
  const account = makeAccount()
  const auth = middleware(account)
  const oldSession = jwt.sign(
    { id: account.id, role: account.role, authVersion: account.authVersion, termsVersion: MEMBER_TERMS_VERSION },
    jwtSecret,
    { expiresIn: '1h', algorithm: 'HS256' }
  )
  const res = response()
  await auth.authenticate(request(oldSession), res, () => {})
  assert.equal(res.statusCode, 401)
})

test('admin route permissions and rate limits retain existing behavior', () => {
  const auth=middleware(makeAccount()), denied=response()
  auth.requireRole('admin')({user:{role:'member'}},denied,()=>{throw new Error('must reject')})
  assert.equal(denied.statusCode,403)
  let nextCount=0
  const limit=auth.rateLimit({max:1})
  const req={ip:'198.51.100.5',method:'GET',baseUrl:'',route:{path:'/api/test'},path:'/api/test'}
  limit(req,response(),()=>nextCount++)
  const exceeded=response()
  limit(req,exceeded,()=>nextCount++)
  assert.equal(nextCount,1)
  assert.equal(exceeded.statusCode,429)
})
