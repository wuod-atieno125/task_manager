import { useEffect, useState } from 'react'
import { FiCheck, FiPlus, FiTarget, FiTrash2 } from 'react-icons/fi'
import { useAuth } from '../context/useAuth.js'
import WorkspaceSidebar from '../components/WorkspaceSidebar.jsx'
import { archiveHabit, createHabit, createHabitTask, getHabits, importHabits, logHabit, unlogHabit } from '../services/habitService.js'

const DEFAULT_HABITS = [
  { id: 'study', name: 'Study', completedDates: [] },
  { id: 'exercise', name: 'Exercise', completedDates: [] },
  { id: 'meditate', name: 'Meditate', completedDates: [] },
  { id: 'read', name: 'Read', completedDates: [] },
]

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function getNairobiDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function getWeekDates(todayKey) {
  const today = new Date(`${todayKey}T12:00:00Z`)
  const mondayOffset = (today.getUTCDay() + 6) % 7
  today.setUTCDate(today.getUTCDate() - mondayOffset)

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today)
    date.setUTCDate(date.getUTCDate() + index)
    const key = date.toISOString().slice(0, 10)
    const label = new Intl.DateTimeFormat('en-KE', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(date)

    return { key, label }
  })
}

function createDefaultHabits() {
  return DEFAULT_HABITS.map((habit) => ({ ...habit, completedDates: [] }))
}

function readHabits(storageKey) {
  try {
    const saved = window.localStorage.getItem(storageKey)
    if (!saved) return { habits: createDefaultHabits(), error: '' }

    const parsed = JSON.parse(saved)
    if (!Array.isArray(parsed) || !parsed.every((habit) => (
      habit
      && typeof habit.id === 'string'
      && typeof habit.name === 'string'
      && Array.isArray(habit.completedDates)
    ))) {
      throw new Error('Saved habits have an unexpected format.')
    }

    return {
      habits: parsed.map((habit) => ({
        ...habit,
        completedDates: [...new Set(habit.completedDates.filter((date) => (
          typeof date === 'string' && DATE_PATTERN.test(date)
        )))],
      })),
      error: '',
    }
  } catch {
    return {
      habits: createDefaultHabits(),
      error: 'Saved habits could not be loaded. Your default habits are shown for now.',
    }
  }
}

function formatWeekRange(weekDates) {
  const formatter = new Intl.DateTimeFormat('en-KE', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
  const start = new Date(`${weekDates[0].key}T12:00:00Z`)
  const end = new Date(`${weekDates[weekDates.length - 1].key}T12:00:00Z`)
  return `${formatter.format(start)} – ${formatter.format(end)}`
}

function HabitsPage() {
  const { user } = useAuth()
  const userId = user?.id || user?.email || user?.username || 'guest'
  const storageKey = `daily-task-manager:habits:v1:${userId}`
  const [savedState, setSavedState] = useState(() => ({
    storageKey,
    ...readHabits(storageKey),
  }))
  const activeState = savedState.storageKey === storageKey
    ? savedState
    : { storageKey, ...readHabits(storageKey) }
  const { habits, error: storageError } = activeState
  const [habitName, setHabitName] = useState('')
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let active = true
    async function loadHabits() {
      try {
        const localHabits = readHabits(storageKey).habits
        await importHabits(localHabits)
        const serverHabits = await getHabits()
        if (!active) return
        setSavedState({
          storageKey,
          habits: serverHabits.map((habit) => ({
            id: String(habit.id),
            name: habit.name,
            completedDates: habit.completed_dates || habit.completedDates || [],
          })),
          error: '',
        })
        window.localStorage.removeItem(`${storageKey}:migrated`)
      } catch (requestError) {
        if (active) setSavedState({
          storageKey,
          ...readHabits(storageKey),
          error: requestError.message || 'Habits could not be synchronized.',
        })
      }
    }
    loadHabits()
    return () => { active = false }
  }, [storageKey])
  const todayKey = getNairobiDateKey()
  const weekDates = getWeekDates(todayKey)
  const completedThisWeek = habits.reduce((total, habit) => (
    total + habit.completedDates.filter((date) => weekDates.some((day) => day.key === date)).length
  ), 0)
  const todayCount = habits.filter((habit) => habit.completedDates.includes(todayKey)).length
  const weeklyTotal = habits.length * weekDates.length
  const weeklyProgress = weeklyTotal ? Math.round((completedThisWeek / weeklyTotal) * 100) : 0

  function saveHabits(nextHabits) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(nextHabits))
      setSavedState({ storageKey, habits: nextHabits, error: '' })
    } catch {
      setSavedState({
        storageKey,
        habits: nextHabits,
        error: 'Your changes could not be saved on this device. Check available browser storage and try again.',
      })
    }
  }

  async function handleAddHabit(event) {
    event.preventDefault()
    const name = habitName.trim()
    if (!name) {
      setFormError('Enter a habit name.')
      return
    }
    if (habits.some((habit) => habit.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setFormError('That habit is already on your list.')
      return
    }

    try {
      const created = await createHabit(name)
      saveHabits([...habits, { id: String(created.id), name: created.name, completedDates: [] }])
      setHabitName('')
      setFormError('')
    } catch (requestError) {
      setFormError(requestError.message || 'Could not add the habit.')
    }
  }

  async function toggleCompletion(habitId, dateKey) {
    const habit = habits.find((item) => item.id === habitId)
    if (!habit) return
    const completed = habit.completedDates.includes(dateKey)
    const nextHabits = habits.map((habit) => {
      if (habit.id !== habitId) return habit
      return {
        ...habit,
        completedDates: completed
          ? habit.completedDates.filter((date) => date !== dateKey)
          : [...habit.completedDates, dateKey],
      }
    })
    saveHabits(nextHabits)
    try {
      if (completed) await unlogHabit(habitId, dateKey)
      else await logHabit(habitId, dateKey)
    } catch (requestError) {
      saveHabits(habits)
      setFormError(requestError.message || 'Could not update the habit.')
    }
  }

  async function removeHabit(habitId) {
    try {
      await archiveHabit(habitId)
    } catch (requestError) {
      setFormError(requestError.message || 'Could not remove the habit.')
      return
    }
    saveHabits(habits.filter((habit) => habit.id !== habitId))
  }

  return (
    <main className="habits-page workspace-page-layout">
      <WorkspaceSidebar />
      <section className="habits-shell" aria-labelledby="habits-heading">
        <header className="habits-header">
          <div className="habits-title">
            <span className="habits-heading-icon"><FiTarget aria-hidden="true" /></span>
            <div>
              <p className="habits-eyebrow">SMALL STEPS, STEADY PROGRESS</p>
              <h1 id="habits-heading">Habit tracker</h1>
              <p>Build a routine one day at a time. Your weekly check-ins are saved in your workspace.</p>
            </div>
          </div>
          <div className="habits-week-label">
            <span>This week</span>
            <strong>{formatWeekRange(weekDates)}</strong>
          </div>
        </header>

        <section className="habits-summary" aria-label="Weekly habit progress">
          <article>
            <span>Today</span>
            <strong>{todayCount}<small> / {habits.length}</small></strong>
            <p>habits checked off</p>
          </article>
          <article>
            <span>This week</span>
            <strong>{completedThisWeek}<small> / {weeklyTotal}</small></strong>
            <p>completed check-ins</p>
          </article>
          <article className="habits-progress-card">
            <div><span>Weekly progress</span><strong>{weeklyProgress}%</strong></div>
            <div className="habits-progress-track" role="progressbar" aria-label="Weekly habit progress" aria-valuenow={weeklyProgress} aria-valuemin="0" aria-valuemax="100">
              <span style={{ width: `${weeklyProgress}%` }} />
            </div>
            <p>Keep showing up at your own pace.</p>
          </article>
        </section>

        <section className="habits-tracker-card" aria-labelledby="weekly-grid-heading">
          <div className="habits-card-heading">
            <div>
              <p className="habits-eyebrow">YOUR ROUTINE</p>
              <h2 id="weekly-grid-heading">Weekly check-ins</h2>
            </div>
            <span className="habits-week-chip">{formatWeekRange(weekDates)}</span>
          </div>

          <div className="habits-table-wrap">
            <table className="habits-grid">
              <thead>
                <tr>
                  <th scope="col">Habit</th>
                  {weekDates.map((day) => (
                    <th className={day.key === todayKey ? 'is-today' : undefined} key={day.key} scope="col">
                      <span>{day.label.split(' ')[0]}</span>
                      <small>{day.label.split(' ').slice(1).join(' ')}</small>
                    </th>
                  ))}
                  <th className="habits-actions-heading" scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {habits.map((habit) => (
                  <tr key={habit.id}>
                    <th scope="row"><span className="habit-row-icon"><FiTarget aria-hidden="true" /></span>{habit.name}</th>
                    {weekDates.map((day) => {
                      const completed = habit.completedDates.includes(day.key)
                      const date = new Date(`${day.key}T12:00:00Z`)
                      const accessibleDate = new Intl.DateTimeFormat('en-KE', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        timeZone: 'UTC',
                      }).format(date)
                      return (
                        <td className={day.key === todayKey ? 'is-today' : undefined} key={day.key}>
                          <button
                            className={`habit-check${completed ? ' is-complete' : ''}`}
                            type="button"
                            aria-label={`${habit.name}: ${completed ? 'completed' : 'not completed'} on ${accessibleDate}`}
                            aria-pressed={completed}
                            onClick={() => toggleCompletion(habit.id, day.key)}
                          >
                            {completed && <FiCheck aria-hidden="true" />}
                          </button>
                        </td>
                      )
                    })}
                    <td className="habits-actions-cell">
                      <button
                        className="habit-daily-task"
                        type="button"
                        aria-label={`Create a daily task for ${habit.name}`}
                        onClick={async () => {
                          try {
                            await createHabitTask(habit.id)
                            setFormError('')
                          } catch (requestError) {
                            setFormError(requestError.message || 'Could not create the daily task.')
                          }
                        }}
                      >
                        <FiPlus aria-hidden="true" />
                      </button>
                      <button
                        className="habit-remove"
                        type="button"
                        aria-label={`Remove ${habit.name}`}
                        onClick={() => removeHabit(habit.id)}
                      >
                        <FiTrash2 aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
                {habits.length === 0 && (
                  <tr><td className="habits-empty" colSpan={weekDates.length + 2}>Add a habit above to start tracking your week.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <form className="habits-add-form" onSubmit={handleAddHabit}>
            <label htmlFor="new-habit">Add a habit</label>
            <div>
              <input
                id="new-habit"
                type="text"
                value={habitName}
                onChange={(event) => {
                  setHabitName(event.target.value)
                  setFormError('')
                }}
                maxLength={60}
                placeholder="e.g. Drink water"
              />
              <button type="submit"><FiPlus aria-hidden="true" /> Add habit</button>
            </div>
            {formError && <p className="habits-form-error" role="alert">{formError}</p>}
          </form>
        </section>
        {storageError && <p className="habits-storage-error" role="status">{storageError}</p>}
        <p className="habits-note">Your habit data is stored securely for each account.</p>
      </section>
    </main>
  )
}

export default HabitsPage
