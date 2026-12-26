import { describe, expect, it } from 'vitest'
import { mergeSites, readBackup, writeBackup } from '../../src/studio/backup'

const profile = {
  name: 'Moss',
  site: 'https://moss.example',
  area: '',
  audience: '',
  notes: '',
  topics: [],
  mistake: 'Kept field',
}
const work = (id: string) => ({ id, profile, goal: '', sets: [], offline: [] })

describe('backup', () => {
  it('round trips every field and rejects other files', () => {
    const sites = [{ profile, goal: 'Teach', work: [work('a')] }]
    expect(readBackup(writeBackup(sites))).toEqual(sites)
    for (const bad of ['nonsense', '{}', '{"fieldnoteBackup":1,"sites":[{"profile":{}}]}'])
      expect(() => readBackup(bad)).toThrow(/Nothing was changed/)
  })
  it('adds missing sites and work without overwriting anything', () => {
    const current = [{ profile, goal: 'Newer', work: [work('a')] }]
    const other = { profile: { ...profile, site: 'https://loom.example' }, goal: '' }
    const merged = mergeSites(current, [
      { profile: { ...profile, name: 'Old' }, goal: 'Old', work: [work('a'), work('b')] },
      other,
    ] as typeof current)
    expect(merged[0].goal).toBe('Newer')
    expect(merged[0].profile.name).toBe('Moss')
    expect(merged[0].work.map((w) => w.id)).toEqual(['a', 'b'])
    expect(merged[1]).toEqual(other)
    expect(current[0].work).toHaveLength(1)
  })
})
