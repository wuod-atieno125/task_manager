import { useEffect, useState } from 'react'
import { FiArrowRight, FiBell, FiCalendar, FiCheckCircle, FiClock, FiList, FiRefreshCw } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'
import { useAuth } from '../context/useAuth.js'
import { getNotificationSettings, updateNotificationSettings } from '../services/notificationSettingsService.js'

const reminderOptions = [
  { minutes: 0, label: 'At due time' },
  { minutes: 15, label: '15 minutes before' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 1440, label: '1 day before' },
]

function ReminderSettingsPage() {
  const { user } = useAuth()
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    getNotificationSettings()
      .then((response) => {
        if (!active) return
        setSettings({
          email_enabled: response.email_enabled,
          in_app_enabled: response.in_app_enabled,
          quiet_start: response.quiet_start?.slice(0, 5) || '22:00',
          quiet_end: response.quiet_end?.slice(0, 5) || '06:00',
          digest_enabled: response.digest_enabled,
          digest_time: response.digest_time?.slice(0, 5) || '07:00',
          default_offsets: response.default_offsets || [0, 60],
        })
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Could not load reminder settings.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [reloadKey])

  function changeSetting(key, value) {
    setSettings((current) => ({ ...current, [key]: value }))
    setNotice('')
  }

  function toggleOffset(offset) {
    const currentOffsets = settings.default_offsets.map(Number)
    const nextOffsets = currentOffsets.includes(offset)
      ? currentOffsets.filter((value) => value !== offset)
      : [...currentOffsets, offset]
    changeSetting('default_offsets', nextOffsets.sort((first, second) => first - second))
  }

  async function saveSettings(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const saved = await updateNotificationSettings(settings)
      setSettings((current) => ({
        ...current,
        ...saved,
        quiet_start: saved.quiet_start?.slice(0, 5) || current.quiet_start,
        quiet_end: saved.quiet_end?.slice(0, 5) || current.quiet_end,
        digest_time: saved.digest_time?.slice(0, 5) || current.digest_time,
      }))
      setNotice('Reminder preferences saved.')
    } catch (requestError) {
      setError(requestError.message || 'Could not save reminder preferences.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="reminder-settings-page workspace-page-layout">
      <WorkspaceSidebar />
      <div className="reminder-settings-shell">
        <header className="reminder-settings-heading">
          <div className="reminder-settings-icon"><FiBell aria-hidden="true" /></div>
          <div>
            <p>YOUR WORKSPACE</p>
            <h1>Reminders</h1>
          </div>
        </header>

        {error && (
          <div className="reminder-settings-message is-error" role="alert">
            <span>{error}</span>
            {!settings && <button type="button" onClick={() => { setLoading(true); setError(''); setReloadKey((key) => key + 1) }}>Try again</button>}
          </div>
        )}
        {notice && <p className="reminder-settings-message is-success" role="status">{notice}</p>}
        {loading ? (
          <p className="reminder-settings-loading" role="status">Loading your reminder preferences…</p>
        ) : settings ? (
          <form className="reminder-settings-form" onSubmit={saveSettings}>
            <section className="reminder-settings-card" aria-labelledby="email-settings-heading">
              <h2 id="email-settings-heading">Email</h2>
              <label className="reminder-setting-row" htmlFor="email-enabled">
                <span><strong>Email reminders</strong><small>Complete or snooze reminders from your email</small></span>
                <input id="email-enabled" type="checkbox" checked={settings.email_enabled} onChange={(event) => changeSetting('email_enabled', event.target.checked)} />
              </label>
              <label className="reminder-setting-row" htmlFor="digest-enabled">
                <span><strong>Daily digest at {settings.digest_time}</strong><small>Due today, overdue, and your top 3 tasks</small></span>
                <input id="digest-enabled" type="checkbox" checked={settings.digest_enabled} onChange={(event) => changeSetting('digest_enabled', event.target.checked)} />
              </label>
              {settings.digest_enabled && (
                <label className="reminder-time-row" htmlFor="digest-time">
                  <span>Send digest at</span>
                  <input id="digest-time" type="time" value={settings.digest_time} onChange={(event) => changeSetting('digest_time', event.target.value)} />
                </label>
              )}
            </section>

            <section className="reminder-settings-card" aria-labelledby="in-app-settings-heading">
              <h2 id="in-app-settings-heading">In-app</h2>
              <label className="reminder-setting-row" htmlFor="in-app-enabled">
                <span><strong>In-app reminders</strong><small>Show reminders in your Jipange360 workspace</small></span>
                <input id="in-app-enabled" type="checkbox" checked={settings.in_app_enabled} onChange={(event) => changeSetting('in_app_enabled', event.target.checked)} />
              </label>
            </section>

            <section className="reminder-settings-card reminder-defaults-card" aria-labelledby="reminder-defaults-heading">
              <h2 id="reminder-defaults-heading">Default reminders</h2>
              <fieldset>
                <legend className="visually-hidden">Choose when default reminders are sent</legend>
                {reminderOptions.map(({ minutes, label }) => (
                  <label key={minutes} className="reminder-offset-option">
                    <input type="checkbox" checked={settings.default_offsets.map(Number).includes(minutes)} onChange={() => toggleOffset(minutes)} />
                    <span>{label}</span>
                  </label>
                ))}
              </fieldset>
              <label className="reminder-time-row" htmlFor="quiet-hours-start">
                <span>Quiet hours start</span>
                <input id="quiet-hours-start" type="time" value={settings.quiet_start} onChange={(event) => changeSetting('quiet_start', event.target.value)} />
              </label>
              <label className="reminder-time-row" htmlFor="quiet-hours-end">
                <span>Quiet hours end</span>
                <input id="quiet-hours-end" type="time" value={settings.quiet_end} onChange={(event) => changeSetting('quiet_end', event.target.value)} />
              </label>
              <div className="reminder-time-row">
                <span>Timezone</span>
                <strong>{user?.timezone || 'Africa/Nairobi'}</strong>
              </div>
            </section>

            <p className="reminder-session-note">
              For your security, you are signed out after 10 minutes of inactivity. A warning shows one minute before.
            </p>
            <div className="reminder-settings-actions">
              <button className="primary-button" type="submit" disabled={saving || !settings.default_offsets.length}>
                {saving ? 'Saving…' : 'Save preferences'}
              </button>
              {!settings.default_offsets.length && <span role="alert">Choose at least one reminder time.</span>}
            </div>
          </form>
        ) : null}

        <nav className="reminder-settings-links" aria-label="Reminder tools">
          <Link to="/reminder-list"><FiList aria-hidden="true" /> Task reminders <FiArrowRight aria-hidden="true" /></Link>
          <Link to="/overdue"><FiRefreshCw aria-hidden="true" /> Overdue recovery <FiArrowRight aria-hidden="true" /></Link>
          <Link to="/calendar"><FiCalendar aria-hidden="true" /> Calendar <FiArrowRight aria-hidden="true" /></Link>
          <span><FiClock aria-hidden="true" /> Quiet hours apply in your account timezone</span>
          <span><FiCheckCircle aria-hidden="true" /> Email and in-app channels are supported</span>
        </nav>
      </div>
    </main>
  )
}

export default ReminderSettingsPage
