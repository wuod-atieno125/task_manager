import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FiCamera, FiEye, FiEyeOff, FiLogOut, FiTrash2, FiUser } from 'react-icons/fi'
import { useAuth } from '../context/useAuth.js'
import { deleteAccount, updatePassword, updateProfile } from '../services/accountService.js'
import { isStrongPassword, passwordPolicyMessage } from '../services/passwordPolicy.js'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'
import { getNotificationSettings, updateNotificationSettings } from '../services/notificationSettingsService.js'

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
  const [passwordError, setPasswordError] = useState('')
  const [accessError, setAccessError] = useState('')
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
      .catch(() => {})
    return () => { active = false }
  }, [])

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
    if (!profile.name.trim() || !profile.email.trim()) {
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
      // Profile save errors stay text-free unless the image exceeds the size limit.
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
    try {
      await updateNotificationSettings(notificationSettings)
      setNotice('Notification preferences updated successfully.')
    } catch (requestError) {
      setAccessError(requestError.message || 'Could not update notification preferences.')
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
          <span className="account-topbar-label">Workspace <span aria-hidden="true">/</span> Account</span>
        </div>
        <header className="account-header">
          <div className="account-avatar" aria-hidden="true">
            {picture ? <img src={picture} alt="" /> : <FiUser />}
          </div>
          <div className="account-header-copy">
            <p className="account-eyebrow">ACCOUNT SETTINGS</p>
            <h1>Account settings</h1>
            <p>Manage the details connected to your workspace and keep your sign-in protected.</p>
          </div>
          <span className="account-header-badge">Personal workspace</span>
        </header>

        {notice && <p className="account-message account-success" role="status">{notice}</p>}

        <section className="account-card" aria-labelledby="profile-heading">
          <div className="account-card-heading"><div><h2 id="profile-heading">Profile details</h2><p>Update the name and email address associated with your account.</p></div></div>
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
          <form className="account-form" onSubmit={saveProfile}>
            <label htmlFor="account-name">Full name</label>
            <input id="account-name" autoComplete="name" value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} required />
            <label htmlFor="account-email">Email address</label>
            <input id="account-email" type="email" autoComplete="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} required />
            <label htmlFor="account-timezone">Timezone</label>
            <input id="account-timezone" list="timezone-options" value={profile.timezone} onChange={(event) => setProfile({ ...profile, timezone: event.target.value })} required />
            <datalist id="timezone-options">
              <option value="Africa/Nairobi" />
              <option value="UTC" />
              <option value="Europe/London" />
              <option value="America/New_York" />
              <option value="Asia/Dubai" />
            </datalist>
            <PasswordField id="profile-current-password" label={<>Current password <span className="account-optional-hint">(required to change email)</span></>} value={profile.currentPassword} onChange={(event) => setProfile({ ...profile, currentPassword: event.target.value })} autoComplete="current-password" />
            <button className="primary-button" type="submit" disabled={busyActions.profile}>{busyActions.profile ? 'Saving...' : 'Save profile'}</button>
          </form>
        </section>

        <section className="account-card" aria-labelledby="password-heading">
          <div className="account-card-heading"><div><h2 id="password-heading">Change password</h2><p>Use a unique password that meets the account security requirements.</p></div></div>
          <form className="account-form" onSubmit={savePassword}>
            <PasswordField id="current-password" label="Current password" autoComplete="current-password" value={passwords.current} onChange={(event) => setPasswords({ ...passwords, current: event.target.value })} required />
            <PasswordField id="new-password" label="New password" autoComplete="new-password" value={passwords.next} onChange={(event) => setPasswords({ ...passwords, next: event.target.value })} minLength={10} maxLength={72} required />
            <PasswordField id="confirm-password" label="Confirm new password" autoComplete="new-password" value={passwords.confirm} onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })} minLength={10} maxLength={72} required />
            {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
            <button className="primary-button" type="submit" disabled={busyActions.password}>{busyActions.password ? 'Updating…' : 'Update password'}</button>
          </form>
        </section>

        <section className="account-card" aria-labelledby="notifications-heading">
          <div className="account-card-heading">
            <div>
              <p className="account-eyebrow">NOTIFICATIONS</p>
              <h2 id="notifications-heading">Reminders and digests</h2>
              <p>Choose channels, quiet hours, reminder offsets, and the morning digest.</p>
            </div>
          </div>
          <form className="account-form notification-settings-form" onSubmit={saveNotificationSettings}>
            <label htmlFor="email-notifications">Email reminders</label>
            <input id="email-notifications" type="checkbox" checked={notificationSettings.email_enabled} onChange={(event) => setNotificationSettings((current) => ({ ...current, email_enabled: event.target.checked }))} />
            <label htmlFor="in-app-notifications">In-app reminders</label>
            <input id="in-app-notifications" type="checkbox" checked={notificationSettings.in_app_enabled} onChange={(event) => setNotificationSettings((current) => ({ ...current, in_app_enabled: event.target.checked }))} />
            <label htmlFor="quiet-start">Quiet hours start</label>
            <input id="quiet-start" type="time" value={notificationSettings.quiet_start} onChange={(event) => setNotificationSettings((current) => ({ ...current, quiet_start: event.target.value }))} />
            <label htmlFor="quiet-end">Quiet hours end</label>
            <input id="quiet-end" type="time" value={notificationSettings.quiet_end} onChange={(event) => setNotificationSettings((current) => ({ ...current, quiet_end: event.target.value }))} />
            <label htmlFor="digest-enabled">Daily digest</label>
            <input id="digest-enabled" type="checkbox" checked={notificationSettings.digest_enabled} onChange={(event) => setNotificationSettings((current) => ({ ...current, digest_enabled: event.target.checked }))} />
            <label htmlFor="digest-time">Digest time</label>
            <input id="digest-time" type="time" value={notificationSettings.digest_time} onChange={(event) => setNotificationSettings((current) => ({ ...current, digest_time: event.target.value }))} />
            <label htmlFor="reminder-offsets">Reminder offsets</label>
            <select
              id="reminder-offsets"
              multiple
              value={notificationSettings.default_offsets.map(String)}
              onChange={(event) => setNotificationSettings((current) => ({
                ...current,
                default_offsets: Array.from(event.target.selectedOptions, (option) => Number(option.value)),
              }))}
            >
              <option value="0">At due time</option>
              <option value="15">15 minutes before</option>
              <option value="60">1 hour before</option>
              <option value="1440">1 day before</option>
            </select>
            <button className="primary-button" type="submit" disabled={notificationBusy}>
              {notificationBusy ? 'Saving...' : 'Save preferences'}
            </button>
          </form>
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
