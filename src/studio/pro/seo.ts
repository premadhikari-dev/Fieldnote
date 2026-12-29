import { z } from 'zod'
import type { VerifiedFact } from '../../evidence/facts'
import type { Business } from '../source'
import { activeFacts } from '../../evidence/facts'
import type { KeywordItem, KeywordMetrics, SearchIntent, SeoBrief } from './types'
import { cleanText, createId, nowIso, safeHttpUrl, sameOrigin, tokensOf, uniqueList, wordCount } from './util'

export const NO_PROVIDER_SOURCE = 'No keyword metrics provider connected. Value is unavailable.'

export const SEARCH_INTENTS: SearchIntent[] = [
  'informational',
  'navigational',
  'commercial',
  'transactional',
  'local',
  'unclassified',
]

export function unavailableMetrics(source: string = NO_PROVIDER_SOURCE): KeywordMetrics {
  return {
    volume: 'unavailable',
    difficulty: 'unavailable',
    cpc: 'unavailable',
    currency: 'USD',
    source,
  }
}

export function classifyIntent(query: string, localArea = ''): SearchIntent {
  const q = ' ' + cleanText(query).toLowerCase() + ' '
  if (/\b(login|log in|sign in|official site|official website)\b/.test(q)) return 'navigational'
  if (
    /\b(near me|nearby|open now|directions|hours|address|phone number|in my area)\b/.test(q) ||
    (localArea && localArea.length > 2 && q.includes(localArea.toLowerCase()))
  )
    return 'local'
  if (/\b(buy|order|book|schedule|coupon|discount|promo code|price list|hire|quote|deal|for sale|appointment)\b/.test(q))
    return 'transactional'
  if (/\b(best|vs|versus|compare|comparison|review|reviews|top rated|alternative|alternatives|which one)\b/.test(q))
    return 'commercial'
  if (/^\s*(how|what|why|when|where|can|should|do|does|is|are)\b/.test(q) || q.includes('?'))
    return 'informational'
  return 'unclassified'
}

// RFC 4180 style CSV/TSV row parser with quoted fields and escaped double quotes.
export function parseDelimited(text: string, delimiter?: string): string[][] {
  const clean = String(text || '').replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/)[0] || ''
  const sep = delimiter || (firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === sep) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(field)
      field = ''
      if (row.some((cell) => cell.trim() !== '')) rows.push(row)
      row = []
    } else {
      field += ch
    }
  }
  row.push(field)
  if (row.some((cell) => cell.trim() !== '')) rows.push(row)
  return rows
}

function headerKey(h: string): string {
  return h
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const ALIAS_LOOKUP = {
  keyword: ['keyword', 'keywords', 'query', 'search query', 'search term', 'term', 'phrase', 'keyword phrase'],
  volume: [
    'volume',
    'search volume',
    'monthly volume',
    'monthly searches',
    'avg monthly searches',
    'avg search volume',
    'average monthly searches',
    'searches',
  ],
  difficulty: [
    'difficulty',
    'kd',
    'keyword difficulty',
    'seo difficulty',
    'competition index',
    'rank difficulty',
  ],
  cpc: ['cpc', 'cost per click', 'avg cpc', 'average cpc', 'cpc usd'],
  intent: ['intent', 'search intent', 'query intent'],
  currency: ['currency', 'curr'],
}

const ALIAS_MAP: Record<string, string> = (() => {
  const out: Record<string, string> = {}
  for (const [field, names] of Object.entries(ALIAS_LOOKUP))
    for (const n of names) out[n] = field
  return out
})()

function parseNumericMetric(raw: unknown): number | 'unavailable' {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : 'unavailable'
  if (typeof raw !== 'string') return 'unavailable'
  const trimmed = raw.trim()
  if (!trimmed || /^(n\/?a|na|-|--|unknown|unavailable|null)$/i.test(trimmed)) return 'unavailable'
  const cleaned = trimmed.replace(/[$€£,\s]/g, '')
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return 'unavailable'
  const value = Number(cleaned)
  return Number.isFinite(value) && value >= 0 ? value : 'unavailable'
}

function normalizeIntent(raw: unknown, keyword: string): SearchIntent {
  const s = String(raw || '').trim().toLowerCase()
  if (s.startsWith('info')) return 'informational'
  if (s.startsWith('nav')) return 'navigational'
  if (s.startsWith('comm') || s.startsWith('invest')) return 'commercial'
  if (s.startsWith('trans') || s === 't') return 'transactional'
  if (s.startsWith('loc')) return 'local'
  if (s === 'i') return 'informational'
  if (s === 'c') return 'commercial'
  return classifyIntent(keyword)
}

export interface KeywordImportResult {
  items: KeywordItem[]
  skipped: number
  format: 'csv' | 'tsv' | 'json'
  sourceLabel: string
  metricsSummary: string
  warnings: string[]
}

export function parseKeywordImport(text: string, filename = 'keywords.csv'): KeywordImportResult {
  const warnings: string[] = []
  const sourceLabel = 'User import from ' + (cleanText(filename) || 'keyword file')
  const importedAt = nowIso()
  const trimmed = String(text || '').trim()
  const rowsOut: KeywordItem[] = []
  let skipped = 0
  let format: 'csv' | 'tsv' | 'json' = filename.toLowerCase().endsWith('.tsv') ? 'tsv' : 'csv'
  let records: Record<string, unknown>[] = []

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    format = 'json'
    try {
      const parsed = JSON.parse(trimmed)
      const list: unknown[] | null = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.keywords)
          ? parsed.keywords
          : Array.isArray(parsed?.data)
            ? parsed.data
            : Array.isArray(parsed?.rows)
              ? parsed.rows
              : null
      if (!list) throw Error('no list')
      if (list.length > 0 && list.every((x) => typeof x === 'string')) {
        // Array of plain strings: treat them as keywords without metrics.
        records = list.map((k) => ({ keyword: String(k) }))
      } else {
        records = list.filter(
          (x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x),
        )
        skipped += list.length - records.length
      }
    } catch {
      warnings.push('JSON could not be parsed as an array of keyword objects. Nothing was imported.')
      return {
        items: [],
        skipped,
        format,
        sourceLabel,
        metricsSummary: NO_PROVIDER_SOURCE,
        warnings,
      }
    }
  } else {
    const rows = parseDelimited(text, filename.toLowerCase().endsWith('.tsv') ? '\t' : undefined)
    if (!rows.length)
      return {
        items: [],
        skipped: 0,
        format,
        sourceLabel,
        metricsSummary: NO_PROVIDER_SOURCE,
        warnings: ['The file is empty.'],
      }
    if (format === 'csv' && rows[0][0]?.includes('\t')) format = 'tsv'
    const headers = rows[0].map((h) => ALIAS_MAP[headerKey(h)] || headerKey(h))
    if (!headers.includes('keyword'))
      warnings.push('No keyword column was found. Include a column named keyword or query.')
    for (const r of rows.slice(1)) {
      const obj: Record<string, unknown> = {}
      headers.forEach((h, i) => {
        if (h) obj[h] = r[i]
      })
      records.push(obj)
    }
  }

  const seen = new Set<string>()
  for (const rec of records) {
    const normalized: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(rec)) normalized[ALIAS_MAP[headerKey(k)] || headerKey(k)] = v
    const keyword = cleanText(normalized.keyword).replace(/^["']+|["']+$/g, '')
    if (!keyword) {
      skipped++
      continue
    }
    const key = keyword.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const volume = parseNumericMetric(normalized.volume)
    const difficulty = parseNumericMetric(normalized.difficulty)
    const cpc = parseNumericMetric(normalized.cpc)
    const rawCurrency = cleanText(normalized.currency).toUpperCase()
    const rawCpc = String(normalized.cpc ?? '')
    const currency =
      rawCurrency && /^[A-Z]{3}$/.test(rawCurrency)
        ? rawCurrency
        : rawCpc.includes('€')
          ? 'EUR'
          : rawCpc.includes('£')
            ? 'GBP'
            : 'USD'
    const hasAnyMetric = volume !== 'unavailable' || difficulty !== 'unavailable' || cpc !== 'unavailable'
    rowsOut.push({
      keyword,
      intent: normalizeIntent(normalized.intent, keyword),
      cluster: cleanText(normalized.cluster || normalized.group || '') || 'Imported',
      metrics: {
        volume,
        difficulty,
        cpc,
        currency,
        source: hasAnyMetric ? sourceLabel : sourceLabel + ' (keyword only, no numeric metrics supplied)',
        importedAt,
      },
      hypothesis: hasAnyMetric
        ? 'Keyword and metrics imported by the user. Verify freshness in the source tool before budgeting.'
        : 'Keyword supplied without metrics. Volume, difficulty and CPC remain unavailable.',
    })
  }
  const anyMetric = rowsOut.some(
    (k) =>
      k.metrics.volume !== 'unavailable' ||
      k.metrics.difficulty !== 'unavailable' ||
      k.metrics.cpc !== 'unavailable',
  )
  return {
    items: rowsOut,
    skipped,
    format,
    sourceLabel,
    metricsSummary: anyMetric
      ? 'Metrics come from ' + sourceLabel + ' and are shown as imported, not live-verified.'
      : NO_PROVIDER_SOURCE,
    warnings,
  }
}

function extractQuestionLines(text: string): string[] {
  return cleanText(text)
    .split(/(?<=[?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.endsWith('?') && s.length >= 12 && s.length <= 160)
}

// Deterministic lexical entity candidates from active facts and page topics. Never invents entities.
export function extractEntities(texts: string[], limit = 12): string[] {
  const scores = new Map<string, number>()
  for (const text of texts) {
    const runs: string[][] = []
    let current: string[] = []
    for (const word of String(text || '')
      .toLowerCase()
      .match(/[\p{L}]+/gu) || []) {
      const isStop = tokensOf(' ' + word + ' ').length === 0
      if (isStop) {
        if (current.length) runs.push(current)
        current = []
      } else {
        current.push(word)
        if (current.length === 3) {
          runs.push(current)
          current = [current[2]]
        }
      }
    }
    if (current.length) runs.push(current)
    for (const run of runs) {
      if (!run.length || run[0].length < 3) continue
      const phrase = run.join(' ')
      if (phrase.length < 4 || /^\d+$/.test(phrase)) continue
      const weight = (run.length > 1 ? 2 : 1) * (1 + Math.min(run[0].length, 12) / 20)
      scores.set(phrase, (scores.get(phrase) || 0) + weight)
    }
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k]) => k)
    .slice(0, limit)
}

export interface OfflineBriefOptions {
  imported?: KeywordItem[]
  targetPageUrl?: string
  now?: string
}

export function buildOfflineSeoBrief(
  profile: Business,
  seedTopic: string,
  goal: string,
  facts: VerifiedFact[],
  options: OfflineBriefOptions = {},
): SeoBrief {
  const now = options.now || nowIso()
  const active = activeFacts(facts)
  const cleanSeed = cleanText(seedTopic) || cleanText(profile.topics?.[0]?.name) || cleanText(profile.name)
  const matchingTopic = (profile.topics || []).find(
    (t) =>
      cleanText(t.name).toLowerCase() === cleanSeed.toLowerCase() ||
      (seedTopic && cleanText(t.name).toLowerCase().includes(seedTopic.toLowerCase())),
  )
  const imported = (options.imported || []).filter((k) => cleanText(k.keyword))
  const verifiedSiteUrls = (profile.topics || [])
    .map((t) => t.url)
    .filter((u) => safeHttpUrl(u || '') && profile.site && sameOrigin(u, profile.site))
  const requestedUrl = options.targetPageUrl && safeHttpUrl(options.targetPageUrl)
  const targetPageUrl =
    requestedUrl && profile.site && sameOrigin(requestedUrl, profile.site)
      ? requestedUrl
      : safeHttpUrl(matchingTopic?.url || '') || safeHttpUrl(profile.site) || ''

  const factTexts = active.map((f) => f.value)
  const lexicalEntities = extractEntities(
    [seedTopic, goal, profile.audience || '', ...factTexts, ...profile.topics.map((t) => t.name)],
    14,
  )

  const keywords: KeywordItem[] = []
  const seenKeywords = new Set<string>()
  const addKeyword = (item: KeywordItem) => {
    const key = item.keyword.toLowerCase()
    if (seenKeywords.has(key) || !key) return
    seenKeywords.add(key)
    keywords.push(item)
  }
  for (const k of imported)
    addKeyword({
      ...k,
      keyword: cleanText(k.keyword),
      metrics: { ...k.metrics },
      cluster: cleanText(k.cluster) || 'Imported',
    })

  // Add deterministic lexical keyword candidates with strictly unavailable metrics.
  const seedLower = cleanSeed.toLowerCase()
  const lexicalPhrases = uniqueList(
    [
      ...keywords.map((k) => k.keyword),
      seedLower,
      ...lexicalEntities.filter((e) => e.includes(' ') || e.length >= 5),
      ...profile.topics.map((t) => cleanText(t.name).toLowerCase()),
      ...tokensOf(seedTopic + ' ' + goal)
        .slice(0, 6)
        .map((w) => (profile.area ? `${w} in ${profile.area}` : w)),
    ],
    10,
  ).filter((p) => p !== seedLower || keywords.length === 0)
  for (const phrase of lexicalPhrases) {
    if (seenKeywords.has(phrase.toLowerCase())) continue
    addKeyword({
      keyword: phrase,
      intent: classifyIntent(phrase, profile.area),
      cluster: 'Lexical topic cluster',
      metrics: unavailableMetrics(),
      hypothesis:
        'Lexical relevance hypothesis from the business profile and topic wording only. Search volume, difficulty and CPC are unavailable.',
    })
  }
  if (!keywords.length)
    keywords.push({
      keyword: seedLower,
      intent: classifyIntent(seedLower, profile.area),
      cluster: 'Core topic',
      metrics: unavailableMetrics(),
      hypothesis: 'Seed topic supplied by the user. Search metrics are unavailable.',
    })

  const primaryKeyword =
    (cleanSeed || keywords[0].keyword).replace(/^\w/, (c) => c.toLowerCase()) || keywords[0].keyword
  const primaryLower = primaryKeyword.toLowerCase()
  const secondaryKeywords = uniqueList(
    [
      ...keywords.map((k) => k.keyword),
      ...profile.topics.map((t) => t.name),
    ].filter((k) => k.toLowerCase() !== primaryLower),
    8,
  )

  const questions = uniqueList(
    [
      ...extractQuestionLines(profile.faq || ''),
      ...extractQuestionLines(active.filter((f) => f.kind === 'service').map((f) => f.value).join('\n')),
      'What should you check before choosing ' + primaryLower + '?',
      'Which details matter most when comparing options for ' + primaryLower + '?',
      'How do you prepare so ' + primaryLower + ' goes smoothly on the first visit?',
      'Which mistakes are easy to avoid with ' + primaryLower + '?',
    ],
    8,
  )

  const canonicalUrl =
    (primaryLower && matchingTopic && safeHttpUrl(matchingTopic.url || '')) || targetPageUrl

  return {
    id: createId('brief'),
    profileId: profile.site,
    createdAt: now,
    updatedAt: now,
    seedTopic: cleanSeed,
    goal: cleanText(goal),
    primaryKeyword,
    secondaryKeywords,
    keywords,
    questions,
    entities: uniqueList(
      [
        ...profile.topics.map((t) => t.name),
        ...lexicalEntities,
      ],
      12,
    ),
    intent: classifyIntent(primaryKeyword + ' ' + goal, profile.area),
    contentAngle:
      'Practical, evidence-led explanation of ' +
      primaryLower +
      (profile.area ? ' for customers in ' + profile.area : '') +
      ' using only approved business facts and clearly separated reader guidance.',
    targetPageUrl: canonicalUrl || '',
    canonicalUrl: canonicalUrl || '',
    metricsSource: imported.length
      ? imported.some(
          (k) =>
            k.metrics.volume !== 'unavailable' ||
            k.metrics.difficulty !== 'unavailable' ||
            k.metrics.cpc !== 'unavailable',
        )
        ? 'Imported metrics preserved from user file. Offline lexical additions remain unavailable.'
        : 'Keywords imported without metrics. All volume, difficulty and CPC values remain unavailable.'
      : NO_PROVIDER_SOURCE,
    source: imported.length ? 'import' : 'offline-lexical',
    notes:
      'Built offline from profile and approved facts without network requests. Questions and lexical keywords are research hypotheses, not measured search demand.',
  }
}

const aiHypothesisSchema = z
  .object({
    primaryKeyword: z.string().optional(),
    contentAngle: z.string().optional(),
    keywords: z
      .array(
        z
          .object({
            keyword: z.string(),
            intent: z.string().optional(),
            hypothesis: z.string().optional(),
          })
          .passthrough(),
      )
      .optional(),
    questions: z.array(z.string()).optional(),
    entities: z.array(z.string()).optional(),
  })
  .passthrough()

// Merge an AI hypothesis response into a brief WITHOUT ever accepting AI-supplied metrics.
// Any keyword matching a user import keeps its imported metrics. All other metrics stay unavailable.
export function mergeSeoHypothesis(base: SeoBrief, raw: unknown, now: string = nowIso()): SeoBrief {
  const parsed = aiHypothesisSchema.safeParse(raw)
  if (!parsed.success) return base
  const data = parsed.data
  const importedByKeyword = new Map<string, KeywordItem>()
  for (const k of base.keywords)
    if (k.metrics.importedAt || /user import/i.test(k.metrics.source)) importedByKeyword.set(k.keyword.toLowerCase(), k)

  const merged: KeywordItem[] = []
  const seen = new Set<string>()
  const push = (item: KeywordItem) => {
    const key = item.keyword.toLowerCase()
    if (seen.has(key) || !key) return
    seen.add(key)
    merged.push(item)
  }
  for (const k of base.keywords) if (importedByKeyword.has(k.keyword.toLowerCase())) push(k)
  for (const k of data.keywords || []) {
    const kw = cleanText(k.keyword)
    if (!kw) continue
    const imported = importedByKeyword.get(kw.toLowerCase())
    if (imported) {
      push(imported)
      continue
    }
    push({
      keyword: kw,
      intent: normalizeIntent(k.intent, kw),
      cluster: 'AI hypothesis',
      metrics: unavailableMetrics('AI keyword hypothesis, no keyword metrics provider connected'),
      hypothesis: cleanText(k.hypothesis) || 'AI-suggested keyword hypothesis. Not backed by volume data.',
    })
  }
  for (const k of base.keywords) push(k)

  const requestedPrimary = cleanText(data.primaryKeyword)
  const primaryKeyword = merged.some((k) => k.keyword.toLowerCase() === requestedPrimary.toLowerCase())
    ? requestedPrimary
    : base.primaryKeyword

  return {
    ...base,
    updatedAt: now,
    primaryKeyword,
    secondaryKeywords: uniqueList(
      merged.map((k) => k.keyword).filter((k) => k.toLowerCase() !== primaryKeyword.toLowerCase()),
      8,
    ),
    keywords: merged.slice(0, 30),
    questions: uniqueList([...(data.questions || []).map(cleanText), ...base.questions], 10),
    entities: uniqueList([...(data.entities || []).map(cleanText), ...base.entities], 14),
    contentAngle: cleanText(data.contentAngle) || base.contentAngle,
    source: 'ai-hypothesis',
    metricsSource:
      'AI hypotheses labeled as hypotheses. Numeric metrics are only shown when present in a user import, never from AI output.',
  }
}

export interface KeywordCoverageResult {
  wordCount: number
  primaryInTitle: boolean
  primaryInIntro: boolean
  primaryOccurrences: number
  lexicalOccurrenceRatioPct: number
  secondaryHits: string[]
  secondaryMissing: string[]
  headingHits: string[]
  checklistScore: number
  note: string
}

function extractBodyHeadings(body: string): string[] {
  const lines = body.split('\n')
  const headings: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line || line.length > 90 || /[.!?]$/.test(line)) continue
    const prevBlank = i === 0 || lines[i - 1].trim() === ''
    const immediateNext = (lines[i + 1] || '').trim()
    const afterBlank = !immediateNext ? (lines[i + 2] || '').trim() : ''
    const nextNonEmpty = immediateNext || afterBlank
    if (prevBlank && nextNonEmpty && nextNonEmpty.length > line.length) headings.push(line)
  }
  return headings
}

export function keywordCoverage(
  draft: { title: string; body: string },
  brief: Pick<SeoBrief, 'primaryKeyword' | 'secondaryKeywords'>,
): KeywordCoverageResult {
  const bodyLower = String(draft.body || '').toLowerCase()
  const titleLower = String(draft.title || '').toLowerCase()
  const intro = bodyLower.split(/\s+/).slice(0, 90).join(' ')
  const primary = cleanText(brief.primaryKeyword).toLowerCase()
  const countOccurrences = (hay: string, needle: string) => {
    if (!needle) return 0
    let count = 0
    let pos = 0
    while ((pos = hay.indexOf(needle, pos)) !== -1) {
      count++
      pos += needle.length
    }
    return count
  }
  const occurrences = primary ? countOccurrences(bodyLower, primary) : 0
  const words = Math.max(1, wordCount(draft.body))
  const secondaryHits = (brief.secondaryKeywords || []).filter((s) =>
    bodyLower.includes(cleanText(s).toLowerCase()),
  )
  const secondaryMissing = (brief.secondaryKeywords || []).filter(
    (s) => !bodyLower.includes(cleanText(s).toLowerCase()),
  )
  const headings = extractBodyHeadings(draft.body)
  const headingHits = headings.filter((h) =>
    (secondaryHits.length ? secondaryHits : [primary]).some((k) =>
      h.toLowerCase().includes(k.toLowerCase()),
    ) || (primary && h.toLowerCase().includes(primary)),
  )
  const primaryInTitle = !!primary && titleLower.includes(primary)
  const primaryInIntro = !!primary && intro.includes(primary)
  const checklistScore = Math.min(
    100,
    (primaryInTitle ? 30 : 0) +
      (primaryInIntro ? 25 : 0) +
      (secondaryHits.length >= 2 ? 25 : secondaryHits.length * 12) +
      (headingHits.length > 0 ? 20 : 0),
  )
  return {
    wordCount: words,
    primaryInTitle,
    primaryInIntro,
    primaryOccurrences: occurrences,
    lexicalOccurrenceRatioPct: Math.round(((occurrences * Math.max(1, primary.split(/\s+/).length)) / words) * 1000) / 10,
    secondaryHits,
    secondaryMissing,
    headingHits,
    checklistScore,
    note: 'Local text coverage checklist only. It measures word placement in this document and is not a search ranking score or measured search demand.',
  }
}
