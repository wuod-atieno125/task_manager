import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiAlertCircle, FiBell, FiCheckCircle, FiX } from 'react-icons/fi'
import { useAuth } from '../context/useAuth.js'
import { getNotifications, markAllNotificationsRead, markNotificationRead } from '../services/notificationService.js'

function TaskReminderBell() {
  const { user } = useAuth()
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    let active = true
    async function loadReminders() {
      setLoading(true)
      try {
        const data = await getNotifications(false)
        if (active) {
          setNotifications(Array.isArray(data) ? data : [])
          setError('')
        }
      } catch (err) {
        if (active) setError(err.message || 'Could not load reminders.')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadReminders()
    return () => { active = false }
  }, [user])

  useEffect(() => {
    if (!user) return undefined
    const refresh = () => getNotifications(false).then((data) => setNotifications(Array.isArray(data) ? data : [])).catch(() => {})
    const interval = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refresh)
    }
  }, [user])

  useEffect(() => {
    if (!open) return undefined
    function closeOnOutsideClick(event) {
      if (!menuRef.current?.contains(event.target)) setOpen(false)
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  const reminders = useMemo(() => {
    return notifications.filter((item) => !item.read_at)
  }, [notifications])

  async function openNotification(notification) {
    if (!notification.read_at) {
      await markNotificationRead(notification.id)
      setNotifications((current) => current.map((item) =>
        item.id === notification.id ? { ...item, read_at: new Date().toISOString() } : item))
    }
  }

  async function readAll() {
    await markAllNotificationsRead()
    setNotifications((current) => current.map((item) => ({ ...item, read_at: item.read_at || new Date().toISOString() })))
  }

  return (
    <div className="task-reminder" ref={menuRef}>
      <button
        className="task-reminder-trigger"
        type="button"
        aria-label={reminders.length ? `${reminders.length} task reminders` : 'Task reminders'}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((current) => !current)}
      >
        <FiBell aria-hidden="true" />
        {reminders.length > 0 && <span className="task-reminder-count" aria-hidden="true">{reminders.length > 9 ? '9+' : reminders.length}</span>}
      </button>
      {open && (
        <section className="task-reminder-panel" aria-label="Task reminders">
          <header className="task-reminder-panel-heading">
            <div><span className="task-reminder-panel-icon"><FiBell aria-hidden="true" /></span><div><strong>Reminders</strong><small>Overdue and due today</small></div></div>
            <button type="button" className="task-reminder-close" aria-label="Close reminders" onClick={() => setOpen(false)}><FiX aria-hidden="true" /></button>
            {reminders.length > 0 && <button type="button" onClick={readAll}>Mark all read</button>}
          </header>
          {loading ? (
            <p className="task-reminder-empty" role="status">Checking your tasks…</p>
          ) : error ? (
            <p className="task-reminder-empty" role="alert">{error}</p>
          ) : reminders.length ? (
            <ul className="task-reminder-list">
              {reminders.slice(0, 6).map((notification) => (
                <li key={notification.id}>
                  <span className="task-reminder-item-icon is-overdue"><FiAlertCircle aria-hidden="true" /></span>
                  <Link to={notification.task_id ? '/tasks' : '/dashboard'} onClick={() => { openNotification(notification); setOpen(false) }}>
                    <strong>{notification.title}</strong>
                    <small>{notification.body}</small>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="task-reminder-empty"><FiCheckCircle aria-hidden="true" /> You’re all caught up. No tasks are overdue or due today.</p>
          )}
          <Link className="task-reminder-view-all" to="/reminder-list" onClick={() => setOpen(false)}>Open reminders <span aria-hidden="true">→</span></Link>
        </section>
      )}
    </div>
  )
}

export default TaskReminderBell
