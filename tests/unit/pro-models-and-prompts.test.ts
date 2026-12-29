import { describe, expect, it } from 'vitest'
import {
  buildGenerateRequest,
  cachePlanningNote,
  canonicalModelId,
  estimateCostUsd,
  getModelSpec,
  modelLifecycle,
  routeModelForWorkload,
  thinkingConfigFor,
} from '../../src/studio/pro/model-catalog'
import { buildLayeredPrompt } from '../../src/studio/pro/prompts'
import { buildOfflineSeoBrief } from '../../src/studio/pro/seo'
import { buildOnlineCandidateChain } from '../../src/studio/pro/transport'
import { cleanPunctuation } from '../../src/studio/pro/util'
import { defaultStudioSettings } from '../../src/studio/pro/storage'
import { activeFacts, type VerifiedFact } from '../../src/evidence/facts'
import type { Business } from '../../src/studio/source'

const AT_2026 = new Date('2026-12-29T12:00:00.000Z')

function fact(id: string, value: string, extra: Partial<VerifiedFact> = {}): VerifiedFact {
  const at = '2026-12-01T09:00:00.000Z'
  return {
    id,
    profileId: 'https://moss.example',
    kind: 'service',
    value,
    label: 'Service fact',
    sourceExcerpt: value,
    sourceUrl: 'https://moss.example/about',
    checkedAt: at,
    status: 'approved',
    source: 'manual',
    createdAt: at,
    updatedAt: at,
    ...extra,
  }
}

describe('Studio Pro model catalog routing and lifecycle (verified 2026-12-29 docs)', () => {
  it('strips models/ prefix and applies date-gated route rules only on or after effectiveDate', () => {
    expect(canonicalModelId('models/gemini-2.5-pro', AT_2026)).toMatchObject({
      requested: 'gemini-2.5-pro',
      id: 'gemini-3.8-flash',
      routed: true,
    })
    expect(canonicalModelId('gemini-2.5-pro', new Date('2026-11-30T12:00:00Z')).routed).toBe(false)
    expect(canonicalModelId('gemini-2.5-flash', AT_2026).id).toBe('gemini-3.5-flash-lite')
    expect(canonicalModelId('gemini-2.5-flash-preview-09-2025', AT_2026).id).toBe('gemini-3.5-flash-lite')
    expect(canonicalModelId('gemini-3.5-flash', AT_2026).id).toBe('gemini-3.6-flash')
    expect(canonicalModelId('gemini-3.7-flash', AT_2026).id).toBe('gemini-3.8-flash')
    expect(canonicalModelId('gemini-4-argon', AT_2026).id).toBe('gemini-4-carbon')
    expect(canonicalModelId('gemini-2.0-flash-001', AT_2026).id).toBe('gemini-3.6-flash')
    expect(canonicalModelId('gemini-3-pro-preview', AT_2026).id).toBe('gemini-3.1-pro-preview')
  })

  it('advances past a replacement model once its announced shutdown date is reached', () => {
    const before = canonicalModelId('gemini-3.1-flash-lite', new Date('2027-05-06T12:00:00Z'))
    expect(before).toMatchObject({ id: 'gemini-3.1-flash-lite', routed: false })

    const onShutdown = canonicalModelId('gemini-3.1-flash-lite', new Date('2027-05-07T12:00:00Z'))
    expect(onShutdown).toMatchObject({ id: 'gemini-3.5-flash-lite', routed: true })

    // Chain advance: preview routed to 3.1-flash-lite on 2026-03-31, then on to 3.5-flash-lite after 2027-05-07.
    const chained = canonicalModelId(
      'gemini-2.5-flash-lite-preview-09-2025',
      new Date('2027-05-08T12:00:00Z'),
    )
    expect(chained.id).toBe('gemini-3.5-flash-lite')
  })

  it('reports lifecycle states for current, scheduled-shutdown, deprecated-routed and unlisted models', () => {
    expect(modelLifecycle('gemini-3.8-flash', AT_2026).state).toBe('current')
    expect(modelLifecycle('gemini-3.1-flash-lite', AT_2026).state).toBe('scheduled-shutdown')
    expect(modelLifecycle('gemini-2.5-pro', AT_2026)).toMatchObject({
      state: 'deprecated-routed',
      canonicalId: 'gemini-3.8-flash',
    })
    expect(modelLifecycle('gemini-not-in-catalog', AT_2026).state).toBe('unknown')
  })

  it('selects thinking levels without ever passing minimal to gemini-3.8-flash', () => {
    // caption workload wants minimal, which 3.8 Flash rejects, so it falls back to its lowest supported level.
    expect(thinkingConfigFor('gemini-3.8-flash', 'caption', AT_2026)).toEqual({ thinkingLevel: 'low' })
    expect(thinkingConfigFor('gemini-3.8-flash', 'draft', AT_2026)).toEqual({ thinkingLevel: 'low' })
    expect(thinkingConfigFor('gemini-3.8-flash', 'review', AT_2026)).toEqual({ thinkingLevel: 'high' })
    expect(thinkingConfigFor('gemini-3.5-flash-lite', 'caption', AT_2026)).toEqual({
      thinkingLevel: 'minimal',
    })
    // Budget-based model that remains unlisted-and-supported (2.5 Flash-Lite requires prior access, not shutdown).
    const dec2026 = new Date('2026-12-29T12:00:00Z')
    expect(thinkingConfigFor('gemini-2.5-flash-lite', 'caption', dec2026)).toEqual({ thinkingBudget: 0 })
    expect(thinkingConfigFor('gemini-2.5-flash-lite', 'plan', dec2026)).toEqual({ thinkingBudget: 0 })
    expect(thinkingConfigFor('gemini-2.5-flash-lite', 'draft', dec2026)).toEqual({ thinkingBudget: 1024 })
    expect(thinkingConfigFor('gemini-2.5-flash-lite', 'research', dec2026)).toEqual({ thinkingBudget: 1024 })
    expect(thinkingConfigFor('gemini-2.5-flash-lite', 'review', dec2026)).toEqual({ thinkingBudget: 2048 })
    // Unlisted 2.5 Flash before its Dec 1 2026 deprecation deliberately omits thinking fields rather than guessing.
    expect(thinkingConfigFor('gemini-2.5-flash', 'caption', new Date('2026-01-10T12:00:00Z'))).toBeUndefined()
    // On or after Dec 1 2026, 2.5 Flash routes to 3.5 Flash-Lite and uses thinkingLevel.
    expect(thinkingConfigFor('gemini-2.5-flash', 'draft', dec2026)).toEqual({ thinkingLevel: 'low' })
    expect(thinkingConfigFor('gemini-2.5-flash', 'caption', dec2026)).toEqual({ thinkingLevel: 'minimal' })
  })

  it('builds GenerateContent bodies with no sampling params and clamps maxOutputTokens', () => {
    const req = buildGenerateRequest({
      model: 'gemini-3.8-flash',
      systemInstruction: 'System rules',
      userText: 'User brief',
      maxOutputTokens: 10,
      schema: { type: 'object', properties: { ok: { type: 'boolean' } } },
      atDate: AT_2026,
    })
    expect(req.model).toBe('gemini-3.8-flash')
    expect(req.generationConfig).not.toHaveProperty('temperature')
    expect(req.generationConfig).not.toHaveProperty('topP')
    expect(req.generationConfig).not.toHaveProperty('topK')
    expect(req.generationConfig.maxOutputTokens).toBe(256)
    expect(req.generationConfig.responseMimeType).toBe('application/json')
    expect(req.body.systemInstruction).toEqual({ parts: [{ text: 'System rules' }] })
    expect(req.body).not.toHaveProperty('cacheControl')
  })

  it('sets request-level cacheControl OFF only for Gemini 4 family models when asked', () => {
    for (const model of ['gemini-4-neon', 'gemini-4-carbon', 'gemini-helium']) {
      const req = buildGenerateRequest({
        model,
        userText: 'Hi',
        disableCacheWrites: true,
        atDate: AT_2026,
      })
      expect(req.body.cacheControl).toEqual({ mode: 'OFF' })
    }
    const flash = buildGenerateRequest({
      model: 'gemini-3.8-flash',
      userText: 'Hi',
      disableCacheWrites: true,
      atDate: AT_2026,
    })
    expect(flash.body).not.toHaveProperty('cacheControl')
  })

  it('estimates paid cost with cached discounts and Jan 1 2027 price change boundary', () => {
    const usage = { inputTokens: 1_000_000, cachedTokens: 200_000, outputTokens: 1_000_000 }
    const before = estimateCostUsd('gemini-3.8-flash', usage, { tier: 'paid', atDate: AT_2026 })
    // 800k * 0.75 + 200k * 0.075 + 1M * 3.75 = 0.6 + 0.015 + 3.75 = 4.365
    expect(before.usd).toBeCloseTo(4.365, 6)
    expect(before.known).toBe(true)

    const after = estimateCostUsd('gemini-3.8-flash', usage, {
      tier: 'paid',
      atDate: new Date('2027-01-01T00:00:00Z'),
    })
    // 800k * 1.5 + 200k * 0.15 + 1M * 7.5 = 1.2 + 0.03 + 7.5 = 8.73
    expect(after.usd).toBeCloseTo(8.73, 6)

    const g4 = estimateCostUsd('gemini-4-carbon', { inputTokens: 1000, outputTokens: 1000 }, {
      tier: 'paid',
      atDate: new Date('2027-01-12T00:00:00Z'),
    })
    expect(g4.note).toContain('1.25x')
  })

  it('never invents costs for unknown models or free-tier-free-only mismatches', () => {
    expect(estimateCostUsd('gemini-3.8-flash', { inputTokens: 1000, outputTokens: 1000 }, { tier: 'free' }).usd).toBe(0)
    const paidOnlyOnFree = estimateCostUsd(
      'gemini-4-carbon',
      { inputTokens: 1000, outputTokens: 1000 },
      { tier: 'free' },
    )
    expect(paidOnlyOnFree).toMatchObject({ usd: 0, known: false })
    expect(estimateCostUsd('mystery-model', { inputTokens: 5 }, { tier: 'paid' }).known).toBe(false)
  })

  it('explains implicit cache floors without recommending prompt padding', () => {
    const short = cachePlanningNote('gemini-3.8-flash', 'short prompt')
    expect(short.eligible).toBe(false)
    const longText = 'studio context '.repeat(5000)
    const long = cachePlanningNote('gemini-3.8-flash', longText)
    expect(long.approxTokens).toBeGreaterThanOrEqual(4096)
    expect(long.eligible).toBe(true)
    expect(long.note).toContain('opportunistic')

    const liteFree = cachePlanningNote('gemini-3.5-flash-lite', longText, 'free')
    expect(liteFree.eligible).toBe(false)
    expect(liteFree.note).toContain('free tier')
  })

  it('routes workloads by verified rules while pinned mode canonicalizes directly', () => {
    const pinned = routeModelForWorkload('draft', {
      available: [],
      preferredModel: 'gemini-2.5-pro',
      routingMode: 'pinned',
      allowPaid: false,
      atDate: AT_2026,
    })
    expect(pinned.model).toBe('gemini-3.8-flash')
    expect(pinned.routedFrom).toBe('gemini-2.5-pro')

    const available = [
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-4-carbon',
      'gemini-3.1-flash-tts-preview',
      'gemini-embedding-001',
    ]
    const caption = routeModelForWorkload('caption', {
      available,
      routingMode: 'auto',
      allowPaid: false,
      tier: 'free',
      atDate: AT_2026,
    })
    expect(caption.model).toBe('gemini-3.5-flash-lite')

    const draft = routeModelForWorkload('draft', {
      available: ['gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-4-carbon'],
      routingMode: 'auto',
      allowPaid: false,
      tier: 'free',
      atDate: AT_2026,
    })
    expect(draft.model).toBe('gemini-3.8-flash')

    const noFree = routeModelForWorkload('draft', {
      available: ['gemini-4-carbon'],
      routingMode: 'auto',
      allowPaid: false,
      atDate: AT_2026,
    })
    expect(noFree.model).toBe('')
  })

  it('keeps catalog free-tier flags consistent with verified specs', () => {
    expect(getModelSpec('gemini-3.8-flash')?.freeTier).toBe(true)
    expect(getModelSpec('gemini-3.1-pro-preview')?.freeTier).toBe(false)
    expect(getModelSpec('gemini-4-neon')?.freeTier).toBe(false)
  })
})

describe('Online candidate chain and offline fact boundaries', () => {
  const biz: Business = {
    name: 'Moss Studio',
    site: 'https://moss.example',
    area: 'Portland',
    audience: 'Beginners',
    notes: 'Private note marker PURPLEFOX should never appear in prompts.',
    topics: [{ name: 'pottery wheel classes', url: 'https://moss.example/wheel', detail: '' }],
    sample: 'Tone sample marker AMBEROWL from the owner voice sample.',
    faq: '',
    process: '',
    mistake: '',
    difference: '',
  }

  const facts: VerifiedFact[] = [
    fact('f-today', 'Studio open house runs on the expiry date itself.', { expiresAt: '2027-01-15' }),
    fact('f-yesterday', 'Old coupon EXPIREDCODE500 expired yesterday.', { expiresAt: '2027-01-14' }),
    fact('f-pending', 'Pending claim of 999 workshops taught.', { status: 'pending' }),
    fact('f-rejected', 'Rejected claim about a rooftop kiln.', { status: 'rejected' }),
    fact('f-service', 'Moss Studio teaches beginner pottery wheel classes in small groups.', {
      expiresAt: '2027-01-15',
    }),
  ]

  it('treats expiresAt equal to today as active and earlier dates as expired', () => {
    const ids = activeFacts(facts, '2027-01-15').map((f) => f.id)
    expect(ids).toContain('f-today')
    expect(ids).not.toContain('f-yesterday')
    expect(ids).not.toContain('f-pending')
    expect(ids).not.toContain('f-rejected')
    // One day earlier the same fact is still active, one day after its expiry date it is expired.
    expect(activeFacts(facts, '2027-01-14').map((f) => f.id)).toContain('f-today')
    expect(activeFacts(facts, '2027-01-16').map((f) => f.id)).not.toContain('f-today')
  })

  it('builds five ordered prompt layers with only active facts and no sample or notes leakage', () => {
    const seo = buildOfflineSeoBrief(biz, 'pottery wheel classes', 'Plan a first class', facts, {
      targetPageUrl: 'https://moss.example/wheel',
      now: '2027-01-15T10:00:00.000Z',
    })
    const prompt = buildLayeredPrompt({
      business: biz,
      industry: 'Ceramics studio',
      facts,
      seo,
      formatIndex: 1,
      subtype: 'guide',
      goal: 'Help beginners book a calm first session',
      userInstructions: 'Keep the opening welcoming.',
      targetUrl: 'https://moss.example/wheel',
      today: '2027-01-15',
      tier: 'paid',
      model: 'gemini-3.8-flash',
    })

    expect(prompt.systemInstruction).toBe(prompt.layers.system)
    const l2 = prompt.userText.indexOf('[LAYER 2: VERIFIED BUSINESS CONTEXT]')
    const l3 = prompt.userText.indexOf('[LAYER 3: SEO CONTEXT]')
    const l4 = prompt.userText.indexOf('[LAYER 4: PLATFORM INSTRUCTIONS]')
    const l5 = prompt.userText.indexOf('[LAYER 5: USER BRIEF]')
    expect(l2).toBe(0)
    expect(l2).toBeLessThan(l3)
    expect(l3).toBeLessThan(l4)
    expect(l4).toBeLessThan(l5)
    expect(prompt.stablePrefix).toBe(prompt.userText.slice(l2, l4))

    expect(prompt.activeFactIds.sort()).toEqual(['f-service', 'f-today'].sort())
    expect(prompt.userText).toContain('Studio open house runs on the expiry date itself.')
    expect(prompt.userText).toContain('Moss Studio teaches beginner pottery wheel classes')
    expect(prompt.userText).not.toContain('EXPIREDCODE500')
    expect(prompt.userText).not.toContain('999 workshops')
    expect(prompt.userText).not.toContain('rooftop kiln')
    expect(prompt.userText).not.toContain('PURPLEFOX')
    expect(prompt.userText).not.toContain('AMBEROWL')
    expect(prompt.prefixFingerprint).toMatch(/^[0-9a-f]{8}$/)
  })

  it('builds online candidate chains without importing connections.ts and rejects empty configs', () => {
    expect(() => buildOnlineCandidateChain(defaultStudioSettings(), [])).toThrowError(
      /No usable AI connection/,
    )
    const settings = {
      ...defaultStudioSettings(),
      availableGeminiModels: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-carbon'],
      allowPaid: false,
    }
    const built = buildOnlineCandidateChain(settings, [
      { method: 'gemini', model: 'gemini-3.8-flash', endpoint: '', apiKey: 'key-alpha' },
      { method: 'gemini', model: 'gemini-3.8-flash', endpoint: '', apiKey: 'key-beta' },
      {
        method: 'api',
        model: 'local-llama',
        endpoint: 'https://llm.example/v1/chat/completions',
        apiKey: 'api-key',
      },
      { method: 'local', model: '', endpoint: '', apiKey: '' },
    ])
    expect(built.chain.length).toBeGreaterThanOrEqual(3)
    expect(built.primary.modelLabel).toBeTruthy()
    // Paid-only gemini-4-carbon must not appear in Gemini candidates when allowPaid is false.
    expect(built.chain.some((c) => c.modelOverride === 'gemini-4-carbon')).toBe(false)
    expect(built.chain.some((c) => c.connection.apiKey === 'key-beta')).toBe(true)
    expect(built.chain.some((c) => c.connection.method === 'api')).toBe(true)
    expect(built.chain.some((c) => c.connection.method === 'local')).toBe(true)
  })
})

describe('cleanPunctuation copy hygiene', () => {
  it('removes em dashes, en dashes and semicolons while preserving paragraph breaks', () => {
    const input = 'First line\u2014with an em dash; and more\n\nSecond line\u2013with en dash; end.\n\n\nThird well-known line.'
    const out = cleanPunctuation(input)
    expect(out).not.toMatch(/[\u2014\u2013;]/)
    expect(out).toContain('\n\nSecond line')
    expect(out).toContain('\n\nThird well-known line.')
    expect(out).not.toContain('\n\n\n')
    expect(out).toContain('well-known')
    expect(out).not.toMatch(/,\s*[.!?]/)
  })
})
