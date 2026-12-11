import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiAlertCircle, FiArrowRight, FiBell, FiCalendar, FiCheck, FiCheckCircle, FiClock, FiSettings } from 'react-icons/fi'
import InAppConfirmDialog from '../components/InAppConfirmDialog.jsx'
import { useAuth } from '../context/useAuth.js'
import { completeTask, getTasks, getOverdueTasks, moveOverdueToTomorrow, rescheduleTask, dropTask } from '../services/taskService.js'
import { recordTaskCompletion } from '../services/focusHistory.js'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'

function getNairobiDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function formatDueDate(value) {
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`)
  return date.toLocaleDateString('en-KE', {
    timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  })
}

function RemindersPage() {
  const { user } = useAuth()
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeFilter, setActiveFilter] = useState('all')
  const [completingId, setCompletingId] = useState(null)
  const [actionError, setActionError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [overdueGroups, setOverdueGroups] = useState({ yesterday: [], thisWeek: [], older: [] })
  const [overdueGroupsError, setOverdueGroupsError] = useState('')
  const [selectedOverdueIds, setSelectedOverdueIds] = useState([])
  const [rescheduleTaskId, setRescheduleTaskId] = useState(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [dropTarget, setDropTarget] = useState(null)
  const [droppingId, setDroppingId] = useState(null)

  useEffect(() => {
    let active = true
    async function loadTasks() {
      setLoading(true)
      setError('')
      try {
        const data = await getTasks()
        if (active) setTasks(Array.isArray(data) ? data : [])
      } catch (err) {
        if (active) setError(err.message || 'Could not load your reminders.')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadTasks()
    return () => { active = false }
  }, [user, reloadKey])

  useEffect(() => {
    if (!user) return undefined
    let active = true
    getOverdueTasks()
      .then((groups) => {
        if (active) {
          setOverdueGroups(groups)
          setOverdueGroupsError('')
        }
      })
      .catch((err) => { if (active) setOverdueGroupsError(err.message || 'Could not load overdue recovery groups.') })
    return () => { active = false }
  }, [user, reloadKey])

  const { overdue, dueToday, upcoming, today } = useMemo(() => {
    const currentDate = getNairobiDateKey()
    const pending = tasks.filter((task) => task.status !== 'completed' && task.due_date)
      .map((task) => ({ ...task, dueDateKey: String(task.due_date).slice(0, 10) }))
      .sort((first, second) => first.dueDateKey.localeCompare(second.dueDateKey))
    return {
      overdue: pending.filter((task) => task.dueDateKey < currentDate),
      dueToday: pending.filter((task) => task.dueDateKey === currentDate),
      upcoming: pending.filter((task) => task.dueDateKey > currentDate),
      today: currentDate,
    }
  }, [tasks])

  const filteredTasks = activeFilter === 'overdue'
    ? overdue
    : activeFilter === 'today'
      ? dueToday
      : activeFilter === 'upcoming'
        ? upcoming
        : [...overdue, ...dueToday, ...upcoming]

  async function handleComplete(task) {
    setActionError('')
    setCompletingId(task.id)
    try {
      await completeTask(task.id)
      recordTaskCompletion(user?.id || user?.email || user?.username, task)
      setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status: 'completed' } : item))
    } catch (err) {
      setActionError(err.message || 'Could not complete this task. Please try again.')
    } finally {
      setCompletingId(null)
    }
  }

  async function handleReschedule(event, task) {
    event.preventDefault()
    setActionError('')
    try {
      await rescheduleTask(task.id, rescheduleDate)
      setRescheduleTaskId(null)
      setReloadKey((key) => key + 1)
    } catch (err) {
      setActionError(err.message || 'Could not reschedule task.')
    }
  }

  async function confirmDropTask() {
    if (!dropTarget) return
    const task = dropTarget
    setDroppingId(task.id)
    setActionError('')
    try {
      await dropTask(task.id)
      setReloadKey((key) => key + 1)
    } catch (err) {
      setActionError(err.message || 'Could not drop task.')
    } finally {
      setDroppingId(null)
      setDropTarget(null)
    }
  }

  const filters = [
    { id: 'all', label: 'All reminders', count: overdue.length + dueToday.length + upcoming.length },
    { id: 'overdue', label: 'Overdue', count: overdue.length },
    { id: 'today', label: 'Due today', count: dueToday.length },
    { id: 'upcoming', label: 'Upcoming', count: upcoming.length },
  ]

  return (
    <main className="reminders-page workspace-page-layout">
      <WorkspaceSidebar />
      <div className="reminders-shell">
        <header className="reminders-header">
          <div className="reminders-heading-lockup">
            <div className="reminders-header-icon"><FiBell aria-hidden="true" /></div>
            <div className="reminders-heading-copy">
              <p className="reminders-eyebrow">DEADLINES AND FOLLOW-UPS</p>
              <h1>Task reminders</h1>
              <p className="reminders-intro">See what needs attention today and what is coming up.</p>
            </div>
          </div>
          <Link className="reminders-settings-link" to="/settings#reminder-settings">
            <FiSettings aria-hidden="true" /> Reminder settings
          </Link>
        </header>

        <section className="reminders-overview" aria-label="Reminder counts">
          <article className="reminders-overview-card is-overdue"><span><FiAlertCircle aria-hidden="true" /></span><div><strong>{loading ? '—' : overdue.length}</strong><small>Overdue</small></div></article>
          <article className="reminders-overview-card is-today"><span><FiClock aria-hidden="true" /></span><div><strong>{loading ? '—' : dueToday.length}</strong><small>Due today</small></div></article>
          <article className="reminders-overview-card is-upcoming"><span><FiCalendar aria-hidden="true" /></span><div><strong>{loading ? '—' : upcoming.length}</strong><small>Upcoming</small></div></article>
        </section>

        {overdue.length > 0 && (
          <section className="reminders-recovery" aria-labelledby="recovery-heading">
            <div className="reminders-recovery-heading">
              <p className="reminders-eyebrow">OVERDUE RECOVERY</p>
              <h2 id="recovery-heading">Choose what happens next</h2>
              <p>Choose overdue work to move to tomorrow. No task is removed or completed automatically.</p>
              <Link to="/overdue">Review all overdue tasks <FiArrowRight aria-hidden="true" /></Link>
            </div>
            <div className="reminders-recovery-groups">
              {[
                ['yesterday', 'Yesterday', overdueGroups.yesterday],
                ['thisWeek', 'This week', overdueGroups.thisWeek],
                ['older', 'Older', overdueGroups.older],
              ].map(([key, label, items]) => (
                <fieldset key={key}>
                  <legend>{label} ({items.length})</legend>
                  {items.map((task) => (
                    <label key={task.id}>
                      <input
                        type="checkbox"
                        checked={selectedOverdueIds.includes(task.id)}
                        onChange={(event) => setSelectedOverdueIds((current) =>
                          event.target.checked ? [...current, task.id] : current.filter((id) => id !== task.id))}
                      />
                      {task.title}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            {overdueGroupsError && <p className="reminders-action-error" role="alert">{overdueGroupsError}</p>}
            <div className="reminders-recovery-footer">
              <span>{selectedOverdueIds.length ? `${selectedOverdueIds.length} selected` : 'Select overdue tasks to move them together.'}</span>
              {selectedOverdueIds.length > 0 && (
              <button
                type="button"
                className="reminders-bulk-action"
                onClick={async () => {
                  try {
                    await moveOverdueToTomorrow(selectedOverdueIds)
                    setSelectedOverdueIds([])
                    setReloadKey((key) => key + 1)
                  } catch (err) {
                    setActionError(err.message || 'Could not reschedule overdue tasks.')
                  }
                }}
              >
                Move {selectedOverdueIds.length} selected task{selectedOverdueIds.length === 1 ? '' : 's'} to tomorrow
              </button>
              )}
            </div>
          </section>
        )}

        <section className="reminders-list-panel" aria-labelledby="reminders-list-heading">
          <div className="reminders-list-heading">
            <div><p className="reminders-eyebrow">YOUR TASK SCHEDULE</p><h2 id="reminders-list-heading">Your schedule</h2></div>
            <span>{loading ? 'Loading…' : `${overdue.length + dueToday.length + upcoming.length} active`}</span>
          </div>
          <div className="reminders-filters" role="group" aria-label="Filter reminders">
            {filters.map((filter) => (
              <button key={filter.id} type="button" aria-pressed={activeFilter === filter.id} className={activeFilter === filter.id ? 'is-active' : ''} onClick={() => setActiveFilter(filter.id)}>
                {filter.label}<span>{loading ? '—' : filter.count}</span>
              </button>
            ))}
          </div>
          {error ? (
            <div className="reminders-state"><p role="alert">{error}</p><button type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div>
          ) : actionError ? <p className="reminders-action-error" role="alert">{actionError}</p> : null}
          {loading ? (
            <p className="reminders-state" role="status">Loading task reminders…</p>
          ) : !error && filteredTasks.length === 0 ? (
            <div className="reminders-empty"><span><FiCheckCircle aria-hidden="true" /></span><h3>{activeFilter === 'all' ? 'No active reminders' : 'No matching tasks'}</h3><p>{activeFilter === 'all' ? 'There are no overdue, due-today, or upcoming tasks requiring attention.' : 'No tasks match this reminder category. Select another filter or review your task list.'}</p><Link to="/tasks">Review tasks <FiArrowRight aria-hidden="true" /></Link></div>
          ) : !error ? (
            <ul className="reminders-task-list">
              {filteredTasks.map((task) => {
                const overdueTask = task.dueDateKey < today
                const statusLabel = overdueTask ? 'Overdue' : task.dueDateKey === today ? 'Due today' : 'Upcoming'
                return (
                  <li className="reminders-task-card" key={task.id}>
                    <span className={`reminders-task-icon${overdueTask ? ' is-overdue' : task.dueDateKey === today ? ' is-today' : ''}`}>{overdueTask ? <FiAlertCircle aria-hidden="true" /> : <FiCalendar aria-hidden="true" />}</span>
                    <div className="reminders-task-copy"><div className="reminders-task-chips"><span className={`task-status-chip task-status-${overdueTask ? 'overdue' : task.dueDateKey === today ? 'today' : 'upcoming'}`}>{statusLabel}</span><span className={`task-priority-chip task-priority-${String(task.priority || 'medium').toLowerCase()}`}>{task.priority || 'Medium'} priority</span></div><h3>{task.title}</h3><p><FiClock aria-hidden="true" /> Due {formatDueDate(task.due_date)}</p></div>
                    <button className="reminders-complete-button" type="button" disabled={completingId === task.id} onClick={() => handleComplete(task)} aria-label={`Mark ${task.title} complete`}><FiCheck aria-hidden="true" /><span>{completingId === task.id ? 'Saving…' : 'Complete'}</span></button>
                    {overdueTask && (
                      <div className="reminders-recovery-actions">
                        <button type="button" onClick={async () => {
                          try {
                            await rescheduleTask(task.id, today)
                            setReloadKey((key) => key + 1)
                          } catch (err) { setActionError(err.message || 'Could not move task to today.') }
                        }}>Do today</button>
                        <button
                          type="button"
                          aria-expanded={rescheduleTaskId === task.id}
                          aria-controls={`reminder-reschedule-${task.id}`}
                          onClick={() => {
                            setRescheduleTaskId((current) => current === task.id ? null : task.id)
                            setRescheduleDate(today)
                            setActionError('')
                          }}
                        >
                          Reschedule
                        </button>
                        <button type="button" onClick={() => setDropTarget(task)}>Drop</button>
                      </div>
                    )}
                    {overdueTask && rescheduleTaskId === task.id && (
                      <form
                        className="reminders-reschedule-form"
                        id={`reminder-reschedule-${task.id}`}
                        onSubmit={(event) => { void handleReschedule(event, task) }}
                      >
                        <label htmlFor={`reminder-reschedule-date-${task.id}`}>New due date</label>
                        <input
                          id={`reminder-reschedule-date-${task.id}`}
                          type="date"
                          min={today}
                          value={rescheduleDate}
                          onChange={(event) => setRescheduleDate(event.target.value)}
                          required
                        />
                        <button type="submit">Save date</button>
                        <button type="button" onClick={() => setRescheduleTaskId(null)}>Cancel</button>
                      </form>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : null}
        </section>
      </div>
      {dropTarget && (
        <InAppConfirmDialog
          title="Drop this task?"
          message={`“${dropTarget.title}” will be removed from active reminders and can be restored later.`}
          confirmLabel="Drop task"
          busy={droppingId === dropTarget.id}
          onCancel={() => setDropTarget(null)}
          onConfirm={() => { void confirmDropTask() }}
        />
      )}
    </main>
  )
}

export default RemindersPage
