import { useMemo, useState } from 'react'
import { FiSearch } from 'react-icons/fi'
import { timezoneOptions } from '../services/timezones.js'

const MAX_RESULTS = 8

function TimezoneSelect({ id, value, onChange, required = false }) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const options = useMemo(() => {
    const query = value.trim().toLowerCase()
    if (!query) return []
    return timezoneOptions
      .filter((option) => option.value.toLowerCase().includes(query) || option.label.toLowerCase().includes(query))
      .slice(0, MAX_RESULTS)
  }, [value])
  const listId = `${id}-options`

  function chooseTimezone(timezone) {
    onChange(timezone)
    setOpen(false)
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      setOpen(false)
      return
    }
    if (event.key === 'ArrowDown' && options.length) {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((index) => Math.min(index + 1, options.length - 1))
    } else if (event.key === 'ArrowUp' && options.length) {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter' && open && options.length) {
      event.preventDefault()
      chooseTimezone(options[activeIndex]?.value || options[0].value)
    }
  }

  return (
    <div className="timezone-select">
      <div className="timezone-select-input-wrap">
        <FiSearch aria-hidden="true" />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && options[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
          autoComplete="off"
          value={value}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            onChange(event.target.value)
            setActiveIndex(0)
            setOpen(true)
          }}
          onKeyDown={handleKeyDown}
          required={required}
        />
      </div>
      {open && (
        <div className="timezone-select-results">
          {options.length ? (
            <ul id={listId} role="listbox" aria-label="Matching timezones">
              {options.map((option, index) => (
                <li key={option.value}>
                  <button
                    id={`${id}-option-${index}`}
                    type="button"
                    role="option"
                    aria-selected={value === option.value}
                    className={index === activeIndex ? 'is-active' : undefined}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseTimezone(option.value)}
                  >
                    <strong>{option.value}</strong>
                    <span>{option.label.slice(option.value.length).trim()}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>{value.trim() ? 'No matching timezones.' : 'Type a city or timezone name to search.'}</p>
          )}
        </div>
      )}
    </div>
  )
}

export default TimezoneSelect
