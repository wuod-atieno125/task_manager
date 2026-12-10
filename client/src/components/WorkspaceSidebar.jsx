import { Link, useLocation } from 'react-router-dom'
import { FiBarChart2, FiBell, FiCalendar, FiCheckSquare, FiMoreHorizontal, FiSun, FiTarget, FiUser } from 'react-icons/fi'
import appLogo from '../Images/logo.jpeg'

const destinations = [
  { to: '/today', label: 'Today', icon: FiSun },
  { to: '/dashboard', label: 'Dashboard', icon: FiBarChart2 },
  { to: '/tasks', label: 'My tasks', icon: FiCheckSquare },
  { to: '/calendar', label: 'Calendar', icon: FiCalendar },
  { to: '/reminders', label: 'Reminders', icon: FiBell },
  { to: '/habits', label: 'Habits', icon: FiTarget },
  { to: '/account', label: 'Account', icon: FiUser },
]

const mobileDestinations = [
  { to: '/today', label: 'Today', icon: FiSun },
  { to: '/tasks', label: 'Tasks', icon: FiCheckSquare },
  { to: '/calendar', label: 'Calendar', icon: FiCalendar },
  { to: '/habits', label: 'Habits', icon: FiTarget },
  { to: '/account', label: 'More', icon: FiMoreHorizontal },
]

function WorkspaceSidebar() {
  const { pathname } = useLocation()

  return (
    <aside className="workspace-sidebar" aria-label="Workspace navigation">
      <Link className="workspace-sidebar-brand" to="/" aria-label="Jipange360 home">
        <img src={appLogo} alt="" />
        <span><strong>Jipange</strong><small>YOUR SPACE</small></span>
      </Link>
      <nav className="workspace-sidebar-desktop-nav" aria-label="Main navigation">
        <p className="workspace-sidebar-label">WORKSPACE</p>
        {destinations.map(({ to, label, icon: Icon }) => {
          const active = pathname === to
            || (label === 'Today' && pathname === '/')
            || (label === 'Reminders' && pathname === '/reminder-list')
          return (
            <Link key={to} className={active ? 'is-active' : undefined} to={to} aria-current={active ? 'page' : undefined} aria-label={label} title={label}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </Link>
          )
        })}
      </nav>
      <nav className="workspace-mobile-nav" aria-label="Mobile navigation">
        {mobileDestinations.map(({ to, label, icon: Icon }) => {
          const active = pathname === to || (label === 'More' && ['/reminders', '/reminder-list', '/overdue'].includes(pathname))
          return (
            <Link key={label} className={active ? 'is-active' : undefined} to={to} aria-current={active ? 'page' : undefined} aria-label={label}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}

export default WorkspaceSidebar
