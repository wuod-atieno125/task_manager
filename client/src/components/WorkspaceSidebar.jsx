import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { FiAlertCircle, FiArchive, FiBarChart2, FiBell, FiCalendar, FiCheckSquare, FiLogOut, FiMenu, FiSettings, FiSun, FiTarget, FiX } from 'react-icons/fi'
import { useAuth } from '../context/useAuth.js'
import appLogo from '../Images/logo.jpeg'

const destinations = [
  { to: '/today', label: 'Today', icon: FiSun },
  { to: '/dashboard', label: 'Dashboard', icon: FiBarChart2 },
  { to: '/tasks', label: 'My tasks', icon: FiCheckSquare },
  { to: '/calendar', label: 'Calendar', icon: FiCalendar },
  { to: '/reminder-list', label: 'Task reminders', icon: FiBell },
  { to: '/overdue', label: 'Overdue recovery', icon: FiAlertCircle },
  { to: '/habits', label: 'Habits', icon: FiTarget },
  { to: '/history', label: 'History & bin', icon: FiArchive },
  { to: '/settings', label: 'Settings', icon: FiSettings },
]

function WorkspaceSidebar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const isActive = (to) => pathname === to
    || (to === '/dashboard' && pathname === '/')
    || (to === '/settings' && pathname.startsWith('/settings'))

  async function handleLogout() {
    setLoggingOut(true)
    setLogoutError('')
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch (error) {
      setLogoutError(error instanceof Error && error.message ? error.message : 'Could not log out. Please try again.')
    } finally {
      setLoggingOut(false)
    }
  }

  useEffect(() => {
    if (!mobileOpen) return undefined
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [mobileOpen])

  return (
    <>
      {mobileOpen && (
        <button
          className="workspace-sidebar-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={`workspace-sidebar${mobileOpen ? ' is-open' : ''}`} aria-label="Workspace navigation">
        <Link className="workspace-sidebar-brand" to="/" aria-label="Jipange360 home" onClick={() => setMobileOpen(false)}>
          <img src={appLogo} alt="" />
          <span><strong>Jipange</strong><small>YOUR SPACE</small></span>
        </Link>
        <button
          className="workspace-sidebar-mobile-toggle"
          type="button"
          aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={mobileOpen}
          aria-controls="workspace-sidebar-links"
          onClick={() => setMobileOpen((open) => !open)}
        >
          {mobileOpen ? <FiX aria-hidden="true" /> : <FiMenu aria-hidden="true" />}
        </button>
        <nav id="workspace-sidebar-links" className="workspace-sidebar-desktop-nav" aria-label="Main navigation">
          <p className="workspace-sidebar-label">WORKSPACE</p>
          {destinations.map(({ to, label, icon: Icon }) => {
            const active = isActive(to)
            return (
              <Link
                key={to}
                className={active ? 'is-active' : undefined}
                to={to}
                aria-current={active ? 'page' : undefined}
                aria-label={label}
                title={label}
                onClick={() => setMobileOpen(false)}
              >
                <Icon aria-hidden="true" /><span>{label}</span>
              </Link>
            )
          })}
          <button className="workspace-sidebar-logout" type="button" onClick={handleLogout} disabled={loggingOut}>
            <FiLogOut aria-hidden="true" />
            <span>{loggingOut ? 'Signing out…' : 'Log out'}</span>
          </button>
          {logoutError && <p className="workspace-sidebar-logout-error" role="alert">{logoutError}</p>}
        </nav>
      </aside>
    </>
  )
}

export default WorkspaceSidebar
