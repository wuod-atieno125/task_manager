
import { useEffect, useState } from 'react'
import { FiCalendar, FiDollarSign, FiLayers, FiPlus, FiRepeat, FiUser } from 'react-icons/fi'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'
import { useAuth } from '../context/useAuth.js'
import { recordTaskCompletion } from '../services/focusHistory.js'
import {
  getTasks,
  createTask,
  completeTask,
  deleteTask,
  updateTask,
  reopenTask,
  parseTaskCapture,
  getCashDue,
  createRecurringTask,
  applyTaskTemplate,
  markTaskPaid,
  setTaskTags,
} from '../services/taskService.js'

function getLocalDateString() {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getNairobiDateString() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function getTaskStatusChip(task) {
  if (task.status === 'completed') return { label: 'Completed', kind: 'completed' }
  const dueDate = String(task.due_date || '').slice(0, 10)
  if (!dueDate) return { label: 'No due date', kind: 'no-date' }
  const today = getNairobiDateString()
  if (dueDate < today) return { label: 'Overdue', kind: 'overdue' }
  if (dueDate === today) return { label: 'Due today', kind: 'today' }
  return { label: 'Upcoming', kind: 'upcoming' }
}

function formatTaskDate(value) {
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`)
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' })
}

function isValidDateString(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return parsed.toISOString().slice(0, 10) === value
}

function TasksPage() {
  const { user, loading } = useAuth()
  const firstName = user?.name?.trim().split(/\s+/)[0] || user?.username || ''
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [priority, setPriority] = useState('medium')
  const [dueAt, setDueAt] = useState('')
  const [estimateMinutes, setEstimateMinutes] = useState('')
  const [amountCents, setAmountCents] = useState('')
  const [currency, setCurrency] = useState('KES')
  const [category, setCategory] = useState('')
  const [notes, setNotes] = useState('')
  const [tags, setTags] = useState('')
  const [creating, setCreating] = useState(false)
  const [formError, setFormError] = useState('')
  const [formSuccess, setFormSuccess] = useState('')
  const [editingTaskId, setEditingTaskId] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [updating, setUpdating] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [sort, setSort] = useState('created_at')
  const [sortDirection, setSortDirection] = useState('desc')
  const [captureText, setCaptureText] = useState('')
  const [capturePreview, setCapturePreview] = useState(null)
  const [captureError, setCaptureError] = useState('')
  const [captureBusy, setCaptureBusy] = useState(false)
  const [productivityBusy, setProductivityBusy] = useState(false)
  const [cashSummary, setCashSummary] = useState(null)
  const [templateId, setTemplateId] = useState('semester')
  const [templateAnchor, setTemplateAnchor] = useState(() => getLocalDateString())
  const [recurrenceTitle, setRecurrenceTitle] = useState('')
  const [recurrenceFrequency, setRecurrenceFrequency] = useState('weekly')
  const [productivityError, setProductivityError] = useState('')
  const [productivitySuccess, setProductivitySuccess] = useState('')

  const [tasks, setTasks] = useState([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [error, setError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [deletingTask, setDeletingTask] = useState(false)
  const [undoTaskId, setUndoTaskId] = useState(null)

  useEffect(() => {
    if (!undoTaskId) return undefined

    const timeoutId = window.setTimeout(() => {
      setUndoTaskId((current) => current === undoTaskId ? null : current)
    }, 3000)
    return () => window.clearTimeout(timeoutId)
  }, [undoTaskId])

  const visibleTasks = dateFilter
    ? tasks.filter((task) => String(task.due_date || '').slice(0, 10) === dateFilter)
    : tasks

  
  useEffect(() => {
    if (loading || !user) return

    async function loadTasks() {
      setTasksLoading(true)
      setError('')

      try {
        const data = await getTasks({
          search,
          status: statusFilter,
          priority: priorityFilter,
          sort,
          dir: sortDirection,
        })

        setTasks(Array.isArray(data) ? data : (data.items || []))
      } catch (err) {
        setError(err.message || 'Failed to load tasks.')
      } finally {
        setTasksLoading(false)
      }
    }

    loadTasks()
  }, [user, loading, search, statusFilter, priorityFilter, sort, sortDirection])

  useEffect(() => {
    if (!deleteTarget || deletingTask) return

    function handleDialogKeyDown(event) {
      if (event.key === 'Escape') {
        setDeleteTarget(null)
        setDeleteError('')
      }
    }

    window.addEventListener('keydown', handleDialogKeyDown)
    return () => window.removeEventListener('keydown', handleDialogKeyDown)
  }, [deleteTarget, deletingTask])

  useEffect(() => {
    function handleQuickCaptureShortcut(event) {
      if (event.key.toLowerCase() === 'q' && !event.ctrlKey && !event.metaKey && !event.altKey &&
        !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) {
        event.preventDefault()
        document.getElementById('quick-capture-input')?.focus()
      }
    }
    window.addEventListener('keydown', handleQuickCaptureShortcut)
    return () => window.removeEventListener('keydown', handleQuickCaptureShortcut)
  }, [])

  async function handleParseCapture(event) {
    event.preventDefault()
    setCaptureBusy(true)
    setCaptureError('')
    try {
      const preview = await parseTaskCapture(captureText)
      setCapturePreview(preview)
    } catch (err) {
      setCaptureError(err.message || 'Could not interpret this task.')
    } finally {
      setCaptureBusy(false)
    }
  }

  async function handleSaveCapture() {
    if (!capturePreview?.title) return
    setCaptureBusy(true)
    setCaptureError('')
    try {
      const dueDate = capturePreview.dueAt
        ? String(capturePreview.dueAt).slice(0, 10)
        : getLocalDateString()
      const created = await createTask({
        title: capturePreview.title,
        description: '',
        dueDate,
        priority: capturePreview.priority || 'medium',
        estimateMinutes: capturePreview.estimate || undefined,
      })
      setTasks((current) => [created, ...current])
      setCaptureText('')
      setCapturePreview(null)
    } catch (err) {
      setCaptureError(err.message || 'Could not save this task.')
    } finally {
      setCaptureBusy(false)
    }
  }

  async function handleLoadCashSummary() {
    setProductivityBusy(true)
    setProductivityError('')
    try {
      setCashSummary(await getCashDue('month'))
    } catch (err) {
      setProductivityError(err.message || 'Could not load cash obligations.')
    } finally {
      setProductivityBusy(false)
    }
  }

  async function handleMarkTaskPaid(taskId) {
    setProductivityBusy(true)
    setProductivityError('')
    try {
      await markTaskPaid(taskId)
      setCashSummary(await getCashDue('month'))
    } catch (err) {
      setProductivityError(err.message || 'Could not update this payment.')
    } finally {
      setProductivityBusy(false)
    }
  }

  async function handleApplyTemplate(event) {
    event.preventDefault()
    setProductivityBusy(true)
    setProductivityError('')
    setProductivitySuccess('')
    try {
      const created = await applyTaskTemplate(templateId, templateAnchor)
      setTasks((current) => [...created, ...current])
      setProductivitySuccess(`${created.length} template tasks added.`)
    } catch (err) {
      setProductivityError(err.message || 'Could not apply template.')
    } finally {
      setProductivityBusy(false)
    }
  }

  async function handleCreateRecurrence(event) {
    event.preventDefault()
    if (!recurrenceTitle.trim()) return
    setProductivityBusy(true)
    setProductivityError('')
    setProductivitySuccess('')
    try {
      await createRecurringTask({
        title: recurrenceTitle.trim(),
        frequency: recurrenceFrequency,
        startDate: getLocalDateString(),
        priority: 'medium',
      })
      setRecurrenceTitle('')
      setProductivitySuccess('Recurring task rule created.')
    } catch (err) {
      setProductivityError(err.message || 'Could not create recurrence.')
    } finally {
      setProductivityBusy(false)
    }
  }


  async function handleCreateTask(event) {
    event.preventDefault()

    setFormError('')
    setFormSuccess('')

    if (!title.trim()) {
      setFormError('Task title is required.')
      return
    }

    if (!dueDate) {
      setFormError('Please select a due date.')
      return
    }

    if (!isValidDateString(dueDate)) {
      setFormError('Enter a valid due date.')
      return
    }

    if (dueDate < getLocalDateString()) {
      setFormError('Due date cannot be earlier than today.')
      return
    }

    setCreating(true)

    try {
      const taskData = {
        title: title.trim(),
        description: description.trim(),
        dueDate,
        priority,
        dueAt: dueAt || null,
        estimateMinutes: estimateMinutes ? Number(estimateMinutes) : null,
        amountCents: amountCents ? Math.round(Number(amountCents) * 100) : 0,
        currency,
        category: category.trim(),
        notes: notes.trim(),
      }

      const newTask = await createTask(taskData)
      if (tags.trim()) {
        await setTaskTags(newTask.id, tags.split(',').map((tag) => tag.trim()).filter(Boolean))
      }

      setTasks((currentTasks) => [newTask, ...currentTasks])
      setTitle('')
      setDescription('')
      setDueDate('')
      setPriority('medium')
      setDueAt('')
      setEstimateMinutes('')
      setAmountCents('')
      setCurrency('KES')
      setCategory('')
      setNotes('')
      setTags('')
      setFormSuccess('Task created successfully.')
    } catch (err) {
      setFormError(err.message || 'Failed to create task.')
    } finally {
      setCreating(false)
    }
  }

  async function handleCompleteTask(taskId) {
    setError('')

    try {
      const completedTask = tasks.find((task) => task.id === taskId)
      await completeTask(taskId)
      recordTaskCompletion(user?.id || user?.email || user?.username, completedTask)

      setTasks((currentTasks) =>
        currentTasks.map((task) =>
          task.id === taskId
            ? { ...task, status: 'completed' }
            : task
        )
      )
      setUndoTaskId(taskId)
    } catch (err) {
      setError(err.message || 'Failed to complete task.')
    }
  }

  async function handleUndoTask(taskId) {
    try {
      const reopened = await reopenTask(taskId)
      setTasks((currentTasks) => currentTasks.map((task) =>
        task.id === taskId ? reopened : task
      ))
      setUndoTaskId(null)
    } catch (err) {
      setError(err.message || 'Failed to reopen task.')
      setUndoTaskId(null)
    }
  }


  async function handleDeleteTask(taskId) {
    setDeleteError('')
    setDeletingTask(true)

    try {
      await deleteTask(taskId)

      setTasks((currentTasks) =>
        currentTasks.filter((task) => task.id !== taskId)
      )
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete task.')
    } finally {
      setDeletingTask(false)
    }
  }

  function handleStartEditing(task) {
    if (task.status === 'completed') return

    setEditingTaskId(task.id)

    setEditForm({
      title: task.title || '',
      description: task.description || '',
      dueDate: task.due_date ? task.due_date.slice(0, 10) : '',
      priority: task.priority || 'medium',
    })

    setError('')
  }

  function handleEditChange(event) {
    const { name, value } = event.target

    setEditForm((currentForm) => ({
      ...currentForm,
      [name]: value,
    }))
  }

  async function handleUpdateTask(event) {
    event.preventDefault()
    setError('')

    const taskBeingEdited = tasks.find((task) => task.id === editingTaskId)
    if (taskBeingEdited?.status === 'completed') {
      setError('Completed tasks cannot be edited.')
      setEditingTaskId(null)
      return
    }

    if (!editForm.title.trim()) {
      setError('Task title is required.')
      return
    }

    if (editForm.dueDate) {
      if (!isValidDateString(editForm.dueDate)) {
        setError('Enter a valid due date.')
        return
      }
      if (editForm.dueDate < getLocalDateString()) {
        setError('Due date cannot be earlier than today.')
        return
      }
    }

    setUpdating(true)

    try {
      const updatedTask = await updateTask(
        editingTaskId,
        {
          ...editForm,
          title: editForm.title.trim(),
          description: editForm.description.trim(),
          dueDate: editForm.dueDate || null,
        }
      )

      setTasks((currentTasks) =>
        currentTasks.map((task) =>
          task.id === editingTaskId ? updatedTask : task
        )
      )

      setEditingTaskId(null)
      setEditForm({})
    } catch (err) {
      setError(err.message || 'Failed to update task.')
    } finally {
      setUpdating(false)
    }
  }

  if (loading) {
    return <main className="auth-page">Checking session...</main>
  }

  if (!user) {
    return null
  }

  return (
    <main className="auth-page task-page workspace-page-layout">
      <WorkspaceSidebar />
      <div className="task-workspace">
        <header className="task-heading">
            <p className="task-heading-welcome">
              {user.profile_picture
                ? <img className="task-profile-picture" src={user.profile_picture} alt={`${firstName}'s profile`} />
                : <span className="task-profile-picture task-profile-picture-fallback" aria-hidden="true"><FiUser /></span>}
              <span>Welcome, <span className="task-user-name">{firstName}</span>.</span>
            </p>
          <h1>My Tasks</h1>
          <p className="task-heading-description">Record upcoming work, assign priorities, and maintain a clear view of deadlines and progress.</p>
        </header>

        <section className="task-panel task-capture-panel" aria-labelledby="quick-capture-heading">
          <form onSubmit={handleParseCapture}>
            <div>
              <p className="task-panel-eyebrow">QUICK CAPTURE · PRESS Q</p>
              <h2 id="quick-capture-heading">Turn a sentence into a task</h2>
            </div>
            <input
              id="quick-capture-input"
              type="text"
              value={captureText}
              onChange={(event) => { setCaptureText(event.target.value); setCapturePreview(null) }}
              placeholder="Pay KPLC Friday 5pm 30m high"
            />
            <button className="secondary-button" type="submit" disabled={!captureText.trim() || captureBusy}>
              {captureBusy ? 'Reading...' : 'Preview'}
            </button>
          </form>
          {captureError && <p className="form-error" role="alert">{captureError}</p>}
          {capturePreview && (
            <div className="task-capture-preview">
              <div><strong>{capturePreview.title}</strong><span>{capturePreview.priority} priority</span></div>
              {capturePreview.dueAt && <small>Due {new Date(capturePreview.dueAt).toLocaleString()}</small>}
              {capturePreview.estimate && <small>{capturePreview.estimate} minute estimate</small>}
              {capturePreview.ambiguities?.length > 0 && <p>{capturePreview.ambiguities.join(' · ')}</p>}
              <button className="primary-button" type="button" onClick={handleSaveCapture} disabled={captureBusy}>Add task</button>
            </div>
          )}
        </section>

        <section className="task-panel task-productivity-panel" aria-labelledby="productivity-heading">
          <div className="task-productivity-heading">
            <p className="task-panel-eyebrow">PRODUCTIVITY</p>
            <h2 id="productivity-heading">Plan ahead, with less effort</h2>
            <p>Reuse a proven checklist, automate regular tasks, and keep payments visible alongside your work.</p>
          </div>
          {productivityError && <p className="form-error" role="alert">{productivityError}</p>}
          {productivitySuccess && <p className="account-message account-success" role="status">{productivitySuccess}</p>}
          <details className="task-productivity-disclosure">
            <summary><span>Templates, recurring tasks, and payments</span><span className="task-disclosure-hint">Open planning tools</span></summary>
            <div className="task-productivity-grid">
            <article className="task-feature-card">
              <span className="task-feature-icon"><FiLayers aria-hidden="true" /></span>
              <p className="task-feature-kicker">READY-MADE CHECKLISTS</p>
              <h3>Start with a template</h3>
              <p>Choose a set of steps and schedule it from a date that works for you.</p>
              <form onSubmit={handleApplyTemplate}>
                <label htmlFor="template-id">Choose a template</label>
                <select id="template-id" value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                  <option value="semester">Starting a semester</option>
                  <option value="job_application">Job application</option>
                  <option value="monthly_restock">Monthly restock</option>
                  <option value="business_closing">Business closing routine</option>
                  <option value="event_contributions">Event contributions</option>
                </select>
                <label htmlFor="template-anchor">Start date</label>
                <input id="template-anchor" type="date" value={templateAnchor} onChange={(event) => setTemplateAnchor(event.target.value)} />
                <button className="secondary-button" type="submit" disabled={productivityBusy}><FiCalendar aria-hidden="true" /> Apply template</button>
              </form>
            </article>

            <article className="task-feature-card">
              <span className="task-feature-icon"><FiRepeat aria-hidden="true" /></span>
              <p className="task-feature-kicker">AUTOMATE YOUR ROUTINE</p>
              <h3>Repeat a task</h3>
              <p>Keep regular responsibilities on your schedule without recreating them each time.</p>
              <form onSubmit={handleCreateRecurrence}>
                <label htmlFor="recurrence-title">Task name</label>
                <input id="recurrence-title" value={recurrenceTitle} onChange={(event) => setRecurrenceTitle(event.target.value)} maxLength={150} placeholder="e.g. Review my week" />
                <label htmlFor="recurrence-frequency">Repeat</label>
                <select id="recurrence-frequency" value={recurrenceFrequency} onChange={(event) => setRecurrenceFrequency(event.target.value)}>
                  <option value="daily">Every day</option>
                  <option value="weekly">Every week</option>
                  <option value="monthly">Every month</option>
                </select>
                <button className="secondary-button" type="submit" disabled={productivityBusy || !recurrenceTitle.trim()}><FiRepeat aria-hidden="true" /> Create routine</button>
              </form>
            </article>

            <article className="task-feature-card task-obligations-card">
              <span className="task-feature-icon"><FiDollarSign aria-hidden="true" /></span>
              <p className="task-feature-kicker">MONEY, WITH CONTEXT</p>
              <h3>Cash obligations</h3>
              <p>Review task-related payments and keep paid items accounted for.</p>
              <button className="secondary-button" type="button" onClick={handleLoadCashSummary} disabled={productivityBusy}>
                <FiDollarSign aria-hidden="true" /> {productivityBusy ? 'Loading…' : 'Review obligations'}
              </button>
              {cashSummary && (
                <div className="task-cash-summary" aria-live="polite">
                  <p>{cashSummary.items.length} tracked {cashSummary.items.length === 1 ? 'obligation' : 'obligations'}</p>
                  {cashSummary.items.map((item) => (
                    <div key={item.id}>
                      <strong>{item.title}</strong>
                      <span>{item.currency || 'KES'} {(Number(item.amount_cents || 0) / 100).toLocaleString()}</span>
                      {item.paid_at
                        ? <small>Paid</small>
                        : <button type="button" disabled={productivityBusy} onClick={() => handleMarkTaskPaid(item.id)}>Mark paid</button>}
                    </div>
                  ))}
                  {cashSummary.items.length === 0 && <p>No financial obligations found. Add an amount to a task to track it here.</p>}
                </div>
              )}
            </article>
            </div>
          </details>
        </section>

        <section
          id="create-task-section"
          className="task-panel task-create-panel"
        >
          <details className="task-create-disclosure">
            <summary>
              <span className="task-create-disclosure-icon"><FiPlus aria-hidden="true" /></span>
              <span><strong>Create a task</strong><small>Add a due date, priority, estimate, or amount.</small></span>
              <span className="task-disclosure-plus" aria-hidden="true">+</span>
            </summary>
            <form className="task-form" onSubmit={handleCreateTask}>
            <h2 className="visually-hidden" id="create-task-heading">Create a task</h2>

            <label htmlFor="title">Task title</label>
            <input
              id="title"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={150}
              required
            />

            <label htmlFor="description">Description</label>
            <textarea
              id="description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
            />

            <div className="task-inline-fields">
              <div className="task-inline-field">
                <label htmlFor="dueDate">Due date</label>
                <input
                  id="dueDate"
                  type="date"
                  min={getLocalDateString()}
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                />
              </div>

              <div className="task-inline-field">
                <label htmlFor="priority">Priority</label>
                <select
                  id="priority"
                  value={priority}
                  onChange={(event) => setPriority(event.target.value)}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>

            <label htmlFor="dueAt">Due time</label>
            <input id="dueAt" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} />
            <label htmlFor="estimateMinutes">Estimate (minutes)</label>
            <input id="estimateMinutes" type="number" min="1" value={estimateMinutes} onChange={(event) => setEstimateMinutes(event.target.value)} />
            <label htmlFor="amountCents">Amount (KES)</label>
            <input id="amountCents" type="number" min="0" step="0.01" value={amountCents} onChange={(event) => setAmountCents(event.target.value)} />
            <label htmlFor="currency">Currency</label>
            <input id="currency" value={currency} maxLength={3} onChange={(event) => setCurrency(event.target.value.toUpperCase())} />
            <label htmlFor="category">Category</label>
            <input id="category" value={category} maxLength={80} onChange={(event) => setCategory(event.target.value)} />
            <label htmlFor="notes">Notes</label>
            <textarea id="notes" value={notes} rows={2} onChange={(event) => setNotes(event.target.value)} />
            <label htmlFor="tags">Tags</label>
            <input id="tags" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="study, exam, travel" />

            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}

            {formSuccess && (
              <p className="account-message account-success" role="status">
                {formSuccess}
              </p>
            )}

            <button
              className="primary-button"
              type="submit"
              disabled={creating}
            >
              {creating ? 'Creating task...' : 'Create Task'}
            </button>
            </form>
          </details>
        </section>

        <section
          id="task-filters-section"
          className="task-panel task-filters"
          aria-labelledby="task-filters-heading"
        >
          <h2 id="task-filters-heading">Search and Filter Tasks</h2>

          <label htmlFor="task-search">Search tasks</label>
          <input
            id="task-search"
            type="search"
            placeholder="Search by title or description"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          <label htmlFor="status-filter">Filter by status</label>
          <select
            id="status-filter"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="completed">Completed</option>
          </select>

          <label htmlFor="priority-filter">Filter by priority</label>
          <select
            id="priority-filter"
            value={priorityFilter}
            onChange={(event) => setPriorityFilter(event.target.value)}
          >
            <option value="">All priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>

          <label htmlFor="date-filter">Filter by due date</label>
          <input
            id="date-filter"
            type="date"
            value={dateFilter}
            onChange={(event) => setDateFilter(event.target.value)}
          />
          <label htmlFor="task-sort">Sort by</label>
          <select id="task-sort" value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="created_at">Newest created</option>
            <option value="due_date">Due date</option>
            <option value="priority">Priority</option>
          </select>
          <label htmlFor="task-sort-direction">Direction</label>
          <select id="task-sort-direction" value={sortDirection} onChange={(event) => setSortDirection(event.target.value)}>
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setSearch('')
              setStatusFilter('')
              setPriorityFilter('')
              setDateFilter('')
              setSort('created_at')
              setSortDirection('desc')
            }}
          >
            Clear Filters
          </button>
        </section>

        <section id="task-results" className="task-panel task-results" aria-label="Task results">
            {tasksLoading && <p>Loading your tasks...</p>}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          {!tasksLoading && !error && (
            <p role="status">
              Tasks displayed: {visibleTasks.length}
            </p>
          )}

          {undoTaskId && (
            <div className="task-undo-toast" role="status">
              <span>Task completed</span>
              <button type="button" onClick={() => handleUndoTask(undoTaskId)}>Undo</button>
            </div>
          )}

          {!tasksLoading && !error && visibleTasks.length === 0 && (
            <p>
              {search || statusFilter || priorityFilter || dateFilter
                ? 'No tasks match the selected search and filter criteria.'
                : 'No tasks have been added yet. Create a task to begin organizing your work.'}
            </p>
          )}


          {!tasksLoading && visibleTasks.length > 0 && (
            <ul className="task-list">
              {visibleTasks.map((task) => {
                const statusChip = getTaskStatusChip(task)
                return (
                <li className="task-item" key={task.id}>
                  <h2>{task.title}</h2>
                  <div className="task-card-chips" role="group" aria-label="Task status and priority">
                    <span className={`task-status-chip task-status-${statusChip.kind}`}>{statusChip.label}</span>
                    <span className={`task-priority-chip task-priority-${String(task.priority || 'medium').toLowerCase()}`}>{task.priority || 'Medium'} priority</span>
                  </div>

                  {editingTaskId === task.id && (
                  <form className="task-form task-edit-form" onSubmit={handleUpdateTask}>
                      <h3>Edit Task</h3>

                      <label htmlFor={`edit-title-${task.id}`}>Title</label>
                      <input
                        id={`edit-title-${task.id}`}
                        name="title"
                        value={editForm.title}
                        onChange={handleEditChange}
                        maxLength={150}
                        required
                      />

                      <label htmlFor={`edit-description-${task.id}`}>Description</label>
                      <textarea
                        id={`edit-description-${task.id}`}
                        name="description"
                        value={editForm.description}
                        onChange={handleEditChange}
                        rows={3}
                      />

                      <label htmlFor={`edit-dueDate-${task.id}`}>Due date</label>
                      <input
                        id={`edit-dueDate-${task.id}`}
                        name="dueDate"
                        type="date"
                        min={getLocalDateString()}
                        value={editForm.dueDate}
                        onChange={handleEditChange}
                      />

                      <label htmlFor={`edit-priority-${task.id}`}>Priority</label>
                      <select
                        id={`edit-priority-${task.id}`}
                        name="priority"
                        value={editForm.priority}
                        onChange={handleEditChange}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>

                      <button
                        className="primary-button"
                        type="submit"
                        disabled={updating}
                      >
                        {updating ? 'Saving changes...' : 'Save Changes'}
                      </button>

                      <button
                        className="secondary-button"
                        type="button"
                        disabled={updating}
                        onClick={() => {
                          setEditingTaskId(null)
                          setEditForm({})
                        }}
                      >
                        Cancel
                      </button>
                    </form>
                  )}


                  {task.description && (
                    <p className="task-description">{task.description}</p>
                  )}

                  {task.due_date && <p className="task-due-line">Due {formatTaskDate(task.due_date)}</p>}

                  <div className="task-actions">
                    {task.status !== 'completed' && (
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => handleStartEditing(task)}
                      >
                        Edit
                      </button>
                    )}
                    {task.status !== 'completed' && (
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => handleCompleteTask(task.id)}
                      >
                        Mark as Completed
                      </button>
                    )}
                    {task.status === 'completed' && (
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => handleUndoTask(task.id)}
                      >
                        Reopen
                      </button>
                    )}

                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => {
                        setDeleteError('')
                        setDeleteTarget(task)
                      }}
                    >
                      Delete Task
                    </button>
                  </div>


                </li>
                )
              })}
            </ul>
          )}
        </section>
        </div>

        {deleteTarget && (
          <div className="delete-dialog-overlay">
            <section
              className="delete-dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-dialog-title"
              aria-describedby="delete-dialog-description"
            >
              <h2 id="delete-dialog-title">Delete this task?</h2>
              <p id="delete-dialog-description">
                “{deleteTarget.title}” will be permanently removed.
              </p>
              {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
              <div className="delete-dialog-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => {
                    setDeleteTarget(null)
                    setDeleteError('')
                  }}
                  disabled={deletingTask}
                  autoFocus
                >
                  Cancel
                </button>
                <button
                  className="delete-confirm-button"
                  type="button"
                  onClick={() => handleDeleteTask(deleteTarget.id)}
                  disabled={deletingTask}
                >
                  {deletingTask ? 'Deleting...' : 'Delete task'}
                </button>
              </div>
            </section>
          </div>
        )}

    </main>
  )
}

export default TasksPage
