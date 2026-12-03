import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import { apiRequest } from '../services/api.js'

const SESSION_IDLE_MS = 10 * 60 * 1000
const SESSION_WARNING_MS = 60 * 1000
const HEARTBEAT_INTERVAL_MS = 2 * 60 * 1000

function SessionTimeout() {
  const { user, setUser, logout } = useAuth()
  const navigate = useNavigate()
  const [warningOpen, setWarningOpen] = useState(false)
  const [secondsRemaining, setSecondsRemaining] = useState(60)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const extendButtonRef = useRef(null)
  const lastActivityRef = useRef(0)
  const lastHeartbeatRef = useRef(0)
  const warningOpenRef = useRef(false)
  const endingRef = useRef(false)

  useEffect(() => {
    warningOpenRef.current = warningOpen
    if (warningOpen) extendButtonRef.current?.focus()
  }, [warningOpen])

  useEffect(() => {
    if (!user) {
      endingRef.current = false
      return undefined
    }

    lastActivityRef.current = Date.now()
    lastHeartbeatRef.current = Date.now()

    async function expireSession() {
      if (endingRef.current) return
      endingRef.current = true
      try {
        await logout()
      } catch {
        setUser(null)
      }
      setWarningOpen(false)
      setUser(null)
      navigate('/login', { replace: true, state: { sessionExpired: true } })
    }

    function recordActivity() {
      if (warningOpenRef.current || endingRef.current) return
      const now = Date.now()
      lastActivityRef.current = now

      if (now - lastHeartbeatRef.current >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatRef.current = now
        apiRequest('/auth/session/extend', { method: 'POST' }).catch(() => {
          setError('Your session could not be refreshed. Please extend it or sign in again.')
        })
      }
    }

    function updateIdleState() {
      const idleFor = Date.now() - lastActivityRef.current
      const remaining = SESSION_IDLE_MS - idleFor

      if (remaining <= 0) {
        void expireSession()
        return
      }

      if (remaining <= SESSION_WARNING_MS) {
        setSecondsRemaining(Math.ceil(remaining / 1000))
        setWarningOpen(true)
      }
    }

    const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'scroll']
    for (const eventName of activityEvents) {
      window.addEventListener(eventName, recordActivity, { passive: true })
    }
    const timerId = window.setInterval(updateIdleState, 1000)

    return () => {
      for (const eventName of activityEvents) {
        window.removeEventListener(eventName, recordActivity)
      }
      window.clearInterval(timerId)
    }
  }, [user, logout, navigate, setUser])

  async function extendSession() {
    setBusy(true)
    setError('')
    try {
      await apiRequest('/auth/session/extend', { method: 'POST' })
      const now = Date.now()
      lastActivityRef.current = now
      lastHeartbeatRef.current = now
      warningOpenRef.current = false
      endingRef.current = false
      setSecondsRemaining(60)
      setWarningOpen(false)
    } catch (requestError) {
      setError(requestError.message || 'Could not extend your session. Please sign in again.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setBusy(true)
    setError('')
    try {
      await logout()
      setWarningOpen(false)
      setUser(null)
      navigate('/login', { replace: true })
    } catch (requestError) {
      setError(requestError.message || 'Could not sign out. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!user || !warningOpen) return null

  return (
    <div className="session-timeout-backdrop">
      <section
        className="session-timeout-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="session-timeout-title"
        aria-describedby="session-timeout-description"
        onKeyDown={(event) => {
          if (event.key === 'Escape') void signOut()
        }}
      >
        <span className="session-timeout-icon" aria-hidden="true">!</span>
        <p className="session-timeout-eyebrow">SESSION TIMEOUT</p>
        <h2 id="session-timeout-title">Are you still there?</h2>
        <p id="session-timeout-description">
          You’ll be signed out in{' '}
          <strong aria-live="polite">
            {Math.floor(secondsRemaining / 60)}:{String(secondsRemaining % 60).padStart(2, '0')}
          </strong>{' '}
          due to inactivity. Extend your session to keep working.
        </p>
        {error && <p className="session-timeout-error" role="alert">{error}</p>}
        <div className="session-timeout-actions">
          <button type="button" className="session-timeout-signout" onClick={signOut} disabled={busy}>
            Sign out
          </button>
          <button ref={extendButtonRef} type="button" className="session-timeout-extend" onClick={extendSession} disabled={busy}>
            {busy ? 'Please wait…' : 'Extend session'}
          </button>
        </div>
      </section>
    </div>
  )
}

export default SessionTimeout
