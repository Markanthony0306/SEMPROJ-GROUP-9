import { randomUUID } from 'node:crypto'
import { pulsyEvents, pulsyTitles } from '../../shared/pulsyEvents.js'

export const isEventStaff = (role) => role === 'admin' || role === 'staff'

// Connections belong to a single running API instance. Emit only after persistence.
export function createFitPulseEvents(supabase, validateEventSession) {
  const clients = new Set()

  function subscribe(user, response) {
    const client = { user, response }
    clients.add(client)
    response.once('close', () => clients.delete(client))
    return () => validate(client)
  }

  function disconnect(client) {
    clients.delete(client)
    if (!client.response.destroyed && !client.response.writableEnded) client.response.end()
  }

  function disconnectSession(sessionId) {
    for (const client of clients) {
      if (client.user.jti === sessionId) disconnect(client)
    }
  }

  async function validate(client) {
    if (!clients.has(client) || client.response.writableEnded || client.response.destroyed) return false
    try {
      if (await validateEventSession(client.user)) return clients.has(client)
    } catch {
      // A notification must wait for access checks, even if the data service is unavailable.
    }
    disconnect(client)
    return false
  }

  async function broadcast(to, event, id) {
    const frame = `id: ${id}\ndata: ${JSON.stringify(event)}\n\n`
    // A payment belongs to its member only. Never deliver one to staff, even if
    // a caller targets the admin stream directly.
    const recipients = [...clients].filter(({ user }) =>
      event.title === pulsyTitles.payment && isEventStaff(user.role)
        ? false
        : to === 'admins' ? isEventStaff(user.role) : user.id === to?.userId
    )
    await Promise.all(recipients.map(async (client) => {
      if (!await validate(client)) return
      const { response } = client
      if (clients.has(client) && !response.writableEnded && !response.destroyed && !response.write(frame)) {
        // A stalled client can reconnect without buffering alerts indefinitely.
        response.destroy()
      }
    }))
  }

  async function emitEvent({ to }, { type, title, message, target, membershipEnd }, id = randomUUID(), durableOnly = false) {
    const event = {
      type, title, message, target,
      ...(membershipEnd ? { membershipEnd } : {})
    }
    if (!supabase) {
      await broadcast(to, event, id)
      return id
    }
    try {
      const { data: receivedAt, error } = await supabase.rpc('insert_pulsy_notification', {
        p_id: id, p_staff: to === 'admins', p_user: to?.userId ?? null, p_event: event
      })
      if (error) throw error
      if (receivedAt) await broadcast(to, { ...event, receivedAt }, id)
    } catch (error) {
      // Deliver ordinary events live if the inbox is unavailable. Scheduled
      // alerts need a saved deduplication key and can retry on the next tick.
      if (durableOnly) throw error
      console.error('Pulsy could not save a notification:', error.code || 'DATABASE_ERROR')
      await broadcast(to, event, id)
    }
    return id
  }

  return { subscribe, emitEvent, disconnectSession }
}

export function emitPayment(emitEvent, { memberId, amount, method }) {
  if (!emitEvent) return
  emitEvent({ to: { userId: memberId } }, pulsyEvents.payment(null, amount, method))
}
