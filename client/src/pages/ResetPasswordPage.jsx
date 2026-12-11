import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { apiRequest } from '../services/api.js'

function ResetPasswordPage() {
  const location = useLocation()
  const [email, setEmail] = useState(location.state?.email || '')
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (newPassword !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }
    setLoading(true)
    try {
      await apiRequest('/auth/password/reset', {
        method: 'POST',
        body: JSON.stringify({ email, code, newPassword }),
      })
      setComplete(true)
    } catch (requestError) {
      setError(requestError.message || 'Could not reset your password. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page recovery-page">
      <section className="auth-card" aria-labelledby="reset-password-heading">
        <h1 id="reset-password-heading">
          {complete ? 'Password updated' : 'Reset your password'}
        </h1>
        {complete ? (
          <>
            <p className="auth-card-intro" role="status">
              Your password has been changed. Sign in with your new password.
            </p>
            <Link className="primary-button recovery-link-button" to="/login">
              Back to sign in
            </Link>
          </>
        ) : (
          <>
            <p className="auth-card-intro">
              Enter the six-digit code from your email and choose a new password.
              The code expires five minutes after it was sent.
            </p>
            <form onSubmit={handleSubmit}>
              <label htmlFor="recovery-email">Email</label>
              <input
                id="recovery-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
              <label htmlFor="recovery-code">Six-digit recovery code</label>
              <input
                id="recovery-code"
                name="code"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
              <label htmlFor="new-password">New password</label>
              <input
                id="new-password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
              <label htmlFor="confirm-password">Confirm new password</label>
              <input
                id="confirm-password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
              <p className="recovery-password-hint">
                Use 8-72 characters, including a letter, a number, and a symbol.
              </p>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button className="primary-button" type="submit" disabled={loading}>
                {loading ? 'Updating password...' : 'Update password'}
              </button>
            </form>
            <p className="auth-footer">
              Need a new code? <Link to="/forgot-password">Request another</Link>
            </p>
          </>
        )}
      </section>
    </main>
  )
}

export default ResetPasswordPage
