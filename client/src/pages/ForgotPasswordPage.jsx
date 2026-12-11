import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../services/api.js'

function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await apiRequest('/auth/password/forgot', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
      setSent(true)
    } catch (requestError) {
      setError(requestError.message || 'Could not request a recovery code. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page recovery-page">
      <section className="auth-card" aria-labelledby="forgot-password-heading">
        <h1 id="forgot-password-heading">Forgot your password?</h1>
        {sent ? (
          <>
            <p className="auth-card-intro" role="status">
              If an account exists for that email, a six-digit recovery code has been sent.
              The code expires in five minutes.
            </p>
            <Link
              className="primary-button recovery-link-button"
              to="/reset-password"
              state={{ email: email.trim().toLowerCase() }}
            >
              Enter recovery code
            </Link>
          </>
        ) : (
          <>
            <p className="auth-card-intro">
              Enter your account email and we&apos;ll send a six-digit recovery code.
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
              {error && <p className="form-error" role="alert">{error}</p>}
              <button className="primary-button" type="submit" disabled={loading}>
                {loading ? 'Sending code...' : 'Send recovery code'}
              </button>
            </form>
          </>
        )}
        <p className="auth-footer"><Link to="/login">Back to sign in</Link></p>
      </section>
    </main>
  )
}

export default ForgotPasswordPage
