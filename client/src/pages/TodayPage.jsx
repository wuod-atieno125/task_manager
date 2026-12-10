import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FiPlus, FiSun } from 'react-icons/fi'
import { useAuth } from '../context/useAuth.js'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'
import QuickAddPanel from '../components/QuickAddPanel.jsx'
import { getTodayPlan } from '../services/taskService.js'

const timeChoices = [
  { minutes: 120, label: '2h' },
  { minutes: 240, label: '4h' },
  { minutes: 360, label: '6h' },
]

function getLocalDate(timezone) {
  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-KE', {
    timeZone: timezone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now)
  return parts
}

function getLocalDateKey(timezone, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function getDueLabel(task, timezone) {
  if (!task.due_date) return 'No due date'
  const dueKey = String(task.due_date).slice(0, 10)
  const todayKey = getLocalDateKey(timezone)
  const tomorrow = new Date(`${todayKey}T00:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const tomorrowKey = tomorrow.toISOString().slice(0, 10)
  if (dueKey === todayKey) return 'Due today'
  if (dueKey === tomorrowKey) return 'Due tomorrow'
  if (dueKey < todayKey) {
    const days = Math.max(1, Math.round((Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${dueKey}T00:00:00Z`)) / 86400000))
    return `${days} ${days === 1 ? 'day' : 'days'} overdue`
  }
  const date = new Date(`${dueKey}T12:00:00Z`)
  return `Due ${date.toLocaleDateString('en-KE', {
    timeZone: timezone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })}`
}

function TodayPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const timezone = user?.timezone || 'Africa/Nairobi'
  const userId = user?.id || user?.email || user?.username || 'guest'
  const displayName = user?.name?.trim() || user?.username || 'there'
  const initials = displayName.split(/\s+/).slice(0, 2).map((part) => part.slice(0, 1).toUpperCase()).join('')
  const [availableMinutes, setAvailableMinutes] = useState(240)
  const [customMinutes, setCustomMinutes] = useState('240')
  const [customMode, setCustomMode] = useState(false)
  const [plan, setPlan] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [startError, setStartError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    getTodayPlan(availableMinutes)
      .then((result) => {
        if (active) setPlan(result)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Could not load today’s plan.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [availableMinutes, reloadKey])

  const localHour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(new Date()))
  const greeting = localHour < 12 ? 'morning' : localHour < 18 ? 'afternoon' : 'evening'
  const plannedMinutes = plan?.plannedMinutes || 0
  const capacityMinutes = plan?.capacityMinutes || availableMinutes
  const progress = Math.min(100, (plannedMinutes / capacityMinutes) * 100)
  const items = plan?.items || []

  function chooseTime(minutes) {
    if (minutes !== availableMinutes) setLoading(true)
    setError('')
    setCustomMode(false)
    setAvailableMinutes(minutes)
    setCustomMinutes(String(minutes))
  }

  function saveCustomTime(event) {
    event.preventDefault()
    const minutes = Number(customMinutes)
    if (!Number.isInteger(minutes) || minutes < 15 || minutes > 1440) {
      setError('Choose a time between 15 minutes and 24 hours.')
      return
    }
    if (minutes !== availableMinutes) setLoading(true)
    setError('')
    setCustomMode(true)
    setAvailableMinutes(minutes)
  }

  function startTask(task) {
    setStartError('')
    try {
      localStorage.setItem(`task-manager-focus-plan:${userId}`, JSON.stringify([String(task.id)]))
      navigate('/dashboard#focus-tools')
    } catch {
      setStartError('Could not save your focus task on this device. Please try again.')
    }
  }

  function handleTaskCreated() {
    setQuickAddOpen(false)
    setReloadKey((key) => key + 1)
  }

  const plannedTimeLabel = `${Math.floor(plannedMinutes / 60)}h ${String(plannedMinutes % 60).padStart(2, '0')}m planned`
  const capacityLabel = capacityMinutes >= 60 && capacityMinutes % 60 === 0
    ? `${capacityMinutes / 60}h`
    : `${capacityMinutes} min`

  return (
    <main className="today-page workspace-page-layout">
      <WorkspaceSidebar />
      <div className="today-page-shell">
        <header className="today-page-heading">
          <div>
            <p className="today-page-date">{getLocalDate(timezone)}</p>
            <h1>Good {greeting}, {displayName.split(/\s+/)[0]}</h1>
          </div>
          <span className="today-page-avatar" aria-hidden="true">
            {initials}
          </span>
        </header>

        <section className="today-availability" aria-labelledby="today-availability-title">
          <h2 id="today-availability-title">Time available today</h2>
          <div className="today-time-options" role="group" aria-label="Available time">
            {timeChoices.map(({ minutes, label }) => (
              <button
                key={minutes}
                type="button"
                className={!customMode && availableMinutes === minutes ? 'is-selected' : ''}
                aria-pressed={!customMode && availableMinutes === minutes}
                onClick={() => chooseTime(minutes)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className={customMode ? 'is-selected' : ''}
              aria-pressed={customMode}
              onClick={() => setCustomMode(true)}
            >
              Custom
            </button>
          </div>
          {customMode && (
            <form className="today-custom-time" onSubmit={saveCustomTime}>
              <label htmlFor="custom-available-time">Minutes available</label>
              <input
                id="custom-available-time"
                type="number"
                min="15"
                max="1440"
                step="15"
                value={customMinutes}
                onChange={(event) => setCustomMinutes(event.target.value)}
              />
              <button type="submit">Update plan</button>
            </form>
          )}
          <div className="today-time-progress">
            <div
              className="today-time-progress-track"
              role="progressbar"
              aria-label="Planned time"
              aria-valuemin="0"
              aria-valuemax={capacityMinutes}
              aria-valuenow={Math.min(plannedMinutes, capacityMinutes)}
            >
              <span style={{ width: `${progress}%` }} />
            </div>
            <strong>{plannedTimeLabel} / {capacityLabel}</strong>
          </div>
        </section>

        <section className="today-recommendations" aria-labelledby="today-recommendations-title">
          <div className="today-recommendations-heading">
            <h2 id="today-recommendations-title">Start with these {loading ? '' : items.length}</h2>
            <details className="today-order-explanation">
              <summary>Why this order?</summary>
              <p>Tasks are ranked by due date, priority, and how well their estimated time fits the hours you have available.</p>
            </details>
          </div>

          {error && (
            <div className="today-plan-error" role="alert">
              <p>{error}</p>
              <button type="button" onClick={() => { setLoading(true); setError(''); setReloadKey((key) => key + 1) }}>Try again</button>
            </div>
          )}
          {loading ? (
            <p className="today-plan-state" role="status">Building your plan…</p>
          ) : !error && items.length === 0 ? (
            <div className="today-plan-empty">
              <FiSun aria-hidden="true" />
              <h3>A clear day starts here</h3>
              <p>No open tasks are ready for this plan. Add a task or review your task list.</p>
              <Link to="/tasks">View tasks</Link>
            </div>
          ) : !error ? (
            <ol className="today-recommended-list">
              {items.map(({ task, reasons = [] }, index) => {
                const priority = String(task.priority || 'medium').toLowerCase()
                const priorityLabel = `${priority.slice(0, 1).toUpperCase()}${priority.slice(1)}`
                const dueTime = task.due_at && Number.isFinite(new Date(task.due_at).getTime())
                  ? new Date(task.due_at).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', timeZone: timezone })
                  : ''
                return (
                  <li className="today-recommended-card" key={task.id}>
                    <span className="today-recommended-number">{index + 1}</span>
                    <div className="today-recommended-copy">
                      <h3>{task.title}</h3>
                      <p>{task.due_date ? getDueLabel(task, timezone) : 'No due date'}{dueTime ? ` · ${dueTime}` : ''} · {task.estimate_minutes || 30} min</p>
                      <div className="today-recommended-tags">
                        {task.due_date && <span>{getDueLabel(task, timezone)}</span>}
                        <span className={`today-priority-tag priority-${priority}`}>{priorityLabel}</span>
                      </div>
                      {index === 0 && reasons.length > 0 && <small className="today-recommendation-reason">{reasons.join(' · ')}</small>}
                    </div>
                    <button type="button" className={index === 0 ? 'is-primary' : ''} onClick={() => startTask(task)}>Start</button>
                  </li>
                )
              })}
            </ol>
          ) : null}
          {startError && <p className="today-plan-error" role="alert">{startError}</p>}
        </section>

        <div className="today-page-links">
          <Link to="/overdue">Review overdue tasks</Link>
          <Link to="/reminders">Reminder settings</Link>
        </div>
      </div>

      <button className="today-page-quick-add" type="button" onClick={() => setQuickAddOpen(true)} aria-label="Quick add task">
        <FiPlus aria-hidden="true" />
      </button>
      {quickAddOpen && (
        <QuickAddPanel
          timezone={timezone}
          onClose={() => setQuickAddOpen(false)}
          onSaved={handleTaskCreated}
        />
      )}
    </main>
  )
}

export default TodayPage
