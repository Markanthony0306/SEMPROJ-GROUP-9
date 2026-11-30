
export class ProfileUpdateRepository {
  constructor({ supabase, loadAccount }) {
    this.supabase = supabase
    this.loadAccount = loadAccount
  }

  async updateAuthUser(authUserId, updates) {
    return this.supabase.auth.admin.updateUserById(
      authUserId,
      updates
    )
  }

  async updateProfile(accountId, input) {
    return this.supabase
      .from('users')
      .update({
        name: input.name,
        phone_number: input.phone || null
      })
      .eq('id', accountId)
      .select('id, name, email, phone_number')
      .maybeSingle()
  }
}
