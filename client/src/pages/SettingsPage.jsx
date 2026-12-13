import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { FiCamera, FiEye, FiEyeOff, FiLogOut, FiTrash2, FiUser } from 'react-icons/fi'
import { useAuth } from '../context/useAuth.js'
import { deleteAccount, updatePassword, updateProfile } from '../services/accountService.js'
import { apiRequest } from '../services/api.js'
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

async function createCroppedPicture(source, cropX, cropY, zoom) {
  const image = new Image()
  await new Promise((resolve, reject) => {
    image.onload = resolve
    image.onerror = () => reject(new Error('Could not read the selected image.'))
    image.src = source
  })
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('The selected file is not a valid image.')

  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Your browser could not crop this image.')

  const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight) * zoom
  const width = image.naturalWidth * scale
  const height = image.naturalHeight * scale
  context.fillStyle = '#fff'
  context.fillRect(0, 0, size, size)
  context.drawImage(image, (size - width) * cropX / 100, (size - height) * cropY / 100, width, height)

  for (const quality of [0.86, 0.76, 0.66, 0.56]) {
    const cropped = canvas.toDataURL('image/jpeg', quality)
    const encoded = cropped.split(',')[1] || ''
    const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0
    if (encoded.length * 3 / 4 - padding <= 1024 * 1024) return cropped
  }
  throw new Error('The cropped picture is too large. Choose a smaller image and try again.')
}

function SettingsPage() {
  const { user, setUser, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [profile, setProfile] = useState({
    name: user?.name || user?.username || '',
    email: user?.pending_email || user?.email || '',
    currentPassword: '',
    timezone: user?.timezone || 'Africa/Nairobi',
  })
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' })
  const [notice, setNotice] = useState('')
  const [profileError, setProfileError] = useState('')
  const [emailVerificationCode, setEmailVerificationCode] = useState('')
  const [emailVerificationError, setEmailVerificationError] = useState('')
  const [emailVerificationBusy, setEmailVerificationBusy] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [accessError, setAccessError] = useState('')
  const [notificationError, setNotificationError] = useState('')
  const [notificationLoadError, setNotificationLoadError] = useState('')
  const [showDelete, setShowDelete] = useState(false)
  const [busyActions, setBusyActions] = useState({ profile: false, password: false, logout: false, delete: false })
  const [picture, setPicture] = useState(user?.profile_picture || '')
  const [pictureError, setPictureError] = useState('')
  const [cropSource, setCropSource] = useState('')
  const [cropPosition, setCropPosition] = useState({ x: 50, y: 50 })
  const [cropZoom, setCropZoom] = useState(1)
  const [cropBusy, setCropBusy] = useState(false)
  const [cropDragging, setCropDragging] = useState(false)
  const cropDragRef = useRef(null)
  const pictureInputRef = useRef(null)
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
    if (!location.hash) return
    document.getElementById(location.hash.slice(1))?.scrollIntoView()
  }, [location.hash])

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
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setPictureError('')
    setCropSource('')
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setPictureError('Choose a PNG, JPEG, or WebP image.')
      input.value = ''
      return
    }
    if (file.size > 1024 * 1024) {
      setPictureError('Profile picture must be 1 MB or smaller.')
      input.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setPictureError('Could not read the selected image.')
        input.value = ''
        return
      }
      setCropSource(reader.result)
      setCropPosition({ x: 50, y: 50 })
      setCropZoom(1)
    }
    reader.onerror = () => {
      setPictureError('Could not read the selected image.')
      input.value = ''
    }
    reader.readAsDataURL(file)
  }

  async function applyPictureCrop() {
    if (!cropSource) return
    setCropBusy(true)
    setPictureError('')
    try {
      setPicture(await createCroppedPicture(cropSource, cropPosition.x, cropPosition.y, cropZoom))
      setCropSource('')
      if (pictureInputRef.current) pictureInputRef.current.value = ''
    } catch (cropError) {
      setPictureError(cropError.message || 'Could not crop the selected image.')
    } finally {
      setCropBusy(false)
    }
  }

  function startCropDrag(event) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    cropDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      position: cropPosition,
    }
    setCropDragging(true)
  }

  function moveCrop(event) {
    const drag = cropDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = drag.position.x - ((event.clientX - drag.startX) / bounds.width) * 100
    const y = drag.position.y - ((event.clientY - drag.startY) / bounds.height) * 100
    setCropPosition({
      x: Math.max(0, Math.min(100, x)),
      y: Math.max(0, Math.min(100, y)),
    })
  }

  function endCropDrag(event) {
    if (cropDragRef.current?.pointerId !== event.pointerId) return
    cropDragRef.current = null
    setCropDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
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
      profile.email.trim().toLowerCase() !== (user?.pending_email || user?.email || '').trim().toLowerCase() ||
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
      setProfile({ name: updatedUser.name, email: updatedUser.pending_email || updatedUser.email, currentPassword: '', timezone: updatedUser.timezone || 'Africa/Nairobi' })
      setPicture(updatedUser.profile_picture || '')
      setNotice(updatedUser.pending_email
        ? 'Profile updated. Verify the new email address to complete the change.'
        : 'Profile updated successfully.')
    } catch (requestError) {
      if (/picture.*1 mb|1 mb.*picture/i.test(requestError.message || '')) {
        setPictureError(requestError.message)
      }
      setProfileError(requestError.message || 'Could not update your profile.')
    } finally {
      setActionBusy('profile', false)
    }
  }

  async function verifyPendingEmail(event) {
    event.preventDefault()
    setEmailVerificationError('')
    if (!/^\d{6}$/.test(emailVerificationCode)) {
      setEmailVerificationError('Enter the six-digit verification code.')
      return
    }

    setEmailVerificationBusy(true)
    try {
      const response = await apiRequest('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email: user.pending_email, code: emailVerificationCode }),
      })
      setUser(response.data.user)
      setProfile((current) => ({
        ...current,
        email: response.data.user.email,
        currentPassword: '',
      }))
      setEmailVerificationCode('')
      setNotice('Your new email address has been verified.')
    } catch (requestError) {
      setEmailVerificationError(requestError.message || 'Could not verify the new email address.')
    } finally {
      setEmailVerificationBusy(false)
    }
  }

  async function resendPendingEmailCode() {
    setEmailVerificationError('')
    setEmailVerificationBusy(true)
    try {
      const response = await apiRequest('/auth/verification/resend', {
        method: 'POST',
        body: JSON.stringify({ email: user.pending_email }),
      })
      setNotice(response.message || 'A new verification code was sent.')
    } catch (requestError) {
      setEmailVerificationError(requestError.message || 'Could not resend the verification code.')
    } finally {
      setEmailVerificationBusy(false)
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
            <p className="account-eyebrow">ONE PLACE FOR YOUR PREFERENCES</p>
            <h1>Settings</h1>
            <p>Manage your profile, account security, and reminder preferences.</p>
          </div>
          <span className="account-header-badge">Personal workspace</span>
        </header>

        {notice && <p className="account-message account-success" role="status">{notice}</p>}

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
              <p>PNG, JPEG, or WebP, up to 1 MB. Crop your image before saving.</p>
              <div className="profile-picture-actions">
                <input ref={pictureInputRef} className="visually-hidden-input" id="profile-picture" type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePictureChange} />
                <label className="secondary-button profile-picture-button" htmlFor="profile-picture"><FiCamera aria-hidden="true" /> Upload picture</label>
                {picture && <button className="profile-picture-remove" type="button" onClick={() => { setPicture(''); setCropSource(''); setPictureError('') }}>Remove picture</button>}
              </div>
              {pictureError && <p className="profile-picture-error" role="alert">{pictureError}</p>}
            </div>
          </div>
          {cropSource && (
            <section className="profile-picture-cropper" aria-labelledby="profile-picture-crop-heading">
              <div className="profile-picture-crop-content">
                <div
                  className={`profile-picture-crop-preview${cropDragging ? ' is-dragging' : ''}`}
                  role="group"
                  aria-label="Drag the picture to adjust its crop"
                  onPointerDown={startCropDrag}
                  onPointerMove={moveCrop}
                  onPointerUp={endCropDrag}
                  onPointerCancel={endCropDrag}
                >
                  <img
                    src={cropSource}
                    alt="Preview of the profile picture crop"
                    draggable="false"
                    style={{
                      objectPosition: `${cropPosition.x}% ${cropPosition.y}%`,
                      transform: `scale(${cropZoom})`,
                    }}
                  />
                </div>
                <div className="profile-picture-crop-controls">
                  <h3 id="profile-picture-crop-heading">Crop your picture</h3>
                  <p>Drag the picture in the circular preview, or adjust the sliders.</p>
                  <label>
                    Zoom
                    <input type="range" min="1" max="3" step="0.01" value={cropZoom} onChange={(event) => setCropZoom(Number(event.target.value))} />
                  </label>
                  <label>
                    Horizontal position
                    <input type="range" min="0" max="100" value={cropPosition.x} onChange={(event) => setCropPosition((current) => ({ ...current, x: Number(event.target.value) }))} />
                  </label>
                  <label>
                    Vertical position
                    <input type="range" min="0" max="100" value={cropPosition.y} onChange={(event) => setCropPosition((current) => ({ ...current, y: Number(event.target.value) }))} />
                  </label>
                  <div className="profile-picture-crop-actions">
                    <button className="secondary-button" type="button" onClick={() => { setCropSource(''); setPictureError(''); if (pictureInputRef.current) pictureInputRef.current.value = '' }}>Cancel</button>
                    <button className="primary-button" type="button" onClick={applyPictureCrop} disabled={cropBusy}>{cropBusy ? 'Cropping…' : 'Use crop'}</button>
                  </div>
                </div>
              </div>
            </section>
          )}
          <form className="account-form account-profile-form" onSubmit={saveProfile}>
            <div className="account-field">
              <label htmlFor="account-name">Full name</label>
              <input id="account-name" autoComplete="name" value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} required />
            </div>
            <div className="account-field">
              <label htmlFor="account-email">Email address</label>
              <input id="account-email" type="email" autoComplete="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} required />
              {user?.pending_email && <small>A verification code was sent to this address. Your current email remains active until you verify it.</small>}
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
          {user?.pending_email && (
            <form className="account-form account-profile-form" onSubmit={verifyPendingEmail}>
              <div className="account-field">
                <label htmlFor="pending-email-verification-code">Verification code for {user.pending_email}</label>
                <input
                  id="pending-email-verification-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={emailVerificationCode}
                  onChange={(event) => setEmailVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                />
              </div>
              {emailVerificationError && <p className="form-error account-form-error" role="alert">{emailVerificationError}</p>}
              <div className="account-form-actions">
                <button className="primary-button" type="submit" disabled={emailVerificationBusy || emailVerificationCode.length !== 6}>
                  {emailVerificationBusy ? 'Verifying…' : 'Verify new email'}
                </button>
                <button className="secondary-button" type="button" onClick={resendPendingEmailCode} disabled={emailVerificationBusy}>
                  Resend code
                </button>
              </div>
            </form>
          )}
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

        <section className="account-card" id="reminder-settings" aria-labelledby="notifications-heading">
          <div className="account-card-heading">
            <div>
              <p className="account-eyebrow">TASK FOLLOW-UPS</p>
              <h2 id="notifications-heading">Reminders &amp; notifications</h2>
              <p>Choose your delivery channels, digest schedule, quiet hours, and default reminder times.</p>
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
              <div className="notification-settings-grid">
                <section className="notification-preference-panel" aria-labelledby="notification-delivery-heading">
                  <div className="notification-preference-heading">
                    <span>DELIVERY</span>
                    <h3 id="notification-delivery-heading">Choose your channels</h3>
                    <p>Turn task reminders on or off for each destination.</p>
                  </div>
                  <div className="notification-channel-list">
                    <label className="notification-setting-row" htmlFor="email-notifications">
                      <span><strong>Email reminders</strong><small>Receive task updates in your inbox.</small></span>
                      <input id="email-notifications" type="checkbox" checked={notificationSettings.email_enabled} onChange={(event) => setNotificationSettings((current) => ({ ...current, email_enabled: event.target.checked }))} />
                    </label>
                    <label className="notification-setting-row" htmlFor="in-app-notifications">
                      <span><strong>In-app reminders</strong><small>Show alerts in your workspace.</small></span>
                      <input id="in-app-notifications" type="checkbox" checked={notificationSettings.in_app_enabled} onChange={(event) => setNotificationSettings((current) => ({ ...current, in_app_enabled: event.target.checked }))} />
                    </label>
                  </div>
                </section>

                <section className="notification-preference-panel" aria-labelledby="notification-timing-heading">
                  <div className="notification-preference-heading">
                    <span>TIMING</span>
                    <h3 id="notification-timing-heading">Set your schedule</h3>
                    <p>Quiet hours use the timezone saved in your profile.</p>
                  </div>
                  <label className="notification-setting-row notification-digest-toggle" htmlFor="digest-enabled">
                    <span><strong>Daily digest</strong><small>A morning summary of due and overdue tasks.</small></span>
                    <input id="digest-enabled" type="checkbox" checked={notificationSettings.digest_enabled} onChange={(event) => setNotificationSettings((current) => ({ ...current, digest_enabled: event.target.checked }))} />
                  </label>
                  <div className="notification-time-grid">
                    {notificationSettings.digest_enabled && (
                      <label className="notification-time-field" htmlFor="digest-time">
                        <span>Send digest at</span>
                        <input id="digest-time" type="time" value={notificationSettings.digest_time} onChange={(event) => setNotificationSettings((current) => ({ ...current, digest_time: event.target.value }))} />
                      </label>
                    )}
                    <label className="notification-time-field" htmlFor="quiet-start">
                      <span>Quiet hours start</span>
                      <input id="quiet-start" type="time" value={notificationSettings.quiet_start} onChange={(event) => setNotificationSettings((current) => ({ ...current, quiet_start: event.target.value }))} />
                    </label>
                    <label className="notification-time-field" htmlFor="quiet-end">
                      <span>Quiet hours end</span>
                      <input id="quiet-end" type="time" value={notificationSettings.quiet_end} onChange={(event) => setNotificationSettings((current) => ({ ...current, quiet_end: event.target.value }))} />
                    </label>
                  </div>
                </section>

                <section className="notification-preference-panel notification-defaults-panel" aria-labelledby="notification-defaults-heading">
                  <div className="notification-preference-heading">
                    <span>NEW TASKS</span>
                    <h3 id="notification-defaults-heading">Default reminder times</h3>
                    <p>Choose when reminders are added to tasks you create.</p>
                  </div>
                  <fieldset className="notification-offset-options">
                    <legend className="visually-hidden">Default reminder times</legend>
                    {[
                      [0, 'At due time'],
                      [15, '15 minutes before'],
                      [60, '1 hour before'],
                      [1440, '1 day before'],
                    ].map(([offset, label]) => (
                      <label className="notification-offset-option" key={offset}>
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
                </section>
              </div>
              {notificationError && <p className="form-error" role="alert">{notificationError}</p>}
              <div className="notification-settings-footer">
                <p>These defaults apply to new tasks and can be changed anytime.</p>
                <button className="primary-button" type="submit" disabled={notificationBusy || !notificationSettings.default_offsets.length}>
                  {notificationBusy ? 'Saving…' : 'Save preferences'}
                </button>
              </div>
              {!notificationSettings.default_offsets.length && <p className="account-inline-hint" role="alert">Select at least one default reminder time.</p>}
            </form>
          )}
        </section>

        <section className="account-card account-actions-card" id="account-access-settings" aria-labelledby="security-heading">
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

export default SettingsPage
