import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  FiCheck,
  FiEye,
  FiEyeOff,
  FiLock,
  FiMail,
  FiUser,
} from 'react-icons/fi'
import { apiRequest } from '../services/api.js'
import { useAuth } from '../context/useAuth.js'
import { isStrongPassword, passwordPolicyMessage } from '../services/passwordPolicy.js'
import { getBrowserTimezone, timezoneOptions } from '../services/timezones.js'
import TimezoneSelect from '../components/TimezoneSelect.jsx'
import { updateNotificationSettings } from '../services/notificationSettingsService.js'

const passwordRequirements = [
  { label: '8+ characters', passes: (password) => password.length >= 8 },
  { label: 'A letter', passes: (password) => /[A-Za-z]/.test(password) },
  { label: 'A number', passes: (password) => /\d/.test(password) },
  { label: 'A symbol', passes: (password) => /[^A-Za-z0-9\s]/.test(password) },
]

const reminderOffsets = [
  { value: 1440, label: '1 day before' },
  { value: 60, label: '1 hour before' },
  { value: 15, label: '15 minutes before' },
  { value: 0, label: 'At due time' },
]

function RegisterPage() {
  const navigate = useNavigate()
  const { setUser } = useAuth()
  const [step, setStep] = useState(1)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [timezone, setTimezone] = useState(getBrowserTimezone())
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [verifyError, setVerifyError] = useState('')
  const [verifyLoading, setVerifyLoading] = useState(false)
  const [verificationCode, setVerificationCode] = useState('')
  const [resendLoading, setResendLoading] = useState(false)
  const [verificationMessage, setVerificationMessage] = useState('')
  const [reminderError, setReminderError] = useState('')
  const [reminderLoading, setReminderLoading] = useState(false)
  const [reminderSettings, setReminderSettings] = useState({
    email_enabled: true,
    in_app_enabled: true,
    quiet_start: '22:00',
    quiet_end: '06:00',
    digest_enabled: true,
    digest_time: '07:00',
    default_offsets: [0, 60],
  })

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
    if (!timezoneOptions.some((option) => option.value === timezone)) {
      setError('Choose a valid timezone from the search results.')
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

      setEmail(response.data.email)
      setVerificationCode('')
      setVerifyError('')
      setVerificationMessage(response.message || 'We sent a six-digit verification code to your email address.')
      setStep(2)
    } catch (requestError) {
      setError(requestError.message || 'Registration failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleVerifyCode(event) {
    event.preventDefault()
    setVerifyError('')
    if (!/^\d{6}$/.test(verificationCode)) {
      setVerifyError('Enter the six-digit code from your email.')
      return
    }

    setVerifyLoading(true)
    try {
      const response = await apiRequest('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email, code: verificationCode }),
      })
      setUser(response.data.user)
      setVerificationCode('')
      setStep(3)
    } catch (requestError) {
      setVerifyError(requestError.message || 'Could not verify this code. Request a new one and try again.')
    } finally {
      setVerifyLoading(false)
    }
  }

  async function handleResendVerification() {
    setResendLoading(true)
    setVerifyError('')
    setVerificationMessage('')
    setVerificationCode('')
    try {
      const response = await apiRequest('/auth/verification/resend', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
      setVerificationMessage(response.message || 'If your account needs verification, a new code has been sent.')
    } catch (requestError) {
      setVerifyError(requestError.message || 'Could not resend the verification link.')
    } finally {
      setResendLoading(false)
    }
  }

  async function handleSaveReminders(event) {
    event.preventDefault()
    setReminderLoading(true)
    setReminderError('')
    try {
      await updateNotificationSettings(reminderSettings)
      navigate('/today', { replace: true })
    } catch (requestError) {
      setReminderError(requestError.message || 'Could not save your reminder preferences.')
    } finally {
      setReminderLoading(false)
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
              {['Account', 'Verify email', 'Reminders'].map((label, index) => {
                const stepNumber = index + 1
                return (
                  <li
                    className={stepNumber === step ? 'is-current' : stepNumber < step ? 'is-complete' : undefined}
                    aria-current={stepNumber === step ? 'step' : undefined}
                    key={label}
                  >
                    <span>{stepNumber < step ? <FiCheck aria-hidden="true" /> : stepNumber}</span> {label}
                  </li>
                )
              })}
            </ol>

            <h1 id="register-heading">
              {step === 1 ? 'Create your account' : step === 2 ? 'Verify your email' : 'Set up your reminders'}
            </h1>
            <p className="auth-card-intro">
              {step === 1
                ? 'Create an account to start organizing your day.'
                : step === 2
                  ? `Confirm ${email} to protect your account and continue.`
                  : 'Choose how Jipange360 should keep you on track. You can change these anytime.'}
            </p>

            {step === 1 && <form onSubmit={handleSubmit}>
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
                  minLength={8}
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
              <TimezoneSelect
                id="register-timezone"
                value={timezone}
                onChange={setTimezone}
                required
              />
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
            </form>}

            {step === 2 && (
              <section className="register-step-panel" aria-live="polite">
                <span className="register-step-icon"><FiMail aria-hidden="true" /></span>
                <h2>Check your inbox</h2>
                <p>Enter the six-digit code sent to <strong>{email}</strong>. The code expires in 10 minutes.</p>
                <form className="register-code-form" onSubmit={handleVerifyCode}>
                  <label htmlFor="register-verification-code">Verification code</label>
                  <input
                    id="register-verification-code"
                    className="register-code-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={verificationCode}
                    onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    aria-describedby="register-code-help"
                    required
                  />
                  <small id="register-code-help">Enter all six digits from the email.</small>
                  {verifyError && <p className="form-error register-error" role="alert">{verifyError}</p>}
                  <button className="primary-button register-submit" type="submit" disabled={verifyLoading || verificationCode.length !== 6}>
                    {verifyLoading ? 'Verifying…' : 'Verify email'}
                  </button>
                </form>
                {verificationMessage && <p className="register-step-message" role="status">{verificationMessage}</p>}
                <button className="register-text-button" type="button" onClick={handleResendVerification} disabled={resendLoading || verifyLoading}>
                  {resendLoading ? 'Sending new code…' : 'Resend code'}
                </button>
                <button className="register-text-button" type="button" onClick={() => { setStep(1); setEmail(''); setVerifyError(''); setVerificationMessage('') }} disabled={resendLoading || verifyLoading}>
                  Use a different email
                </button>
              </section>
            )}

            {step === 3 && (
              <form className="register-reminder-form" onSubmit={handleSaveReminders}>
                <p className="register-reminder-intro"><FiCheck aria-hidden="true" /> Email verified. Your account is ready.</p>
                <label className="register-reminder-option">
                  <span><strong>Email reminders</strong><small>Get upcoming task reminders by email.</small></span>
                  <input type="checkbox" checked={reminderSettings.email_enabled} onChange={(event) => setReminderSettings((current) => ({ ...current, email_enabled: event.target.checked }))} />
                </label>
                <label className="register-reminder-option">
                  <span><strong>In-app reminders</strong><small>See notifications in your workspace.</small></span>
                  <input type="checkbox" checked={reminderSettings.in_app_enabled} onChange={(event) => setReminderSettings((current) => ({ ...current, in_app_enabled: event.target.checked }))} />
                </label>
                <label className="register-reminder-option">
                  <span><strong>Daily digest</strong><small>Get a morning summary of your tasks.</small></span>
                  <input type="checkbox" checked={reminderSettings.digest_enabled} onChange={(event) => setReminderSettings((current) => ({ ...current, digest_enabled: event.target.checked }))} />
                </label>
                {reminderSettings.digest_enabled && (
                  <label className="register-reminder-time" htmlFor="register-digest-time">
                    Morning digest time
                    <input id="register-digest-time" type="time" value={reminderSettings.digest_time} onChange={(event) => setReminderSettings((current) => ({ ...current, digest_time: event.target.value }))} />
                  </label>
                )}
                <fieldset className="register-reminder-fieldset">
                  <legend>Quiet hours</legend>
                  <p>Do not send reminders during these hours.</p>
                  <div className="register-quiet-hours">
                    <label htmlFor="register-quiet-start">Start<input id="register-quiet-start" type="time" value={reminderSettings.quiet_start} onChange={(event) => setReminderSettings((current) => ({ ...current, quiet_start: event.target.value }))} /></label>
                    <label htmlFor="register-quiet-end">End<input id="register-quiet-end" type="time" value={reminderSettings.quiet_end} onChange={(event) => setReminderSettings((current) => ({ ...current, quiet_end: event.target.value }))} /></label>
                  </div>
                </fieldset>
                <fieldset className="register-reminder-fieldset">
                  <legend>Task reminder timing</legend>
                  <div className="register-reminder-offsets">
                    {reminderOffsets.map(({ value, label }) => (
                      <label key={value}>
                        <input
                          type="checkbox"
                          checked={reminderSettings.default_offsets.includes(value)}
                          onChange={(event) => setReminderSettings((current) => ({
                            ...current,
                            default_offsets: event.target.checked
                              ? [...new Set([...current.default_offsets, value])].sort((a, b) => b - a)
                              : current.default_offsets.filter((offset) => offset !== value),
                          }))}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                {reminderError && <p className="form-error register-error" role="alert">{reminderError}</p>}
                <button className="primary-button register-submit" type="submit" disabled={reminderLoading}>
                  {reminderLoading ? 'Saving preferences…' : 'Save preferences and continue'}
                </button>
              </form>
            )}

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
