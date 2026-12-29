import {
  activeFacts,
  todayIso,
  type FactKind,
  type FactStatus,
  type VerifiedFact,
} from '../../evidence/facts'
import type { Business } from '../source'
import { cleanText, createId, daysFromTodayIso, isIsoDate, nowIso, safeHttpUrl, sameOrigin, uniqueList } from './util'

export const FACT_KIND_LABELS: Record<FactKind, string> = {
  service: 'Service or product',
  service_area: 'Service area',
  phone: 'Phone',
  hours: 'Hours',
  page: 'Page or resource',
  credential: 'Credential or credential-like fact',
  process: 'Process or method',
  differentiator: 'Documented difference',
  seasonal: 'Seasonal detail',
  offer: 'Offer or promotion terms',
}

export const FACT_KINDS = Object.keys(FACT_KIND_LABELS) as FactKind[]

const VALID_STATUS: FactStatus[] = ['pending', 'approved', 'rejected']
const VALID_SOURCE = ['site', 'manual', 'profile'] as const

export interface FactInput {
  kind?: FactKind
  value: string
  label?: string
  url?: string
  sourceExcerpt?: string
  sourceUrl?: string
  expiresAt?: string
  status?: FactStatus
  source?: VerifiedFact['source']
  notes?: string
}

export function normalizeFact(
  raw: unknown,
  profileId: string,
  now: string = nowIso(),
): VerifiedFact | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const value = cleanText(r.value ?? r.text ?? r.fact ?? r.claim)
  if (!value) return null
  const kind = FACT_KINDS.includes(r.kind as FactKind) ? (r.kind as FactKind) : 'service'
  let status: FactStatus = VALID_STATUS.includes(r.status as FactStatus)
    ? (r.status as FactStatus)
    : 'pending'
  // Legacy exports sometimes used a boolean approved flag.
  if (!r.status && typeof r.approved === 'boolean') status = r.approved ? 'approved' : 'pending'
  const source = (VALID_SOURCE as readonly string[]).includes(String(r.source))
    ? (r.source as VerifiedFact['source'])
    : 'manual'
  const createdAt = typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : now
  const updatedAt = typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : now
  const expiresAt =
    typeof r.expiresAt === 'string' && isIsoDate(r.expiresAt.trim())
      ? r.expiresAt.trim()
      : typeof r.expires === 'string' && isIsoDate(r.expires.trim())
        ? r.expires.trim()
        : undefined
  return {
    id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : createId('fact'),
    profileId: typeof r.profileId === 'string' && r.profileId ? r.profileId : profileId,
    kind,
    value,
    ...(cleanText(r.label) ? { label: cleanText(r.label) } : {}),
    ...(cleanText(r.url) ? { url: cleanText(r.url) } : {}),
    sourceExcerpt: cleanText(r.sourceExcerpt) || value,
    sourceUrl: cleanText(r.sourceUrl) || '',
    checkedAt: typeof r.checkedAt === 'string' && r.checkedAt ? r.checkedAt : now.slice(0, 10),
    ...(expiresAt ? { expiresAt } : {}),
    status,
    source,
    ...(cleanText(r.notes) ? { notes: cleanText(r.notes) } : {}),
    createdAt,
    updatedAt,
  }
}

export function createFact(input: FactInput, profileId: string, now: string = nowIso()): VerifiedFact {
  return normalizeFact({ ...input, profileId }, profileId, now)!
}

export function upsertFact(facts: VerifiedFact[], fact: VerifiedFact): VerifiedFact[] {
  const at = facts.findIndex((f) => f.id === fact.id)
  if (at < 0) return [...facts, fact]
  const next = [...facts]
  next[at] = fact
  return next
}

export function approveFact(
  facts: VerifiedFact[],
  id: string,
  options: { expiresAt?: string; now?: string } = {},
): VerifiedFact[] {
  const now = options.now || nowIso()
  return facts.map((f) =>
    f.id === id
      ? {
          ...f,
          status: 'approved' as const,
          ...(options.expiresAt !== undefined
            ? options.expiresAt
              ? { expiresAt: options.expiresAt }
              : {}
            : {}),
          updatedAt: now,
          checkedAt: now.slice(0, 10),
        }
      : f,
  )
}

export function rejectFact(facts: VerifiedFact[], id: string, now: string = nowIso()): VerifiedFact[] {
  return facts.map((f) => (f.id === id ? { ...f, status: 'rejected' as const, updatedAt: now } : f))
}

export function setFactStatus(
  facts: VerifiedFact[],
  id: string,
  status: FactStatus,
  now: string = nowIso(),
): VerifiedFact[] {
  return facts.map((f) => (f.id === id ? { ...f, status, updatedAt: now } : f))
}

// Expire immediately by setting expiresAt to the day before todayIso(), without deleting history.
export function expireFact(
  facts: VerifiedFact[],
  id: string,
  today: string = todayIso(),
  now: string = nowIso(),
): VerifiedFact[] {
  const yesterday = daysFromTodayIso(-1, new Date(today + 'T12:00:00Z'))
  return facts.map((f) => (f.id === id ? { ...f, expiresAt: yesterday, updatedAt: now } : f))
}

export function setFactExpiry(
  facts: VerifiedFact[],
  id: string,
  expiresAt: string,
  now: string = nowIso(),
): VerifiedFact[] {
  return facts.map((f) => {
    if (f.id !== id) return f
    const next = { ...f, updatedAt: now }
    if (expiresAt && isIsoDate(expiresAt)) next.expiresAt = expiresAt
    else delete next.expiresAt
    return next
  })
}

export function removeFact(facts: VerifiedFact[], id: string): VerifiedFact[] {
  return facts.filter((f) => f.id !== id)
}

export function migrateLegacyFacts(raw: unknown, profileId: string): VerifiedFact[] {
  if (!Array.isArray(raw)) return []
  const out: VerifiedFact[] = []
  const seenIds = new Set<string>()
  for (const item of raw) {
    const fact = normalizeFact(typeof item === 'string' ? { value: item } : item, profileId)
    if (!fact || seenIds.has(fact.id)) continue
    seenIds.add(fact.id)
    out.push(fact)
  }
  return out
}

// Additive merge matching Fieldnote backup semantics: existing records are never overwritten.
export function mergeFactsById(current: VerifiedFact[], incoming: VerifiedFact[]): VerifiedFact[] {
  const ids = new Set(current.map((f) => f.id))
  const out = [...current]
  for (const f of incoming) {
    if (ids.has(f.id)) continue
    ids.add(f.id)
    out.push(f)
  }
  return out
}

function splitIntoClaims(text: string, maxLen = 340): string[] {
  const clean = cleanText(text)
  if (!clean) return []
  const rough = clean
    .split(/(?<=[.!?])\s+|\n+/)
    .map(cleanText)
    .filter(Boolean)
  const out: string[] = []
  for (const part of rough.length ? rough : [clean]) {
    if (part.length <= maxLen) out.push(part)
    else {
      const clauses = part.split(/[,;:]\s+/).map(cleanText).filter(Boolean)
      for (const c of clauses) if (c.length >= 20) out.push(c)
    }
  }
  return out
}

// Bridge owner-typed profile answers and topic notes into PENDING facts.
// Nothing enters activeFacts() until the owner explicitly approves it in the fact ledger.
export function suggestProfileFacts(
  profile: Business,
  existing: VerifiedFact[],
  now: string = nowIso(),
): VerifiedFact[] {
  const profileId = profile.site
  const existingValues = new Set(existing.map((f) => f.value.toLowerCase()))
  const out: VerifiedFact[] = []
  const add = (kind: FactKind, label: string, rawValue: string, excerpt: string) => {
    for (const claim of splitIntoClaims(rawValue)) {
      const key = claim.toLowerCase()
      if (existingValues.has(key)) continue
      existingValues.add(key)
      const fact = normalizeFact(
        {
          profileId,
          kind,
          value: claim,
          label,
          sourceExcerpt: excerpt || claim,
          sourceUrl: profile.site || '',
          status: 'pending',
          source: 'profile',
          notes: 'Drafted from profile field ' + label + '. Review and approve before use in prompts.',
        },
        profileId,
        now,
      )
      if (fact) out.push(fact)
    }
  }
  add('service_area', 'Service area', profile.area || '', 'Profile area: ' + (profile.area || ''))
  add('service', 'Audience or focus', profile.audience || '', 'Profile audience: ' + (profile.audience || ''))
  add('service', 'Business notes', profile.notes || '', profile.notes || '')
  add('process', 'Process answer', profile.process || '', profile.process || '')
  add('differentiator', 'Difference answer', profile.difference || '', profile.difference || '')
  add('process', 'Common mistake answer', profile.mistake || '', profile.mistake || '')
  add('page', 'FAQ answer', profile.faq || '', profile.faq || '')
  for (const t of profile.topics || []) {
    if (cleanText(t.detail))
      add('service', 'Topic: ' + cleanText(t.name), t.detail, t.name + ' (' + (t.url || '') + '): ' + t.detail)
  }
  return out
}

// Sample tone text is intentionally NEVER converted into facts (matches source.ts rule).
export const NON_EVIDENCE_PROFILE_FIELDS = ['sample'] as const

export function activeFactsForPrompt(facts: VerifiedFact[] | undefined, today: string = todayIso()) {
  return activeFacts(facts, today).map((f) => ({
    id: f.id,
    kind: f.kind,
    value: f.value,
    ...(f.url ? { url: f.url } : {}),
    ...(f.expiresAt ? { expiresAt: f.expiresAt } : {}),
  }))
}

export function citedFactIds(
  text: string,
  facts: VerifiedFact[],
  today: string = todayIso(),
): string[] {
  const haystack = cleanText(text).toLowerCase()
  if (!haystack) return []
  const ids: string[] = []
  for (const f of activeFacts(facts, today)) {
    const words = f.value
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3)
    if (!words.length) {
      if (haystack.includes(f.value.toLowerCase())) ids.push(f.id)
      continue
    }
    const hits = words.filter((w) => haystack.includes(w)).length
    if (hits / words.length >= 0.5 || (words.length >= 2 && haystack.includes(words.slice(0, 2).join(' '))))
      ids.push(f.id)
  }
  return ids
}

export function verifiedUrlsForProfile(
  profile: Business,
  facts: VerifiedFact[],
  today: string = todayIso(),
): string[] {
  const urls: string[] = []
  const siteUrl = safeHttpUrl(profile.site || '')
  if (siteUrl) urls.push(siteUrl)
  for (const f of activeFacts(facts, today)) {
    const u1 = safeHttpUrl(f.url || '')
    const u2 = safeHttpUrl(f.sourceUrl || '')
    if (u1) urls.push(u1)
    if (u2) urls.push(u2)
  }
  for (const t of profile.topics || []) {
    const u = safeHttpUrl(t.url || '')
    if (u && profile.site && sameOrigin(u, profile.site)) urls.push(u)
  }
  return uniqueList(urls.map((u) => u.toLowerCase()), 200).map((u) => {
    const original = urls.find((x) => x.toLowerCase() === u)
    return original || u
  })
}

// In-memory-only context records so evidenceFindings recognizes verified profile metadata,
// user-entered scheduling fields and verified URLs. These are never persisted to the fact ledger.
export function trustedContextFacts(
  profile: Business,
  extraTexts: string[],
  extraUrls: string[] = [],
  now: string = nowIso(),
): VerifiedFact[] {
  const verifiedUrls = uniqueList(extraUrls, 50).filter((u) => safeHttpUrl(u))
  const baseValue = uniqueList([profile.name, profile.area, ...extraTexts].filter(Boolean)).join(' ')
  const contextFact = normalizeFact(
    {
      id: 'context_' + profile.site,
      profileId: profile.site,
      kind: 'service',
      value: baseValue || profile.name || 'Business context',
      label: 'Verified profile context and user-entered fields',
      status: 'approved',
      source: 'manual',
      expiresAt: daysFromTodayIso(3650, new Date(now.slice(0, 10) + 'T12:00:00Z')),
    },
    profile.site,
    now,
  )!
  const urlFacts = verifiedUrls.map((u, index) =>
    normalizeFact(
      {
        id: 'context_url_' + index,
        profileId: profile.site,
        kind: 'page',
        value: 'Verified destination ' + u,
        url: u,
        sourceUrl: u,
        status: 'approved',
        source: 'manual',
        expiresAt: daysFromTodayIso(3650, new Date(now.slice(0, 10) + 'T12:00:00Z')),
      },
      profile.site,
      now,
    )!,
  )
  return [contextFact, ...urlFacts]
}
