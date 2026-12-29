import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  SITES_STORAGE_KEY,
  STUDIO_STORAGE_KEY,
  buildFullFieldnoteBackupWithStudio,
  defaultStudioSettings,
  emptyClientWorkspace,
  loadStudioState,
  mergeStudioStateAdditive,
  parseStudioState,
  restoreFullFieldnoteBackup,
  saveStudioState,
  serializeStudioBackup,
  stripSecretFields,
  upsertClientIntoSavedSites,
  readStudioBackup,
} from '../../src/studio/pro/storage'
import { mergeSites, readBackup, writeBackup } from '../../src/studio/backup'
import { UI_COPY, collectCopyStrings } from '../../src/studio/pro/ui-copy'
import type { StudioState } from '../../src/studio/pro/types'
import type { VerifiedFact } from '../../src/evidence/facts'
import { profileById } from '../../src/studio/pro/benchmarks'

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    get length() {
      return map.size
    },
    clear() {
      map.clear()
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null
    },
    key(i: number) {
      return [...map.keys()][i] ?? null
    },
    removeItem(k: string) {
      map.delete(k)
    },
    setItem(k: string, v: string) {
      map.set(k, String(v))
    },
  }
}

function classicWorkItem(id: string) {
  return {
    id,
    profile: profileById('moss').business,
    goal: 'Existing classic goal',
    sets: [],
    offline: [
      [
        '2027-01-01',
        {
          title: 'Existing offline draft',
          body: 'Original saved offline body.',
          keyword: 'pottery wheel classes',
          secondary: '',
          angle: '',
          context: '',
          url: 'https://moss.example/wheel',
        },
      ],
    ] as [
      string,
      {
        title: string
        body: string
        keyword: string
        secondary: string
        angle: string
        context: string
        url: string
      },
    ][],
  }
}

interface TestSite {
  profile: ReturnType<typeof profileById>['business']
  goal: string
  work?: ReturnType<typeof classicWorkItem>[]
  studio?: { id: string; title: string }[]
}

let savedLocalStorage: PropertyDescriptor | undefined

beforeEach(() => {
  savedLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
})

afterEach(() => {
  if (savedLocalStorage) Object.defineProperty(globalThis, 'localStorage', savedLocalStorage)
  else delete (globalThis as Record<string, unknown>).localStorage
})

describe('Additive persistence and preservation of classic Fieldnote data', () => {
  it('writes backups with fieldnoteBackup: 1 and rejects invalid backups without changing anything', () => {
    const site = {
      profile: profileById('moss').business,
      goal: 'Keep classic goal',
      work: [classicWorkItem('w-1')],
    }
    const raw = writeBackup([site])
    const parsed = JSON.parse(raw)
    expect(parsed.fieldnoteBackup).toBe(1)
    expect(readBackup(raw)).toHaveLength(1)

    const badInputs = [
      'not json',
      '{}',
      JSON.stringify({ fieldnoteBackup: 2, sites: [] }),
      JSON.stringify({ fieldnoteBackup: 1, sites: [{ goal: 'missing profile' }] }),
    ]
    for (const bad of badInputs) {
      expect(() => readBackup(bad)).toThrowError(
        'This file is not a Fieldnote backup or it is damaged. Nothing was changed.',
      )
    }
  })

  it('merges sites additively by work.id and studio.id with existing items always winning', () => {
    const current = [
      {
        profile: { ...profileById('moss').business, audience: 'Existing audience' },
        goal: 'Existing goal',
        work: [{ ...classicWorkItem('w-1'), goal: 'Original work goal' }],
        studio: [{ id: 's-1', title: 'Existing studio item' }],
      },
    ]
    const incoming = [
      {
        profile: { ...profileById('moss').business, audience: 'Incoming audience' },
        goal: 'Incoming goal',
        work: [classicWorkItem('w-1'), classicWorkItem('w-2')],
        studio: [{ id: 's-1', title: 'Incoming overwrite attempt' }, { id: 's-2', title: 'New studio item' }],
      },
      { profile: profileById('birch').business, goal: 'Second site goal' },
    ]
    const merged = mergeSites<TestSite>(current, incoming)
    expect(merged).toHaveLength(2)
    expect(merged[0].work!.map((w) => w.id)).toEqual(['w-1', 'w-2'])
    expect(merged[0].work![0].goal).toBe('Original work goal')
    expect(merged[0].studio!.map((s) => s.id)).toEqual(['s-1', 's-2'])
    expect(merged[0].studio![0].title).toBe('Existing studio item')
    expect(merged[0].goal).toBe('Existing goal')
    expect(merged[0].profile.audience).toBe('Existing audience')
  })

  it('seeds Studio state from raw fieldnote.sites.v1 without fieldnote.studio.v1 and merges newly added sites later', () => {
    const classicSites = [
      {
        profile: profileById('moss').business,
        goal: 'Classic goal preserved',
        work: [classicWorkItem('w-classic-1')],
      },
    ]
    const storage = memoryStorage({ [SITES_STORAGE_KEY]: JSON.stringify(classicSites) })
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })

    const seeded = loadStudioState(storage)
    expect(seeded.clients['https://moss.example']).toBeTruthy()
    expect(seeded.settings.activeClientId).toBe('https://moss.example')
    // Seeding in memory does not clobber raw fieldnote.sites.v1 or write work items.
    const rawAfterSeed = JSON.parse(storage.getItem(SITES_STORAGE_KEY)!)
    expect(rawAfterSeed).toHaveLength(1)
    expect(rawAfterSeed[0].work).toHaveLength(1)
    expect(rawAfterSeed[0].work[0].id).toBe('w-classic-1')
    expect(rawAfterSeed[0].goal).toBe('Classic goal preserved')

    // Save Studio state, then add a second classic site directly to fieldnote.sites.v1.
    expect(saveStudioState(seeded, storage).ok).toBe(true)
    classicSites.push({
      profile: profileById('birch').business,
      goal: 'Second classic site',
      work: [],
    })
    storage.setItem(SITES_STORAGE_KEY, JSON.stringify(classicSites))

    const reloaded = loadStudioState(storage)
    expect(Object.keys(reloaded.clients)).toHaveLength(2)
    expect(Object.keys(reloaded.clients)).toContain(profileById('moss').business.site)
    expect(Object.keys(reloaded.clients)).toContain(profileById('birch').business.site)
  })

  it('falls back cleanly to seeding from sites when fieldnote.studio.v1 is corrupt', () => {
    const storage = memoryStorage({
      [STUDIO_STORAGE_KEY]: '{broken json',
      [SITES_STORAGE_KEY]: JSON.stringify([
        { profile: profileById('moss').business, goal: 'Classic goal', work: [] },
      ]),
    })
    const state = loadStudioState(storage)
    expect(state.version).toBe(1)
    expect(state.clients[profileById('moss').business.site]).toBeTruthy()
  })

  it('upserts a Studio client into fieldnote.sites.v1 without touching classic work or goal', () => {
    const biz = profileById('moss').business
    const existing = [
      {
        profile: biz,
        goal: 'Original classic goal stays',
        work: [classicWorkItem('w-keep')],
      },
    ]
    const storage = memoryStorage({ [SITES_STORAGE_KEY]: JSON.stringify(existing) })
    const ws = emptyClientWorkspace(biz, 'Ceramics studio')
    ws.facts.push({
      id: 'fact-studio-1',
      profileId: biz.site,
      kind: 'service',
      value: 'Beginner pottery wheel classes run on Saturdays.',
      sourceExcerpt: 'Beginner pottery wheel classes run on Saturdays.',
      sourceUrl: biz.site,
      checkedAt: '2027-01-15T12:00:00.000Z',
      status: 'approved',
      source: 'manual',
      createdAt: '2027-01-15T12:00:00.000Z',
      updatedAt: '2027-01-15T12:00:00.000Z',
    } satisfies VerifiedFact)

    const res = upsertClientIntoSavedSites(ws, storage)
    expect(res.ok).toBe(true)
    const written = JSON.parse(storage.getItem(SITES_STORAGE_KEY)!)
    expect(written).toHaveLength(1)
    expect(written[0].goal).toBe('Original classic goal stays')
    expect(written[0].work).toHaveLength(1)
    expect(written[0].work[0].id).toBe('w-keep')
    const ids = written[0].studio.map((i: { id: string }) => i.id)
    expect(ids).toContain('studio-ledger:' + biz.site)

    // Loading Studio state from those site extras reconstructs the ledger facts.
    storage.removeItem(STUDIO_STORAGE_KEY)
    const loaded = loadStudioState(storage)
    expect(loaded.clients[biz.site].facts.map((f) => f.id)).toContain('fact-studio-1')
  })

  it('merges Studio states additively with current settings and items preserved', () => {
    const biz = profileById('moss').business
    const baseWs = emptyClientWorkspace(biz, 'Ceramics')
    const s1: StudioState = {
      version: 1,
      updatedAt: '2027-01-15T10:00:00.000Z',
      settings: { ...defaultStudioSettings(), activeClientId: biz.site, pinnedModel: 'gemini-3.8-flash' },
      clients: { [biz.site]: baseWs },
    }
    const incomingWs = {
      ...emptyClientWorkspace(biz, 'Different industry'),
      industry: 'Incoming industry',
    }
    const s2: StudioState = {
      version: 1,
      updatedAt: '2027-01-15T11:00:00.000Z',
      settings: { ...defaultStudioSettings(), activeClientId: '', pinnedModel: '' },
      clients: { [biz.site]: incomingWs },
    }
    const merged = mergeStudioStateAdditive(s1, s2)
    expect(merged.settings.pinnedModel).toBe('gemini-3.8-flash')
    expect(merged.settings.activeClientId).toBe(biz.site)
    expect(merged.clients[biz.site].industry).toBe('Ceramics')
  })
})

describe('Credential hygiene and backup secret stripping', () => {
  it('strips credential keys recursively and never serializes apiKey values into Studio backups', () => {
    const dirty = {
      apiKey: 'SECRET_API_KEY_123',
      nested: [
        { authorization: 'Bearer token', model: 'gemini-3.8-flash', apiKey: 'NESTED_KEY_999' },
        { password: 'hunter2', refreshToken: 'rt', accessToken: 'at', apiSecret: 'as', secret: 'shh', normal: 'kept' },
      ],
      note: 'Value text mentioning apiKey in prose is not a field name and stays as user text',
    }
    const clean = stripSecretFields(dirty) as Record<string, unknown>
    const serialized = JSON.stringify(clean)
    expect(serialized).not.toContain('SECRET_API_KEY_123')
    expect(serialized).not.toContain('NESTED_KEY_999')
    expect(serialized).not.toContain('Bearer token')
    expect(serialized).not.toContain('hunter2')
    expect(serialized).not.toContain('"apiKey"')
    expect(serialized).not.toContain('"authorization"')
    expect((clean.nested as Record<string, unknown>[])[1].normal).toBe('kept')

    const state: StudioState = {
      version: 1,
      updatedAt: '2027-01-15T10:00:00.000Z',
      settings: defaultStudioSettings(),
      clients: {},
    }
    // Even if an unknown extra field snuck into persisted JSON via passthrough, backup export strips it.
    ;(state as unknown as Record<string, unknown>).apiKey = 'SNEAKY_ROOT_KEY'
    const backupRaw = serializeStudioBackup(state)
    expect(backupRaw).not.toContain('SNEAKY_ROOT_KEY')
    const parsedWrapper = JSON.parse(backupRaw)
    expect(parsedWrapper.fieldnoteStudio).toBe(1)

    const roundTrip = readStudioBackup(backupRaw)
    expect(roundTrip.version).toBe(1)
    expect(readStudioBackup(JSON.stringify(state)).version).toBe(1)
    expect(() => readStudioBackup('not json')).toThrow()
    expect(() => readStudioBackup(JSON.stringify({ version: 99, clients: 'bad' }))).toThrow()
  })

  it('strips secrets when full Fieldnote backups are built and restores sites plus Studio data additively', () => {
    const biz = profileById('moss').business
    const storage = memoryStorage({
      [SITES_STORAGE_KEY]: JSON.stringify([
        { profile: biz, goal: 'Existing goal', work: [classicWorkItem('w-existing')] },
      ]),
    })
    const state = loadStudioState(storage)
    const ws = state.clients[biz.site]
    ws.facts.push({
      id: 'fact-backup-1',
      profileId: biz.site,
      kind: 'process',
      value: 'Students wedge clay before centering it on the wheel.',
      sourceExcerpt: 'Students wedge clay before centering it on the wheel.',
      sourceUrl: biz.site,
      checkedAt: '2027-01-15T12:00:00.000Z',
      status: 'approved',
      source: 'manual',
      createdAt: '2027-01-15T12:00:00.000Z',
      updatedAt: '2027-01-15T12:00:00.000Z',
    })
    const backupStr = buildFullFieldnoteBackupWithStudio(state, storage)
    expect(backupStr).toContain('fieldnoteBackup')
    const parsedSites = readBackup(backupStr)
    expect(parsedSites).toHaveLength(1)
    expect((parsedSites[0].work || []).map((w) => w.id)).toEqual(['w-existing'])

    const destStorage = memoryStorage()
    const restored = restoreFullFieldnoteBackup(backupStr, loadStudioState(destStorage), destStorage)
    expect(restored.sites).toHaveLength(1)
    expect(restored.sites[0].work![0].id).toBe('w-existing')
    expect(restored.studio.clients[biz.site].facts.map((f) => f.id)).toContain('fact-backup-1')
    // Restore never throws partial writes on invalid input.
    const before = destStorage.getItem(SITES_STORAGE_KEY)
    expect(() => restoreFullFieldnoteBackup('bad backup', restored.studio, destStorage)).toThrowError(
      /This file is not a Fieldnote backup/,
    )
    expect(destStorage.getItem(SITES_STORAGE_KEY)).toBe(before)
    expect(parseStudioState(restored.studio).version).toBe(1)
  })
})

describe('UI copy hygiene, deep freeze and module boundary guards', () => {
  function isDeeplyFrozen(value: unknown, seen = new Set<unknown>()): boolean {
    if (!value || typeof value !== 'object') return true
    if (seen.has(value)) return true
    seen.add(value)
    if (!Object.isFrozen(value)) return false
    for (const v of Object.values(value as Record<string, unknown>)) {
      if (!isDeeplyFrozen(v, seen)) return false
    }
    return true
  }

  it('deep-freezes UI_COPY and keeps every string free of em dashes, en dashes, semicolons and private markers', () => {
    expect(isDeeplyFrozen(UI_COPY)).toBe(true)
    expect(Object.isFrozen(UI_COPY)).toBe(true)
    const strings = collectCopyStrings(UI_COPY)
    expect(strings.length).toBeGreaterThan(30)
    for (const s of strings) {
      expect(s, `forbidden punctuation in UI_COPY string: ${s}`).not.toMatch(/[\u2014\u2013;]/)
      expect(s).not.toContain('canva' + '.com/')
      expect(s).not.toContain('share' + '.google/')
    }
    // UI_COPY re-exported by UI module matches the canonical object (verified via source text so node tests avoid DOM).
    const uiSrc = fs.readFileSync(path.join(process.cwd(), 'src/studio/pro/studio-ui.ts'), 'utf8')
    expect(uiSrc).toContain("export { UI_COPY } from './ui-copy'")
    // Example strings in UI_COPY use fictional examples only.
    expect(JSON.stringify(UI_COPY)).toContain('moss.example')
  })

  it('never statically imports connections.ts from studio-ui.ts or calls useModel()', () => {
    const root = process.cwd()
    const uiSource = fs.readFileSync(path.join(root, 'src/studio/pro/studio-ui.ts'), 'utf8')
    const transportSource = fs.readFileSync(path.join(root, 'src/studio/pro/transport.ts'), 'utf8')

    // No static import statement referencing connections module in either file (transport lazy-imports inside function).
    expect(uiSource).not.toMatch(/^\s*import\s+[^\n]*from\s+['"][^'"]*connections['"]/m)
    expect(uiSource).not.toContain("import('../connections')")
    expect(uiSource).not.toContain('import("./connections")')
    expect(uiSource).not.toMatch(/\buseModel\s*\(/)
    expect(uiSource).toContain('let sessionGeminiKey')
    // studio-ui never writes to localStorage directly with setItem for keys (session-only key stays in memory).
    expect(uiSource).not.toMatch(/localStorage\.setItem\([^,]*key/i)

    expect(transportSource).not.toMatch(/^\s*import\s+[^\n]*from\s+['"][^'"]*\/connections['"]/m)
    expect(transportSource).toContain("await import('../connections')")
  })
})
