/** Supabase access needed by existing password recovery API endpoints. */
export class PasswordRecoveryRepository {
  constructor({ supabase, createAuthClient }) {
    this.supabase = supabase
    this.createAuthClient = createAuthClient
  }

  async findProfileByEmail(email) {
    return this.supabase
      .rpc('find_fitpulse_recovery_profile', { p_email: email })
      .maybeSingle()
  }

  async sendResetLink(email, redirectTo) {
    return this.createAuthClient().auth.resetPasswordForEmail(email, { redirectTo })
  }

  async verifyRecovery(tokenHash) {
    return this.createAuthClient().auth.verifyOtp({ type: 'recovery', token_hash: tokenHash })
  }

  async findLinkedProfile(authUserId) {
    return this.supabase
      .from('users')
      .select('id, auth_user_id, email')
      .eq('auth_user_id', authUserId)
      .eq('status', 'active')
      .maybeSingle()
  }

  async setAuthPassword(authUserId, password) {
    return this.supabase.auth.admin.updateUserById(authUserId, { password })
  }

  async updatePasswordState(profile) {
    return this.supabase
      .from('users')
      .update({ must_change_password: false })
      .eq('id', profile.id)
      .eq('auth_user_id', profile.auth_user_id)
      .eq('status', 'active')
      .select('id')
      .maybeSingle()
  }
}
