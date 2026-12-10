
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FiCheck, FiLock, FiMail } from 'react-icons/fi'
import { apiRequest } from '../services/api.js'
import { useAuth } from '../context/useAuth.js'
import appLogo from '../Images/logo.jpeg'

function LoginPage() {
  const navigate = useNavigate()
  const { setUser } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()

    setError('')
    setLoading(true)

    try {
      const response = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
        }),
      })

      setUser(response.data.user)
      navigate('/today', { replace: true })
    } catch (err) {
      setError(err.message || 'Login failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page login-page">
      <div className="auth-shell">
      <div className="auth-layout">
      <aside className="auth-aside" aria-label="About your workspace">
        <Link className="auth-aside-brand" to="/" aria-label="Jipange360 home"><img src={appLogo} alt="" /><span>Jipange360</span></Link>
        <div className="auth-aside-copy">
          <h2>Never miss what matters.</h2>
          <p>Plan your day, get reminders by email and in-app, and always know what to do next.</p>
          <div className="login-reminder-preview">
            <div className="login-reminder-preview-top"><span>Reminder</span><time>4:00 PM</time></div>
            <strong>Submit CAT 2 assignment</strong>
            <small>Due today at 5:00 PM</small>
            <div className="login-reminder-preview-actions" aria-hidden="true"><span>Complete</span><span>Snooze 1h</span></div>
          </div>
          <div className="login-plan-preview">
            <span>Today&apos;s plan</span>
            <div><i /></div>
            <small>3h 55m planned of 4h</small>
          </div>
        </div>
        <ul className="auth-aside-benefits" aria-label="Workspace benefits">
          <li><FiCheck aria-hidden="true" /> Reminders work even when your browser is closed</li>
          <li><FiCheck aria-hidden="true" /> Choose channels, quiet hours, and what is shared</li>
          <li><FiCheck aria-hidden="true" /> Automatic sign-out after 10 minutes of inactivity</li>
        </ul>
        <span className="auth-aside-orbit auth-aside-orbit-one" aria-hidden="true" />
        <span className="auth-aside-orbit auth-aside-orbit-two" aria-hidden="true" />
      </aside>
      <section className="auth-card">
        <h1 className="login-heading">Welcome back</h1>
        <p className="auth-card-intro">Sign in to see your plan for today.</p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="email">Email</label>
          <div className="login-input-wrap">
            <FiMail aria-hidden="true" />
            <input
              id="email"
              name="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <label htmlFor="password">Password</label>
          <div className="password-field">
            <FiLock className="login-password-icon" aria-hidden="true" />
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
            <button
              className="password-toggle"
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button
            className="primary-button"
            type="submit"
            disabled={loading}
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="auth-footer login-recovery-link">
          <Link to="/forgot-password">Forgot your password?</Link>
        </p>
        <div className="login-create-account">
          <span>New to Jipange360?</span>
          <Link to="/register">Create a free account</Link>
        </div>
        <p className="login-security-note"><FiLock aria-hidden="true" /> For your security, you are signed out after 10 minutes of inactivity. We warn you one minute before.</p>
      </section>
      </div>
      </div>
    </main>
  )
}

export default LoginPage
