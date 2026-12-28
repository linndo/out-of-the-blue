// Termine sind reine Kalendertage in der Zeitzone Europe/Berlin
// (Spezifikation 7). Ein Kalendertag ist ein Text „JJJJ-MM-TT“; so lässt er
// sich auch als Text richtig vergleichen.

export const TIME_ZONE = 'Europe/Berlin'

const berlin = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
})

function format(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number)
  return [y ?? 0, m ?? 1, d ?? 1]
}

function utc(date: string): number {
  const [y, m, d] = parts(date)
  return Date.UTC(y, m - 1, d)
}

/** Heutiger Kalendertag in Berlin. */
export function berlinToday(now: Date = new Date()): string {
  const get = (type: string) =>
    Number(berlin.formatToParts(now).find((p) => p.type === type)?.value ?? 0)
  return format(get('year'), get('month'), get('day'))
}

/** Tage von `from` bis `to` (negativ, wenn `to` davor liegt). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / 86_400_000)
}

export function addDays(date: string, days: number): string {
  const d = new Date(utc(date) + days * 86_400_000)
  return format(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

export function yearOf(date: string): number {
  return parts(date)[0]
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

/** Geburtstag in einem Jahr. Der 29. Februar zählt ohne Schalttag als 28. Februar. */
export function birthdayIn(year: number, day: number, month: number): string {
  const d = month === 2 && day === 29 && !isLeapYear(year) ? 28 : day
  return format(year, month, d)
}

/** Nächster Geburtstag ab heute, heute eingeschlossen. */
export function nextBirthday(day: number, month: number, today: string): string {
  const year = yearOf(today)
  const thisYear = birthdayIn(year, day, month)
  return thisYear >= today ? thisYear : birthdayIn(year + 1, day, month)
}
