import crypto from 'node:crypto'
import { emailPattern } from '../lib/accountRules.js'

/**
 * Provision the administrator only when a server operator opts in.
 */
export class AccountSeedWorkflow {
  constructor({
    repository,
    passwordPolicy,
    passwordPolicyMessage
  }) {
    this.repository = repository
    this.passwordPolicy = passwordPolicy
    this.passwordPolicyMessage = passwordPolicyMessage
  }

  async findAuthUser(email) {
    for (let page = 1; ; page += 1) {
      const { data, error } = await this.repository.findAuthUsersPage(page)
      if (error) {
        throw new Error(`Unable to look up ${email} in Supabase Auth: ${error.message}`)
      }
      const found = data.users.find((user) => user.email?.toLowerCase() === email)
      if (found || data.users.length < 1000) return found || null
    }
  }

  async run({
    enabled = process.env.FITPULSE_BOOTSTRAP_ADMIN === 'true',
    email = process.env.ADMIN_EMAIL,
    password = process.env.ADMIN_PASSWORD
  } = {}) {
    if (!enabled) return

    const adminEmail = email?.trim().toLowerCase() || ''
    if (adminEmail.length > 254 || !emailPattern.test(adminEmail)) {
      throw new Error('Set ADMIN_EMAIL to a valid address before bootstrapping an administrator.')
    }
    if (!this.passwordPolicy(password || '')) {
      throw new Error(
        'ADMIN_PASSWORD must meet the password policy. ' + this.passwordPolicyMessage
      )
    }

    const database = await this.repository.load(['accounts'])
    const existing = database.accounts.find((account) => account.email.toLowerCase() === adminEmail)
    if (existing?.role === 'admin' && existing.authUserId) return
    if (existing || await this.findAuthUser(adminEmail)) {
      throw new Error('ADMIN_EMAIL already exists without a linked FitPulse administrator. Use a new email or review the existing account.')
    }

    const name = 'FitPulse Staff'
    const { data, error } = await this.repository.createAuthUser({ email: adminEmail, name, password })
    if (error || !data?.user?.id) {
      throw new Error(`Unable to provision the administrator in Supabase Auth: ${error?.code || 'no user returned'}`)
    }

    database.accounts.push({
      id: crypto.randomUUID(),
      authUserId: data.user.id,
      name,
      email: adminEmail,
      role: 'admin',
      plan: 'Staff access',
      status: 'active'
    })
    await this.repository.save(database)
  }
}
