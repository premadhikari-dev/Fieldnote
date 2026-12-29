import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateStudioDrafts, runEditorialReviewOnline } from '../../src/studio/pro/transport'
import { defaultStudioSettings, SITES_STORAGE_KEY, STUDIO_STORAGE_KEY } from '../../src/studio/pro/storage'
import { activeFacts, type VerifiedFact } from '../../src/evidence/facts'
import type { StudioSettings } from '../../src/studio/pro/types'
import type { Business } from '../../src/studio/source'
import { profileById } from '../../src/studio/pro/benchmarks'

const TODAY = '2027-01-15'

function sseResponse(payloads: unknown[], status = 200, headers: Record<string, string> = {}): Response {
  const body =
    payloads.map((p) => 'data: ' + JSON.stringify(p) + '\n\n').join('') + 'data: [DONE]\n\n'
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', ...headers },
  })
}

function jsonDeliverableText(bodyText: string, factIds: string[]) {
  return JSON.stringify({
    deliverables: [
      {
        platformIndex: 0,
        subtype: 'update',
        title: 'Moss Studio Saturday wheel classes open for beginners',
        body: bodyText,
        searchDescription: 'Beginner pottery wheel classes at Moss Studio in Portland.',
        tags: ['pottery', 'classes'],
        factIds,
      },
    ],
  })
}

function sseForDeliverable(jsonText: string, modelLabel = 'gemini-3.8-flash') {
  return sseResponse([
    {
      modelVersion: modelLabel,
      candidates: [{ content: { role: 'model', parts: [{ text: jsonText.slice(0, 60) }] } }],
      usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 20, totalTokenCount: 1220 },
    },
    {
      modelVersion: modelLabel,
      candidates: [
        {
          content: { role: 'model', parts: [{ text: jsonText.slice(60) }] },
          finishReason: 'STOP',
        },
      ],
      usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 80, totalTokenCount: 1280 },
    },
  ])
}

function baseSettings(overrides: Partial<StudioSettings> = {}): StudioSettings {
  return {
    ...defaultStudioSettings(),
    routingMode: 'pinned',
    pinnedModel: 'gemini-3.8-flash',
    availableGeminiModels: ['gemini-3.8-flash', 'gemini-3.5-flash-lite'],
    concurrency: 1,
    pacingMs: 0,
    timeoutSeconds: 5,
    maxRetries: 0,
    allowPaid: false,
    tier: 'free',
    ...overrides,
  }
}

const geminiConnection = (apiKey: string) => ({
  method: 'gemini',
  model: 'gemini-3.8-flash',
  endpoint: '',
  apiKey,
})

const profile = profileById('moss')
const business: Business = profile.business
const facts: VerifiedFact[] = profile.facts

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Online Studio generation with simulated fetch (no live network calls)', () => {
  it('parses SSE model output into a project, filters factIds to active facts, applies owner meta overrides and never persists API keys', async () => {
    const store = new Map<string, string>()
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as unknown as Storage
    vi.stubGlobal('localStorage', fakeStorage)

    const activeIds = activeFacts(facts, TODAY).map((f) => f.id)
    expect(activeIds.length).toBeGreaterThan(0)
    const body =
      'Moss Studio runs small group pottery wheel classes for beginners in Portland with one-to-one feedback at every wheel.'
    const modelJson = jsonDeliverableText(body, [activeIds[0], 'fact-pending', 'fact-expired', 'nonexistent-id'])

    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      // Verify caller behavior: no credential in query, header present, request body contains no API key.
      const url = String(_url)
      expect(url).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse',
      )
      expect(url).not.toContain('key=')
      const headers = new Headers(init?.headers)
      expect(headers.get('x-goog-api-key')).toBe('SIMULATED_SESSION_KEY_ABC')
      expect(init?.credentials).toBe('omit')
      expect(String(init?.body)).not.toContain('SIMULATED_SESSION_KEY_ABC')
      return sseForDeliverable(modelJson)
    })
    vi.stubGlobal('fetch', fetchMock)

    const onChunk = vi.fn()
    const result = await generateStudioDrafts({
      mode: 'online',
      business,
      industry: profile.industry,
      facts,
      seedTopic: profile.seeds[0],
      goal: profile.goal,
      perPlatform: [
        {
          formatIndex: 0,
          subtype: 'update',
          metaOverrides: { searchDescription: 'Owner approved search snippet for wheel classes.' },
        },
      ],
      settings: baseSettings(),
      connections: [geminiConnection('SIMULATED_SESSION_KEY_ABC')],
      today: TODAY,
      sleep: async () => {},
      onChunk,
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(onChunk).toHaveBeenCalled()
    expect(result.stats.mode).toBe('online')
    expect(result.fallbacks).toEqual([])
    expect(result.deliverables).toHaveLength(1)
    expect(result.stats.modelsByPlatform[0]).toBe('gemini-3.8-flash')
    const d = result.deliverables[0]
    expect(d.body).toContain('small group pottery wheel classes')
    expect(d.factIds).toEqual([activeIds[0]])
    expect(d.meta.searchDescription).toBe('Owner approved search snippet for wheel classes.')
    expect(result.projects).toHaveLength(1)
    // Model generation never approves or schedules or marks posted.
    expect(result.projects[0].approval).toBe('draft')
    expect(result.projects[0].planning).toBe('unplanned')
    expect(result.qualityReports[d.id]).toBeTruthy()
    // Never wrote API key to localStorage.
    for (const v of store.values()) expect(v).not.toContain('SIMULATED_SESSION_KEY_ABC')
    expect(store.has(STUDIO_STORAGE_KEY)).toBe(false)
    expect(store.has(SITES_STORAGE_KEY)).toBe(false)
  })

  it('falls back from a 429 rate-limited primary model to the next Gemini model on the same key and succeeds online', async () => {
    const urls: string[] = []
    const body =
      'Moss Studio instructors guide beginners through wedging, centering and pulling walls in small group pottery classes.'
    const modelJson = jsonDeliverableText(body, [])

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      urls.push(url)
      if (url.includes('models/gemini-3.8-flash:')) {
        return new Response(
          JSON.stringify({ error: { message: 'Resource exhausted: rate limit reached', code: 429 } }),
          { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '0' } },
        )
      }
      if (url.includes('models/gemini-3.5-flash-lite:')) {
        return sseForDeliverable(modelJson, 'gemini-3.5-flash-lite')
      }
      throw new Error('Unexpected model URL in test: ' + url)
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateStudioDrafts({
      mode: 'online',
      business,
      facts,
      seedTopic: profile.seeds[0],
      goal: profile.goal,
      perPlatform: [{ formatIndex: 0, subtype: 'update' }],
      settings: baseSettings({ maxRetries: 0 }),
      connections: [geminiConnection('SIMULATED_RATE_LIMIT_KEY')],
      today: TODAY,
      sleep: async () => {},
    })

    expect(urls.length).toBe(2)
    expect(urls[0]).toContain('gemini-3.8-flash')
    expect(urls[1]).toContain('gemini-3.5-flash-lite')
    expect(result.fallbacks).toEqual([])
    expect(result.stats.modelsByPlatform[0]).toBe('gemini-3.5-flash-lite')
    expect(result.deliverables[0].body).toContain('wedging, centering')
    expect(result.stats.totalCostUsd).toBe(0)
  })

  it('falls back only the 401 auth-failed slot to offline drafts with clear notes while other slots stay online', async () => {
    const goodBody =
      'Blogger readers learn how Moss Studio structures beginner wheel classes with patient, step-by-step guidance.'
    const bloggerJson = JSON.stringify({
      deliverables: [
        {
          platformIndex: 1,
          subtype: 'guide',
          title: 'What to expect at your first pottery wheel class in Portland',
          body: goodBody + '\n\nWear comfortable clothes you do not mind getting dusty, and arrive ten minutes early.',
          searchDescription: 'A calm beginner guide to pottery wheel classes in Portland.',
          tags: ['pottery', 'beginners'],
          factIds: [],
        },
      ],
    })

    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const bodyStr = String(init?.body || '')
      // GBP slot (format 0) triggers auth failure; Blogger slot (format 1) succeeds.
      const isGbpSlot = bodyStr.includes('(formatIndex 0)')
      if (isGbpSlot) {
        return new Response(JSON.stringify({ error: { message: 'API key not valid', code: 401 } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return sseForDeliverable(bloggerJson, 'gemini-3.8-flash')
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateStudioDrafts({
      mode: 'online',
      business,
      facts,
      seedTopic: profile.seeds[0],
      goal: profile.goal,
      perPlatform: [
        { formatIndex: 1, subtype: 'guide' },
        { formatIndex: 0, subtype: 'update' },
      ],
      settings: baseSettings({ maxRetries: 2, availableGeminiModels: ['gemini-3.8-flash'] }),
      connections: [geminiConnection('SIMULATED_BAD_KEY_401')],
      today: TODAY,
      sleep: async () => {},
    })

    // Order requested by caller is preserved: format 1 first, format 0 second.
    expect(result.deliverables.map((d) => d.platformIndex)).toEqual([1, 0])
    expect(result.fallbacks).toHaveLength(1)
    expect(result.fallbacks[0].platformIndex).toBe(0)
    expect(result.fallbacks[0].reason).toContain('401')
    expect(result.stats.modelsByPlatform[0]).toBe('offline-fallback')
    expect(result.stats.modelsByPlatform[1]).not.toBe('offline-fallback')
    expect(result.deliverables[1].hypothesisNotes.join(' ')).toContain(
      "Filled with Fieldnote's offline deterministic engine draft",
    )
    expect(result.deliverables[1].body).not.toContain('API key not valid')
    expect(result.deliverables[0].body).toContain('Wear comfortable clothes')
    // Every project remains an unapproved, unposted draft.
    for (const p of result.projects) {
      expect(p.approval).toBe('draft')
      expect(p.planning).toBe('unplanned')
    }
  })

  it('falls back to offline draft when model returns non-JSON or refusal text rather than inventing facts', async () => {
    const refusalSse = sseResponse([
      {
        candidates: [
          { content: { parts: [{ text: 'I am sorry, but I cannot help with that request.' }] }, finishReason: 'STOP' },
        ],
      },
    ])
    const fetchMock = vi.fn(async () => refusalSse.clone())
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateStudioDrafts({
      mode: 'online',
      business,
      facts,
      seedTopic: profile.seeds[0],
      goal: profile.goal,
      perPlatform: [{ formatIndex: 0, subtype: 'update' }],
      settings: baseSettings(),
      connections: [geminiConnection('SIMULATED_KEY')],
      today: TODAY,
      sleep: async () => {},
    })

    expect(result.fallbacks).toHaveLength(1)
    expect(result.stats.modelsByPlatform[0]).toBe('offline-fallback')
    expect(result.deliverables[0].platformIndex).toBe(0)
    expect(result.deliverables[0].body).not.toContain('I am sorry')
    expect(result.deliverables[0].hypothesisNotes.join(' ')).toContain('offline deterministic engine draft')
  })

  it('runs online editorial review through simulated SSE and attaches validated review with report', async () => {
    const offline = await generateStudioDrafts({
      mode: 'offline',
      business,
      facts,
      seedTopic: profile.seeds[0],
      goal: profile.goal,
      perPlatform: [{ formatIndex: 1, subtype: 'guide' }],
      settings: baseSettings(),
      today: TODAY,
    })
    const target = offline.deliverables[0]

    const reviewText = JSON.stringify({
      score: 86,
      summary: 'Clear beginner structure grounded in the verified service facts.',
      findings: [
        { severity: 'info', area: 'Title', message: 'Specific and local.', fix: 'Keep the city name in the title.' },
      ],
    })
    const reviewSse = sseResponse([
      {
        candidates: [{ content: { parts: [{ text: reviewText }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 60, totalTokenCount: 960 },
      },
    ])
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('SIMULATED_REVIEW_KEY')
      return reviewSse.clone()
    })
    vi.stubGlobal('fetch', fetchMock)

    const res = await runEditorialReviewOnline({
      deliverable: target,
      brief: offline.brief,
      facts,
      business,
      settings: baseSettings(),
      connections: [geminiConnection('SIMULATED_REVIEW_KEY')],
    })
    expect(res.review.score).toBe(86)
    expect(res.review.findings).toHaveLength(1)
    expect(res.review.model).toBeTruthy()
    expect(res.report.mode).toBe('local-plus-ai-review')
    expect(res.report.score).toBeGreaterThanOrEqual(0)
  })

  it('supports online SEO hypothesis merge without fabricating search volume, difficulty or CPC', async () => {
    const hypText = JSON.stringify({
      primaryKeyword: 'pottery wheel classes portland',
      secondaryKeywords: ['beginner pottery wheel', 'pottery studio classes'],
      intent: 'commercial',
      keywords: [
        { keyword: 'pottery wheel classes portland', intent: 'commercial', volume: 999999, difficulty: 1, cpc: 42 },
      ],
      angleNotes: ['Lead with beginner friendliness'],
    })
    const modelBody =
      'Moss Studio runs beginner pottery wheel classes in Portland with small groups and patient instructors guiding each step.'
    const draftJson = jsonDeliverableText(modelBody, [])
    let call = 0
    const fetchMock = vi.fn(async () => {
      call++
      if (call === 1) {
        return sseResponse([
          { candidates: [{ content: { parts: [{ text: hypText }] }, finishReason: 'STOP' }] },
        ])
      }
      return sseForDeliverable(draftJson)
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await generateStudioDrafts({
      mode: 'online',
      onlineResearch: true,
      business,
      facts,
      seedTopic: profile.seeds[0],
      goal: profile.goal,
      perPlatform: [{ formatIndex: 0, subtype: 'update' }],
      settings: baseSettings(),
      connections: [geminiConnection('SIMULATED_RESEARCH_KEY')],
      today: TODAY,
      sleep: async () => {},
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.researchNote).toContain('unavailable')
    for (const k of result.brief.keywords) {
      expect(k.metrics.volume).toBe('unavailable')
      expect(k.metrics.difficulty).toBe('unavailable')
      expect(k.metrics.cpc).toBe('unavailable')
    }
    expect(result.fallbacks).toEqual([])
  })
})
