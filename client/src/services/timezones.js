const fallbackTimezones = [
  'Africa/Nairobi',
  'America/New_York',
  'Asia/Dubai',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Europe/London',
  'Europe/Paris',
  'Pacific/Auckland',
]

const supportedTimezones = typeof Intl.supportedValuesOf === 'function'
  ? Intl.supportedValuesOf('timeZone')
  : fallbackTimezones

const timezoneIdentifiers = [...new Set([...supportedTimezones, 'UTC'])].sort()

function timezoneLabel(timezone) {
  try {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone: timezone,
      timeZoneName: 'short',
    }).formatToParts(new Date())
    const detectedAbbreviation = parts.find((part) => part.type === 'timeZoneName')?.value
    const abbreviation = timezone === 'Africa/Nairobi' ? 'EAT' : detectedAbbreviation
    const offsetParts = new Intl.DateTimeFormat('en', {
      timeZone: timezone,
      timeZoneName: 'shortOffset',
    }).formatToParts(new Date())
    const offset = offsetParts.find((part) => part.type === 'timeZoneName')?.value
      ?.replace(/^GMT/, 'UTC')

    if (abbreviation && offset && abbreviation !== offset && !/^(?:GMT|UTC)(?:[+-].*)?$/.test(abbreviation)) {
      return `${timezone} (${abbreviation}, ${offset})`
    }
    return `${timezone} (${offset || abbreviation || 'UTC'})`
  } catch {
    return timezone
  }
}

const timezoneOptions = timezoneIdentifiers.map((timezone) => ({
  value: timezone,
  label: timezoneLabel(timezone),
}))

function getBrowserTimezone() {
  try {
    const timezone = new Intl.DateTimeFormat().resolvedOptions().timeZone
    if (timezoneIdentifiers.includes(timezone)) return timezone
    const canonicalTimezone = new Intl.DateTimeFormat('en', { timeZone: timezone })
      .resolvedOptions().timeZone
    return timezoneIdentifiers.includes(canonicalTimezone) ? canonicalTimezone : 'Africa/Nairobi'
  } catch {
    return 'Africa/Nairobi'
  }
}

export { getBrowserTimezone, timezoneOptions }
