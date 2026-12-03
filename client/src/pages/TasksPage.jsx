
import { useEffect, useState } from 'react'
import { FiUser } from 'react-icons/fi'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'
import { useAuth } from '../context/useAuth.js'
import { recordTaskCompletion } from '../services/focusHistory.js'
import {
  getTasks,
  createTask,
  completeTask,
  deleteTask,
  updateTask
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

  const [tasks, setTasks] = useState([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [error, setError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [deletingTask, setDeletingTask] = useState(false)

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
        })

        setTasks(data)
      } catch (err) {
        setError(err.message || 'Failed to load tasks.')
      } finally {
        setTasksLoading(false)
      }
    }

    loadTasks()
  }, [user, loading, search, statusFilter, priorityFilter])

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
      }

      const newTask = await createTask(taskData)

      setTasks((currentTasks) => [newTask, ...currentTasks])
      setTitle('')
      setDescription('')
      setDueDate('')
      setPriority('medium')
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
    } catch (err) {
      setError(err.message || 'Failed to complete task.')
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

        <section
          id="create-task-section"
          className="task-panel task-create-panel"
          aria-labelledby="create-task-heading"
        >
          <form className="task-form" onSubmit={handleCreateTask}>
            <h2 id="create-task-heading">Create a Task</h2>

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
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setSearch('')
              setStatusFilter('')
              setPriorityFilter('')
              setDateFilter('')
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
