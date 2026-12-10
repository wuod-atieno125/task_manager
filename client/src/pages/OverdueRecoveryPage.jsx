import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowLeft, FiRefreshCw } from 'react-icons/fi'
import InAppConfirmDialog from '../components/InAppConfirmDialog.jsx'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'
import { useAuth } from '../context/useAuth.js'
import { dropTask, getOverdueTasks, moveOverdueToTomorrow, rescheduleTask } from '../services/taskService.js'

function getDateKey(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function getTomorrowKey(timezone) {
  const tomorrow = new Date(`${getDateKey(new Date(), timezone)}T00:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  return tomorrow.toISOString().slice(0, 10)
}

function formatOverdueDuration(value, timezone) {
  const dueDate = String(value).slice(0, 10)
  const todayDate = getDateKey(new Date(), timezone)
  const days = Math.max(1, Math.round((Date.parse(`${todayDate}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86400000))
  return `${days} ${days === 1 ? 'day' : 'days'} overdue`
}

function OverdueRecoveryPage() {
  const { user } = useAuth()
  const timezone = user?.timezone || 'Africa/Nairobi'
  const [groups, setGroups] = useState({ yesterday: [], thisWeek: [], older: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [busyTaskId, setBusyTaskId] = useState(null)
  const [scheduleTaskId, setScheduleTaskId] = useState(null)
  const [scheduleDate, setScheduleDate] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [reviewedIds, setReviewedIds] = useState([])
  const [initialCount, setInitialCount] = useState(null)
  const [confirmMoveAll, setConfirmMoveAll] = useState(false)
  const [dropTarget, setDropTarget] = useState(null)

  useEffect(() => {
    let active = true
    getOverdueTasks()
      .then((result) => {
        if (active) {
          setGroups(result)
          setInitialCount((count) => count ?? result.yesterday.length + result.thisWeek.length + result.older.length)
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Could not load overdue tasks.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [reloadKey])

  const totalCount = groups.yesterday.length + groups.thisWeek.length + groups.older.length
  const allTasks = [...groups.yesterday, ...groups.thisWeek, ...groups.older]
  const reviewedCount = reviewedIds.length
  const progress = initialCount ? Math.min(100, (reviewedCount / initialCount) * 100) : 0

  async function completeRecovery(task, action) {
    setBusyTaskId(task.id)
    setActionError('')
    try {
      await action()
      setReviewedIds((current) => current.includes(String(task.id)) ? current : [...current, String(task.id)])
      setScheduleTaskId(null)
      setLoading(true)
      setReloadKey((key) => key + 1)
    } catch (requestError) {
      setActionError(requestError.message || 'Could not update this overdue task.')
    } finally {
      setBusyTaskId(null)
    }
  }

  async function confirmMoveAllToTomorrow() {
    if (!allTasks.length) return
    setActionError('')
    setBusyTaskId('all')
    try {
      await moveOverdueToTomorrow(allTasks.map((task) => task.id))
      setReviewedIds((current) => [...new Set([...current, ...allTasks.map((task) => String(task.id))])])
      setLoading(true)
      setReloadKey((key) => key + 1)
    } catch (requestError) {
      setActionError(requestError.message || 'Could not move overdue tasks to tomorrow.')
    } finally {
      setBusyTaskId(null)
      setConfirmMoveAll(false)
    }
  }

  async function confirmDropTask() {
    if (!dropTarget) return
    await completeRecovery(dropTarget, () => dropTask(dropTarget.id))
    setDropTarget(null)
  }

  async function submitReschedule(event, task) {
    event.preventDefault()
    if (!scheduleDate) return
    await completeRecovery(task, () => rescheduleTask(task.id, scheduleDate))
  }

  function renderGroup(label, tasks) {
    if (!tasks.length) return null
    return (
      <section className="overdue-group" aria-labelledby={`overdue-${label.toLowerCase().replaceAll(' ', '-')}`}>
        <h2 id={`overdue-${label.toLowerCase().replaceAll(' ', '-')}`}>{label}</h2>
        <ul>
          {tasks.map((task) => (
            <li className="overdue-task-card" key={task.id}>
              <div className="overdue-task-copy">
                <h3>{task.title}</h3>
                <p>                {formatOverdueDuration(task.due_date, timezone)}{task.estimate_minutes ? ` · ${task.estimate_minutes} min` : ''}</p>
              </div>
              <div className="overdue-task-actions">
                <button
                  type="button"
                  className="is-primary"
                  disabled={Boolean(busyTaskId)}
                  onClick={() => completeRecovery(task, () => rescheduleTask(task.id, getDateKey(new Date(), timezone)))}
                >
                  {busyTaskId === task.id ? 'Saving…' : 'Do today'}
                </button>
                <button
                  type="button"
                  className="is-secondary"
                  disabled={Boolean(busyTaskId)}
                  onClick={() => {
                    setScheduleTaskId(scheduleTaskId === task.id ? null : task.id)
                    setScheduleDate(getTomorrowKey(timezone))
                  }}
                  aria-expanded={scheduleTaskId === task.id}
                >
                  Reschedule
                </button>
                <button
                  type="button"
                  className="is-text"
                  disabled={Boolean(busyTaskId)}
                  onClick={() => setDropTarget(task)}
                >
                  Drop
                </button>
              </div>
              {scheduleTaskId === task.id && (
                <form className="overdue-reschedule-form" onSubmit={(event) => submitReschedule(event, task)}>
                  <label htmlFor={`reschedule-${task.id}`}>New due date</label>
                  <input id={`reschedule-${task.id}`} type="date" min={getDateKey(new Date(), timezone)} value={scheduleDate} onChange={(event) => setScheduleDate(event.target.value)} required />
                  <button type="submit" disabled={busyTaskId === task.id}>{busyTaskId === task.id ? 'Saving…' : 'Save date'}</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>
    )
  }

  return (
    <main className="overdue-recovery-page workspace-page-layout">
      <WorkspaceSidebar />
      <div className="overdue-recovery-shell">
        <Link className="overdue-back-link" to="/today"><FiArrowLeft aria-hidden="true" /> Back to today</Link>
        <header className="overdue-recovery-heading">
          <p>OVERDUE RECOVERY</p>
          <h1>Welcome back. Let’s reset.</h1>
          <span>{loading ? 'Reviewing your tasks…' : `${totalCount} ${totalCount === 1 ? 'task has' : 'tasks have'} slipped. That’s normal. Nothing is deleted, and you decide what happens to each.`}</span>
        </header>

        <section className="overdue-progress-card" aria-label="Recovery progress">
          <div><strong>{reviewedCount} of {totalCount} reviewed</strong><span>Take one task at a time.</span></div>
          <div className="overdue-progress-track" role="progressbar" aria-label="Overdue tasks reviewed" aria-valuemin="0" aria-valuemax={initialCount || totalCount} aria-valuenow={reviewedCount}>
            <span style={{ width: `${progress}%` }} />
          </div>
        </section>

        {error && <div className="overdue-error" role="alert"><p>{error}</p><button type="button" onClick={() => { setLoading(true); setError(''); setReloadKey((key) => key + 1) }}>Try again</button></div>}
        {actionError && <p className="overdue-error" role="alert">{actionError}</p>}
        {loading ? (
          <p className="overdue-loading" role="status">Loading overdue tasks…</p>
        ) : !error && !totalCount ? (
          <section className="overdue-empty">
            <FiRefreshCw aria-hidden="true" />
            <h2>You’re all caught up</h2>
            <p>There are no overdue tasks to recover right now.</p>
            <Link to="/today">Return to today</Link>
          </section>
        ) : !error ? (
          <section className="overdue-tasks-section" aria-labelledby="overdue-tasks-heading">
            <h2 id="overdue-tasks-heading">Overdue tasks</h2>
            {renderGroup('Yesterday', groups.yesterday)}
            {renderGroup('Earlier this week', groups.thisWeek)}
            {renderGroup('Older', groups.older)}
          </section>
        ) : null}
      </div>

      <div className="overdue-bottom-action">
        <button type="button" onClick={() => setConfirmMoveAll(true)} disabled={loading || !allTasks.length || busyTaskId === 'all'}>
          {busyTaskId === 'all' ? 'Moving tasks…' : 'Move all to tomorrow (review first)'}
        </button>
      </div>
      {confirmMoveAll && (
        <InAppConfirmDialog
          title="Move all overdue tasks?"
          message={`Move all ${allTasks.length} overdue tasks to tomorrow? Review the list before confirming.`}
          confirmLabel="Move all to tomorrow"
          danger={false}
          busy={busyTaskId === 'all'}
          onCancel={() => setConfirmMoveAll(false)}
          onConfirm={() => { void confirmMoveAllToTomorrow() }}
        />
      )}
      {dropTarget && (
        <InAppConfirmDialog
          title="Drop this task?"
          message={`“${dropTarget.title}” will be removed from your active task list.`}
          confirmLabel="Drop task"
          danger
          busy={busyTaskId === dropTarget.id}
          onCancel={() => setDropTarget(null)}
          onConfirm={() => { void confirmDropTask() }}
        />
      )}
    </main>
  )
}

export default OverdueRecoveryPage
