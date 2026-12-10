import { useEffect, useState } from 'react'
import { FiArchive, FiCheckCircle, FiClock, FiRotateCcw, FiTrash2, FiX } from 'react-icons/fi'
import InAppConfirmDialog from '../components/InAppConfirmDialog.jsx'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'
import {
  emptyTaskTrash,
  getTasks,
  getTaskTrash,
  permanentlyDeleteTask,
  reopenTask,
  restoreTask,
} from '../services/taskService.js'

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat('en-KE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function TaskHistoryPage() {
  const [activeTab, setActiveTab] = useState('completed')
  const [completedTasks, setCompletedTasks] = useState([])
  const [trashedTasks, setTrashedTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyTaskId, setBusyTaskId] = useState(null)
  const [emptyingTrash, setEmptyingTrash] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [confirmation, setConfirmation] = useState(null)

  useEffect(() => {
    let active = true
    async function loadHistory() {
      try {
        const [completed, trashed] = await Promise.all([
          getTasks({ status: 'completed', sort: 'completed_at', dir: 'desc' }),
          getTaskTrash(),
        ])
        if (!active) return
        setCompletedTasks(Array.isArray(completed) ? completed : completed.items || [])
        setTrashedTasks(trashed)
      } catch (requestError) {
        if (active) setError(requestError.message || 'Could not load task history.')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadHistory()
    return () => { active = false }
  }, [])

  async function handleReopen(task) {
    setBusyTaskId(task.id)
    setError('')
    setMessage('')
    try {
      await reopenTask(task.id)
      setCompletedTasks((current) => current.filter((item) => item.id !== task.id))
      setMessage(`“${task.title}” moved back to your tasks.`)
    } catch (requestError) {
      setError(requestError.message || 'Could not reopen this task.')
    } finally {
      setBusyTaskId(null)
    }
  }

  async function handleRestore(task) {
    setBusyTaskId(task.id)
    setError('')
    setMessage('')
    try {
      await restoreTask(task.id)
      setTrashedTasks((current) => current.filter((item) => item.id !== task.id))
      setMessage(`“${task.title}” restored to your tasks.`)
    } catch (requestError) {
      setError(requestError.message || 'Could not restore this task.')
    } finally {
      setBusyTaskId(null)
    }
  }

  function handlePermanentDelete(task) {
    setConfirmation({ type: 'delete', task })
  }

  async function confirmPermanentDelete(task) {
    setBusyTaskId(task.id)
    setError('')
    setMessage('')
    try {
      await permanentlyDeleteTask(task.id)
      setTrashedTasks((current) => current.filter((item) => item.id !== task.id))
      setMessage(`“${task.title}” was permanently deleted.`)
    } catch (requestError) {
      setError(requestError.message || 'Could not permanently delete this task.')
    } finally {
      setBusyTaskId(null)
      setConfirmation(null)
    }
  }

  function handleEmptyTrash() {
    if (trashedTasks.length) setConfirmation({ type: 'empty' })
  }

  async function confirmEmptyTrash() {
    setEmptyingTrash(true)
    setError('')
    setMessage('')
    try {
      const result = await emptyTaskTrash()
      setTrashedTasks([])
      setMessage(`${result.deletedCount} ${result.deletedCount === 1 ? 'task was' : 'tasks were'} permanently deleted.`)
    } catch (requestError) {
      setError(requestError.message || 'Could not empty the bin.')
    } finally {
      setEmptyingTrash(false)
      setConfirmation(null)
    }
  }

  const visibleTasks = activeTab === 'completed' ? completedTasks : trashedTasks

  return (
    <main className="auth-page task-page workspace-page-layout task-history-page">
      <WorkspaceSidebar />
      <div className="task-workspace">
        <header className="task-heading">
          <p className="task-panel-eyebrow">YOUR TASK ARCHIVE</p>
          <h1>Task history</h1>
          <p className="task-heading-description">
            Completed tasks stay here for reference. Deleted tasks can be restored for 15 days.
          </p>
        </header>

        <section className="task-panel history-panel" aria-label="Task history">
          <div className="history-toolbar">
            <div className="history-tabs" role="tablist" aria-label="History sections">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'completed'}
                className={activeTab === 'completed' ? 'is-active' : ''}
                onClick={() => { setActiveTab('completed'); setMessage(''); setError('') }}
              >
                <FiCheckCircle aria-hidden="true" />
                Completed <span>{completedTasks.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'bin'}
                className={activeTab === 'bin' ? 'is-active' : ''}
                onClick={() => { setActiveTab('bin'); setMessage(''); setError('') }}
              >
                <FiTrash2 aria-hidden="true" />
                Bin <span>{trashedTasks.length}</span>
              </button>
            </div>
            {activeTab === 'bin' && trashedTasks.length > 0 && (
              <button
                className="history-empty-trash-button"
                type="button"
                onClick={handleEmptyTrash}
                disabled={emptyingTrash || busyTaskId !== null}
              >
                <FiTrash2 aria-hidden="true" />
                {emptyingTrash ? 'Emptying…' : 'Empty trash'}
              </button>
            )}
          </div>

          <div role="tabpanel" className="history-list">
            {error && <p className="form-error" role="alert">{error}</p>}
            {message && <p className="history-message" role="status">{message}</p>}
            {loading && <p role="status">Loading your history…</p>}
            {!loading && !error && visibleTasks.length === 0 && (
              <div className="history-empty">
                {activeTab === 'completed' ? <FiArchive aria-hidden="true" /> : <FiTrash2 aria-hidden="true" />}
                <h2>{activeTab === 'completed' ? 'No completed tasks yet' : 'Your bin is empty'}</h2>
                <p>
                  {activeTab === 'completed'
                    ? 'Tasks you complete will remain available here.'
                    : 'Deleted tasks will be available to restore for 15 days.'}
                </p>
              </div>
            )}
            {!loading && visibleTasks.map((task) => (
              <article className="history-task" key={task.id}>
                <div className="history-task-icon">
                  {activeTab === 'completed' ? <FiCheckCircle aria-hidden="true" /> : <FiTrash2 aria-hidden="true" />}
                </div>
                <div className="history-task-copy">
                  <h2>{task.title}</h2>
                  <p>
                    <FiClock aria-hidden="true" />
                    {activeTab === 'completed'
                      ? `Completed ${formatDate(task.completed_at)}`
                      : `Deleted ${formatDate(task.deleted_at)}`}
                  </p>
                  {activeTab === 'bin' && task.recovery_expires_at && (
                    <small>Restore by {formatDate(task.recovery_expires_at)}</small>
                  )}
                  {task.description && <p className="history-task-description">{task.description}</p>}
                </div>
                {activeTab === 'completed' ? (
                  <button
                    className="history-action"
                    type="button"
                    onClick={() => handleReopen(task)}
                    disabled={busyTaskId === task.id}
                  >
                    <FiRotateCcw aria-hidden="true" />
                    {busyTaskId === task.id ? 'Reopening…' : 'Reopen'}
                  </button>
                ) : (
                  <div className="history-task-actions">
                    <button
                      className="history-action"
                      type="button"
                      onClick={() => handleRestore(task)}
                      disabled={busyTaskId === task.id || emptyingTrash}
                    >
                      <FiRotateCcw aria-hidden="true" />
                      {busyTaskId === task.id ? 'Restoring…' : 'Restore'}
                    </button>
                    <button
                      className="history-danger-action"
                      type="button"
                      onClick={() => handlePermanentDelete(task)}
                      disabled={busyTaskId === task.id || emptyingTrash}
                    >
                      <FiX aria-hidden="true" />
                      Delete permanently
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      </div>
      {confirmation?.type === 'delete' && (
        <InAppConfirmDialog
          title="Permanently delete this task?"
          message={`“${confirmation.task.title}” cannot be recovered after deletion.`}
          confirmLabel="Delete permanently"
          busy={busyTaskId === confirmation.task.id}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => { void confirmPermanentDelete(confirmation.task) }}
        />
      )}
      {confirmation?.type === 'empty' && (
        <InAppConfirmDialog
          title="Empty the bin?"
          message={`Permanently delete all ${trashedTasks.length} tasks in the bin? This cannot be undone.`}
          confirmLabel="Empty trash"
          busy={emptyingTrash}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => { void confirmEmptyTrash() }}
        />
      )}
    </main>
  )
}

export default TaskHistoryPage
