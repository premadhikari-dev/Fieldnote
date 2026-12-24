import { it, expect } from 'vitest'
import { confirmed, collision, indexHistory, reconcile, isoDay } from '../../src/core/history/matching'
import { previewBackup } from '../../src/adapters/browser/backup'
import data from '../../resources/demo/catalog.json'
import type { HistoryRow, Plan, Store } from '../../src/core/types'

const a: HistoryRow = {
  date: '2027-02-12',
  title: 'A winter check',
  caption: 'Keep this.\nSecond line.',
  target: '',
  image: '',
  coordinates: '',
  link: '',
  keyword: '',
  status: 'Implemented',
}
const published = { ...a, link: 'https://example.org/p' }
it('keeps blank and unknown statuses unconfirmed even with links', () => {
  for (const status of ['', 'planned', 'TRUE', 'Approved'])
    expect(confirmed({ ...published, status })).toBe(false)
  for (const status of ['live', ' Live ', 'implemented'])
    expect(confirmed({ ...published, status })).toBe(true)
})
it('checks publication links and keeps indexes independent', () => {
  const hit = collision(indexHistory([published]), { ...published, caption: 'Changed entry' })
  expect(hit?.same).toBe(false)
  expect(collision(indexHistory([]), published)).toBeUndefined()
})
it('compares normalized title, complete date and caption without losing original text', () => {
  expect(
    collision(indexHistory([a]), {
      ...a,
      title: 'A WINTER  check!',
      caption: 'Keep this. Second line.',
    }),
  ).toBeTruthy()
  for (const date of ['', 'April 2nd', '2026-02-29']) expect(isoDay(date)).toBe(false)
  expect(collision(indexHistory([{ ...a, date: '' }]), { ...a, date: '' })).toBeUndefined()
})
it('rechecks pending changes when another copy is opened', () => {
  expect(reconcile([published], [published])).toEqual([])
  expect(reconcile([], [published])).toEqual([published])
  expect(() => reconcile([{ ...published, caption: 'External edit' }], [published])).toThrow()
})
const starter: Plan = { ...data.INITIAL_PLAN_META, posts: data.STARTER_POSTS, used: {} }
const bundle: Store = { currentPlanId: starter.id, plans: { [starter.id]: starter }, profiles: {} }
const restore = (x: unknown, base = bundle) =>
  previewBackup(JSON.stringify(x), base, structuredClone(starter), ['demo'])
it('imports only known legacy marks and is repeatable', () => {
  const legacy = { legacy: { 'demo-0': '2026-12-31T10:33:22Z' } }
  const result = restore(legacy)
  expect(result.next.plans[starter.id].used).toEqual(legacy.legacy)
  expect(restore(legacy, result.next).next).toEqual(result.next)
  expect(() => restore({ legacy: { other: '2026-12-31' } })).toThrow()
})
it('stops invalid and conflicting backups without mutation', () => {
  const changed = structuredClone(bundle)
  changed.plans[starter.id].used['demo-0'] = '2026-12-31T00:00:00Z'
  const other = structuredClone(changed)
  other.plans[starter.id].used['demo-0'] = '2027-01-01T00:00:00Z'
  expect(restore(other, changed).conflicts.length).toBe(1)
  expect(() => restore({ bad: true })).toThrow()
  changed.plans[starter.id].posts[0].targetUrl = 'invalid link'
  expect(() => restore(changed)).toThrow()
  expect(starter.used).toEqual({})
})
