
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiAlertCircle, FiArrowUpRight, FiBarChart2, FiBell, FiCalendar, FiCheckCircle, FiClock, FiDollarSign, FiRepeat, FiSun, FiTarget, FiTrendingUp, FiUser, FiZap } from 'react-icons/fi';
import { getDashboard } from '../services/dashboardService';
import { useAuth } from '../context/useAuth.js';
import appLogo from '../Images/logo.jpeg'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'

function formatDueDate(value) {
  const dateOnly = value instanceof Date
    ? value.toISOString().slice(0, 10)
    : String(value || '').slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return 'Date unavailable';

  const date = new Date(`${dateOnly}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return date.toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Nairobi',
  });
}

function getDueStatus(task) {
  if (task.status === 'completed') return { label: 'Completed', kind: 'completed' }
  const dueDate = String(task.due_date || '').slice(0, 10)
  if (!dueDate) return { label: 'No due date', kind: 'no-date' }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  const today = `${values.year}-${values.month}-${values.day}`
  if (dueDate < today) return { label: 'Overdue', kind: 'overdue' }
  if (dueDate === today) return { label: 'Due today', kind: 'today' }
  return { label: 'Upcoming', kind: 'upcoming' }
}

function TaskList({ tasks, emptyMessage }) {
  if (tasks.length === 0) {
    return <p className="dashboard-empty">{emptyMessage}</p>;
  }

  return (
    <ul className="dashboard-task-list">
      {tasks.map((task) => {
        const dueStatus = getDueStatus(task)
        return (
        <li key={task.id} className="dashboard-task-item">
          <span className="dashboard-task-marker" aria-hidden="true"><FiCheckCircle /></span>
          <div className="dashboard-task-copy">
            <strong>{task.title}</strong>
            {task.description && <p>{task.description}</p>}
          </div>
          <div className="dashboard-task-meta">
            <span className={`dashboard-priority priority-${String(task.priority || 'medium').toLowerCase()}`}>{task.priority || 'Medium'}</span>
            <span className={`dashboard-status-chip dashboard-status-${dueStatus.kind}`}>{dueStatus.label}</span>
            <time dateTime={String(task.due_date || '').slice(0, 10)}>{formatDueDate(task.due_date)}</time>
          </div>
        </li>
        )
      })}
    </ul>
  );
}

function DashboardPage({ embedded = false }) {
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      try {
        const data = await getDashboard();

        if (active) {
          setDashboard(data);
          setError('');
        }
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load dashboard data.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadDashboard();

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <main className={`dashboard-page${embedded ? ' dashboard-page-embedded' : ''}`}>
        <div className="dashboard-frame"><div className="dashboard-canvas dashboard-state-panel"><p role="status">Loading your dashboard...</p></div></div>
      </main>
    );
  }

  if (error) {
    return (
      <main className={`dashboard-page${embedded ? ' dashboard-page-embedded' : ''}`}>
        <div className="dashboard-frame"><div className="dashboard-canvas dashboard-state-panel">
          <h1>Dashboard</h1>
          <p role="alert">{error}</p>
          <button type="button" onClick={() => window.location.reload()}>Try again</button>
        </div></div>
      </main>
    );
  }

  const stats = dashboard.stats;

  const statisticCards = [
    { label: 'Total tasks', value: stats.total_tasks, detail: 'Tasks in your workspace', icon: <FiBarChart2 aria-hidden="true" />, tone: 'blue' },
    { label: 'Completed', value: stats.completed_tasks, detail: 'Successfully completed', icon: <FiCheckCircle aria-hidden="true" />, tone: 'coral' },
    { label: 'Pending', value: stats.pending_tasks, detail: 'Awaiting completion', icon: <FiClock aria-hidden="true" />, tone: 'lavender' },
    { label: 'Overdue', value: stats.overdue_tasks, detail: 'Past their due date', icon: <FiAlertCircle aria-hidden="true" />, tone: 'rose' },
  ];
  const planningTools = [
    { title: 'Today plan', description: 'Build a realistic day around your highest-priority work.', icon: FiSun, to: '/' },
    { title: 'Quick capture', description: 'Turn a short note into a task with a due date and estimate.', icon: FiZap, to: '/tasks#quick-capture-heading' },
    { title: 'Smart reminders', description: 'Review overdue tasks and what needs attention next.', icon: FiBell, to: '/reminder-list' },
    { title: 'Habits & focus', description: 'Track routines and protect time for focused work.', icon: FiTarget, to: '/habits' },
    { title: 'Templates & routines', description: 'Start from a template or create a recurring task.', icon: FiRepeat, to: '/tasks#productivity-heading' },
    { title: 'Cash obligations', description: 'Track upcoming payments and mark them as paid.', icon: FiDollarSign, to: '/tasks#productivity-heading' },
  ];
  const todayLabel = new Date().toLocaleDateString('en-KE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Nairobi',
  });
  const firstName = user?.name?.trim().split(/\s+/)[0] || user?.username || 'there';
  const currentHour = Number(new Intl.DateTimeFormat('en-KE', {
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Africa/Nairobi',
  }).format(new Date()));
  const greeting = currentHour < 12 ? 'Good morning' : currentHour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <main className={`dashboard-page${embedded ? ' dashboard-page-embedded' : ''}`}>
      <div className="dashboard-frame">
        <WorkspaceSidebar />
        <div className="dashboard-canvas">
          <header className="dashboard-header dashboard-header-hero">
            <div className="dashboard-welcome">
              <Link className="dashboard-brand" to="/" aria-label="Jipange360 home">
                <img className="app-brand-logo" src={appLogo} alt="" />
                <span>Jipange360</span>
              </Link>
              <p className="dashboard-eyebrow"><FiCalendar aria-hidden="true" /> <span>{todayLabel}</span></p>
              <h1>{greeting}, {firstName}!</h1>
              <p className="dashboard-description">A clear view of today’s priorities, progress, and what deserves your attention next.</p>
            </div>
            <div className="dashboard-header-side">
              <div className="dashboard-welcome-profile">
                <Link className="dashboard-welcome-avatar" to="/settings#profile-settings" aria-label="Open settings">
                  {user?.profile_picture
                    ? <img src={user.profile_picture} alt={`${user?.name || user?.username || 'Your'} profile`} />
                    : <FiUser aria-hidden="true" />}
                </Link>
                <div className="dashboard-welcome-profile-copy">
                  <span>YOUR WORKSPACE</span>
                  <strong>{user?.name || user?.username || 'My account'}</strong>
                  <Link to="/settings#profile-settings">Manage profile <FiArrowUpRight aria-hidden="true" /></Link>
                </div>
              </div>
              <div className="dashboard-user-actions">
                <Link className="dashboard-focus-link" to="/#weekly-focus"><FiTrendingUp aria-hidden="true" /><span>Weekly focus</span></Link>
              </div>
              <div className="dashboard-header-progress">
                <div
                  className="dashboard-header-progress-ring"
                  role="img"
                  aria-label={`${stats.completion_rate}% of tasks completed`}
                  style={{ '--completion-rate': `${stats.completion_rate}%` }}
                >
                  <span>{stats.completion_rate}%</span>
                </div>
                <div className="dashboard-header-progress-copy">
                  <strong>Your progress</strong>
                  <span>{stats.completed_tasks} of {stats.total_tasks} tasks complete</span>
                </div>
                <Link className="dashboard-header-link" to="/tasks" aria-label="Go to all tasks">
                  <FiArrowUpRight aria-hidden="true" />
                </Link>
              </div>
            </div>
          </header>

          <section className="dashboard-section dashboard-overview" aria-labelledby="dashboard-overview-title">
            <div className="dashboard-section-header">
              <div>
                <h2 id="dashboard-overview-title">Task overview</h2>
                <p>A quick snapshot of everything on your plate.</p>
              </div>
              <Link className="dashboard-view-all" to="/tasks">View all <FiArrowUpRight aria-hidden="true" /></Link>
            </div>
            <div className="dashboard-stat-grid" aria-label="Task statistics">
                  {statisticCards.map((stat) => (
                    <article className={`dashboard-stat-card tone-${stat.tone}`} key={stat.label}>
                      <span className="dashboard-stat-icon">{stat.icon}</span>
                      <h3>{stat.label}</h3>
                      <strong>{stat.value}</strong>
                      <p>{stat.detail}</p>
                    </article>
                  ))}
            </div>
          </section>

          <section className="dashboard-section dashboard-tools-section" aria-labelledby="dashboard-tools-title">
            <div className="dashboard-section-header">
              <div>
                <h2 id="dashboard-tools-title">Your planning toolkit</h2>
                <p>Purpose-built tools for planning, follow-through, and everyday routines.</p>
              </div>
            </div>
            <div className="dashboard-tools-grid">
              {planningTools.map(({ title, description, icon: Icon, to }) => (
                <Link className="dashboard-tool-card" key={title} to={to}>
                  <span className="dashboard-tool-icon"><Icon aria-hidden="true" /></span>
                  <span className="dashboard-tool-copy"><strong>{title}</strong><small>{description}</small></span>
                  <FiArrowUpRight className="dashboard-tool-arrow" aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>

          <div className="dashboard-main-grid">
            <div className="dashboard-primary-column">
              <section className="dashboard-section dashboard-progress-section" aria-labelledby="dashboard-progress-title">
                <div className="dashboard-section-header">
                  <div>
                    <h2 id="dashboard-progress-title">Task Progress</h2>
                    <p>Small steps add up. Keep your momentum going.</p>
                  </div>
                  <span className="dashboard-progress-rate">{stats.completion_rate}%</span>
                </div>
                <div className="dashboard-progress-track" role="progressbar" aria-label="Overall task completion" aria-valuemin="0" aria-valuemax="100" aria-valuenow={stats.completion_rate}>
                  <span style={{ width: `${stats.completion_rate}%` }} />
                </div>
                <div className="dashboard-progress-caption">
                  <span>{stats.completed_tasks} of {stats.total_tasks} tasks completed</span>
                  <span>{stats.pending_tasks} remaining</span>
                </div>
                <Link to="/tasks" className="dashboard-progress-link">Continue working <FiArrowUpRight aria-hidden="true" /></Link>
              </section>
            </div>

            <aside className="dashboard-task-column" aria-label="Tasks that need attention">
              <section className="dashboard-section dashboard-task-panel">
                <div className="dashboard-section-header">
                  <div>
                    <h2>Due today</h2>
                    <p>Give today’s priorities the space they need.</p>
                  </div>
                  <span className="dashboard-count">{dashboard.dueToday.length}</span>
                </div>
                <TaskList tasks={dashboard.dueToday} emptyMessage="No pending tasks are scheduled for today." />
              </section>

              <section className="dashboard-section dashboard-task-panel">
                <div className="dashboard-section-header">
                  <div>
                    <h2>Upcoming tasks</h2>
                    <p>Get a head start on what’s coming up.</p>
                  </div>
                  <span className="dashboard-count">{dashboard.upcoming.length}</span>
                </div>
                <TaskList tasks={dashboard.upcoming} emptyMessage="No upcoming tasks are currently scheduled." />
              </section>
            </aside>
          </div>

          <footer className="dashboard-actions">
            <Link className="dashboard-account-footer" to="/settings#profile-settings" aria-label={`Open settings for ${user?.name || user?.username || 'my account'}`}>
              <span className="dashboard-account-footer-avatar"><FiUser aria-hidden="true" /></span>
              <span><small>ACCOUNT</small><strong>{user?.name || user?.username || 'My account'}</strong></span>
              <FiArrowUpRight aria-hidden="true" />
            </Link>
            <Link to="/tasks" className="dashboard-primary-link">Manage all tasks</Link>
          </footer>
        </div>
      </div>
    </main>
  );
}

export default DashboardPage;
