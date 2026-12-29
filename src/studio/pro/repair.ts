import { todayIso } from '../../evidence/facts'
import type { VerifiedFact } from '../../evidence/facts'
import { formats } from '../channels'
import { engineFor } from './platform-engines'
import { citedFactIds } from './knowledge'
import {
  DELIVERABLE_JSON_SCHEMA,
  aiDeliverableSchema,
  deliverableOuterSchema,
  editorialReviewSchema,
  type ValidatedEditorialReview,
} from './schemas'
import type { Deliverable } from './types'
import { cleanText, createId, nowIso, tidyMultiline, uniqueList } from './util'

export interface ExpectedSlot {
  formatIndex: number
  subtype?: string
  keyword?: string
  canonicalUrl?: string
  targetUrl?: string
}

export interface DeliverableFailure {
  platform: string
  formatIndex?: number
  subtype?: string
  reason: string
}

export interface ParseDeliverablesResult {
  valid: Deliverable[]
  failed: DeliverableFailure[]
  rawText: string
  repaired: boolean
  salvageNotes: string[]
}

// Scan text and yield balanced {...} or [...] spans outside double-quoted JSON strings.
export function extractBalancedSpans(raw: string): { text: string; closed: boolean }[] {
  const spans: { text: string; closed: boolean }[] = []
  const stack: string[] = []
  let start = -1
  let inString = false
  let escaped = false
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{' || ch === '[') {
      if (stack.length === 0) start = i
      stack.push(ch === '{' ? '}' : ']')
    } else if (ch === '}' || ch === ']') {
      if (!stack.length) continue
      // Only pop if this matches the innermost opener. Mismatched closers are left for sanitizer.
      if (stack[stack.length - 1] === ch) {
        stack.pop()
        if (stack.length === 0 && start >= 0) {
          spans.push({ text: raw.slice(start, i + 1), closed: true })
          start = -1
        }
      }
    }
  }
  if (stack.length > 0 && start >= 0) {
    spans.push({ text: raw.slice(start), closed: false })
  }
  return spans
}

export function extractJsonCandidates(raw: string): string[] {
  const out: string[] = []
  const push = (s: string | undefined) => {
    const clean = (s || '').replace(/^\uFEFF/, '').trim()
    if (!clean || out.includes(clean)) return
    out.push(clean)
  }
  const trimmed = String(raw || '').replace(/^\uFEFF/, '').trim()
  if (!trimmed) return out
  push(trimmed)
  for (const m of trimmed.matchAll(/```(?:json|JSON)?\s*([\s\S]*?)```/g)) push(m[1])
  for (const span of extractBalancedSpans(trimmed)) push(span.text)
  return out
}

// Clean common LLM JSON defects without touching characters inside string values except raw control chars.
export function sanitizeJsonFragment(input: string): { text: string; changed: boolean } {
  let s = String(input || '')
  let changed = false

  // Strip line and block comments outside strings.
  let out = ''
  let inString = false
  let escaped = false
  let removedComment = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (inString) {
      if (ch === '\n') {
        out += '\\n'
        changed = true
        continue
      }
      if (ch === '\r') {
        out += '\\r'
        changed = true
        continue
      }
      if (ch === '\t') {
        out += '\\t'
        changed = true
        continue
      }
      out += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === '/' && s[i + 1] === '/') {
      removedComment = true
      while (i < s.length && s[i] !== '\n') i++
      out += '\n'
      continue
    }
    if (ch === '/' && s[i + 1] === '*') {
      removedComment = true
      i += 2
      while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++
      i++
      continue
    }
    out += ch
  }
  if (removedComment) changed = true
  s = out

  // Remove trailing commas before } or ] outside strings.
  let next = ''
  inString = false
  escaped = false
  let removedTrailingComma = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (inString) {
      next += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      next += ch
      continue
    }
    if (ch === ',') {
      let j = i + 1
      while (j < s.length && /\s/.test(s[j])) j++
      if (s[j] === '}' || s[j] === ']') {
        removedTrailingComma = true
        continue
      }
    }
    next += ch
  }
  if (removedTrailingComma) changed = true
  return { text: next, changed }
}

function closeOpenJson(tail: string): string[] {
  // Returns candidate completions ordered from most conservative to most permissive.
  const results: string[] = []
  const tryVariant = (s: string) => {
    if (!results.includes(s)) results.push(s)
  }
  // Variant A: close any open string, then close open brackets in reverse.
  const analyze = (src: string, dropLastToken: boolean) => {
    let base = src
    if (dropLastToken) {
      // Drop an incomplete trailing element outside strings (after the last complete '}' or '[').
      let lastCut = -1
      let strMode = false
      let esc = false
      for (let k = 0; k < base.length; k++) {
        const c = base[k]
        if (strMode) {
          if (esc) esc = false
          else if (c === '\\') esc = true
          else if (c === '"') strMode = false
          continue
        }
        if (c === '"') strMode = true
        else if (c === '}' || c === '[') lastCut = k
        else if (c === ',') lastCut = Math.max(lastCut, -1) // keep comma position only if outside strings after last element
      }
      // Recompute last comma or bracket outside strings precisely.
      strMode = false
      esc = false
      let candidateCut = -1
      for (let k = 0; k < base.length; k++) {
        const c = base[k]
        if (strMode) {
          if (esc) esc = false
          else if (c === '\\') esc = true
          else if (c === '"') strMode = false
          continue
        }
        if (c === '"') strMode = true
        else if (c === '}' || c === ']' || c === ',') candidateCut = k
      }
      void lastCut
      if (candidateCut > 0) {
        const cutChar = base[candidateCut]
        base = cutChar === ',' ? base.slice(0, candidateCut) : base.slice(0, candidateCut + 1)
      }
    }
    const stack: string[] = []
    let inString = false
    let escaped = false
    for (let i = 0; i < base.length; i++) {
      const ch = base[i]
      if (inString) {
        if (escaped) escaped = false
        else if (ch === '\\') escaped = true
        else if (ch === '"') inString = false
        continue
      }
      if (ch === '"') inString = true
      else if (ch === '{') stack.push('}')
      else if (ch === '[') stack.push(']')
      else if (ch === '}' || ch === ']') {
        if (stack[stack.length - 1] === ch) stack.pop()
      }
    }
    let suffix = ''
    if (inString) suffix += '"'
    while (stack.length) suffix += stack.pop()
    return (base + suffix).replace(/,\s*([}\]])/g, '$1')
  }
  tryVariant(analyze(tail, false))
  tryVariant(analyze(tail, true))
  return results
}

// Salvage complete elements from a truncated array or object-wrapped array.
export function salvageTruncatedItems(raw: string): unknown[] {
  const items: unknown[] = []
  const seen = new Set<string>()
  const collectFrom = (parsed: unknown) => {
    for (const list of extractItemLists(parsed)) {
      for (const entry of list) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
        const key = JSON.stringify(entry)
        if (!seen.has(key)) {
          seen.add(key)
          items.push(entry)
        }
      }
    }
  }

  // Strategy 1: find last completed element boundary inside each top-level array and close cleanly.
  const brackets = extractBalancedSpans(raw)
  const seeds = [raw, ...brackets.filter((b) => !b.closed).map((b) => b.text)]
  for (const seed of seeds) {
    const arrIdx = seed.indexOf('[')
    if (arrIdx < 0) continue
    const stack: string[] = []
    let inString = false
    let escaped = false
    const boundaries: number[] = []
    for (let i = arrIdx; i < seed.length; i++) {
      const ch = seed[i]
      if (inString) {
        if (escaped) escaped = false
        else if (ch === '\\') escaped = true
        else if (ch === '"') inString = false
        continue
      }
      if (ch === '"') {
        inString = true
        continue
      }
      if (ch === '{') stack.push('}')
      else if (ch === '[') stack.push(']')
      else if (ch === '}' || ch === ']') {
        if (stack[stack.length - 1] === ch) {
          stack.pop()
          if (stack.length === 0) {
            boundaries.push(i + 1)
            break
          }
          if (stack.length === 1 && ch === '}') boundaries.push(i + 1)
        }
      }
    }
    for (const end of boundaries.reverse().slice(0, 3)) {
      const slice = seed.slice(arrIdx, end)
      const wrapped = arrIdx > 0 && seed.slice(0, arrIdx).includes('{') ? '{"deliverables":' + slice + '}' : slice
      for (const candidate of [wrapped, ...closeOpenJson(wrapped)]) {
        const cleaned = sanitizeJsonFragment(candidate).text
        try {
          collectFrom(JSON.parse(cleaned))
        } catch {
          // Try next candidate closure.
        }
      }
    }
  }

  // Strategy 2: close open strings/brackets on the full input and on each unclosed span.
  for (const seed of seeds) {
    for (const variant of closeOpenJson(seed)) {
      const cleaned = sanitizeJsonFragment(variant).text
      try {
        collectFrom(JSON.parse(cleaned))
      } catch {
        // Ignore malformed partial variants.
      }
    }
  }
  return items
}

export function extractItemLists(parsed: unknown): unknown[][] {
  if (Array.isArray(parsed)) return [parsed]
  if (!parsed || typeof parsed !== 'object') return []
  const obj = parsed as Record<string, unknown>
  const lists: unknown[][] = []
  for (const key of ['deliverables', 'posts', 'items', 'drafts', 'results', 'data']) {
    if (Array.isArray(obj[key])) lists.push(obj[key] as unknown[])
  }
  if (lists.length) return lists
  if (
    'body' in obj ||
    'content' in obj ||
    'platformIndex' in obj ||
    'formatIndex' in obj ||
    'title' in obj
  )
    return [[obj]]
  return []
}

function platformIndexFromValue(raw: Record<string, unknown>): number | undefined {
  for (const key of ['platformIndex', 'formatIndex', 'format', 'channelIndex']) {
    const v = raw[key]
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10) return v
    if (typeof v === 'string' && /^\d+$/.test(v.trim())) {
      const n = Number(v.trim())
      if (n >= 0 && n <= 10) return n
    }
  }
  const label = cleanText(raw.platform || raw.channel || raw.network).toLowerCase()
  if (!label) return undefined
  for (let i = 0; i < formats.length; i++) {
    if (formats[i].toLowerCase() === label) return i
  }
  const rules: [RegExp, number][] = [
    [/google|gbp|business profile|local post/, 0],
    [/blog(ger)?/, 1],
    [/linkedin/, 2],
    [/substack/, 3],
    [/directory|listing/, 4],
    [/diigo/, 5],
    [/community|forum/, 6],
    [/medium/, 7],
    [/flipboard/, 8],
    [/slideshare|slide/, 9],
    [/tumblr/, 10],
  ]
  for (const [re, idx] of rules) if (re.test(label)) return idx
  return undefined
}

function stringifyBodyValue(value: unknown): string {
  if (typeof value === 'string') return tidyMultiline(value)
  if (Array.isArray(value))
    return tidyMultiline(
      value
        .map((x) => stringifyBodyValue(x))
        .filter(Boolean)
        .join('\n\n'),
    )
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    // Classic sectioned article shape: { introduction, sections: [{ heading, ... }], takeaway }.
    const parts: string[] = []
    if (typeof o.introduction === 'string') parts.push(o.introduction)
    if (Array.isArray(o.sections)) {
      for (const s of o.sections) {
        if (s && typeof s === 'object') {
          const sec = s as Record<string, unknown>
          const head = cleanText(sec.heading)
          const paras = ['practicalAdvice', 'example', 'readerCheck', 'body', 'text', 'point']
            .map((k) => cleanText(sec[k]))
            .filter(Boolean)
          if (Array.isArray(sec.paragraphs))
            for (const p of sec.paragraphs) paras.push(cleanText(p))
          parts.push([head, ...paras].filter(Boolean).join('\n\n'))
        } else parts.push(stringifyBodyValue(s))
      }
    }
    if (typeof o.takeaway === 'string') parts.push(o.takeaway)
    if (parts.length) return tidyMultiline(parts.join('\n\n'))
    return tidyMultiline(
      Object.values(o)
        .map((v) => stringifyBodyValue(v))
        .filter(Boolean)
        .join('\n\n'),
    )
  }
  return ''
}

const META_STRING_KEYS = [
  'searchDescription',
  'subtitle',
  'greeting',
  'category',
  'magazine',
  'caption',
  'linkUrl',
  'ctaType',
  'ctaUrl',
  'startDate',
  'endDate',
  'startTime',
  'endTime',
  'couponCode',
  'termsConditions',
  'redeemOnlineUrl',
  'canonicalUrl',
  'tagsText',
  'extra',
]

function normalizeSlides(raw: unknown): { slides?: { heading: string; point: string; notes?: string }[]; changed: boolean } {
  if (!Array.isArray(raw)) return { changed: false }
  let changed = false
  const slides: { heading: string; point: string; notes?: string }[] = []
  for (const item of raw) {
    if (typeof item === 'string') {
      changed = true
      const line = cleanText(item)
      const idx = line.indexOf(':')
      if (idx > 0)
        slides.push({ heading: line.slice(0, idx).trim(), point: line.slice(idx + 1).trim() })
      else slides.push({ heading: line.slice(0, 50), point: line })
      continue
    }
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    let point: string
    if (Array.isArray(o.point) || Array.isArray(o.points)) {
      point = (Array.isArray(o.point) ? o.point : (o.points as unknown[])).map(cleanText).filter(Boolean).join(' ')
      changed = true
    } else {
      point = cleanText(o.point ?? o.points ?? o.body ?? o.text ?? o.content ?? o.detail)
    }
    const heading = cleanText(o.heading ?? o.title ?? o.slideTitle)
    if (heading !== o.heading || point !== o.point || o.title !== undefined) changed = true
    const notes = cleanText(o.notes ?? o.speakerNotes ?? o.note)
    if (heading || point) slides.push({ heading: heading || 'Key point', point: point || heading, ...(notes ? { notes } : {}) })
  }
  return { slides, changed }
}

function toStringArray(value: unknown, splitComma = true): { list: string[]; changed: boolean } {
  if (Array.isArray(value)) {
    const list = uniqueList(
      value.flatMap((v) => (typeof v === 'string' ? (splitComma && v.includes(',') ? v.split(',') : [v]) : [])),
    )
    return { list, changed: list.length !== value.length }
  }
  if (typeof value === 'string') {
    return { list: uniqueList(splitComma ? value.split(/[,\n]/) : [value]), changed: true }
  }
  return { list: [], changed: value !== undefined && value !== null }
}

export interface NormalizeOptions {
  slot?: ExpectedSlot
  now?: string
  facts?: VerifiedFact[]
  today?: string
}

export function normalizeDeliverableCandidate(
  raw: unknown,
  options: NormalizeOptions = {},
): { value: Record<string, unknown>; notes: string[] } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const notes: string[] = []
  const slot = options.slot
  const now = options.now || nowIso()

  let formatIndex = platformIndexFromValue(r)
  if (formatIndex === undefined) {
    if (slot) {
      formatIndex = slot.formatIndex
      notes.push('platformIndex was missing and was filled from the requested platform slot.')
    } else {
      return null
    }
  }
  const engine = engineFor(formatIndex)
  const subtype = engine.resolveSubtype(cleanText(r.subtype) || slot?.subtype)

  let title = cleanText(r.title ?? r.headline ?? r.subject ?? r.titleText)
  const bodyText = stringifyBodyValue(r.body ?? r.content ?? r.text ?? r.article ?? r.caption ?? r.summary ?? r.description)
  let body = bodyText

  const meta: Record<string, unknown> = {
    ...(r.meta && typeof r.meta === 'object' && !Array.isArray(r.meta) ? (r.meta as Record<string, unknown>) : {}),
  }
  if (!r.meta || typeof r.meta !== 'object') notes.push('meta object was missing or not an object and was rebuilt from top-level fields.')
  for (const k of META_STRING_KEYS) {
    if (typeof r[k] === 'string' && (meta[k] === undefined || meta[k] === '')) meta[k] = r[k]
  }
  // Nested meta.canonicalUrl is preserved when present on the meta object.
  const { slides, changed: slidesChanged } = normalizeSlides(r.slides ?? meta.slides)
  if (slides) meta.slides = slides
  if (slidesChanged) notes.push('meta.slides items were normalized into heading/point objects.')

  if (!body && slides?.length) {
    body = slides.map((s) => `${s.heading}: ${s.point}`).join('\n')
    notes.push('body was missing and was composed from meta.slides.')
  }
  if (!title && body) {
    const firstLine = body.split('\n').map((s) => s.trim()).find(Boolean) || ''
    if (firstLine.length >= 4 && firstLine.length <= 100) {
      title = firstLine.replace(/[.!?]+$/, '')
      notes.push('title was missing and was derived from the first line of body.')
    }
  }

  const tagSource = r.tags ?? r.labels ?? meta.tagsText ?? r.tagsText
  const tagResult = toStringArray(tagSource, true)
  const tags = tagResult.list.map((t) => t.replace(/^#+/, '').trim()).filter(Boolean)
  if (tagResult.changed || typeof tagSource === 'string' || tags.some((t, i) => t !== tagResult.list[i]))
    notes.push('tags were normalized into a clean string array.')

  const sec = toStringArray(r.secondaryKeywords ?? r.secondary, true)
  const ids = toStringArray(r.factIds ?? r.evidenceIds, false)
  const hyp = toStringArray(r.notes ?? r.hypothesisNotes ?? r.assumptions, false)
  const factIdsProvided = Array.isArray(r.factIds) ? r.factIds.filter((x): x is string => typeof x === 'string') : ids.list

  const canonicalUrl = cleanText(r.canonicalUrl ?? meta.canonicalUrl)
  if (canonicalUrl && !meta.canonicalUrl) meta.canonicalUrl = canonicalUrl
  const targetUrl = cleanText(r.targetUrl ?? meta.linkUrl ?? slot?.targetUrl ?? slot?.canonicalUrl ?? '')
  if (!meta.linkUrl && targetUrl && (formatIndex === 5 || formatIndex === 8 || subtype === 'notes')) meta.linkUrl = targetUrl
  if (typeof r.searchDescription === 'string' && !meta.searchDescription) meta.searchDescription = r.searchDescription
  if (typeof r.subtitle === 'string' && !meta.subtitle) meta.subtitle = r.subtitle

  const cleanTagSource = tags.map((t) => t.trim()).filter(Boolean)
  meta.tagsText = typeof meta.tagsText === 'string' && meta.tagsText ? meta.tagsText : cleanTagSource.join(', ')

  const value: Record<string, unknown> = {
    platformIndex: formatIndex,
    platform: engine.label,
    subtype,
    label: engine.label + (subtype ? ' - ' + subtype : ''),
    title,
    body,
    keyword: cleanText(r.keyword ?? r.primaryKeyword ?? slot?.keyword ?? ''),
    secondaryKeywords: sec.list,
    angle: cleanText(r.angle ?? r.context ?? ''),
    canonicalUrl,
    targetUrl,
    tags: cleanTagSource,
    meta,
    factIds: factIdsProvided,
    hypothesisNotes: uniqueList(hyp.list, 12),
    id: typeof r.id === 'string' && r.id.startsWith('dlv_') ? r.id : createId('dlv'),
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : now,
    updatedAt: now,
  }

  if (notes.length) notes.unshift('Structure normalized before validation.')
  return { value, notes }
}

function parseOneItem(
  item: unknown,
  slot: ExpectedSlot | undefined,
  options: NormalizeOptions,
): { ok: true; deliverable: Deliverable; notes: string[]; normalized: boolean } | { ok: false; failure: DeliverableFailure } {
  const norm = normalizeDeliverableCandidate(item, { ...options, slot })
  if (!norm) {
    return {
      ok: false,
      failure: {
        platform: slot ? formats[slot.formatIndex] : 'Unknown item',
        formatIndex: slot?.formatIndex,
        reason: 'Candidate was not a JSON object.',
      },
    }
  }
  const parsed = aiDeliverableSchema.safeParse(norm.value)
  if (!parsed.success) {
    const issueText = parsed.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join(' | ')
    const idx = (norm.value.platformIndex as number) ?? slot?.formatIndex
    return {
      ok: false,
      failure: {
        platform: idx !== undefined ? formats[idx] : 'Unknown platform',
        formatIndex: idx,
        subtype: cleanText(norm.value.subtype),
        reason: issueText,
      },
    }
  }
  const d = parsed.data
  const created = nowIso()
  const deliverable: Deliverable = {
    ...d,
    id: typeof (norm.value as { id?: unknown }).id === 'string' ? (norm.value as { id: string }).id : createId('dlv'),
    createdAt: (norm.value as { createdAt?: string }).createdAt || created,
    updatedAt: created,
    factIds:
      options.facts && d.factIds.length
        ? d.factIds.filter((id) => options.facts!.some((f) => f.id === id))
        : !d.factIds.length && options.facts
          ? citedFactIds(d.title + '\n' + d.body, options.facts, options.today || todayIso())
          : d.factIds,
  }
  if (deliverable.platformIndex === 7 && deliverable.subtype === 'canonical-import' && !deliverable.meta.canonicalUrl && deliverable.canonicalUrl) {
    deliverable.meta = { ...deliverable.meta, canonicalUrl: deliverable.canonicalUrl, canonicalMode: 'canonical-import' }
  }
  return { ok: true, deliverable, notes: norm.notes, normalized: norm.notes.length > 0 }
}

function slotMatches(d: Deliverable, slot: ExpectedSlot): boolean {
  if (d.platformIndex !== slot.formatIndex) return false
  if (slot.subtype) {
    const expectedSub = engineFor(slot.formatIndex).resolveSubtype(slot.subtype)
    if (d.subtype !== expectedSub) return false
  }
  return true
}

// Parse AI or imported JSON output, salvaging valid deliverables even when siblings are malformed or truncated.
export function parseDeliverables(
  raw: string,
  expected?: (ExpectedSlot | number)[],
  options: Omit<NormalizeOptions, 'slot'> = {},
): ParseDeliverablesResult {
  const expectedSlots: ExpectedSlot[] | undefined = expected?.map((e) =>
    typeof e === 'number' ? { formatIndex: e } : e,
  )
  const rawText = String(raw || '')
  const failedByKey = new Map<string, DeliverableFailure>()
  const valid: Deliverable[] = []
  const validBySig = new Set<string>()
  let repaired = false
  const notes = new Set<string>()

  const sigOf = (d: Deliverable) => `${d.platformIndex}|${d.subtype}|${d.title.trim().toLowerCase()}`

  const tryParseJson = (text: string): { parsed: unknown; changed: boolean } | null => {
    try {
      return { parsed: JSON.parse(text), changed: false }
    } catch {
      const san = sanitizeJsonFragment(text)
      try {
        return { parsed: JSON.parse(san.text), changed: true || san.changed }
      } catch {
        return null
      }
    }
  }

  const recordItems = (items: unknown[], labelStrategy: string) => {
    for (const item of items) {
      // Match to first not-yet-filled expected slot of same platform.
      const preIdx = platformIndexFromValue((item || {}) as Record<string, unknown>)
      const slot =
        expectedSlots?.find(
          (s) =>
            !valid.some((d) => slotMatches(d, s)) &&
            (preIdx === undefined ? true : s.formatIndex === preIdx),
        ) || undefined
      const outcome = parseOneItem(item, slot, options)
      if (outcome.ok) {
        const sig = sigOf(outcome.deliverable)
        if (validBySig.has(sig)) continue
        validBySig.add(sig)
        valid.push(outcome.deliverable)
        if (outcome.normalized) {
          repaired = true
          for (const n of outcome.notes) notes.add(`${labelStrategy}: ${n}`)
        }
      } else {
        const key = `${outcome.failure.formatIndex ?? 'x'}|${outcome.failure.subtype || ''}|${outcome.failure.reason}`
        if (!failedByKey.has(key)) failedByKey.set(key, outcome.failure)
      }
    }
  }

  // Pass 1: clean candidates (raw, code fences, balanced spans).
  const candidates = extractJsonCandidates(rawText)
  for (const candidate of candidates) {
    const hit = tryParseJson(candidate)
    if (!hit) continue
    const lists = extractItemLists(hit.parsed)
    if (!lists.length) continue
    if (hit.changed) {
      repaired = true
      notes.add('Removed trailing commas, comments or unescaped line breaks before JSON parsing.')
    }
    for (const list of lists) recordItems(list, 'JSON parse')
  }

  // Pass 2: salvage truncated arrays if nothing parsed or fewer expected items are valid than expected.
  const expectedCount = expectedSlots?.length || 0
  if (valid.length === 0 || (expectedCount > 0 && valid.length < expectedCount)) {
    const salvaged = salvageTruncatedItems(rawText)
    if (salvaged.length) {
      const before = valid.length
      recordItems(salvaged, 'Truncated output salvage')
      if (valid.length > before) {
        repaired = true
        notes.add(`Recovered ${valid.length - before} complete deliverable(s) from truncated or partially broken JSON.`)
      }
    }
  }

  // Build failed list: only include failures that still matter (not already covered by a valid deliverable).
  const remainingFailed = new Map<string, DeliverableFailure>()
  for (const f of failedByKey.values()) {
    const covered =
      f.formatIndex !== undefined &&
      valid.some(
        (d) =>
          d.platformIndex === f.formatIndex &&
          (!f.subtype || d.subtype === engineFor(f.formatIndex).resolveSubtype(f.subtype)),
      )
    if (!covered) remainingFailed.set(`${f.formatIndex}|${f.subtype || ''}`, f)
  }

  // Report expected slots that were never filled.
  if (expectedSlots?.length) {
    for (const slot of expectedSlots) {
      const filled = valid.some((d) => slotMatches(d, slot))
      if (!filled) {
        const sub = engineFor(slot.formatIndex).resolveSubtype(slot.subtype)
        const key = `${slot.formatIndex}|${sub}`
        if (!remainingFailed.has(key)) {
          remainingFailed.set(key, {
            platform: formats[slot.formatIndex],
            formatIndex: slot.formatIndex,
            subtype: sub,
            reason: 'No valid deliverable for this platform and subtype was found in the response.',
          })
        }
      }
    }
  }

  // Sort valid deliverables into expected order when provided, keeping extras at the end.
  let orderedValid = valid
  if (expectedSlots?.length) {
    const order = new Map<Deliverable, number>()
    valid.forEach((d, i) => {
      const idx = expectedSlots.findIndex((s) => slotMatches(d, s))
      order.set(d, idx >= 0 ? idx : expectedSlots.length + i)
    })
    orderedValid = [...valid].sort((a, b) => order.get(a)! - order.get(b)!)
  }

  return {
    valid: orderedValid,
    failed: [...remainingFailed.values()],
    rawText,
    repaired,
    salvageNotes: [...notes],
  }
}

export function parseEditorialReview(raw: string): ValidatedEditorialReview | null {
  for (const candidate of extractJsonCandidates(raw)) {
    const san = sanitizeJsonFragment(candidate)
    try {
      const parsed = JSON.parse(san.text)
      const check = editorialReviewSchema.safeParse(parsed)
      if (check.success) return check.data
    } catch {
      // Continue.
    }
  }
  return null
}

// Validate an already-built Deliverable (e.g. after JSON project import).
export function isValidDeliverableShape(value: unknown): value is Deliverable {
  return aiDeliverableSchema.safeParse(value).success
}

export function deliverableJsonSchema() {
  return DELIVERABLE_JSON_SCHEMA
}

void deliverableOuterSchema

