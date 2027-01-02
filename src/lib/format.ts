// One locale for the whole app, so the server and the browser write the same text.
const LOCALE = 'en-US'

const whole = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 })
const compact = new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 })

export const count = (value: number) => whole.format(value)
/** For axes and small places: 12.4K. */
export const short = (value: number) => (value < 10_000 ? whole.format(value) : compact.format(value))
export const percent = (share: number) => `${Math.round(share * 100)}%`

export function duration(seconds: number) {
  const total = Math.round(seconds)
  if (total < 60) return `${total}s`
  const minutes = Math.floor(total / 60)
  if (minutes < 60) return `${minutes}m ${total % 60}s`
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat(LOCALE, { style: 'currency', currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount)

/** What was earned, in every currency it came in. */
export const earned = (revenue: { currency: string; amount: number }[]) =>
  revenue.map(({ currency, amount }) => money(amount, currency)).join(' + ')

/** How much bigger than before, as a share. Null when there was nothing before. */
export const growth = (now: number, before: number) => (before ? (now - before) / before : null)

const countries = new Intl.DisplayNames(LOCALE, { type: 'region', fallback: 'code' })
export function country(code: string) {
  try {
    return countries.of(code) ?? code
  } catch {
    return code
  }
}
/** "Austin, Texas, US" becomes "Austin", with the rest apart. */
export function place(value: string) {
  const [name = '', ...rest] = value.split(', ')
  const code = rest.pop()
  return { name, rest: [...rest, code && country(code)].filter(Boolean).join(', ') }
}

// Times come as the site's own: "2026-12-31" or "2026-12-31T14:00-08:00". They are read as
// written, so a reader in another time zone sees the same day.
const asWritten = (time: string) => new Date(`${time.slice(0, 16).padEnd(16, 'T00:00'.slice(time.length - 10))}Z`)
const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', ...options })
  return (time: string) => format.format(asWritten(time))
}
export const dayLong = formatter({ weekday: 'short', month: 'short', day: 'numeric' })
export const dayShort = formatter({ month: 'short', day: 'numeric' })
export const dayFull = formatter({ month: 'short', day: 'numeric', year: 'numeric' })
export const month = formatter({ month: 'short', year: 'numeric' })
export const monthShort = formatter({ month: 'short' })
export const hour = formatter({ hour: 'numeric' })

export function pointLabel(time: string, interval: 'minute' | 'hour' | 'day' | 'week' | 'month', isLong = false) {
  if (interval === 'minute') return hour12(time)
  if (interval === 'hour') {
    // Some time zones are half an hour off the others, and then so are the last 24 hours.
    const at = time.slice(14, 16) === '00' ? hour(time) : hour12(time)
    return isLong ? `${dayLong(time)}, ${at}` : at
  }
  if (interval === 'month') return isLong ? month(time) : monthShort(time)
  if (interval === 'week') return isLong ? `Week of ${dayShort(time)}` : dayShort(time)
  return isLong ? dayLong(time) : dayShort(time)
}

/** "2:05 PM" */
export const hour12 = formatter({ hour: 'numeric', minute: '2-digit' })

/** "14 minutes", "2 hours 5 minutes", "3 days 4 hours". Short: "2h 5m". */
export function inWords(minutes: number, isShort = false) {
  const part = (amount: number, unit: string) =>
    amount > 0 && (isShort ? `${amount}${unit[0]}` : `${amount} ${unit}${amount === 1 ? '' : 's'}`)
  const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60]
  return [part(days, 'day'), part(hours, 'hour'), !days && part(rest, 'minute')].filter(Boolean).join(' ')
}

/** Never rounded up: with any outage it isn't 100%. */
export const uptimeShare = (share: number) => `${Math.floor(share * 10_000 + 1e-6) / 100}%`

export function ago(time: number, now: number) {
  const seconds = Math.max(0, Math.round((now - time) / 1000))
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`
}
