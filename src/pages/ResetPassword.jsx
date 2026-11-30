import { useEffect, useState } from 'react'
import { apiRequest } from '../utils/api'
import { MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH, passwordPolicy, passwordPolicyMessage } from '../../shared/passwordPolicy'
import PasswordToggle from '../components/PasswordToggle'
import Spinner from '../components/Spinner'
import './Login.css'

export default function ResetPassword({ navigate }) {
  const [tokenHash, setTokenHash] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('token_hash') || ''
  )
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [visible, setVisible] = useState({ password: false, confirmPassword: false })

  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.hash && !url.searchParams.has('code')) return
    url.hash = ''
    url.searchParams.delete('code')
    window.history.replaceState(window.history.state, '', url)
  }, [])

  const submit = async (event) => {
    event.preventDefault()
    if (pending || !tokenHash) return

    setError('')
    setMessage('')

    if (!passwordPolicy(password)) {
      setError(passwordPolicyMessage)
      return
    }

    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }

    setPending(true)

    try {
      const result = await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ tokenHash, password })
      })

      setMessage(result.message)
      setPassword('')
      setConfirmPassword('')
      setTokenHash('')
    } catch (cause) {
      setError(cause.message || 'Unable to reset your password.')
      if (cause.status === 401 || cause.status >= 500) {
        setTokenHash('')
        setPassword('')
        setConfirmPassword('')
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <main id="login">
      <section className="lform clay reset-page">
        <div className="fhead">
          <h2>{message ? 'Password updated' : 'Choose a new password'}</h2>
          {tokenHash && <p>{passwordPolicyMessage}</p>}
        </div>

        {error && <p className="err show" role="alert">{error}</p>}

        {!tokenHash && (
          <>
            {message && <p role="status">{message}</p>}
            {!message && !error && <p>This reset link is expired or incomplete.</p>}
            <button className="btn lbtn" type="button" onClick={() => navigate(message ? 'login' : 'forgot-password')}>
              {message ? 'Back to sign in' : 'Request a new link'}
            </button>
          </>
        )}

        {tokenHash && <form onSubmit={submit} aria-busy={pending}>
          <label className="auth-field">
            <span className="input-label">New password</span>
            <span className="inp">
              <input
                aria-label="New password"
                autoComplete="new-password"
                type={visible.password ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={MAX_PASSWORD_LENGTH}
                placeholder="New password"
                required
              />
              <PasswordToggle
                visible={visible.password}
                label="new password"
                disabled={pending}
                onToggle={() =>
                  setVisible((previous) => ({ ...previous, password: !previous.password }))
                }
              />
            </span>
          </label>

          <label className="auth-field">
            <span className="input-label">Confirm new password</span>
            <span className="inp">
              <input
                aria-label="Confirm new password"
                autoComplete="new-password"
                type={visible.confirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={MAX_PASSWORD_LENGTH}
                placeholder="Confirm new password"
                required
              />
              <PasswordToggle
                visible={visible.confirmPassword}
                label="confirm new password"
                disabled={pending}
                onToggle={() =>
                  setVisible((previous) => ({
                    ...previous,
                    confirmPassword: !previous.confirmPassword
                  }))
                }
              />
            </span>
          </label>

          <button className="btn lbtn" disabled={pending}>
            {pending && <Spinner />}
            {pending ? 'Updating...' : 'Update password'}
          </button>
        </form>}
      </section>
    </main>
  )
}
