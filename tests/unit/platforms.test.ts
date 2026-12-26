import { it, expect, vi } from 'vitest'
import { draft, formats } from '../../src/studio/write'
import { measuredFetch, setCap, usage } from '../../src/studio/usage'
import { googleStyles, fieldNames } from '../../src/studio/channels'
import { writeTask } from '../../src/studio/intelligence'
import fixture from '../studio-fixture.json'
const b = {
  name: 'North',
  area: 'Bath',
  site: 'https://north.example/',
  audience: '',
  notes: '',
  topics: [
    {
      name: 'Printmaking',
      detail: 'Beginner sessions include ink and paper.',
      url: 'https://north.example/prints',
    },
  ],
}
it('creates separate platform fields and five Google formats', () => {
  const variants = googleStyles.map((_, i) => draft(b, b.topics[0], 0, 0, i))
  expect(new Set(variants.map((d) => d.body)).size).toBe(5)
  expect(variants[2].body).toContain('•')
  for (const d of variants) {
    expect(d.body.length).toBeGreaterThanOrEqual(600)
    expect(d.body.length).toBeLessThanOrEqual(1000)
  }
  for (const [i, label] of formats.entries()) {
    const d = draft(b, b.topics[0], 0, i)
    const task = writeTask(b, '', '', fixture.plan.ideas[0], [], [i])
    expect(task.data).toMatchObject({ platforms: [{ platform: label }] })
    for (const key of Object.keys(fieldNames[i] || {})) expect(d[key as keyof typeof d]).toBeTruthy()
  }
})
it('counts reported usage, keeps model budgets separate and stops before another request', async () => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    setItem: (k: string, v: string) => data.set(k, v),
    getItem: (k: string) => data.get(k),
  })
  const fetch = vi.fn(async () => Response.json({ usage: { total_tokens: 22 } }))
  vi.stubGlobal('fetch', fetch)
  try {
    const path = 'https://provider.example/chat'
    setCap('fiction', path, 1)
    await measuredFetch('fiction', path, path, {})
    expect(usage('fiction', path)).toMatchObject({ requests: 1, tokens: 22, reported: 1 })
    expect(usage('other', path).requests).toBe(0)
    await expect(measuredFetch('fiction', path, path, {})).rejects.toThrow(/budget/)
    expect(fetch).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
