// Verified against official Google Gemini documentation on 2026-12-29.
// Sources are listed in docs/ARCHITECTURE-BLUEPRINT.md and surfaced in Studio settings.

export const GEMINI_DOCS_RETRIEVED_AT = '2026-12-29'

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh'
export type WorkloadKind =
  | 'plan'
  | 'caption'
  | 'research'
  | 'draft'
  | 'article'
  | 'transform'
  | 'review'
export type ContextCachingKind = 'explicit-and-implicit' | 'implicit-only' | 'paid-explicit-only'

export interface ModelSpec {
  id: string
  label: string
  family: 'gemini-2.5' | 'gemini-3' | 'gemini-4'
  freeTier: boolean
  inputUsdPerMillion: number
  outputUsdPerMillion: number
  futurePricing?: {
    fromDate: string
    inputUsdPerMillion: number
    outputUsdPerMillion: number
    cacheReadUsdPerMillion?: number
    note: string
  }
  cacheReadUsdPerMillion?: number
  contextCaching: ContextCachingKind
  implicitCacheFloorTokens?: number
  implicitCacheDiscount?: number
  thinkingParam: 'level' | 'budget'
  thinkingLevels: ThinkingLevel[]
  defaultThinkingLevel?: ThinkingLevel
  thinkingBudgetRange?: [number, number]
  defaultThinkingBudget?: number
  maxInputTokens?: number
  maxOutputTokens?: number
  shutdownDate?: string
  replacement?: string
  accessNote?: string
  usedToImproveProductsOnFreeTier?: boolean
  notes: string
}

export const CACHE_FLOOR_TOKENS = 4096

export const GEMINI_MODEL_SPECS: ModelSpec[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    family: 'gemini-3',
    freeTier: true,
    inputUsdPerMillion: 0.3,
    outputUsdPerMillion: 2.5,
    cacheReadUsdPerMillion: 0.03,
    contextCaching: 'paid-explicit-only',
    thinkingParam: 'level',
    thinkingLevels: ['minimal', 'low', 'medium', 'high'],
    defaultThinkingLevel: 'minimal',
    maxInputTokens: 1048576,
    maxOutputTokens: 65536,
    usedToImproveProductsOnFreeTier: true,
    notes:
      'Stable Flash-Lite model. Uses thinkingLevel (default minimal). Pricing page lists context caching as unavailable on the free tier and paid cache reads at $0.03 per 1M tokens.',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite',
    family: 'gemini-3',
    freeTier: true,
    inputUsdPerMillion: 0.25,
    outputUsdPerMillion: 1.5,
    cacheReadUsdPerMillion: 0.025,
    contextCaching: 'paid-explicit-only',
    thinkingParam: 'level',
    thinkingLevels: ['minimal', 'low', 'medium', 'high'],
    defaultThinkingLevel: 'minimal',
    shutdownDate: '2027-05-07',
    replacement: 'gemini-3.5-flash-lite',
    usedToImproveProductsOnFreeTier: true,
    notes:
      'Earliest shutdown date May 7, 2027 with recommended replacement gemini-3.5-flash-lite. Pricing page lists context caching as unavailable on the free tier.',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    family: 'gemini-3',
    freeTier: true,
    inputUsdPerMillion: 0.75,
    outputUsdPerMillion: 3.75,
    cacheReadUsdPerMillion: 0.075,
    futurePricing: {
      fromDate: '2027-01-01',
      inputUsdPerMillion: 1.5,
      outputUsdPerMillion: 7.5,
      cacheReadUsdPerMillion: 0.15,
      note: 'Input rises from $0.75 to $1.50 and output from $3.75 to $7.50 per 1M tokens on January 1, 2027.',
    },
    contextCaching: 'explicit-and-implicit',
    implicitCacheFloorTokens: 4096,
    implicitCacheDiscount: 0.9,
    thinkingParam: 'level',
    thinkingLevels: ['low', 'medium', 'high'],
    defaultThinkingLevel: 'medium',
    maxInputTokens: 1048576,
    maxOutputTokens: 65536,
    notes:
      'Supports low, medium and high thinking levels (no minimal, passing minimal returns an error). Implicit caching has a documented 4,096-token floor and 90% discount across tiers.',
  },
  {
    id: 'gemini-3.6-flash',
    label: 'Gemini 3.6 Flash',
    family: 'gemini-3',
    freeTier: true,
    inputUsdPerMillion: 0.75,
    outputUsdPerMillion: 3.75,
    cacheReadUsdPerMillion: 0.075,
    futurePricing: {
      fromDate: '2027-01-01',
      inputUsdPerMillion: 1.5,
      outputUsdPerMillion: 7.5,
      cacheReadUsdPerMillion: 0.15,
      note: 'Input rises from $0.75 to $1.50 and output from $3.75 to $7.50 per 1M tokens on January 1, 2027.',
    },
    contextCaching: 'explicit-and-implicit',
    implicitCacheFloorTokens: 4096,
    implicitCacheDiscount: 0.9,
    thinkingParam: 'level',
    thinkingLevels: ['minimal', 'low', 'medium', 'high'],
    defaultThinkingLevel: 'medium',
    notes:
      'Supports minimal through high thinking levels (default medium). Implicit caching floor 4,096 tokens with 90% discount.',
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (Gemini 4)',
    family: 'gemini-4',
    freeTier: true,
    inputUsdPerMillion: 1.5,
    outputUsdPerMillion: 7.5,
    cacheReadUsdPerMillion: 0.075,
    contextCaching: 'implicit-only',
    implicitCacheFloorTokens: 4096,
    implicitCacheDiscount: 0.95,
    thinkingParam: 'level',
    thinkingLevels: ['minimal', 'low', 'medium', 'high', 'xhigh'],
    defaultThinkingLevel: 'high',
    usedToImproveProductsOnFreeTier: true,
    notes:
      'Model ID is gemini-helium (not gemini-4-helium). Supports minimal through xhigh (default high). Implicit caching only, 4,096-token floor, 95% read discount. Free tier does not include Grounding with Google Search. From January 12, 2027, Gemini 4 cache writes cost 1.25x base input unless cacheControl mode OFF is sent.',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    family: 'gemini-4',
    freeTier: true,
    inputUsdPerMillion: 1.5,
    outputUsdPerMillion: 7.5,
    cacheReadUsdPerMillion: 0.075,
    contextCaching: 'implicit-only',
    implicitCacheFloorTokens: 4096,
    implicitCacheDiscount: 0.95,
    thinkingParam: 'level',
    thinkingLevels: ['low', 'medium', 'high', 'xhigh'],
    defaultThinkingLevel: 'high',
    usedToImproveProductsOnFreeTier: true,
    notes:
      'Has a free tier. Supports low, medium, high and xhigh (default high, no minimal). Implicit caching only. Grounding with Google Search is not available on the free tier.',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    family: 'gemini-4',
    freeTier: false,
    inputUsdPerMillion: 3,
    outputUsdPerMillion: 15,
    cacheReadUsdPerMillion: 0.15,
    contextCaching: 'implicit-only',
    implicitCacheFloorTokens: 4096,
    implicitCacheDiscount: 0.95,
    thinkingParam: 'level',
    thinkingLevels: ['low', 'medium', 'high', 'xhigh'],
    defaultThinkingLevel: 'high',
    notes:
      'Paid only on the pricing page. Supports low, medium, high and xhigh (default high, no minimal). Implicit caching only.',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    family: 'gemini-4',
    freeTier: false,
    inputUsdPerMillion: 4,
    outputUsdPerMillion: 20,
    cacheReadUsdPerMillion: 0.2,
    contextCaching: 'implicit-only',
    implicitCacheFloorTokens: 4096,
    implicitCacheDiscount: 0.95,
    thinkingParam: 'level',
    thinkingLevels: ['low', 'medium', 'high'],
    defaultThinkingLevel: 'medium',
    notes:
      'Paid only on the pricing page ($4 input, $20 output per 1M tokens). Supports low, medium and high (default medium, no minimal). Implicit caching only.',
  },
  {
    id: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro Preview',
    family: 'gemini-3',
    freeTier: false,
    inputUsdPerMillion: 2,
    outputUsdPerMillion: 12,
    cacheReadUsdPerMillion: 0.2,
    contextCaching: 'explicit-and-implicit',
    implicitCacheFloorTokens: 4096,
    implicitCacheDiscount: 0.9,
    thinkingParam: 'level',
    thinkingLevels: ['low', 'medium', 'high'],
    defaultThinkingLevel: 'high',
    notes:
      'Paid only (prices for prompts of 200k tokens or fewer). Supports low, medium and high (default high, no minimal). Implicit caching floor 4,096 tokens.',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    family: 'gemini-2.5',
    freeTier: true,
    inputUsdPerMillion: 0.1,
    outputUsdPerMillion: 0.4,
    cacheReadUsdPerMillion: 0.01,
    contextCaching: 'paid-explicit-only',
    thinkingParam: 'budget',
    thinkingLevels: [],
    thinkingBudgetRange: [512, 24576],
    defaultThinkingBudget: 0,
    maxInputTokens: 1048576,
    maxOutputTokens: 65536,
    accessNote: 'Access requires prior Gemini 2.5 model usage.',
    notes:
      'Not deprecated and available until further notice, but access requires prior Gemini 2.5 model usage. Uses thinkingBudget (512 to 24,576, 0 disables thinking, -1 dynamic), not thinkingLevel. Context caching is not available on the free tier.',
  },
]

const specById = new Map(GEMINI_MODEL_SPECS.map((s) => [s.id, s]))

export function getModelSpec(id: string): ModelSpec | undefined {
  const clean = id.replace(/^models\//, '').trim()
  return specById.get(clean)
}

export function stripModelPrefix(id: string) {
  return String(id || '')
    .trim()
    .replace(/^models\//, '')
}

// Automatic replacements documented on https://ai.google.dev/gemini-api/docs/deprecations.
// Only entries with an active automatic route or an already-past earliest shutdown date rewrite automatically.
interface RouteRule {
  from: string[]
  to: string
  effectiveDate: string
  reason: string
}

const ROUTE_RULES: RouteRule[] = [
  {
    from: ['gemini-2.5-pro', 'gemini-2.5-pro-preview-03-25', 'gemini-2.5-pro-preview-05-06', 'gemini-2.5-pro-preview-06-05'],
    to: 'gemini-3.8-flash',
    effectiveDate: '2026-12-01',
    reason: 'Gemini 2.5 Pro is deprecated and routes to gemini-3.8-flash (since December 1, 2026) at 3.8 Flash rates.',
  },
  {
    from: ['gemini-2.5-flash'],
    to: 'gemini-3.5-flash-lite',
    effectiveDate: '2026-12-01',
    reason: 'Gemini 2.5 Flash is deprecated and routes to gemini-3.5-flash-lite (since December 1, 2026) at 3.5 Flash-Lite rates.',
  },
  {
    from: ['gemini-2.5-flash-preview-09-2025'],
    to: 'gemini-3.5-flash-lite',
    effectiveDate: '2026-02-17',
    reason: 'Gemini 2.5 Flash preview endpoint shut down on February 17, 2026 and is replaced by gemini-3.5-flash-lite.',
  },
  {
    from: ['gemini-2.5-flash-preview-05-20'],
    to: 'gemini-3.6-flash',
    effectiveDate: '2025-11-18',
    reason: 'Gemini 2.5 Flash preview endpoint shut down on November 18, 2025 and is replaced by gemini-3.6-flash.',
  },
  {
    from: ['gemini-2.5-flash-lite-preview-09-2025'],
    to: 'gemini-3.1-flash-lite',
    effectiveDate: '2026-03-31',
    reason: 'Gemini 2.5 Flash-Lite preview endpoint shut down on March 31, 2026 and is replaced by gemini-3.1-flash-lite.',
  },
  {
    from: ['gemini-3.5-flash'],
    to: 'gemini-3.6-flash',
    effectiveDate: '2026-05-19',
    reason: 'Gemini 3.5 Flash is deprecated and automatically routes to gemini-3.6-flash.',
  },
  {
    from: ['gemini-3.7-flash'],
    to: 'gemini-3.8-flash',
    effectiveDate: '2026-09-15',
    reason: 'Gemini 3.7 Flash automatically routes to gemini-3.8-flash.',
  },
  {
    from: ['gemini-4-argon'],
    to: 'gemini-4-carbon',
    effectiveDate: '2026-12-15',
    reason: 'Gemini 4 Argon is deprecated and automatically routes to gemini-4-carbon at Carbon rates (since December 15, 2026).',
  },
  {
    from: ['gemini-2.0-flash', 'gemini-2.0-flash-001'],
    to: 'gemini-3.6-flash',
    effectiveDate: '2026-06-01',
    reason: 'Gemini 2.0 Flash shut down on its earliest shutdown date June 1, 2026. Documented replacement is gemini-3.6-flash.',
  },
  {
    from: ['gemini-2.0-flash-lite', 'gemini-2.0-flash-lite-001'],
    to: 'gemini-3.1-flash-lite',
    effectiveDate: '2026-06-01',
    reason: 'Gemini 2.0 Flash-Lite shut down on its earliest shutdown date June 1, 2026. Documented replacement is gemini-3.1-flash-lite.',
  },
  {
    from: ['gemini-3-pro-preview'],
    to: 'gemini-3.1-pro-preview',
    effectiveDate: '2026-03-09',
    reason: 'Gemini 3 Pro Preview shut down on its earliest shutdown date March 9, 2026. Documented replacement is gemini-3.1-pro-preview.',
  },
  {
    from: ['gemini-3.1-flash-lite-preview'],
    to: 'gemini-3.1-flash-lite',
    effectiveDate: '2026-05-25',
    reason: 'Gemini 3.1 Flash-Lite Preview shut down on its earliest shutdown date May 25, 2026.',
  },
]

export interface CanonicalModelResult {
  requested: string
  id: string
  routed: boolean
  reason?: string
}

export function canonicalModelId(model: string, atDate: Date = new Date()): CanonicalModelResult {
  const requested = stripModelPrefix(model)
  const today = atDate.toISOString().slice(0, 10)
  const rule = ROUTE_RULES.find((r) => r.from.includes(requested))
  if (rule && today >= rule.effectiveDate) {
    // If the immediate replacement has also reached its announced shutdown date by atDate, advance to its successor.
    let target = rule.to
    const targetSpec = specById.get(target)
    if (targetSpec?.shutdownDate && today >= targetSpec.shutdownDate && targetSpec.replacement)
      target = targetSpec.replacement
    return { requested, id: target, routed: target !== requested, reason: rule.reason }
  }
  // Model with an announced shutdown date that has passed by atDate.
  const spec = specById.get(requested)
  if (spec?.shutdownDate && today >= spec.shutdownDate && spec.replacement)
    return {
      requested,
      id: spec.replacement,
      routed: true,
      reason: `${requested} reached its announced shutdown date ${spec.shutdownDate}. Using documented replacement ${spec.replacement}.`,
    }
  return { requested, id: requested, routed: false }
}

export function modelLifecycle(model: string, atDate: Date = new Date()) {
  const canonical = canonicalModelId(model, atDate)
  const id = canonical.id
  const spec = specById.get(id)
  if (canonical.routed)
    return {
      state: 'deprecated-routed' as const,
      canonicalId: id,
      label: 'Deprecated (auto-routed)',
      note: canonical.reason || `Routes to ${id}.`,
    }
  if (spec?.shutdownDate) {
    const today = atDate.toISOString().slice(0, 10)
    if (today >= spec.shutdownDate)
      return {
        state: 'deprecated-routed' as const,
        canonicalId: canonicalModelId(id, atDate).id,
        label: 'Retired',
        note: `Announced shutdown date ${spec.shutdownDate} has passed.`,
      }
    return {
      state: 'scheduled-shutdown' as const,
      canonicalId: id,
      label: 'Shutdown scheduled',
      note: `Earliest announced shutdown date ${spec.shutdownDate}. Google recommends ${spec.replacement} for new work.`,
    }
  }
  if (spec)
    return { state: 'current' as const, canonicalId: id, label: 'Current', note: spec.notes }
  return {
    state: 'unknown' as const,
    canonicalId: id,
    label: 'Unlisted model',
    note: 'This model was not in the verified catalog snapshot of 2026-12-29. Use settings from the live Models API response and do not assume thinking levels.',
  }
}

export function isGemini4Family(id: string) {
  return id.startsWith('gemini-4-') || id === 'gemini-helium'
}

// True for models on which temperature, top_p and top_k are documented as deprecated.
export function deprecatesSamplingParams(model: string) {
  const id = canonicalModelId(model).id
  if (isGemini4Family(id)) return true
  return /^gemini-3\.(?:5|6|7|8)(?:-|$)/.test(id) || /^gemini-3-flash-preview$/.test(id)
}

function levelForWorkload(workload: WorkloadKind): ThinkingLevel {
  switch (workload) {
    case 'caption':
    case 'transform':
      return 'minimal'
    case 'plan':
    case 'draft':
      return 'low'
    case 'research':
    case 'article':
      return 'medium'
    case 'review':
      return 'high'
  }
}

export function thinkingConfigFor(
  model: string,
  workload: WorkloadKind = 'draft',
  atDate: Date = new Date(),
): Record<string, unknown> | undefined {
  const id = canonicalModelId(model, atDate).id
  const spec = specById.get(id)
  const desired = levelForWorkload(workload)
  if (spec?.thinkingParam === 'budget' || (!spec && /^gemini-2\.5-(?:flash-lite)(?:-|$)/.test(id))) {
    if (workload === 'caption' || workload === 'transform' || workload === 'plan') return { thinkingBudget: 0 }
    if (workload === 'draft' || workload === 'research') return { thinkingBudget: 1024 }
    return { thinkingBudget: 2048 }
  }
  if (spec?.thinkingParam === 'level') {
    const levels = spec.thinkingLevels
    if (!levels.includes(desired)) {
      if (desired === 'minimal') return { thinkingLevel: levels.includes('low') ? 'low' : 'medium' }
      return { thinkingLevel: levels[0] }
    }
    return { thinkingLevel: desired }
  }
  // Unknown Gemini IDs: never guess thinkingBudget. Only set conservative thinkingLevel on clearly supported families.
  if (/^gemini-2\.5-(?:pro|flash)(?:-|$)/.test(id)) {
    // Unlisted 2.5 model that is not Flash-Lite: leave provider default rather than risk an unsupported field.
    return undefined
  }
  if (/^gemini-4-|^gemini-helium$|^gemini-3(?:\.|-)/.test(id)) {
    if (id.includes('flash-lite')) return desired === 'minimal' ? { thinkingLevel: 'minimal' } : undefined
    if (id.endsWith('-latest')) return { thinkingLevel: desired === 'minimal' || desired === 'medium' ? 'low' : desired }
    if (desired === 'minimal') return { thinkingLevel: 'low' }
    return { thinkingLevel: desired }
  }
  if (id === 'gemini-flash-latest') return { thinkingLevel: desired === 'high' ? 'high' : 'low' }
  return undefined
}

export function jsonSchemaResponseConfig(schema?: Record<string, unknown>) {
  return schema
    ? { responseMimeType: 'application/json', responseJsonSchema: schema }
    : { responseMimeType: 'application/json' }
}

export function buildGenerateRequest(options: {
  model: string
  systemInstruction?: string
  userText: string
  schema?: Record<string, unknown>
  workload?: WorkloadKind
  maxOutputTokens?: number
  disableCacheWrites?: boolean
  atDate?: Date
}): {
  requestedModel: string
  model: string
  body: Record<string, unknown>
  generationConfig: Record<string, unknown>
  canonicalReason?: string
} {
  const canonical = canonicalModelId(options.model, options.atDate)
  const generationConfig: Record<string, unknown> = {
    ...jsonSchemaResponseConfig(options.schema),
  }
  // Never send temperature, topP or topK here. They are deprecated on Gemini 3.5+ and Gemini 4.
  const thinking = thinkingConfigFor(canonical.id, options.workload || 'draft', options.atDate)
  if (thinking) generationConfig.thinkingConfig = thinking
  if (options.maxOutputTokens && Number.isFinite(options.maxOutputTokens))
    generationConfig.maxOutputTokens = Math.max(256, Math.floor(options.maxOutputTokens))
  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: options.userText }] }],
    generationConfig,
  }
  if (options.systemInstruction)
    body.systemInstruction = { parts: [{ text: options.systemInstruction }] }
  if (
    options.disableCacheWrites &&
    isGemini4Family(canonical.id)
  )
    // Request-level field, documented on the GenerateContentRequest resource.
    body.cacheControl = { mode: 'OFF' }
  return {
    requestedModel: canonical.requested,
    model: canonical.id,
    body,
    generationConfig,
    canonicalReason: canonical.reason,
  }
}

export function estimateCostUsd(
  model: string,
  tokens: { inputTokens?: number; outputTokens?: number; cachedTokens?: number },
  options: { tier?: 'free' | 'paid'; atDate?: Date } = {},
) {
  const canonical = canonicalModelId(model, options.atDate)
  const spec = specById.get(canonical.id)
  const input = Math.max(0, tokens.inputTokens || 0)
  const cached = Math.min(input, Math.max(0, tokens.cachedTokens || 0))
  const output = Math.max(0, tokens.outputTokens || 0)
  if (!spec)
    return {
      usd: 0,
      estimated: true,
      known: false,
      note: 'Model pricing is not in the verified 2026-12-29 catalog. Check Google AI Studio billing.',
    }
  if ((options.tier || 'paid') === 'free') {
    if (spec.freeTier)
      return {
        usd: 0,
        estimated: true,
        known: true,
        note: 'Free tier usage is free of charge for input and output tokens. Free tier limits apply.',
      }
    return {
      usd: 0,
      estimated: true,
      known: false,
      note: 'This model does not have a free tier on the verified pricing page. Estimate assumes paid tier only after pricing is confirmed.',
    }
  }
  const today = (options.atDate || new Date()).toISOString().slice(0, 10)
  let inRate = spec.inputUsdPerMillion
  let outRate = spec.outputUsdPerMillion
  let cacheRate = spec.cacheReadUsdPerMillion
  if (spec.futurePricing && today >= spec.futurePricing.fromDate) {
    inRate = spec.futurePricing.inputUsdPerMillion
    outRate = spec.futurePricing.outputUsdPerMillion
    cacheRate = spec.futurePricing.cacheReadUsdPerMillion ?? cacheRate
  }
  // Implicit cache read discount when paid cache rate is not explicit in the table.
  const effectiveCacheRate =
    cacheRate !== undefined
      ? cacheRate
      : spec.implicitCacheDiscount
        ? inRate * (1 - spec.implicitCacheDiscount)
        : inRate
  const uncached = input - cached
  const usd = (uncached * inRate + cached * effectiveCacheRate + output * outRate) / 1_000_000
  const notes: string[] = ['Estimate from list prices. Implicit cache hits are opportunistic and not guaranteed.']
  if (canonical.routed) notes.push(canonical.reason || 'Billed at the replacement model rates.')
  if (isGemini4Family(canonical.id) && today >= '2027-01-12')
    notes.push('From January 12, 2027, Gemini 4 cache writes cost 1.25x base input unless cacheControl mode OFF is set.')
  if (canonical.id === 'gemini-3.1-pro-preview' && input > 200_000)
    notes.push('Prompt exceeds 200,000 tokens. Long-context pricing tiers apply, check the pricing page.')
  return { usd, estimated: true, known: true, note: notes.join(' ') }
}

export function estimateTokensApprox(text: string) {
  // Conservative rough estimate for planning only. Not a tokenizer count.
  return Math.ceil(String(text || '').length / 4)
}

export function cachePlanningNote(model: string, stablePrefixText: string, tier: 'free' | 'paid' = 'paid') {
  const canonical = canonicalModelId(model)
  const spec = specById.get(canonical.id)
  const approxTokens = estimateTokensApprox(stablePrefixText)
  if (!spec)
    return {
      approxTokens,
      eligible: false,
      note: 'Unknown model. Put stable instructions first and keep prompts concise without assuming cache savings.',
    }
  if (spec.contextCaching === 'paid-explicit-only' && tier === 'free')
    return {
      approxTokens,
      eligible: false,
      note: 'The pricing page lists context caching as unavailable on the free tier for this Flash-Lite model. Keep prompts short instead of padding to chase a cache discount.',
    }
  if (spec.implicitCacheFloorTokens) {
    const floor = spec.implicitCacheFloorTokens
    const eligible = approxTokens >= floor
    return {
      approxTokens,
      eligible,
      note: eligible
        ? `Approximate stable prefix ${approxTokens.toLocaleString()} tokens meets the documented ${floor.toLocaleString()}-token implicit cache floor. Hits are still opportunistic.`
        : `Approximate stable prefix is about ${approxTokens.toLocaleString()} tokens, below the documented ${floor.toLocaleString()}-token implicit cache floor. Prioritize prompt minimization over padding.`,
    }
  }
  return {
    approxTokens,
    eligible: false,
    note: `Implicit caching is enabled by default on Gemini 2.5+ models, but a minimum-token floor is not stated for this model in the caching table. ${spec.contextCaching === 'paid-explicit-only' ? 'Explicit caching is paid only.' : ''}`,
  }
}

export function isDeprecatedOrUnlisted(model: string): boolean {
  const c = canonicalModelId(model)
  return c.routed
}

// Workload-based routing over models the user's key actually lists.
export function routeModelForWorkload(
  workload: WorkloadKind,
  options: {
    available: string[]
    preferredModel?: string
    routingMode?: 'auto' | 'pinned'
    allowPaid?: boolean
    tier?: 'free' | 'paid'
    atDate?: Date
  },
): { model: string; workload: WorkloadKind; reason: string; routedFrom?: string } {
  const available = [...new Set(options.available.map(stripModelPrefix).filter(Boolean))]
  // Paid-only models require an explicit opt-in so auto routing never silently bills a project.
  const allowPaid = options.allowPaid === true
  if (options.routingMode === 'pinned' && options.preferredModel) {
    const canonical = canonicalModelId(options.preferredModel, options.atDate)
    return {
      model: canonical.id,
      workload,
      reason: canonical.routed
        ? `Pinned model ${canonical.requested} canonicalized to ${canonical.id}. ${canonical.reason || ''}`
        : `Using your pinned model ${canonical.id}.`,
      routedFrom: canonical.routed ? canonical.requested : undefined,
    }
  }
  // Rank candidates per workload using verified capabilities only.
  const candidates = available
    .map((id) => canonicalModelId(id, options.atDate))
    .map((c) => c.id)
  const uniqueCandidates = [...new Set(candidates)]
  const eligible = uniqueCandidates.filter((id) => {
    if (!geminiCandidateOk(id)) return false
    const spec = specById.get(id)
    if (spec && !spec.freeTier && !allowPaid) return false
    return true
  })
  const effectiveTier = allowPaid ? options.tier || 'paid' : 'free'
  const scored = eligible.map((id) => ({ id, score: workloadScore(id, workload, effectiveTier) }))
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  const chosen = scored[0]?.id
  if (chosen)
    return {
      model: chosen,
      workload,
      reason: routingExplanation(chosen, workload, options.tier || 'paid'),
    }
  if (options.preferredModel) {
    const canonical = canonicalModelId(options.preferredModel, options.atDate)
    return {
      model: canonical.id,
      workload,
      reason: `Preferred model used as fallback. Refresh the model list if this key cannot call ${canonical.id}.`,
    }
  }
  return {
    model: '',
    workload,
    reason: 'No text model is available yet. Open AI settings and connect a provider model.',
  }
}

function geminiCandidateOk(id: string) {
  return /^gemini-[a-z0-9._-]+$/i.test(id) && !/image|tts|audio|live|embedding|robotics|computer-use|deep-research|native-audio|genie|lyria|omni|decision|transcribe/i.test(id)
}

function workloadScore(id: string, workload: WorkloadKind, tier: 'free' | 'paid') {
  const spec = specById.get(id)
  let score = 0
  if (spec) {
    if (spec.freeTier) score += tier === 'free' ? 120 : 30
    if (spec.shutdownDate) score -= 35 // Scheduled for retirement, avoid for new auto routes.
    if (spec.contextCaching !== 'paid-explicit-only' || spec.freeTier) score += 8
  } else {
    score += 10
  }
  switch (workload) {
    case 'caption':
    case 'transform':
    case 'plan':
      if (/flash-lite/.test(id)) score += 100
      if (/3\.6-flash/.test(id)) score += 75 // supports minimal thinking
      if (/3\.8-flash/.test(id)) score += 60
      if (/helium/.test(id)) score += 40
      break
    case 'research':
    case 'draft':
      if (id === 'gemini-3.8-flash') score += 110
      if (id === 'gemini-3.6-flash') score += 95
      if (/flash-lite/.test(id)) score += 65
      if (id === 'gemini-helium') score += 50
      break
    case 'article':
      if (id === 'gemini-3.8-flash') score += 110
      if (id === 'gemini-helium') score += tier === 'free' ? 105 : 95
      if (id === 'gemini-4-carbon' && allowPaidScore(tier)) score += 85
      if (id === 'gemini-4-neon' && allowPaidScore(tier)) score += 80
      if (id === 'gemini-3.1-pro-preview' && allowPaidScore(tier)) score += 70
      if (/flash-lite/.test(id)) score += 40
      break
    case 'review':
      if (id === 'gemini-3.8-flash') score += 110
      if (id === 'gemini-helium') score += 100
      if (id === 'gemini-4-carbon' && allowPaidScore(tier)) score += 90
      if (id === 'gemini-3.1-pro-preview' && allowPaidScore(tier)) score += 85
      if (/flash-lite/.test(id)) score += 30
      break
  }
  // Mild penalty for older non-deprecated models when newer equivalents exist.
  if (id.includes('2.0-')) score -= 40
  return score
}

function allowPaidScore(tier: 'free' | 'paid') {
  return tier === 'paid'
}

function routingExplanation(id: string, workload: WorkloadKind, tier: 'free' | 'paid') {
  const spec = specById.get(id)
  const level = thinkingConfigFor(id, workload)
  const levelText = level
    ? 'thinkingLevel' in level
      ? `thinkingLevel ${String(level.thinkingLevel)}`
      : `thinkingBudget ${String(level.thinkingBudget)}`
    : 'model default thinking'
  return `Auto-selected ${id} for ${workload} workload with ${levelText}${tier === 'free' && spec?.freeTier ? ' on the free tier' : ''}.`
}

export const GEMINI_SOURCE_URLS = {
  pricing: 'https://ai.google.dev/gemini-api/docs/pricing',
  deprecations: 'https://ai.google.dev/gemini-api/docs/deprecations',
  thinking: 'https://ai.google.dev/gemini-api/docs/thinking',
  caching: 'https://ai.google.dev/gemini-api/docs/caching',
  rateLimits: 'https://ai.google.dev/gemini-api/docs/rate-limits',
  generateContent: 'https://ai.google.dev/api/generate-content/generate-content',
  streamGenerateContent: 'https://ai.google.dev/api/generate-content/stream-generate-content',
  textGeneration: 'https://ai.google.dev/gemini-api/docs/text-generation',
  whatsNew36: 'https://ai.google.dev/gemini-api/docs/whats-new-gemini-3.6',
  whatsNew38: 'https://ai.google.dev/gemini-api/docs/whats-new-gemini-3.8',
} as const
