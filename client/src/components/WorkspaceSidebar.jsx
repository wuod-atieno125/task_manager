import { Link, useLocation } from 'react-router-dom'
import { FiAlertCircle, FiArchive, FiBarChart2, FiBell, FiCalendar, FiCheckSquare, FiSettings, FiSun, FiTarget } from 'react-icons/fi'
import appLogo from '../Images/logo.jpeg'

const destinations = [
  { to: '/today', label: 'Today', icon: FiSun },
  { to: '/dashboard', label: 'Dashboard', icon: FiBarChart2 },
  { to: '/tasks', label: 'My tasks', icon: FiCheckSquare },
  { to: '/calendar', label: 'Calendar', icon: FiCalendar },
  { to: '/reminder-list', label: 'Task reminders', icon: FiBell },
  { to: '/settings', label: 'Settings', icon: FiSettings },
  { to: '/overdue', label: 'Overdue recovery', icon: FiAlertCircle },
  { to: '/habits', label: 'Habits', icon: FiTarget },
  { to: '/history', label: 'History & bin', icon: FiArchive },
]

function WorkspaceSidebar() {
  const { pathname } = useLocation()
  const isActive = (to) => pathname === to
    || (to === '/dashboard' && pathname === '/')
    || (to === '/settings' && pathname.startsWith('/settings'))

  return (
    <aside className="workspace-sidebar" aria-label="Workspace navigation">
      <Link className="workspace-sidebar-brand" to="/" aria-label="Jipange360 home">
        <img src={appLogo} alt="" />
        <span><strong>Jipange</strong><small>YOUR SPACE</small></span>
      </Link>
      <nav className="workspace-sidebar-desktop-nav" aria-label="Main navigation">
        <p className="workspace-sidebar-label">WORKSPACE</p>
        {destinations.map(({ to, label, icon: Icon }) => {
          const active = isActive(to)
          return (
            <Link key={to} className={active ? 'is-active' : undefined} to={to} aria-current={active ? 'page' : undefined} aria-label={label} title={label}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </Link>
          )
        })}
      </nav>
      <nav className="workspace-mobile-nav" aria-label="Mobile navigation">
        {destinations.map(({ to, label, icon: Icon }) => {
          const active = isActive(to)
          return (
            <Link key={to} className={active ? 'is-active' : undefined} to={to} aria-current={active ? 'page' : undefined} aria-label={label} title={label}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}

export default WorkspaceSidebar
