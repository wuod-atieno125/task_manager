import { Link, useLocation } from 'react-router-dom'
import { FiBell, FiBarChart2, FiCalendar, FiCheckSquare, FiTarget, FiUser } from 'react-icons/fi'
import appLogo from '../Images/logo.jpeg'

const destinations = [
  { to: '/dashboard', label: 'Dashboard', icon: FiBarChart2 },
  { to: '/tasks', label: 'My tasks', icon: FiCheckSquare },
  { to: '/calendar', label: 'Calendar', icon: FiCalendar },
  { to: '/reminders', label: 'Reminders', icon: FiBell },
  { to: '/habits', label: 'Habits', icon: FiTarget },
  { to: '/account', label: 'Account', icon: FiUser },
]

function WorkspaceSidebar() {
  const { pathname } = useLocation()

  return (
    <aside className="workspace-sidebar" aria-label="Workspace navigation">
      <Link className="workspace-sidebar-brand" to="/" aria-label="Daily Task Manager home">
        <img src={appLogo} alt="" />
      </Link>
      <nav aria-label="Main navigation">
        {destinations.map(({ to, label, icon: Icon }) => {
          const active = pathname === to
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
