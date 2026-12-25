import type { FactKind, Profile, VerifiedFact } from '../types'

export const FACT_KIND_LABELS: Record<FactKind, string> = {
  service: 'Service',
  service_area: 'Service area',
  phone: 'Phone',
  hours: 'Hours',
  page: 'Page',
  credential: 'Credential',
  process: 'Process',
  differentiator: 'Trust detail',
  seasonal: 'Seasonal detail',
  offer: 'Offer',
}

export const FACT_KINDS = Object.keys(FACT_KIND_LABELS) as FactKind[]

export function todayIso(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return y + '-' + m + '-' + d
}

export function safeExternalUrl(value: string | undefined | null): string {
  if (!value || typeof value !== 'string') return ''
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : ''
  } catch (e) {
    return ''
  }
}

export function normalizeFactText(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function hash(text: string): string {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

export function makeFactId(profileId: string, kind: FactKind, value: string, url: string): string {
  return 'fact_' + hash(profileId + '|' + kind + '|' + normalizeFactText(value) + '|' + (url || ''))
}

export function isFactExpired(fact: VerifiedFact, today: string = todayIso()): boolean {
  return !!fact.expiresAt && fact.expiresAt < today
}

export function isFactActive(fact: VerifiedFact, today: string = todayIso()): boolean {
  return fact.status === 'approved' && !isFactExpired(fact, today)
}

export function activeFacts(
  facts: VerifiedFact[] | undefined,
  today: string = todayIso(),
): VerifiedFact[] {
  return (facts || []).filter((f) => isFactActive(f, today))
}

export function factSentence(value: string): string {
  const clean = String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return ''
  const withCap = clean.charAt(0).toUpperCase() + clean.slice(1)
  return /[.!?]$/.test(withCap) ? withCap : withCap + '.'
}

export function factCounts(facts: VerifiedFact[] | undefined, today: string = todayIso()) {
  const list = facts || []
  return {
    total: list.length,
    approved: list.filter((f) => f.status === 'approved').length,
    pending: list.filter((f) => f.status === 'pending').length,
    rejected: list.filter((f) => f.status === 'rejected').length,
    expired: list.filter((f) => f.status === 'approved' && isFactExpired(f, today)).length,
  }
}

function fact(
  profileId: string,
  kind: FactKind,
  value: string,
  url: string,
  sourceUrl: string,
  sourceExcerpt: string,
  source: VerifiedFact['source'],
  now: string,
): VerifiedFact {
  return {
    id: makeFactId(profileId, kind, value, url),
    profileId,
    kind,
    value: value.replace(/\s+/g, ' ').trim(),
    label: FACT_KIND_LABELS[kind],
    url: url || undefined,
    sourceExcerpt,
    sourceUrl,
    checkedAt: now.slice(0, 10),
    status: 'pending',
    source,
    createdAt: now,
    updatedAt: now,
  }
}

function uniqueCandidates(list: VerifiedFact[]): VerifiedFact[] {
  const seen = new Set<string>()
  const out: VerifiedFact[] = []
  for (const item of list) {
    const key = item.kind + '|' + normalizeFactText(item.value) + '|' + (item.url || '')
    if (!item.value || seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

const CREDENTIAL_WORDS =
  /\b(licensed|insured|bonded|certified|certification|accredited|award|award winning|epa|nate|bbb|veteran owned|family owned|factory trained|background checked)\b/i

export function candidateFactsFromReview(
  profileId: string,
  profile: Pick<Profile, 'name' | 'phone' | 'city' | 'site'>,
  analysis: Record<string, any>,
  now: string = new Date().toISOString(),
): VerifiedFact[] {
  const out: VerifiedFact[] = []
  const homeUrl = safeExternalUrl(analysis?.pages?.home?.url || analysis?.url) || ''
  const source = analysis?.manual ? 'manual' : 'site'
  const city = String(analysis?.cityDisplay || analysis?.city || profile.city || '').trim()
  const phone = String(profile.phone || analysis?.phone || '').trim()
  if (phone) {
    out.push(
      fact(
        profileId,
        'phone',
        phone,
        '',
        homeUrl,
        source === 'site'
          ? 'Phone number found on the analyzed website.'
          : 'Phone number entered in the business profile.',
        source,
        now,
      ),
    )
  }
  if (city) {
    out.push(
      fact(
        profileId,
        'service_area',
        city,
        '',
        homeUrl,
        source === 'site'
          ? 'City or service area found on the analyzed website.'
          : 'City or service area entered in the business profile.',
        source,
        now,
      ),
    )
  }
  const pages = analysis?.pages || {}
  const pageNames: Record<string, string> = {
    home: 'Home page',
    contact: 'Contact page',
    about: 'About page',
    offers: 'Offers page',
    blog: 'Blog page',
    serviceArea: 'Service area page',
  }
  for (const key of ['home', 'contact', 'about', 'offers', 'blog', 'serviceArea']) {
    const page = pages[key]
    const url = safeExternalUrl(page?.url)
    if (!url) continue
    if (key === 'home') continue
    out.push(
      fact(
        profileId,
        'page',
        pageNames[key],
        url,
        url,
        'Page found on the analyzed website. Confirm the page is current before using it.',
        source,
        now,
      ),
    )
  }
  const services = Array.isArray(analysis?.services) ? analysis.services : []
  for (const service of services) {
    const value = String(service?.name || '').trim()
    const url = safeExternalUrl(service?.url) || homeUrl
    if (!value) continue
    out.push(
      fact(
        profileId,
        'service',
        value,
        url,
        url || homeUrl,
        source === 'site'
          ? 'Service listed on the analyzed website.'
          : 'Service entered in the business profile.',
        source,
        now,
      ),
    )
  }
  const homePage =
    safeExternalUrl(pages.home?.url) ||
    safeExternalUrl(profile.site ? 'https://' + profile.site : '') ||
    homeUrl
  if (homePage) {
    out.push(
      fact(
        profileId,
        'page',
        'Home page',
        homePage,
        homePage,
        'Homepage for this business profile. Confirm the page before use.',
        source,
        now,
      ),
    )
  }
  const trustSignals = Array.isArray(analysis?.trustSignals) ? analysis.trustSignals : []
  for (const line of trustSignals) {
    const value = String(line || '').trim()
    if (!value) continue
    out.push(
      fact(
        profileId,
        CREDENTIAL_WORDS.test(value) ? 'credential' : 'differentiator',
        value,
        '',
        homeUrl,
        source === 'site'
          ? 'Local trust signal found on the analyzed website.'
          : 'Local trust detail entered in the business profile.',
        source,
        now,
      ),
    )
  }
  const offersUrl = safeExternalUrl(pages.offers?.url)
  if (analysis?.hasOffers && offersUrl) {
    out.push(
      fact(
        profileId,
        'offer',
        'Current specials and offers are listed on the offers page',
        offersUrl,
        offersUrl,
        'Offers page found on the analyzed website. Confirm the exact current terms before quoting an offer.',
        source,
        now,
      ),
    )
  }
  if (analysis?.hasFreeEstimate) {
    out.push(
      fact(
        profileId,
        'offer',
        'Free estimates are available',
        offersUrl || safeExternalUrl(pages.contact?.url) || homeUrl,
        homeUrl,
        'Offer wording found on the analyzed website. Confirm the offer is still current.',
        source,
        now,
      ),
    )
  }
  if (analysis?.hasFreeAudit) {
    out.push(
      fact(
        profileId,
        'offer',
        'Free audits are available',
        offersUrl || safeExternalUrl(pages.contact?.url) || homeUrl,
        homeUrl,
        'Offer wording found on the analyzed website. Confirm the offer is still current.',
        source,
        now,
      ),
    )
  }
  if (analysis?.hasFinancing) {
    out.push(
      fact(
        profileId,
        'offer',
        'Financing options are available',
        offersUrl || safeExternalUrl(pages.contact?.url) || homeUrl,
        homeUrl,
        'Financing wording found on the analyzed website. Confirm current terms before posting.',
        source,
        now,
      ),
    )
  }
  return uniqueCandidates(out)
}

export function candidateFactsFromProfile(
  profileId: string,
  profile: Profile,
  library: { generic: any[]; seasonal: Record<string, any[]> } | null,
  now: string = new Date().toISOString(),
): VerifiedFact[] {
  const analysis = (profile as any).analysis
  if (analysis && typeof analysis === 'object') {
    const seeded = candidateFactsFromReview(
      profileId,
      profile,
      {
        ...analysis,
        cityDisplay: (profile as any).city || analysis.cityDisplay,
        services: analysis.services || [],
        trustSignals: analysis.trustSignals || [],
      },
      now,
    )
    // For a profile created before Phase 2, nothing has been approved yet. Keep the source truthful.
    return seeded.map((f) => ({ ...f, source: 'profile' as const }))
  }
  const out: VerifiedFact[] = []
  const site = String(profile.site || '').trim()
  const homeUrl = safeExternalUrl(site ? (site.startsWith('http') ? site : 'https://' + site) : '')
  const city = String((profile as any).city || profile.location || '').trim()
  const phone = String(profile.phone || '').trim()
  if (phone) {
    out.push(
      fact(
        profileId,
        'phone',
        phone,
        '',
        homeUrl,
        'Phone number shown in the existing business profile. Confirm before use.',
        'profile',
        now,
      ),
    )
  }
  if (city) {
    out.push(
      fact(
        profileId,
        'service_area',
        city,
        '',
        homeUrl,
        'Location shown in the existing business profile. Confirm before use.',
        'profile',
        now,
      ),
    )
  }
  if (homeUrl) {
    out.push(
      fact(
        profileId,
        'page',
        'Home page',
        homeUrl,
        homeUrl,
        'Website address shown in the existing business profile. Confirm before use.',
        'profile',
        now,
      ),
    )
  }
  if (library) {
    const bps = [...(library.generic || []), ...(Object.values(library.seasonal || {}).flat() as any[])]
    const seenTargets = new Set<string>()
    for (const bp of bps) {
      const value = String(bp?.targetLabel || '').trim()
      const url = safeExternalUrl(bp?.targetUrl)
      if (!value || !url) continue
      const key = normalizeFactText(value) + '|' + url
      if (seenTargets.has(key)) continue
      seenTargets.add(key)
      const kind: FactKind =
        /^(about|contact|request|home)\b|\b(website|web page|homepage|home page)\b/i.test(value)
          ? 'page'
          : 'service'
      out.push(
        fact(
          profileId,
          kind,
          value,
          url,
          url,
          'Suggested from the existing planning library. Confirm this service or page before use.',
          'profile',
          now,
        ),
      )
    }
  }
  return uniqueCandidates(out)
}

export function mergeFactCandidates(
  existing: VerifiedFact[] | undefined,
  candidates: VerifiedFact[],
): VerifiedFact[] {
  const out = (existing || []).slice()
  const seen = new Set(out.map((f) => f.kind + '|' + normalizeFactText(f.value) + '|' + (f.url || '')))
  for (const c of candidates) {
    const key = c.kind + '|' + normalizeFactText(c.value) + '|' + (c.url || '')
    if (seen.has(key)) continue
    seen.add(key)
    out.push(c)
  }
  return out
}

export function refreshFactCountsForPlan(
  storeFacts: Record<string, VerifiedFact[]> | undefined,
  profileIds: string[],
  today: string = todayIso(),
) {
  const all = profileIds.flatMap((pid) => storeFacts?.[pid] || [])
  return factCounts(all, today)
}
