export class PasswordRecoveryWorkflowError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'PasswordRecoveryWorkflowError'
    this.status = status
  }
}

/** Pure input rules for the three existing password-recovery routes. */
export class PasswordRecoveryService {
  constructor({ emailPattern, passwordPolicy, passwordPolicyMessage }) {
    this.emailPattern = emailPattern
    this.passwordPolicy = passwordPolicy
    this.passwordPolicyMessage = passwordPolicyMessage
  }

  normalizedEmail(body) {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    return email.length <= 254 && this.emailPattern.test(email) ? email : null
  }

  requireRecoveryHash(body) {
    const tokenHash = typeof body?.tokenHash === 'string' ? body.tokenHash : ''
    if (!/^[A-Za-z0-9_-]{16,256}$/.test(tokenHash)) {
      throw new PasswordRecoveryWorkflowError(
        'Your reset link is invalid or expired. Request a new one.',
        401
      )
    }
    return tokenHash
  }

  requirePassword(body) {
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!this.passwordPolicy(password)) {
      throw new PasswordRecoveryWorkflowError(this.passwordPolicyMessage, 400)
    }
    return password
  }
}
