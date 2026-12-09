import { useEffect, useRef, useState } from 'react'
import { FiX } from 'react-icons/fi'
import { createTask, parseTaskCapture } from '../services/taskService.js'
import { getNotificationSettings } from '../services/notificationSettingsService.js'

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

function getDateTimeValue(value, timezone) {
  const date = value ? new Date(value) : new Date()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]))
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`
}

function getInstant(localDateTime, timezone) {
  if (!localDateTime) return null
  const [date, time] = localDateTime.split('T')
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(localAsUtc))
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  const representedAsUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute)
  )
  const instant = new Date(localAsUtc - (representedAsUtc - localAsUtc))
  return getDateTimeValue(instant, timezone) === localDateTime ? instant : null
}

function addDays(dateKey, days) {
  const date = new Date(`${dateKey}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function getWeekdayChoices(text, timezone, dateTime) {
  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  const weekday = weekdays.find((day) => new RegExp(`\\b${day}\\b`, 'i').test(text))
  const baseDate = dateTime?.slice(0, 10) || getDateKey(new Date(), timezone)
  if (!weekday) return [baseDate, addDays(baseDate, 7)]

  const targetDay = weekdays.indexOf(weekday)
  const currentDay = new Date(`${getDateKey(new Date(), timezone)}T12:00:00Z`).getUTCDay()
  const daysUntil = (targetDay - currentDay + 7) % 7 || 7
  const nextDate = addDays(getDateKey(new Date(), timezone), daysUntil)
  return [nextDate, addDays(nextDate, 7)]
}

function formatDateChoice(dateKey, timezone) {
  return new Date(`${dateKey}T12:00:00Z`).toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'short',
    timeZone: timezone,
  })
}

function formatReminderPreferences(settings) {
  if (!settings) return 'Using your defaults'
  if (settings.email_enabled === false && settings.in_app_enabled === false) return 'Reminders off'

  const offsets = Array.isArray(settings.default_offsets) ? settings.default_offsets : []
  const labels = offsets.map((offset) => ({
    0: 'At due time',
    15: '15 min before',
    60: '1 hour before',
    1440: '1 day before',
  })[Number(offset)]).filter(Boolean)

  return labels.length ? labels.join(', ') : 'Using your defaults'
}

function QuickAddPanel({ timezone = 'Africa/Nairobi', onClose, onSaved }) {
  const panelRef = useRef(null)
  const promptRef = useRef(null)
  const [captureText, setCaptureText] = useState('')
  const [title, setTitle] = useState('')
  const [dateTime, setDateTime] = useState(() => `${getDateKey(new Date(), timezone)}T17:00`)
  const [priority, setPriority] = useState('medium')
  const [estimate, setEstimate] = useState('')
  const [amount, setAmount] = useState('')
  const [dateChoiceConfirmed, setDateChoiceConfirmed] = useState(false)
  const [parsed, setParsed] = useState(null)
  const [parseBusy, setParseBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [settings, setSettings] = useState(null)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    const previousFocus = document.activeElement
    document.body.style.overflow = 'hidden'
    function closeOnEscape(event) {
      if (event.key === 'Escape') onClose()
    }
    function keepFocusInside(event) {
      if (event.key !== 'Tab') return
      const focusable = panelRef.current?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')
      if (!focusable?.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    promptRef.current?.focus()
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('keydown', keepFocusInside)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('keydown', keepFocusInside)
      previousFocus?.focus?.()
    }
  }, [onClose])

  useEffect(() => {
    let active = true
    getNotificationSettings()
      .then((data) => { if (active) setSettings(data) })
      .catch((requestError) => { if (active) setError(requestError.message || 'Could not load reminder settings.') })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const text = captureText.trim()
    if (!text) return undefined

    let active = true
    const timeout = window.setTimeout(async () => {
      setParseBusy(true)
      setError('')
      try {
        const result = await parseTaskCapture(text)
        if (!active) return
        setParsed(result)
        setTitle(result.title || text)
        setPriority(result.priority || 'medium')
        setEstimate(result.estimate ? String(Math.round(result.estimate)) : '')
        setDateChoiceConfirmed(false)
        setDateTime(result.dueAt && !result.ambiguities?.includes('Date')
          ? getDateTimeValue(result.dueAt, timezone)
          : `${getDateKey(new Date(), timezone)}T17:00`)
      } catch (requestError) {
        if (active) setError(requestError.message || 'Could not interpret this task.')
      } finally {
        if (active) setParseBusy(false)
      }
    }, 350)

    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [captureText, timezone])

  async function saveTask(event) {
    event.preventDefault()
    setError('')
    if (!title.trim()) {
      setError('Add a task title before saving.')
      return
    }
    if (parsed?.ambiguities?.includes('Date') && !dateChoiceConfirmed) {
      setError('Choose one of the suggested dates before saving.')
      return
    }

    const dueAt = getInstant(dateTime, timezone)
    if (!dueAt) {
      setError('That time does not exist in this timezone. Choose another time.')
      return
    }

    const amountValue = amount.trim() ? Number(amount) : 0
    if (!Number.isFinite(amountValue) || amountValue < 0) {
      setError('Enter a valid non-negative amount.')
      return
    }

    setSaving(true)
    try {
      const task = await createTask({
        title: title.trim(),
        description: '',
        dueDate: dateTime.slice(0, 10),
        dueAt: dueAt.toISOString(),
        priority,
        estimateMinutes: estimate ? Number(estimate) : undefined,
        amountCents: Math.round(amountValue * 100),
        currency: 'KES',
      })
      onSaved(task)
    } catch (requestError) {
      setError(requestError.message || 'Could not save this task.')
    } finally {
      setSaving(false)
    }
  }

  const dateIsUnclear = parsed?.ambiguities?.includes('Date')
  const dateChoices = dateIsUnclear ? getWeekdayChoices(captureText, timezone, dateTime) : []
  const weekday = captureText.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i)?.[1]

  return (
    <div
      className="quick-capture-backdrop"
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section ref={panelRef} className="quick-capture-panel" role="dialog" aria-modal="true" aria-labelledby="quick-capture-title">
        <header className="quick-capture-header">
          <h2 id="quick-capture-title">Quick add</h2>
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="quick-capture-close" type="button" onClick={onClose} aria-label="Close quick add"><FiX aria-hidden="true" /></button>
        </header>

        <form className="quick-capture-form" onSubmit={saveTask}>
          <label className="visually-hidden" htmlFor="quick-capture-text">Describe a task to capture</label>
          <input
            id="quick-capture-text"
            ref={promptRef}
            className="quick-capture-prompt"
            type="text"
            value={captureText}
            onChange={(event) => {
              const value = event.target.value
              setCaptureText(value)
              setTitle(value.trim())
              setParsed(null)
              setDateChoiceConfirmed(false)
              setPriority('medium')
              setEstimate('')
              setParseBusy(Boolean(value.trim()))
              if (!value.trim()) setError('')
            }}
            placeholder="e.g. Pay KPLC Friday 5pm high"
            autoComplete="off"
            autoFocus
          />
          <p className="quick-capture-hint">
            {parseBusy ? 'Reading your task…' : 'Here is how I read it. Tap any line to change it.'}
          </p>

          <div className="quick-capture-review">
            <label className="quick-capture-row">
              <span>Title</span>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={150}
                placeholder="Add a title"
                required
              />
            </label>
            <label className="quick-capture-row">
              <span>Due</span>
              <input
                type="datetime-local"
                value={dateTime}
                onChange={(event) => { setDateTime(event.target.value); setDateChoiceConfirmed(true) }}
                required
              />
            </label>
            <label className="quick-capture-row">
              <span>Priority</span>
              <select value={priority} onChange={(event) => setPriority(event.target.value)}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
            <div className="quick-capture-row">
              <span>Remind me</span>
              <strong>{formatReminderPreferences(settings)}</strong>
            </div>
            <label className="quick-capture-row">
              <span>Estimate</span>
              <span className="quick-capture-inline-input">
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={estimate}
                  onChange={(event) => setEstimate(event.target.value)}
                  placeholder="Add"
                />
                <span>min</span>
              </span>
            </label>
            <label className="quick-capture-row">
              <span>Amount (optional)</span>
              <span className="quick-capture-inline-input">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="Add"
                />
                <span>KSh</span>
              </span>
            </label>
          </div>

          {dateIsUnclear && (
            <section className="quick-capture-ambiguity" aria-labelledby="quick-capture-ambiguity-title">
              <strong id="quick-capture-ambiguity-title">Which {weekday || 'date'}?</strong>
              <p>Shown only when the date is unclear. Jipange360 never guesses.</p>
              <div>
                {dateChoices.map((choice) => (
                  <button
                    className={dateChoiceConfirmed && dateTime.startsWith(choice) ? 'is-selected' : ''}
                    key={choice}
                    type="button"
                    onClick={() => {
                      setDateTime(`${choice}T${dateTime.slice(11, 16) || '17:00'}`)
                      setDateChoiceConfirmed(true)
                      setError('')
                    }}
                  >
                    {formatDateChoice(choice, timezone)}
                  </button>
                ))}
              </div>
            </section>
          )}

          <p className="quick-capture-timezone">Times use {timezone}. Try: “kesho darasa 8am”.</p>
          {estimate && <p className="quick-capture-estimate-note">{estimate} minute estimate</p>}
          {error && <p className="quick-capture-error" role="alert">{error}</p>}

          <div className="quick-capture-actions">
            <button type="submit" disabled={saving || parseBusy || !title.trim()}>
              {saving ? 'Saving…' : 'Save task'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default QuickAddPanel
