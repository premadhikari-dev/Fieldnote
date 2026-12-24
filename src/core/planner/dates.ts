export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
export function parseLocalDate(dateStr: string) {
  return new Date(dateStr + 'T12:00:00')
}

export function parseMonthKey(mk: string) {
  const parts = String(mk).split('-')
  return { year: Number(parts[0]), month: Number(parts[1]) }
}

export function monthKeyOf(year: number, month: number) {
  return year + '-' + String(month).padStart(2, '0')
}

export function monthNameOf(month: number) {
  return MONTH_NAMES[month - 1]
}

export function seasonForMonth(month: number) {
  if (month === 12 || month <= 2) return 'winter'
  if (month <= 5) return 'spring'
  if (month <= 8) return 'summer'
  return 'fall'
}

export function firstMondayOfMonth(year: number, month: number) {
  const d = new Date(year, month - 1, 1, 12, 0, 0, 0)
  const day = d.getDay()
  const offset = (8 - day) % 7
  d.setDate(1 + offset)
  return d
}

export function isoDate(d: Date) {
  return (
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0')
  )
}

export function addDays(d: Date, n: number) {
  const x = new Date(d.getTime())
  x.setDate(x.getDate() + n)
  return x
}

export function buildSlots(year: number, month: number) {
  const first = firstMondayOfMonth(year, month)
  const slots = []
  for (let w = 0; w < 4; w++) {
    const mon = addDays(first, w * 7)
    const thu = addDays(mon, 3)
    slots.push({ week: w + 1, date: isoDate(mon), day: 'Mon' })
    slots.push({ week: w + 1, date: isoDate(thu), day: 'Thu' })
  }
  return slots
}

export function defaultNextMonthKey(plan: { startDate: string; endDate: string }) {
  const start = parseLocalDate(plan.startDate)
  const end = parseLocalDate(plan.endDate)
  let y = start.getFullYear()
  let m = start.getMonth() + 1
  const endIsLaterMonth = end.getFullYear() > start.getFullYear() || end.getMonth() > start.getMonth()
  if (endIsLaterMonth && end.getDate() > 3) {
    y = end.getFullYear()
    m = end.getMonth() + 1
  }
  m += 1
  if (m > 12) {
    m = 1
    y += 1
  }
  return monthKeyOf(y, m)
}
