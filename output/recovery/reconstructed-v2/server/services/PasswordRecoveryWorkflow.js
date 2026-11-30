import { PasswordRecoveryWorkflowError } from './PasswordRecoveryService.js'

/** Coordinates the reset email and its one-time proof. */
export class PasswordRecoveryWorkflow {
  constructor({ service, repository, clientUrl }) {
    this.service = service
    this.repository = repository
    this.clientUrl = clientUrl
  }

  async forgotPassword(body) {
    const response = { message: 'If that email exists, a reset link was sent.' }
    const email = this.service.normalizedEmail(body)
    if (!email) return response

    const { data: profile, error: profileError } =
      await this.repository.findProfileByEmail(email)

    if (profileError) {
      console.error('Forgot-password profile lookup failed:', profileError.code || profileError.name)
      throw new PasswordRecoveryWorkflowError(
        'Unable to process your request. Please try again.',
        500
      )
    }

    if (!profile || profile.status !== 'active') return response

    const resetUrl = new URL(this.clientUrl)
    resetUrl.searchParams.set('route', 'reset-password')
    const { error } = await this.repository.sendResetLink(email, resetUrl.toString())
    if (error) console.error('Forgot-password delivery failed:', error.code || error.name)
    return response
  }

  async resetPassword(body) {
    const password = this.service.requirePassword(body)
    const tokenHash = this.service.requireRecoveryHash(body)

    const { data: authData, error: authError } =
      await this.repository.verifyRecovery(tokenHash)
    if (authError || !authData?.user?.id) {
      throw new PasswordRecoveryWorkflowError(
        'Your reset link is invalid or expired. Request a new one.',
        401
      )
    }
    const authUserId = authData.user.id
    const { data: profile, error: profileError } =
      await this.repository.findLinkedProfile(authUserId)

    if (profileError) {
      console.error('Reset-password profile lookup failed:', profileError.code || profileError.name)
      throw new PasswordRecoveryWorkflowError(
        'Unable to reset your password. Request a new link and try again.',
        503
      )
    }
    if (!profile?.email || profile.email.trim().toLowerCase() !== authData.user.email?.trim().toLowerCase()) {
      throw new PasswordRecoveryWorkflowError('Your reset link is invalid or expired. Request a new one.', 401)
    }

    const { error: updateError } =
      await this.repository.setAuthPassword(authUserId, password)
    if (updateError) {
      console.error('Supabase password reset failed:', updateError.code || updateError.name)
      throw new PasswordRecoveryWorkflowError(
        'Unable to reset your password. Request a new link and try again.',
        500
      )
    }

    // The database revokes FitPulse sessions as part of the Auth password update.
    const { data: updatedProfile, error: profileUpdateError } =
      await this.repository.updatePasswordState(profile)
    if (profileUpdateError || !updatedProfile) {
      console.error('Supabase password state update failed:', profileUpdateError?.code || 'PROFILE_NOT_UPDATED')
      throw new PasswordRecoveryWorkflowError(
        'Your password changed, but FitPulse could not clear your password setup requirement. Contact the front desk.',
        503
      )
    }

    return { message: 'Password reset successfully. Please log in with your new password.' }
  }
}
