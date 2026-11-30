
export class ProfileUpdateError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'ProfileUpdateError'
    this.status = status
  }
}

export class ProfileUpdateService {
  constructor({ validAccountInput }) {
    this.validAccountInput = validAccountInput
  }

  validateRequest(body) {
    if (body?.password) {
      throw new ProfileUpdateError(
        'Use the Change Password form to update your password.',
        400
      )
    }
  }

  prepare(account, body) {
    if (!account) {
      throw new ProfileUpdateError(
        'Account not found.',
        404
      )
    }

    if (body?.email !== undefined &&
        String(body.email).trim().toLowerCase() !== account.email.trim().toLowerCase()) {
      throw new ProfileUpdateError('Use Change email to verify a new login email.', 400)
    }

    const input = this.validAccountInput({
      ...account,
      name: body?.name === undefined ? account.name : body.name,
      phone: body?.phone === undefined ? account.phone : body.phone,
      firstName: body?.firstName,
      lastName: body?.lastName,
      surname: body?.surname
    })

    if (input.error) {
      throw new ProfileUpdateError(input.error, 400)
    }

    const previousName = account.name
    const nameChanged = input.name !== previousName

    return {
      input,
      previousName,
      needsAuthUpdate: nameChanged
    }
  }

  buildAuthUpdates(input) {
    return {
      user_metadata: { name: input.name }
    }
  }

  applyUpdatedProfile(account, profile) {
    Object.assign(account, {
      name: profile.name,
      email: profile.email,
      phone: profile.phone_number || ''
    })

    return account
  }
}
