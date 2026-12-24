import type { HistoryRow } from '../types'

export const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export const confirmed = (row: HistoryRow) => /^(live|implemented)$/i.test(row.status.trim())
export function isoDay(date: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  )
}
export function external(value: string) {
  try {
    const u = new URL(value)
    return /^https?:$/.test(u.protocol) && !u.username && !u.password
  } catch {
    return false
  }
}
export const destination = (r: HistoryRow) => r.targets?.link || r.link.trim()
const linkKey = (r: HistoryRow) => {
  const raw = destination(r)
  return external(raw) ? new URL(raw).href.replace(/\/$/, '') : ''
}
const signature = (r: HistoryRow) => JSON.stringify([r.date, normalize(r.title), normalize(r.caption)])
export function indexHistory(rows: HistoryRow[]) {
  const titles = new Map<string, HistoryRow[]>()
  const links = new Map<string, HistoryRow>()
  const captions = new Map<string, HistoryRow>()
  for (const row of rows) {
    const key = normalize(row.title)
    const matches = titles.get(key) ?? []
    matches.push(row)
    if (key) titles.set(key, matches)
    const link = linkKey(row)
    if (link) links.set(link, row)
    if (isoDay(row.date)) captions.set(signature(row), row)
  }
  return { titles, links, captions }
}
export function collision(index: ReturnType<typeof indexHistory>, row: HistoryRow) {
  const byLink = index.links.get(linkKey(row)),
    byText = index.captions.get(signature(row))
  if (!byLink && !byText) return
  const hit = byLink ?? byText!
  const same =
    confirmed(hit) &&
    hit.title === row.title &&
    hit.caption === row.caption &&
    hit.date === row.date &&
    destination(hit) === destination(row) &&
    hit.keyword === row.keyword &&
    hit.image === row.image &&
    hit.coordinates === row.coordinates &&
    hit.target === row.target &&
    hit.status === row.status &&
    (hit.targets?.image || hit.image) === (row.targets?.image || row.image)
  return {
    hit,
    same,
    reason: byLink ? 'Public post link already recorded' : 'Date, title and caption already recorded',
  }
}
export function reconcile(existing: HistoryRow[], pending: HistoryRow[]) {
  const index = indexHistory(existing)
  return pending.filter((row) => {
    const check = collision(index, row)
    if (check && !check.same)
      throw Error(
        check.reason +
          ' with different details. Review row ' +
          check.hit.source +
          ' in the new file. Your original work remains open.',
      )
    return !check
  })
}
