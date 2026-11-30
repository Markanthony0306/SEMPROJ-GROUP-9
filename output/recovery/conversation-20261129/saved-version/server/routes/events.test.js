import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import test from 'node:test'
import express from 'express'
import { eventRoutes } from './events.js'
import { createSessionAuth } from '../middleware/sessionAuth.js'
import { createFitPulseEvents } from '../services/fitPulseEvents.js'
import { gorillaEvents } from '../../shared/gorillaEvents.js'
import { registerEquipmentRoutes } from './equipmentRoutes.js'
import { EQUIPMENT_CATEGORIES } from '../../shared/equipmentCategories.js'
import { MEMBER_TERMS_VERSION } from '../../shared/memberTerms.js'

// Use the actual session and SSE middleware with synthetic accounts and no database writes.
test('stream tickets are scoped and alerts are isolated by role and account', async () => {
  const jwtSecret = 'events-test-only'
  const accounts = Object.fromEntries(
    [
      ['admin-a', 'admin'],
      ['staff-a', 'staff'],
      ['member-a', 'user'],
      ['member-b', 'member']
    ].map(([id, role]) => [id, { id, role, status: 'active', authVersion: 0 }])
  )
  const { createSession, authenticate, authenticateEventStream, validateEventSession } = createSessionAuth({
    jwtSecret,
    membershipStatus: (account) => account.status,
    sessionStore: { readAccount: async (id) => accounts[id] }
  })
  const events = createFitPulseEvents(undefined, validateEventSession)
  const app = express()
  app.use('/api', eventRoutes({ authenticate, authenticateEventStream, events, jwtSecret }))
  app.get('/private', authenticate, (_req, res) => res.sendStatus(204))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  const stream = `${base}/api/events`
  const request = new AbortController()

  async function mint(account) {
    const { token } = createSession(account, ['user', 'member'].includes(account.role) ? MEMBER_TERMS_VERSION : undefined)
    const response = await fetch(`${stream}/ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: request.signal
    })
    assert.equal(response.status, 200)
    return { ...(await response.json()), token }
  }

  try {
    assert.equal((await fetch(stream)).status, 401)
    assert.equal((await fetch(`${stream}/ticket`, { method: 'POST' })).status, 401)
    const { ticket, token, expiresAt } = await mint(accounts['admin-a'])
    assert.ok(expiresAt <= Date.now() + 90_000)
    assert.equal((await fetch(`${stream}?ticket=${token}`)).status, 401)
    assert.equal(
      (await fetch(`${base}/private`, { headers: { Authorization: `Bearer ${ticket}` } })).status,
      401
    )

    const { ticket: rejected } = await mint(accounts['member-b'])
    accounts['member-b'].authVersion += 1
    assert.equal((await fetch(`${stream}?ticket=${rejected}`)).status, 401)

    const readers = await Promise.all(
      Object.values(accounts).map(async (account) => {
        const { ticket: key } = await mint(account)
        const response = await fetch(`${stream}?ticket=${key}`, { signal: request.signal })
        assert.equal(response.status, 200)
        assert.match(response.headers.get('content-type'), /^text\/event-stream/)
        return [account.id, response.body.getReader()]
      })
    )

    await events.emitEvent(
      { to: 'admins' },
      gorillaEvents.memberCreated('Taylor Cruz', 'new-member')
    )
    await events.emitEvent(
      { to: { userId: 'member-a' } },
      gorillaEvents.payment(null, 500, 'Cash')
    )
    for (const [id] of readers)
      await events.emitEvent({ to: { userId: id } }, { type: 'info', title: 'End', message: 'Sentinel' })

    for (const [id, reader] of readers) {
      const decoder = new TextDecoder()
      let buffer = ''
      while (!buffer.includes('"title":"End"')) {
        const { value, done } = await reader.read()
        assert.equal(done, false)
        buffer += decoder.decode(value, { stream: true })
      }
      const alerts = buffer
        .split('\n')
        .filter((line) => line.startsWith('data: '))
        .map((line) => JSON.parse(line.slice(6)))
      assert.deepEqual(
        alerts.map((alert) => alert.title),
        id === 'member-a' ? ['Payment recorded', 'End']
          : id === 'member-b' ? ['End'] : ['New member created', 'End']
      )
      assert.deepEqual(alerts[0].target, id === 'member-a' ? { section: 'Payments' }
        : id === 'member-b' ? undefined : { section: 'Members', memberId: 'new-member' })
    }
  } finally {
    request.abort()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
})

async function openTestStream(auth, events, account) {
  const req = {
    method: 'POST', path: '/api/events/ticket',
    headers: { authorization: `Bearer ${auth.createSession(account).token}` }
  }
  await auth.authenticate(req, {}, () => {})
  const writes = []
  const response = Object.assign(new EventEmitter(), {
    write: (line) => { writes.push(line); return true },
    end() { this.writableEnded = true; this.emit('close') }
  })
  events.subscribe({ ...req.user, sessionExp: req.user.exp }, response)
  return { user: req.user, writes, response }
}

test('notifications stop when an open stream loses its account role', async () => {
  const account = { id: 'active-admin', role: 'admin', status: 'active' }
  const auth = createSessionAuth({
    jwtSecret: 'events-test-only',
    membershipStatus: (value) => value.status,
    sessionStore: { readAccount: async () => account }
  })
  const events = createFitPulseEvents(undefined, auth.validateEventSession)
  const { writes, response } = await openTestStream(auth, events, account)
  await events.emitEvent({ to: 'admins' }, gorillaEvents.equipmentAdded('Treadmill'))
  assert.equal(writes.length, 1)

  account.role = 'user'
  await events.emitEvent({ to: 'admins' }, gorillaEvents.equipmentAdded('Bike'))
  assert.equal(writes.length, 1, 'A former administrator cannot receive further staff notifications')
  assert.equal(response.writableEnded, true)
})

test('notifications stop for the session revoked on another API instance', async () => {
  const account = { id: 'active-admin', role: 'admin', status: 'active' }
  const revoked = new Set()
  const config = {
    jwtSecret: 'events-test-only',
    membershipStatus: (value) => value.status,
    sessionStore: {
      readAccount: async (_id, sessionId) => revoked.has(sessionId) ? null : account,
      revoke: async (sessionId) => { revoked.add(sessionId) }
    }
  }
  const auth = createSessionAuth(config)
  const otherInstance = createSessionAuth(config)
  const events = createFitPulseEvents(undefined, auth.validateEventSession)
  const ended = await openTestStream(auth, events, account)
  const remaining = await openTestStream(auth, events, account)

  await otherInstance.revokeSession(ended.user)
  await events.emitEvent({ to: 'admins' }, gorillaEvents.equipmentAdded('Bike'))

  assert.equal(ended.response.writableEnded, true)
  assert.equal(ended.writes.length, 0)
  assert.equal(remaining.writes.length, 1)
})

test('equipment routes announce saved changes once and skip a repeated condition', async () => {
  const handlers = {}
  const app = Object.fromEntries(
    ['get', 'post', 'patch', 'delete'].map((method) => [
      method, (_path, ...callbacks) => { handlers[method] = callbacks.at(-1) }
    ])
  )
  let database = { equipment: [], maintenance: [] }
  const alerts = []
  registerEquipmentRoutes(app, {
    authenticate: () => {},
    requireRole: () => () => {},
    loadDatabase: async () => structuredClone(database),
    saveDatabase: async (saved) => { database = saved },
    emitEvent(recipient, alert) {
      assert.deepEqual(recipient, { to: 'admins' })
      assert.equal(database.equipment.length, 1)
      alerts.push(alert)
    }
  })
  const response = { status: () => response, json: (body) => body }
  const { equipment } = await handlers.post(
    { body: { name: 'Treadmill', category: EQUIPMENT_CATEGORIES[0] } }, response
  )
  const update = (body) => handlers.patch({ params: { id: equipment.id }, body }, response)
  await update({ condition: 'Needs Maintenance' })
  await update({ condition: 'Needs Maintenance' })
  await update({ inspected: true })
  assert.deepEqual(alerts, [
    gorillaEvents.equipmentAdded('Treadmill'),
    gorillaEvents.equipmentUpdated('Treadmill', 'condition changed to Needs Maintenance', 'warning'),
    gorillaEvents.equipmentUpdated('Treadmill', 'inspection completed')
  ])
})
