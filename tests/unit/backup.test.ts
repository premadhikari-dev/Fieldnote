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
  it('merges optional studio arrays additively by id without removing or overwriting', () => {
    const current = [
      {
        profile,
        goal: 'Keep goal',
        work: [work('a')],
        studio: [{ id: 'p1', title: 'Current project' }],
      },
    ]
    const incoming = [
      {
        profile: { ...profile, name: 'Other name' },
        goal: 'Other goal',
        work: [work('a'), work('b')],
        studio: [
          { id: 'p1', title: 'Incoming duplicate must not overwrite' },
          { id: 'p2', title: 'New studio project' },
          { id: 'p2', title: 'Duplicate in same payload' },
        ],
      },
    ]
    const merged = mergeSites(current, incoming)
    expect(merged[0].profile.name).toBe('Moss')
    expect(merged[0].goal).toBe('Keep goal')
    expect(merged[0].work?.map((w) => w.id)).toEqual(['a', 'b'])
    expect(merged[0].studio?.map((s) => s.id)).toEqual(['p1', 'p2'])
    expect(merged[0].studio?.[0].title).toBe('Current project')
    expect(current[0].studio).toHaveLength(1)
    const roundTrip = readBackup(writeBackup(merged))
    expect(roundTrip[0].studio).toEqual(merged[0].studio)
  })
})
