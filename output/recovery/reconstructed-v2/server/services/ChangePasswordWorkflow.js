import { ChangePasswordError } from './ChangePasswordService.js'

/** Coordinates the existing Auth password update and session invalidation. */
export class ChangePasswordWorkflow {
  constructor({ service, repository, authenticatePassword, createAuthClient }) {
    this.service = service
    this.repository = repository
    this.authenticatePassword = authenticatePassword
    this.createAuthClient = createAuthClient
  }

  async execute({ actorId, actorRole, body }) {
    // Validate before making database calls, just like the existing route.
    const { currentPassword, password } = this.service.validate(body)

    const { data: profile, error: profileError } =
      await this.repository.findLinkedProfile(actorId)

    if (!profileError && !profile) {
      throw new ChangePasswordError('Account not found.', 404)
    }
    if (profileError || !profile.auth_user_id || !profile.email || !Number.isSafeInteger(profile.auth_version)) {
      console.error(
        'Password change: linked profile lookup failed:',
        profileError?.message || 'Missing linked Auth user or email.'
      )
      throw new ChangePasswordError(
        'Unable to verify your account. Please try again.',
        500
      )
    }

    const authUser = await this.authenticatePassword({
      createAuthClient: this.createAuthClient,
      email: profile.email,
      password: currentPassword
    })

    if (authUser.id !== profile.auth_user_id) {
      throw new ChangePasswordError('Current password is incorrect.', 400)
    }

    const { error: updateError } = await this.repository.updateAuthPassword(
      profile.auth_user_id,
      password
    )

    if (updateError) {
      console.error('Supabase password update failed:', updateError.message)
      throw new ChangePasswordError(
        'Unable to update your password. Please try again.',
        500
      )
    }

    const signInMessage = 'Your password was updated. Sign in again to continue.'
    try {
      const { data: completed, error } = await this.repository.completePasswordChange(
        actorId, profile.auth_user_id, profile.auth_version
      )
      if (error) throw error
      if (!completed) throw new ChangePasswordError(signInMessage, 409)

      const account = await this.repository.loadAccount(actorId)
      if (account?.status !== 'active' || account.role !== actorRole ||
          account.authUserId !== authUser.id || account.mustChangePassword ||
          account.authVersion !== completed.auth_version) {
        throw new ChangePasswordError(signInMessage, 409)
      }
      return account
    } catch (error) {
      if (error instanceof ChangePasswordError) throw error
      console.error('Password change: unable to finish the account update:', error.code || error.name)
      throw new ChangePasswordError(signInMessage, 503)
    }
  }
}
