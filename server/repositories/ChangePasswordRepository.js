/** Scoped profile operations for a linked Supabase Auth password change. */
export class ChangePasswordRepository {
  constructor({ supabase, loadAccount }) {
    this.supabase = supabase
    this.loadAccount = loadAccount
  }

  async findLinkedProfile(accountId) {
    return this.supabase
      .from('users')
      .select('auth_user_id, email, auth_version')
      .eq('id', accountId)
      .maybeSingle()
  }

  async updateAuthPassword(authUserId, password) {
    return this.supabase.auth.admin.updateUserById(authUserId, { password })
  }

  async completePasswordChange(accountId, authUserId, previousVersion) {
    return this.supabase
      .from('users')
      .update({ must_change_password: false })
      .eq('id', accountId)
      .eq('auth_user_id', authUserId)
      .eq('status', 'active')
      // The Auth credential trigger must have invalidated the old sessions.
      .gt('auth_version', previousVersion)
      .select('auth_version')
      .maybeSingle()
  }
}
