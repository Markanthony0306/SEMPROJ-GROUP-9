
import {
  ProfileUpdateError
} from './ProfileUpdateService.js'

export class ProfileUpdateWorkflow {
  constructor({ service, repository }) {
    this.service = service
    this.repository = repository
  }

  async execute({ actorId, body }) {
    // STEP 1: Preserve the password-change restriction.
    this.service.validateRequest(body)

    // STEP 2: Load the current profile.
    const account = await this.repository.loadAccount(actorId)

    // Validate the editable profile details.
    const prepared = this.service.prepare(
      account,
      body
    )

    const {
      input,
      previousName,
      needsAuthUpdate
    } = prepared

    if (needsAuthUpdate && !account.authUserId) {
      throw new ProfileUpdateError(
        'This profile is not linked to a Supabase login.',
        409
      )
    }

    // STEP 4: Synchronize Supabase Auth first.
    let authUpdated = false

    if (needsAuthUpdate) {
      const updates = this.service.buildAuthUpdates(input)

      const { error: authError } =
        await this.repository.updateAuthUser(
          account.authUserId,
          updates
        )

      if (authError) {
        console.error(
          'Profile Auth update failed:',
          authError.code || authError.message
        )

        throw new ProfileUpdateError(
          'Unable to update your login details.',
          503
        )
      }

      authUpdated = true
    }

    // STEP 5: Save the public profile.
    let updatedProfile = null
    let profileError = null

    try {
      const { data, error } =
        await this.repository.updateProfile(
          account.id,
          input
        )

      updatedProfile = data
      profileError = error
    } catch (error) {
      profileError = error
    }

    // STEP 6: Preserve the original rollback behavior.
    if (profileError || !updatedProfile) {
      if (authUpdated) {
        try {
          const rollback = {
            user_metadata: { name: previousName }
          }

          const { error: rollbackError } =
            await this.repository.updateAuthUser(
              account.authUserId,
              rollback
            )

          if (rollbackError) {
            console.error(
              'Profile Auth rollback failed:',
              rollbackError.code || rollbackError.message
            )
          }
        } catch (rollbackError) {
          console.error(
            'Profile rollback unavailable:',
            rollbackError.code || rollbackError.name
          )
        }
      }

      console.error(
        'Profile database update failed:',
        profileError?.code || 'PROFILE_NOT_UPDATED'
      )

      throw new ProfileUpdateError(
        'Unable to save your profile. Try again or contact the front desk.',
        503
      )
    }

    // STEP 7: Return the successfully updated account.
    return this.service.applyUpdatedProfile(
      account,
      updatedProfile
    )
  }
}
