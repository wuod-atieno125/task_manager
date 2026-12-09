import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  FiArrowRight,
  FiBell,
  FiCalendar,
  FiCheckCircle,
  FiCheckSquare,
  FiClock,
  FiCoffee,
  FiEdit3,
  FiMenu,
  FiPause,
  FiPlay,
  FiPlus,
  FiRepeat,
  FiRotateCcw,
  FiSearch,
  FiSettings,
  FiSun,
  FiTarget,
  FiTrendingUp,
  FiX,
} from 'react-icons/fi'
import { completeTask, deferTodayTasks, getTasks, getTodayPlan } from '../services/taskService.js'
import { getHabits } from '../services/habitService.js'
import { getNotificationSettings } from '../services/notificationSettingsService.js'
import TaskReminderBell from '../components/TaskReminderBell.jsx'
import QuickAddPanel from '../components/QuickAddPanel.jsx'
import appLogo from '../Images/logo.jpeg'

function getDateKey(date = new Date(), timezone = 'Africa/Nairobi') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function getWeekDays(timezone) {
  const todayKey = getDateKey(new Date(), timezone)
  const today = new Date(`${todayKey}T00:00:00Z`)
  const mondayOffset = (today.getUTCDay() + 6) % 7
  const monday = new Date(today)
  monday.setUTCDate(today.getUTCDate() - mondayOffset)

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday)
    date.setUTCDate(monday.getUTCDate() + index)
    const key = date.toISOString().slice(0, 10)
    return {
      key,
      label: date.toLocaleDateString('en-KE', { weekday: 'short', timeZone: timezone }),
      dateLabel: date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', timeZone: timezone }),
      isToday: key === todayKey,
    }
  })
}

function formatDueDate(value, timezone) {
  if (!value) return 'No due date'
  return new Date(`${String(value).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-KE', {
    timeZone: timezone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

function formatTimer(seconds) {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
}

function readFocusPlan(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(saved) ? saved.map(String) : []
  } catch {
    return []
  }
}

function TodayDashboard({ user }) {
  const location = useLocation()
  const timezone = user.timezone || 'Africa/Nairobi'
  const userId = user.id || user.email || user.username
  const focusPlanKey = `task-manager-focus-plan:${userId || 'guest'}`
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [tasks, setTasks] = useState([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [tasksError, setTasksError] = useState('')
  const [habits, setHabits] = useState([])
  const [habitsError, setHabitsError] = useState('')
  const [notificationSettings, setNotificationSettings] = useState(null)
  const [settingsError, setSettingsError] = useState('')
  const [todayPlan, setTodayPlan] = useState(null)
  const [planLoading, setPlanLoading] = useState(true)
  const [planError, setPlanError] = useState('')
  const [planCapacity, setPlanCapacity] = useState(240)
  const [capacityInput, setCapacityInput] = useState('240')
  const [capacityEditing, setCapacityEditing] = useState(false)
  const [focusPlan, setFocusPlan] = useState(() => readFocusPlan(focusPlanKey))
  const [focusTaskToAdd, setFocusTaskToAdd] = useState('')
  const [timerMode, setTimerMode] = useState('focus')
  const [focusMinutes, setFocusMinutes] = useState(30)
  const [secondsLeft, setSecondsLeft] = useState(30 * 60)
  const [timerRunning, setTimerRunning] = useState(false)
  const [intention, setIntention] = useState(() => {
    try { return localStorage.getItem('task-manager-daily-intention') || '' } catch { return '' }
  })
  const weekDays = useMemo(() => getWeekDays(timezone), [timezone])

  useEffect(() => {
    if (!sidebarOpen) return undefined
    function closeOnEscape(event) {
      if (event.key === 'Escape') setSidebarOpen(false)
    }
    function closeOnResize() {
      if (window.innerWidth > 760) setSidebarOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', closeOnResize)
    return () => {
      window.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', closeOnResize)
    }
  }, [sidebarOpen])

  useEffect(() => {
    let active = true
    Promise.allSettled([getTasks(), getHabits(), getNotificationSettings()])
      .then(([taskResult, habitResult, settingsResult]) => {
        if (!active) return
        if (taskResult.status === 'fulfilled') {
          setTasks(Array.isArray(taskResult.value) ? taskResult.value : [])
          setTasksError('')
        } else {
          setTasksError(taskResult.reason?.message || 'Could not load your tasks.')
        }
        if (habitResult.status === 'fulfilled') {
          setHabits(Array.isArray(habitResult.value) ? habitResult.value : [])
          setHabitsError('')
        } else {
          setHabitsError(habitResult.reason?.message || 'Could not load your habits.')
        }
        if (settingsResult.status === 'fulfilled') {
          setNotificationSettings(settingsResult.value)
          setSettingsError('')
        } else {
          setSettingsError(settingsResult.reason?.message || 'Could not load reminder settings.')
        }
      })
      .finally(() => { if (active) setTasksLoading(false) })
    return () => { active = false }
  }, [userId])

  useEffect(() => {
    let active = true
    getTodayPlan(planCapacity)
      .then((plan) => {
        if (active) {
          setTodayPlan(plan)
          setPlanError('')
        }
      })
      .catch((error) => { if (active) setPlanError(error.message || 'Could not build today’s plan.') })
      .finally(() => { if (active) setPlanLoading(false) })
    return () => { active = false }
  }, [planCapacity])

  useEffect(() => {
    if (!timerRunning) return undefined
    const interval = window.setInterval(() => {
      setSecondsLeft((seconds) => {
        if (seconds <= 1) {
          window.clearInterval(interval)
          setTimerRunning(false)
          return 0
        }
        return seconds - 1
      })
    }, 1000)
    return () => window.clearInterval(interval)
  }, [timerRunning])

  useEffect(() => {
    if (!['/', '/dashboard'].includes(location.pathname) || location.hash !== '#focus-tools') return undefined
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('focus-tools')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [location.pathname, location.hash])

  const saveFocusPlan = useCallback((nextPlan) => {
    const normalized = nextPlan.map(String)
    setFocusPlan(normalized)
    try { localStorage.setItem(focusPlanKey, JSON.stringify(normalized)) } catch { /* Keep this plan for the current session. */ }
  }, [focusPlanKey])
  const closeQuickAdd = useCallback(() => setQuickAddOpen(false), [])
  const refreshTodayPlan = useCallback(async () => {
    setPlanLoading(true)
    setPlanError('')
    try {
      setTodayPlan(await getTodayPlan(planCapacity))
    } catch (error) {
      setPlanError(error.message || 'Could not build today’s plan.')
    } finally {
      setPlanLoading(false)
    }
  }, [planCapacity])
  const handleTaskCreated = useCallback((task) => {
    setTasks((current) => [task, ...current])
    setQuickAddOpen(false)
    refreshTodayPlan()
  }, [refreshTodayPlan])

  const todayKey = getDateKey(new Date(), timezone)
  const pendingTasks = tasks.filter((task) => task.status !== 'completed')
  const completedTasks = tasks.filter((task) => task.status === 'completed')
  const todayTasks = pendingTasks.filter((task) => String(task.due_date || '').slice(0, 10) === todayKey)
  const overdueTasks = pendingTasks.filter((task) => task.due_date && String(task.due_date).slice(0, 10) < todayKey)
  const upcomingTasks = pendingTasks.filter((task) => String(task.due_date || '').slice(0, 10) > todayKey)
  const normalizedSearch = search.trim().toLowerCase()
  const plannedItems = (todayPlan?.items || []).filter((item) => (
    !normalizedSearch || item.task.title.toLowerCase().includes(normalizedSearch)
  ))
  const upcomingReminders = [...todayTasks, ...upcomingTasks]
    .filter((task) => !normalizedSearch || task.title.toLowerCase().includes(normalizedSearch))
    .sort((first, second) => String(first.due_date).localeCompare(String(second.due_date)))
    .slice(0, 3)
  const focusCounts = weekDays.map((day) => ({
    ...day,
    count: completedTasks.filter((task) => task.completed_at && getDateKey(new Date(task.completed_at), timezone) === day.key).length,
  }))
  const weeklyCompletions = focusCounts.reduce((sum, day) => sum + day.count, 0)
  const activeDays = focusCounts.filter((day) => day.count > 0).length
  const maxCompletions = Math.max(1, ...focusCounts.map((day) => day.count))
  const focusTasks = focusPlan.map((id) => pendingTasks.find((task) => String(task.id) === id)).filter(Boolean)
  const availableFocusTasks = pendingTasks.filter((task) => !focusPlan.includes(String(task.id)))
  const currentFocusTask = focusTasks[0]
  const localHour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(new Date()))
  const greeting = localHour < 12 ? 'morning' : localHour < 18 ? 'afternoon' : 'evening'
  const enabledReminderChannels = [
    notificationSettings?.email_enabled && 'Email',
    notificationSettings?.in_app_enabled && 'in-app',
  ].filter(Boolean)
  const formattedToday = new Date().toLocaleDateString('en-KE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: timezone,
  })

  async function handleCompleteTask(task) {
    setTasksError('')
    try {
      const completed = await completeTask(task.id)
      setTasks((current) => current.map((item) => (
        String(item.id) === String(task.id) ? { ...item, ...completed, status: 'completed' } : item
      )))
      refreshTodayPlan()
    } catch (error) {
      setTasksError(error.message || 'Could not complete this task.')
    }
  }

  async function deferPlan() {
    if (!todayPlan?.items?.length) return
    setPlanError('')
    try {
      await deferTodayTasks(todayPlan.items.map((item) => item.task.id))
      const nextTasks = await getTasks()
      setTasks(Array.isArray(nextTasks) ? nextTasks : [])
      await refreshTodayPlan()
    } catch (error) {
      setPlanError(error.message || 'Could not defer recommended tasks.')
    }
  }

  function setTimerModeAndReset(mode) {
    setTimerMode(mode)
    setTimerRunning(false)
    setSecondsLeft(mode === 'focus' ? focusMinutes * 60 : 5 * 60)
  }

  function updateIntention(event) {
    const value = event.target.value
    setIntention(value)
    try { localStorage.setItem('task-manager-daily-intention', value) } catch { /* Keep the intention for this session. */ }
  }

  function addFocusTask() {
    if (!focusTaskToAdd || focusPlan.includes(String(focusTaskToAdd))) return
    saveFocusPlan([...focusPlan, String(focusTaskToAdd)])
    setFocusTaskToAdd('')
  }

  return (
    <div className="today-dashboard">
      {sidebarOpen && <button className="today-sidebar-backdrop" type="button" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`today-sidebar${sidebarOpen ? ' is-open' : ''}`} aria-label="Main navigation">
        <Link className="today-sidebar-brand" to="/" aria-label="Jipange360 home" onClick={() => setSidebarOpen(false)}>
          <img src={appLogo} alt="" /><span>Jipange<span>360</span></span>
        </Link>
        <nav className="today-sidebar-nav" aria-label="Primary navigation">
          <Link className={['/', '/dashboard'].includes(location.pathname) ? 'is-active' : ''} to="/" aria-current={['/', '/dashboard'].includes(location.pathname) ? 'page' : undefined} onClick={() => setSidebarOpen(false)}><FiSun aria-hidden="true" /><span>Today</span></Link>
          <Link className={location.pathname === '/tasks' ? 'is-active' : ''} to="/tasks" onClick={() => setSidebarOpen(false)}><FiCheckSquare aria-hidden="true" /><span>Tasks</span></Link>
          <Link className={location.pathname === '/calendar' ? 'is-active' : ''} to="/calendar" onClick={() => setSidebarOpen(false)}><FiCalendar aria-hidden="true" /><span>Calendar</span></Link>
          <Link className={location.pathname === '/habits' ? 'is-active' : ''} to="/habits" onClick={() => setSidebarOpen(false)}><FiRepeat aria-hidden="true" /><span>Habits</span></Link>
          <a href="#focus-tools" onClick={() => setSidebarOpen(false)}><FiClock aria-hidden="true" /><span>Focus</span></a>
        </nav>
        <button className="today-sidebar-add" type="button" onClick={() => { setQuickAddOpen(true); setSidebarOpen(false) }}><FiPlus aria-hidden="true" /><span>Quick add</span></button>
        <div className="today-sidebar-bottom">
          <Link to="/account" onClick={() => setSidebarOpen(false)}><FiSettings aria-hidden="true" /><span>Settings</span></Link>
          <Link className="today-sidebar-profile" to="/account" onClick={() => setSidebarOpen(false)}>
            {user.profile_picture ? <img src={user.profile_picture} alt="" /> : <span className="today-avatar">{(user.name || user.username || 'J').slice(0, 1).toUpperCase()}</span>}
            <span><strong>{user.name || user.username || 'My account'}</strong><small>Personal workspace</small></span>
          </Link>
        </div>
      </aside>

      <main className="today-dashboard-main">
        <header className="today-dashboard-header">
          <button className="today-mobile-menu" type="button" aria-label="Open navigation" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)}><FiMenu aria-hidden="true" /></button>
          <div className="today-heading"><p>{formattedToday}</p><h1>Good {greeting}, {user.name?.trim().split(/\s+/)[0] || user.username || 'there'} <span aria-hidden="true">✦</span></h1></div>
          <div className="today-header-actions">
            <label className="today-search"><FiSearch aria-hidden="true" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks..." aria-label="Search tasks" /></label>
            <TaskReminderBell />
          </div>
        </header>

        <section className="today-summary-grid" aria-label="Task summary">
          <article className="today-summary-card"><span className="today-summary-icon is-blue"><FiCalendar aria-hidden="true" /></span><div><span>Tasks due today</span><strong>{tasksLoading ? '—' : todayTasks.length}</strong><small>Keep your priorities close</small></div></article>
          <article className="today-summary-card"><span className="today-summary-icon is-orange"><FiClock aria-hidden="true" /></span><div><span>Overdue tasks</span><strong>{tasksLoading ? '—' : overdueTasks.length}</strong><small>One step at a time</small></div></article>
          <article className="today-summary-card"><span className="today-summary-icon is-green"><FiCheckCircle aria-hidden="true" /></span><div><span>Completed this week</span><strong>{weeklyCompletions}</strong><small>{activeDays} active {activeDays === 1 ? 'day' : 'days'}</small></div></article>
          <article className="today-summary-card"><span className="today-summary-icon is-purple"><FiBell aria-hidden="true" /></span><div><span>Reminders today</span><strong>{todayTasks.length}</strong><small>{notificationSettings ? enabledReminderChannels.length ? `${enabledReminderChannels.join(' + ')} enabled` : 'Reminders off' : 'Settings unavailable'}</small></div></article>
        </section>

        <div className="today-dashboard-grid">
          <section className="today-panel today-plan-panel" aria-labelledby="today-plan-heading">
            <header className="today-panel-header">
              <div><p className="today-panel-kicker">MAKE TODAY COUNT</p><h2 id="today-plan-heading">Today’s plan</h2></div>
              <div className="today-plan-header-actions">
                {todayPlan?.overloaded && <span className="today-overload-label">Over capacity</span>}
                {!capacityEditing ? <button className="today-text-button" type="button" onClick={() => { setCapacityInput(String(planCapacity)); setCapacityEditing(true) }}>Adjust time</button> : (
                  <form className="today-capacity-form" onSubmit={(event) => {
                    event.preventDefault()
                    const value = Number(capacityInput)
                    if (value >= 15 && value <= 1440) {
                      setPlanLoading(true)
                      setPlanCapacity(value)
                      setCapacityEditing(false)
                    }
                  }}>
                    <input type="number" min="15" max="1440" step="15" value={capacityInput} onChange={(event) => setCapacityInput(event.target.value)} aria-label="Available minutes for today" required />
                    <button type="submit">Save</button>
                  </form>
                )}
              </div>
            </header>
            {planError && <p className="today-inline-error" role="alert">{planError}</p>}
            {tasksError && <p className="today-inline-error" role="alert">{tasksError}</p>}
            {planLoading ? <p className="today-empty-state">Building your plan…</p> : plannedItems.length ? (
              <ol className="today-plan-list">
                {plannedItems.slice(0, 5).map(({ task }) => {
                  const dueTime = task.due_at && Number.isFinite(new Date(task.due_at).getTime())
                    ? new Date(task.due_at).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', timeZone: timezone })
                    : null
                  return (
                    <li key={task.id}>
                      <button className="today-task-check" type="button" aria-label={`Mark ${task.title} complete`} onClick={() => handleCompleteTask(task)}><FiCheckCircle aria-hidden="true" /></button>
                      <div className="today-plan-task-copy"><Link to="/tasks"><strong>{task.title}</strong></Link><span>{dueTime ? `Due ${dueTime}` : `Due ${formatDueDate(task.due_date, timezone)}`} <i /> {task.estimate_minutes || 30} min</span></div>
                      <span className={`today-priority-badge priority-${String(task.priority || 'medium').toLowerCase()}`}>{task.priority || 'Medium'}</span>
                    </li>
                  )
                })}
              </ol>
            ) : <p className="today-empty-state">{normalizedSearch ? 'No planned tasks match your search.' : 'No tasks are planned for today yet. Add one or check your upcoming tasks.'}</p>}
            <footer className="today-plan-footer">
              <span>{todayPlan?.plannedMinutes || 0} / {todayPlan?.capacityMinutes || planCapacity} min planned</span>
              <div className="today-plan-progress" role="progressbar" aria-label="Today plan capacity" aria-valuemin="0" aria-valuemax={todayPlan?.capacityMinutes || planCapacity} aria-valuenow={todayPlan?.plannedMinutes || 0}><span style={{ width: `${Math.min(100, ((todayPlan?.plannedMinutes || 0) / (todayPlan?.capacityMinutes || planCapacity)) * 100)}%` }} /></div>
              {todayPlan?.items?.length > 0 && <button className="today-text-button" type="button" onClick={deferPlan}>Defer plan</button>}
            </footer>
          </section>

          <div className="today-dashboard-side">
            <section className="today-panel today-reminders-panel" aria-labelledby="today-reminders-heading">
              <header className="today-panel-header"><div><p className="today-panel-kicker">STAY ONE STEP AHEAD</p><h2 id="today-reminders-heading">Upcoming reminders</h2></div><Link to="/reminders" aria-label="View all reminders"><FiArrowRight aria-hidden="true" /></Link></header>
              {settingsError && <p className="today-inline-error" role="alert">{settingsError}</p>}
              {upcomingReminders.length ? <ul className="today-reminder-list">{upcomingReminders.map((task) => (
                <li key={task.id}><span className="today-reminder-dot" aria-hidden="true" /><div><Link to="/tasks"><strong>{task.title}</strong></Link><small>{formatDueDate(task.due_date, timezone)}</small></div><span className="today-reminder-channel">{notificationSettings?.email_enabled ? 'Email' : notificationSettings?.in_app_enabled ? 'In-app' : 'Task'}</span></li>
              ))}</ul> : <p className="today-empty-state">No upcoming deadlines. You’re all caught up.</p>}
              <Link className="today-panel-link" to="/account">Manage reminder settings <FiArrowRight aria-hidden="true" /></Link>
            </section>

            <section className="today-panel today-week-panel" aria-labelledby="today-week-heading">
              <header className="today-panel-header"><div><p className="today-panel-kicker">YOUR PROGRESS</p><h2 id="today-week-heading">Completed this week</h2></div><span className="today-week-total">{weeklyCompletions}</span></header>
              <div className="today-week-chart" role="img" aria-label={`${weeklyCompletions} tasks completed this week`}>
                {focusCounts.map((day) => <div className={`today-week-column${day.isToday ? ' is-today' : ''}`} key={day.key}><span className="today-week-bar-track"><span style={{ height: `${Math.max(day.count ? 12 : 4, (day.count / maxCompletions) * 100)}%` }} /></span><small>{day.label.slice(0, 1)}</small></div>)}
              </div>
              <p className="today-week-note"><FiTrendingUp aria-hidden="true" /> Small steps add up. Keep going.</p>
            </section>
          </div>
        </div>

        <section className="today-panel today-habits-panel" aria-labelledby="today-habits-heading">
          <header className="today-panel-header"><div><p className="today-panel-kicker">BUILD STEADY ROUTINES</p><h2 id="today-habits-heading">Your habits</h2></div><Link className="today-text-button" to="/habits">View all <FiArrowRight aria-hidden="true" /></Link></header>
          {habitsError && <p className="today-inline-error" role="alert">{habitsError}</p>}
          {habits.length ? <div className="today-habit-list">{habits.slice(0, 4).map((habit) => {
            const dates = new Set((habit.completedDates || habit.completed_dates || []).map((date) => String(date).slice(0, 10)))
            return <div className="today-habit-row" key={habit.id}><strong>{habit.name}</strong><div className="today-habit-week" aria-label={`${habit.name} completion this week`}>{weekDays.map((day) => <span className={dates.has(day.key) ? 'is-complete' : ''} key={day.key} title={`${day.label} ${day.dateLabel}`} aria-label={`${day.label}: ${dates.has(day.key) ? 'complete' : 'not complete'}`} />)}</div><Link to="/habits" aria-label={`View ${habit.name}`}><FiArrowRight aria-hidden="true" /></Link></div>
          })}</div> : <p className="today-empty-state">Add a habit to see your weekly consistency here.</p>}
        </section>

        <section id="focus-tools" className="today-focus-tools" aria-labelledby="focus-tools-heading">
          <header className="today-focus-tools-heading"><div><p className="today-panel-kicker">KEEP YOUR MOMENTUM</p><h2 id="focus-tools-heading">Focus tools</h2></div><p>Plan your next steps and make space for focused work.</p></header>
          <div className="home-focus-layout">
            <div className="home-focus-planner">
              <section className="home-plan-card" aria-labelledby="focus-plan-heading">
                <div className="home-plan-heading"><div><p className="eyebrow">MAKE A REALISTIC PLAN</p><h2 id="focus-plan-heading">Plan your tasks</h2></div><span className="home-plan-count">{focusTasks.length} planned</span></div>
                <p className="home-plan-intro">Prioritize a focused set of tasks and work through them in sequence.</p>
                <div className="home-plan-add-row"><label className="visually-hidden" htmlFor="focus-plan-task">Choose a task to add to your focus plan</label><select id="focus-plan-task" value={focusTaskToAdd} onChange={(event) => setFocusTaskToAdd(event.target.value)} disabled={!availableFocusTasks.length || tasksLoading}><option value="">{tasksLoading ? 'Loading your tasks…' : availableFocusTasks.length ? 'Choose a task…' : 'No more open tasks'}</option>{availableFocusTasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select><button type="button" onClick={addFocusTask} disabled={!focusTaskToAdd}><FiPlus aria-hidden="true" /><span>Add</span></button></div>
                {!tasksLoading && !tasksError && !focusTasks.length && <p className="home-plan-empty">Add an open task above to build today’s focus plan.</p>}
                {focusTasks.length > 0 && <ol className="home-plan-list" aria-label="Planned focus tasks">{focusTasks.map((task, index) => <li key={task.id} className={index === 0 ? 'is-up-next' : undefined}><button className="home-plan-task-select" type="button" onClick={() => saveFocusPlan([String(task.id), ...focusPlan.filter((id) => id !== String(task.id))])} aria-label={index === 0 ? `${task.title} is up next` : `Move ${task.title} to the top of the plan`}><span className="home-plan-task-number">{index === 0 ? <FiPlay aria-hidden="true" /> : index + 1}</span><span className="home-plan-task-copy"><strong>{task.title}</strong><small>{index === 0 ? 'Up next' : `${String(task.priority || 'medium')} priority`}</small></span></button><button className="home-plan-remove" type="button" onClick={() => saveFocusPlan(focusPlan.filter((id) => id !== String(task.id)))} aria-label={`Remove ${task.title} from focus plan`}><FiX aria-hidden="true" /></button></li>)}</ol>}
                <Link className="home-plan-view-all" to="/tasks">Manage tasks <FiArrowRight aria-hidden="true" /></Link>
              </section>
              <section className="home-intention-card"><span className="home-focus-side-icon"><FiEdit3 aria-hidden="true" /></span><p className="eyebrow">SET YOUR DIRECTION</p><h2>What is the most important outcome for today?</h2><label className="home-intention-label" htmlFor="daily-intention">Daily intention</label><textarea id="daily-intention" value={intention} onChange={updateIntention} maxLength={180} placeholder="Example: complete the first draft" /><div className="home-intention-footer"><span>{intention.length}/180</span><span><FiCheckCircle aria-hidden="true" /> Saved on this device</span></div></section>
            </div>
            <section className="home-focus-card" aria-labelledby="focus-title">
              <div className="home-focus-card-heading"><div><p className="eyebrow">ONE THING AT A TIME</p><h2 id="focus-title">Focus timer</h2></div><span className="home-focus-session-badge"><FiTarget aria-hidden="true" /> {timerMode === 'focus' ? 'FOCUS' : 'BREAK'}</span></div>
              <div className="home-focus-up-next"><small>{currentFocusTask ? 'UP NEXT' : 'READY WHEN YOU ARE'}</small><strong>{currentFocusTask?.title || 'Choose a task to begin'}</strong></div>
              <div className={`home-focus-clock${timerRunning ? ' is-running' : ''}`} aria-live="off"><span>{formatTimer(secondsLeft)}</span><small>{secondsLeft === 0 ? 'Session complete' : timerRunning ? 'Stay with it' : 'Take it one step at a time'}</small></div>
              <div className="home-focus-duration" role="group" aria-label="Focus session length">{[15, 30, 60].map((minutes) => <button key={minutes} type="button" className={timerMode === 'focus' && focusMinutes === minutes ? 'is-selected' : ''} aria-pressed={timerMode === 'focus' && focusMinutes === minutes} onClick={() => { setFocusMinutes(minutes); setTimerModeAndReset('focus') }}>{minutes} min</button>)}<button type="button" className={`home-focus-break${timerMode === 'break' ? ' is-selected' : ''}`} aria-pressed={timerMode === 'break'} onClick={() => setTimerModeAndReset('break')}><FiCoffee aria-hidden="true" /> Break</button></div>
              <div className="home-focus-controls"><button className="home-focus-start" type="button" onClick={() => { if (secondsLeft === 0) setSecondsLeft(timerMode === 'focus' ? focusMinutes * 60 : 5 * 60); setTimerRunning((running) => !running) }} disabled={timerMode === 'focus' && !currentFocusTask}>{timerRunning ? <><FiPause aria-hidden="true" /> Pause session</> : <><FiPlay aria-hidden="true" /> {secondsLeft === 0 ? 'Start again' : timerMode === 'break' ? 'Start break' : 'Start focus'}</>}</button><button className="home-focus-reset" type="button" onClick={() => { setTimerRunning(false); setSecondsLeft(timerMode === 'focus' ? focusMinutes * 60 : 5 * 60) }} aria-label="Reset timer"><FiRotateCcw aria-hidden="true" /></button></div>
            </section>
          </div>
        </section>
      </main>
      <button className="today-mobile-quick-add" type="button" onClick={() => setQuickAddOpen(true)} aria-label="Quick add task"><FiPlus aria-hidden="true" /></button>
      {quickAddOpen && <QuickAddPanel timezone={timezone} onClose={closeQuickAdd} onSaved={handleTaskCreated} />}
    </div>
  )
}

export default TodayDashboard
