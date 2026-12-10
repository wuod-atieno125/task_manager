import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FiBell, FiCamera, FiEye, FiEyeOff, FiLock, FiLogOut, FiTrash2, FiUser } from 'react-icons/fi'
import { useAuth } from '../context/useAuth.js'
import { deleteAccount, updatePassword, updateProfile } from '../services/accountService.js'
import { isStrongPassword, passwordPolicyMessage } from '../services/passwordPolicy.js'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'
import { getNotificationSettings, updateNotificationSettings } from '../services/notificationSettingsService.js'
import { timezoneOptions } from '../services/timezones.js'
import TimezoneSelect from '../components/TimezoneSelect.jsx'

function PasswordField({ id, label, value, onChange, autoComplete, required = false, minLength, maxLength, labelClassName = '', inputClassName = '', wrapperClassName = '' }) {
  const [visible, setVisible] = useState(false)

  return (
    <>
      <label className={labelClassName} htmlFor={id}>{label}</label>
      <div className={`account-password-wrap ${wrapperClassName}`.trim()}>
        <input
          className={`account-password-input ${inputClassName}`.trim()}
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={onChange}
          required={required}
          minLength={minLength}
          maxLength={maxLength}
        />
        <button
          className="account-password-toggle"
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={`${visible ? 'Hide' : 'Show'} ${typeof label === 'string' ? label.toLowerCase() : 'password'}`}
          aria-pressed={visible}
        >
          {visible ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
        </button>
      </div>
    </>
  )
}

function AccountPage() {
  const { user, setUser, logout } = useAuth()
  const navigate = useNavigate()
  const [profile, setProfile] = useState({
    name: user?.name || user?.username || '',
    email: user?.email || '',
    currentPassword: '',
    timezone: user?.timezone || 'Africa/Nairobi',
  })
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' })
  const [notice, setNotice] = useState('')
  const [profileError, setProfileError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [accessError, setAccessError] = useState('')
  const [notificationError, setNotificationError] = useState('')
  const [notificationLoadError, setNotificationLoadError] = useState('')
  const [showDelete, setShowDelete] = useState(false)
  const [busyActions, setBusyActions] = useState({ profile: false, password: false, logout: false, delete: false })
  const [picture, setPicture] = useState(user?.profile_picture || '')
  const [pictureError, setPictureError] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [notificationSettings, setNotificationSettings] = useState({
    email_enabled: true,
    in_app_enabled: true,
    quiet_start: '22:00',
    quiet_end: '06:00',
    digest_enabled: false,
    digest_time: '07:00',
    default_offsets: [0, 60],
  })
  const [notificationBusy, setNotificationBusy] = useState(false)
  const [notificationLoading, setNotificationLoading] = useState(true)
  const [notificationReloadKey, setNotificationReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    getNotificationSettings()
      .then((settings) => {
        if (active) setNotificationSettings({
          email_enabled: settings.email_enabled,
          in_app_enabled: settings.in_app_enabled,
          quiet_start: settings.quiet_start?.slice(0, 5) || '22:00',
          quiet_end: settings.quiet_end?.slice(0, 5) || '06:00',
          digest_enabled: settings.digest_enabled,
          digest_time: settings.digest_time?.slice(0, 5) || '07:00',
          default_offsets: settings.default_offsets || [0, 60],
        })
      })
      .catch((requestError) => {
        if (active) setNotificationLoadError(requestError.message || 'Could not load notification preferences.')
      })
      .finally(() => {
        if (active) setNotificationLoading(false)
      })
    return () => { active = false }
  }, [notificationReloadKey])

  function setActionBusy(action, busy) {
    setBusyActions((current) => ({ ...current, [action]: busy }))
  }

  function handlePictureChange(event) {
    const file = event.target.files?.[0]
    if (!file) return
    setPictureError('')
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      event.target.value = ''
      return
    }
    if (file.size > 1024 * 1024) {
      setPictureError('Profile picture must be 1 MB or smaller.')
      event.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = () => setPicture(String(reader.result || ''))
    reader.readAsDataURL(file)
  }

  async function saveProfile(event) {
    event.preventDefault()
    setNotice('')
    setProfileError('')
    if (!profile.name.trim() || !profile.email.trim()) {
      return
    }
    if (!timezoneOptions.some((option) => option.value === profile.timezone)) {
      setProfileError('Choose a valid timezone from the search results.')
      return
    }
    const hasProfileChanges =
      profile.name.trim() !== (user?.name || user?.username || '').trim() ||
      profile.email.trim().toLowerCase() !== (user?.email || '').trim().toLowerCase() ||
      profile.timezone !== (user?.timezone || 'Africa/Nairobi') ||
      (picture || null) !== (user?.profile_picture || null)
    if (!hasProfileChanges) return

    setActionBusy('profile', true)
    try {
      const updatedUser = await updateProfile({
        name: profile.name.trim(),
        email: profile.email.trim(),
        profilePicture: picture || null,
        currentPassword: profile.currentPassword,
        timezone: profile.timezone,
      })
      setUser(updatedUser)
      setProfile({ name: updatedUser.name, email: updatedUser.email, currentPassword: '', timezone: updatedUser.timezone || 'Africa/Nairobi' })
      setPicture(updatedUser.profile_picture || '')
      setNotice('Profile updated successfully.')
    } catch (requestError) {
      if (/picture.*1 mb|1 mb.*picture/i.test(requestError.message || '')) {
        setPictureError(requestError.message)
      }
      setProfileError(requestError.message || 'Could not update your profile.')
    } finally {
      setActionBusy('profile', false)
    }
  }

  async function savePassword(event) {
    event.preventDefault()
    setPasswordError('')
    setNotice('')
    if (!passwords.current) {
      setPasswordError('Enter your current password.')
      return
    }

    if (!isStrongPassword(passwords.next)) {
      setPasswordError(passwordPolicyMessage)
      return
    }
    if (passwords.next !== passwords.confirm) {
      setPasswordError('The new passwords do not match.')
      return
    }
    setActionBusy('password', true)
    try {
      await updatePassword({ currentPassword: passwords.current, newPassword: passwords.next })
      setPasswords({ current: '', next: '', confirm: '' })
      setNotice('Password updated successfully.')
    } catch (requestError) {
      setPasswordError(requestError.message || 'Could not update your password.')
    } finally {
      setActionBusy('password', false)
    }
  }

  async function saveNotificationSettings(event) {
    event.preventDefault()
    setNotificationBusy(true)
    setNotice('')
    setNotificationError('')
    try {
      await updateNotificationSettings(notificationSettings)
      setNotice('Notification preferences updated successfully.')
    } catch (requestError) {
      setNotificationError(requestError.message || 'Could not update notification preferences.')
    } finally {
      setNotificationBusy(false)
    }
  }

  async function handleLogout() {
    setActionBusy('logout', true)
    setAccessError('')
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch {
      setAccessError('Could not log out. Please try again.')
    } finally {
      setActionBusy('logout', false)
    }
  }

  async function handleDelete() {
    setActionBusy('delete', true)
    setAccessError('')
    try {
      await deleteAccount(deletePassword)
      setUser(null)
      navigate('/login', { replace: true })
    } catch (requestError) {
      setAccessError(requestError.message || 'Could not delete your account.')
    } finally {
      setActionBusy('delete', false)
    }
  }

  return (
    <main className="account-page workspace-page-layout">
      <WorkspaceSidebar />
      <div className="account-shell">
        <div className="account-topbar">
          <span className="account-topbar-label">WORKSPACE SETTINGS</span>
        </div>
        <header className="account-header">
          <div className="account-avatar" aria-hidden="true">
            {picture ? <img src={picture} alt="" /> : <FiUser />}
          </div>
          <div className="account-header-copy">
            <p className="account-eyebrow">PERSONAL WORKSPACE</p>
            <h1>Account settings</h1>
            <p>Keep your profile, reminders, and security preferences up to date.</p>
          </div>
          <span className="account-header-badge">Personal account</span>
        </header>

        {notice && <p className="account-message account-success" role="status">{notice}</p>}
        <nav className="account-section-nav" aria-label="Account settings sections">
          <a href="#profile-settings"><FiUser aria-hidden="true" /> Profile</a>
          <a href="#security-settings"><FiLock aria-hidden="true" /> Security</a>
          <a href="#notification-settings"><FiBell aria-hidden="true" /> Notifications</a>
        </nav>

        <section className="account-card" id="profile-settings" aria-labelledby="profile-heading">
          <div className="account-card-heading">
            <div>
              <p className="account-eyebrow">YOUR DETAILS</p>
              <h2 id="profile-heading">Profile information</h2>
              <p>Update how you appear in Jipange360 and how your local time is calculated.</p>
            </div>
          </div>
          <div className="profile-picture-row">
            <div className="profile-picture-preview" aria-label="Profile picture preview">
              {picture ? <img src={picture} alt="Selected profile" /> : <FiUser aria-hidden="true" />}
            </div>
            <div className="profile-picture-controls">
              <strong>Profile picture</strong>
              <p>PNG, JPEG, or WebP. Maximum file size: 1 MB.</p>
              <div className="profile-picture-actions">
                <input className="visually-hidden-input" id="profile-picture" type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePictureChange} />
                <label className="secondary-button profile-picture-button" htmlFor="profile-picture"><FiCamera aria-hidden="true" /> Upload picture</label>
                {picture && <button className="profile-picture-remove" type="button" onClick={() => { setPicture(''); setPictureError('') }}>Remove picture</button>}
              </div>
              {pictureError && <p className="profile-picture-error" role="alert">{pictureError}</p>}
            </div>
          </div>
          <form className="account-form account-profile-form" onSubmit={saveProfile}>
            <div className="account-field">
              <label htmlFor="account-name">Full name</label>
              <input id="account-name" autoComplete="name" value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} required />
            </div>
            <div className="account-field">
              <label htmlFor="account-email">Email address</label>
              <input id="account-email" type="email" autoComplete="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} required />
            </div>
            <div className="account-field">
              <label htmlFor="account-timezone">Timezone</label>
              <TimezoneSelect
                id="account-timezone"
                value={profile.timezone}
                onChange={(timezone) => setProfile((current) => ({ ...current, timezone }))}
                required
              />
              <small>Used for due dates, reminders, and quiet hours.</small>
            </div>
            <div className="account-field">
              <PasswordField id="profile-current-password" label={<>Current password <span className="account-optional-hint">(needed to change email)</span></>} value={profile.currentPassword} onChange={(event) => setProfile({ ...profile, currentPassword: event.target.value })} autoComplete="current-password" />
            </div>
            {profileError && <p className="form-error account-form-error" role="alert">{profileError}</p>}
            <button className="primary-button" type="submit" disabled={busyActions.profile}>{busyActions.profile ? 'Saving…' : 'Save profile'}</button>
          </form>
        </section>

        <section className="account-card" id="security-settings" aria-labelledby="password-heading">
          <div className="account-card-heading">
            <div>
              <p className="account-eyebrow">SIGN-IN PROTECTION</p>
              <h2 id="password-heading">Change password</h2>
              <p>Use at least 8 characters, including a letter, a number, and a symbol.</p>
            </div>
          </div>
          <form className="account-form account-password-form" onSubmit={savePassword}>
            <div className="account-field">
              <PasswordField id="current-password" label="Current password" autoComplete="current-password" value={passwords.current} onChange={(event) => setPasswords({ ...passwords, current: event.target.value })} required />
            </div>
            <div className="account-field">
              <PasswordField id="new-password" label="New password" autoComplete="new-password" value={passwords.next} onChange={(event) => setPasswords({ ...passwords, next: event.target.value })} minLength={8} maxLength={72} required />
            </div>
            <div className="account-field">
              <PasswordField id="confirm-password" label="Confirm new password" autoComplete="new-password" value={passwords.confirm} onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })} minLength={8} maxLength={72} required />
            </div>
            {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
            <button className="primary-button" type="submit" disabled={busyActions.password}>{busyActions.password ? 'Updating…' : 'Update password'}</button>
          </form>
        </section>

        <section className="account-card" id="notification-settings" aria-labelledby="notifications-heading">
          <div className="account-card-heading">
            <div>
              <p className="account-eyebrow">STAY IN THE LOOP</p>
              <h2 id="notifications-heading">Reminder preferences</h2>
              <p>Choose how and when Jipange360 should remind you.</p>
            </div>
          </div>
          {notificationLoading ? (
            <p className="account-settings-loading" role="status">Loading reminder preferences…</p>
          ) : notificationLoadError ? (
            <p className="account-settings-error" role="alert">
              {notificationLoadError}
              <button type="button" onClick={() => { setNotificationLoading(true); setNotificationLoadError(''); setNotificationReloadKey((key) => key + 1) }}>Try again</button>
            </p>
          ) : (
            <form className="notification-settings-form" onSubmit={saveNotificationSettings}>
              <div className="notification-channel-grid">
                <label className="notification-setting-row" htmlFor="email-notifications">
                  <span><strong>Email reminders</strong><small>Get task reminders in your inbox.</small></span>
                  <input id="email-notifications" type="checkbox" checked={notificationSettings.email_enabled} onChange={(event) => setNotificationSettings((current) => ({ ...current, email_enabled: event.target.checked }))} />
                </label>
                <label className="notification-setting-row" htmlFor="in-app-notifications">
                  <span><strong>In-app reminders</strong><small>See notifications in your workspace.</small></span>
                  <input id="in-app-notifications" type="checkbox" checked={notificationSettings.in_app_enabled} onChange={(event) => setNotificationSettings((current) => ({ ...current, in_app_enabled: event.target.checked }))} />
                </label>
                <label className="notification-setting-row" htmlFor="digest-enabled">
                  <span><strong>Daily digest</strong><small>A morning summary of due and overdue tasks.</small></span>
                  <input id="digest-enabled" type="checkbox" checked={notificationSettings.digest_enabled} onChange={(event) => setNotificationSettings((current) => ({ ...current, digest_enabled: event.target.checked }))} />
                </label>
              </div>
              <div className="account-notification-options">
                {notificationSettings.digest_enabled && (
                  <label className="account-field" htmlFor="digest-time">
                    <span>Digest time</span>
                    <input id="digest-time" type="time" value={notificationSettings.digest_time} onChange={(event) => setNotificationSettings((current) => ({ ...current, digest_time: event.target.value }))} />
                  </label>
                )}
                <label className="account-field" htmlFor="quiet-start">
                  <span>Quiet hours start</span>
                  <input id="quiet-start" type="time" value={notificationSettings.quiet_start} onChange={(event) => setNotificationSettings((current) => ({ ...current, quiet_start: event.target.value }))} />
                </label>
                <label className="account-field" htmlFor="quiet-end">
                  <span>Quiet hours end</span>
                  <input id="quiet-end" type="time" value={notificationSettings.quiet_end} onChange={(event) => setNotificationSettings((current) => ({ ...current, quiet_end: event.target.value }))} />
                </label>
                <fieldset className="account-offset-field">
                  <legend>Default reminder times</legend>
                  {[
                    [0, 'At due time'],
                    [15, '15 minutes before'],
                    [60, '1 hour before'],
                    [1440, '1 day before'],
                  ].map(([offset, label]) => (
                    <label key={offset}>
                      <input
                        type="checkbox"
                        checked={notificationSettings.default_offsets.map(Number).includes(offset)}
                        onChange={(event) => setNotificationSettings((current) => ({
                          ...current,
                          default_offsets: event.target.checked
                            ? [...new Set([...current.default_offsets.map(Number), offset])].sort((first, second) => first - second)
                            : current.default_offsets.map(Number).filter((value) => value !== offset),
                        }))}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </fieldset>
              </div>
              {notificationError && <p className="form-error" role="alert">{notificationError}</p>}
              <button className="primary-button" type="submit" disabled={notificationBusy || !notificationSettings.default_offsets.length}>
                {notificationBusy ? 'Saving…' : 'Save reminder preferences'}
              </button>
              {!notificationSettings.default_offsets.length && <p className="account-inline-hint" role="alert">Select at least one default reminder time.</p>}
            </form>
          )}
        </section>

        <section className="account-card account-actions-card" aria-labelledby="security-heading">
          <div className="account-card-heading"><div><p className="account-eyebrow">SECURITY</p><h2 id="security-heading">Account access</h2><p>End your current session or permanently remove your account and associated tasks.</p></div></div>
          <div className="account-access-actions">
            <button className="secondary-button" type="button" onClick={handleLogout} disabled={busyActions.logout}><FiLogOut aria-hidden="true" /> {busyActions.logout ? 'Signing out…' : 'Log out'}</button>
            <button className="danger-button" type="button" onClick={() => { setAccessError(''); setShowDelete(true) }}><FiTrash2 aria-hidden="true" /> Delete account</button>
          </div>
          {accessError && !showDelete && <p className="form-error account-access-error" role="alert">{accessError}</p>}
        </section>
      </div>

      {showDelete && <div className="delete-dialog-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowDelete(false) }}>
        <section className="delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="account-delete-title" aria-describedby="account-delete-description">
          <h2 id="account-delete-title">Remove this account?</h2>
          <p id="account-delete-description">This action permanently deletes your account and associated tasks. Enter your password to confirm deletion.</p>
          <PasswordField id="delete-account-password" label="Current password" labelClassName="account-delete-password-label" inputClassName="account-delete-password" wrapperClassName="account-delete-password-wrap" autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} />
          {accessError && <p className="form-error" role="alert">{accessError}</p>}
          <div className="delete-dialog-actions"><button className="secondary-button" type="button" disabled={busyActions.delete} onClick={() => { setShowDelete(false); setDeletePassword(''); setAccessError('') }}>Cancel</button><button className="delete-confirm-button" type="button" disabled={busyActions.delete || !deletePassword} onClick={handleDelete}>{busyActions.delete ? 'Deleting…' : 'Delete account'}</button></div>
        </section>
      </div>}
    </main>
  )
}

export default AccountPage
