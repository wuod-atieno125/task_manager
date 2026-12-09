import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  FiCheck,
  FiEye,
  FiEyeOff,
  FiGlobe,
  FiLock,
  FiMail,
  FiUser,
} from 'react-icons/fi'
import { apiRequest } from '../services/api.js'
import { useAuth } from '../context/useAuth.js'
import { isStrongPassword, passwordPolicyMessage } from '../services/passwordPolicy.js'
import { getBrowserTimezone, timezoneOptions } from '../services/timezones.js'

const passwordRequirements = [
  { label: '10+ characters', passes: (password) => password.length >= 10 },
  { label: 'A letter', passes: (password) => /[A-Za-z]/.test(password) },
  { label: 'A number', passes: (password) => /\d/.test(password) },
  { label: 'A symbol', passes: (password) => /[^A-Za-z0-9\s]/.test(password) },
]

function RegisterPage() {
  const navigate = useNavigate()
  const { setUser } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [timezone, setTimezone] = useState(getBrowserTimezone())
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const passedRequirements = passwordRequirements.filter(({ passes }) => passes(password)).length
  const passwordStrength = password.length === 0
    ? 'Add a password'
    : isStrongPassword(password)
      ? 'Strong'
      : passedRequirements >= 3
        ? 'Almost there'
        : 'Needs work'

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (!isStrongPassword(password)) {
      setError(passwordPolicyMessage)
      return
    }
    if (!termsAccepted) {
      setError('Please agree to the Terms and Privacy Policy to create your account.')
      return
    }

    setLoading(true)
    try {
      const response = await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, timezone, termsAccepted }),
      })

      setUser(response.data.user)
      navigate('/', { replace: true })
    } catch (requestError) {
      setError(requestError.message || 'Registration failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page register-page">
      <div className="auth-shell">
        <div className="auth-layout">
          <aside className="auth-aside register-aside" aria-label="Jipange360 benefits">
            <Link className="register-brand" to="/" aria-label="Jipange360 home">
              <span className="register-brand-mark" aria-hidden="true"><FiCheck /></span>
              <span>Jipange360</span>
            </Link>

            <div className="register-aside-main">
              <h2>Never miss what matters.</h2>
              <p>Plan your day, get reminders by email, and always know what to do next.</p>

              <div className="register-preview">
                <div className="register-preview-top">
                  <span className="register-reminder-pill">Reminder</span>
                  <span>4:00 PM</span>
                </div>
                <strong>Submit CAT 2 assignment</strong>
                <span className="register-preview-due">Due today at 5:00 PM</span>
                <div className="register-preview-actions" aria-hidden="true">
                  <span>Complete</span>
                  <span>Snooze 1h</span>
                </div>
              </div>

              <div className="register-plan-preview">
                <span>Today&apos;s plan</span>
                <div className="register-plan-progress" aria-hidden="true"><span /></div>
                <span>3h 55m planned of 4h</span>
              </div>
            </div>

            <ul className="register-benefits">
              <li><FiCheck aria-hidden="true" /> Reminders work even when your browser is closed</li>
              <li><FiCheck aria-hidden="true" /> Choose your channels, quiet hours, and what is shared</li>
              <li><FiCheck aria-hidden="true" /> Automatic sign-out after 10 minutes of inactivity</li>
            </ul>
          </aside>

          <section className="auth-card register-card" aria-labelledby="register-heading">
            <ol className="register-steps" aria-label="Account setup steps">
              <li className="is-current" aria-current="step"><span>1</span> Account</li>
              <li><span>2</span> Verify email</li>
              <li><span>3</span> Reminders</li>
            </ol>

            <h1 id="register-heading">Create your account</h1>
            <p className="auth-card-intro">Free to start. Set up your first reminder in under a minute.</p>

            <form onSubmit={handleSubmit}>
              <label htmlFor="register-name">Full name</label>
              <div className="register-input-wrap">
                <FiUser aria-hidden="true" />
                <input
                  id="register-name"
                  name="name"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  minLength={2}
                  maxLength={40}
                  autoComplete="name"
                  required
                />
              </div>

              <label htmlFor="register-email">Email</label>
              <div className="register-input-wrap">
                <FiMail aria-hidden="true" />
                <input
                  id="register-email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <label htmlFor="register-password">Password</label>
              <div className="register-input-wrap register-password-wrap">
                <FiLock aria-hidden="true" />
                <input
                  id="register-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={10}
                  maxLength={72}
                  aria-describedby="password-strength password-requirements"
                  required
                />
                <button
                  className="register-password-toggle"
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
                  <span>{showPassword ? 'Hide' : 'Show'}</span>
                </button>
              </div>

              <div className="register-password-strength" id="password-strength" aria-live="polite">
                <div className="register-strength-bars" aria-hidden="true">
                  {passwordRequirements.map(({ label }, index) => (
                    <span
                      className={index < passedRequirements ? 'is-filled' : ''}
                      key={label}
                    />
                  ))}
                </div>
                <span className={isStrongPassword(password) ? 'is-strong' : ''}>{passwordStrength}</span>
              </div>
              <ul className="register-password-requirements" id="password-requirements">
                {passwordRequirements.map(({ label, passes }) => {
                  const passed = passes(password)
                  return (
                    <li className={passed ? 'is-passed' : ''} key={label}>
                      <FiCheck aria-hidden="true" />
                      <span>{label}</span>
                    </li>
                  )
                })}
              </ul>

              <label htmlFor="register-timezone">Timezone</label>
              <div className="register-input-wrap register-select-wrap">
                <FiGlobe aria-hidden="true" />
                <select
                  id="register-timezone"
                  name="timezone"
                  value={timezone}
                  onChange={(event) => setTimezone(event.target.value)}
                  required
                >
                  {timezoneOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <p className="register-timezone-help">
                Used for due times, reminders, and quiet hours. You can change it later.
              </p>

              <label className="register-consent">
                <input
                  type="checkbox"
                  name="termsAccepted"
                  checked={termsAccepted}
                  onChange={(event) => setTermsAccepted(event.target.checked)}
                  required
                />
                <span>
                  I agree to the <strong>Terms</strong> and <strong>Privacy Policy</strong>.
                  Email reminders are optional and can be managed later.
                </span>
              </label>

              {error && <p className="form-error register-error" role="alert">{error}</p>}

              <button className="primary-button register-submit" type="submit" disabled={loading}>
                {loading ? 'Creating account...' : 'Create account'}
              </button>
            </form>

            <p className="auth-footer register-footer">
              Already have an account? <Link to="/login">Sign in</Link>
            </p>
          </section>
        </div>
      </div>
    </main>
  )
}

export default RegisterPage
