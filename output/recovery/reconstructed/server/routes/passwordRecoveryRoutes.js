import { PasswordRecoveryService, PasswordRecoveryWorkflowError } from '../services/PasswordRecoveryService.js'
import { PasswordRecoveryRepository } from '../repositories/PasswordRecoveryRepository.js'
import { PasswordRecoveryWorkflow } from '../services/PasswordRecoveryWorkflow.js'

export function registerPasswordRecoveryRoutes(app, { rateLimit, emailPattern, passwordPolicy, passwordPolicyMessage, supabase, createAuthClient, clientUrl }) {
  const passwordRecoveryWorkflow = new PasswordRecoveryWorkflow({
    service: new PasswordRecoveryService({ emailPattern, passwordPolicy, passwordPolicyMessage }),
    repository: new PasswordRecoveryRepository({ supabase, createAuthClient }),
    clientUrl
  })

  app.post('/api/auth/forgot-password', rateLimit({ max: 5 }), async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      return res.json(await passwordRecoveryWorkflow.forgotPassword(req.body))
    } catch (error) {
      if (error instanceof PasswordRecoveryWorkflowError) {
        return res.status(error.status).json({ message: error.message })
      }
      console.error('Forgot-password request failed:', error.code || error.name)
      return res.status(500).json({
        message: 'Unable to process your request. Please try again.'
      })
    }
  })

  app.post('/api/auth/reset-password/session', rateLimit({ max: 10 }), (_req, res) => {
    res.set('Cache-Control', 'no-store').status(410).json({
      message: 'This reset link has expired. Request a new one.'
    })
  })

  app.post('/api/auth/reset-password', rateLimit({ max: 10 }), async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      return res.json(await passwordRecoveryWorkflow.resetPassword(req.body))
    } catch (error) {
      if (error instanceof PasswordRecoveryWorkflowError) {
        return res.status(error.status).json({ message: error.message })
      }
      console.error('Password reset failed:', error.code || error.name)
      return res.status(500).json({
        message: 'Unable to reset your password. Please try again.'
      })
    }
  })



}
