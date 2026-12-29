import { activeFacts, todayIso, type VerifiedFact } from './facts'
export type FindingSeverity = 'correction' | 'review'

export interface PolicyFinding {
  ruleId: string
  area: string
  severity: FindingSeverity
  message: string
  fix: string
  source: string
}

export const POLICY_SOURCES = {
  types: 'https://support.google.com/business/answer/7342169?hl=en',
  contact: 'https://support.google.com/business/answer/7213077?hl=en',
  guidance: 'https://support.google.com/business/answer/7342169?hl=en',
  restricted: 'https://support.google.com/contributionpolicy/answer/7400114?hl=en',
}

const URL_RE = /https?:\/\/[^\s)]+/gi

const CLAIM_TERMS = [
  'free',
  'guaranteed',
  'guarantee',
  'licensed',
  'insured',
  'bonded',
  'certified',
  'certification',
  'accredited',
  'award winning',
  'award',
  'best',
  'number one',
  '#1',
  '24/7',
  '24 7',
  'same day',
  'same-day',
  'emergency',
  'financing',
  'warranty',
  'warrantied',
  'family owned',
  'veteran owned',
  'factory trained',
  'lowest',
  'cheapest',
  'top rated',
  'top-rated',
  'expert',
  'experts',
  'trusted',
  'voted',
  'no cost',
  'risk free',
  'risk-free',
]

const OFFER_RE =
  /\b(?:specials|special (?:pricing|prices?|rates?|offers?|deals?)|discounts?|coupons?|deals?(?!\s+with\b)|promotions?|sales?|(?:limited(?:[ -]time)?|exclusive|current|introductory|seasonal|promotional|today['’]s|bonus|welcome|last[ -]minute) offers?|(?:claim|redeem|grab|get|unlock|take advantage of) (?:(?:our|the|this|your|an?) )?offers?|offers? (?:ends?|expires?|valid|available|applies|today|only|now|runs?)|(?:this|our|an|the|your) offers?\b|on offer|financing|free estimates?|free audits?|no cost)\b|%\s*off|\$\s*\d/gi

const REVIEW_CLAIM_PATTERNS = [
  /\b\d+\+?\s+(?:five star|5 star|reviews?|google reviews?|happy customers?|customers served)\b/gi,
  /\b5[- ]star\b/gi,
  /\brated\s+\d(?:\.\d)?\b/gi,
]

const UNSAFE_RE =
  /\b(?:ignore the manual|bypass (?:the )?safety|disable (?:your )?safety|no need for a professional|do it yourself gas|skip the inspection)\b/gi

function finding(
  ruleId: string,
  area: string,
  severity: FindingSeverity,
  message: string,
  fix: string,
  source: string,
): PolicyFinding {
  return { ruleId, area, severity, message, fix, source }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function corpusFor(facts: VerifiedFact[]): string {
  return facts
    .map((f) => [f.value, f.label || '', f.kind].join(' '))
    .join(' ')
    .toLowerCase()
}

function corpusTokens(corpus: string): Set<string> {
  const set = new Set<string>()
  for (const w of corpus
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)) {
    set.add(w)
    if (w.length > 3 && w.endsWith('s')) set.add(w.slice(0, -1))
    if (w.endsWith('ing') && w.length > 5) set.add(w.slice(0, -3))
    if (w.endsWith('ed') && w.length > 4) set.add(w.slice(0, -2))
  }
  return set
}

function phraseSupported(phrase: string, corpus: string, tokens: Set<string>): boolean {
  const clean = phrase.toLowerCase().trim()
  if (!clean) return true
  if (corpus.includes(clean)) return true
  const parts = clean
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (!parts.length) return true
  return parts.every(
    (p) => tokens.has(p) || (p.length > 3 && p.endsWith('s') && tokens.has(p.slice(0, -1))),
  )
}

function normalizeUrl(url: string): string {
  return String(url || '')
    .trim()
    .replace(/[.,;:!?]+$/, '')
    .replace(/\/+$/, '')
    .toLowerCase()
}

export function evidenceFindings(
  text: string,
  facts: VerifiedFact[],
  today: string = todayIso(),
): PolicyFinding[] {
  const out: PolicyFinding[] = []
  const active = activeFacts(facts, today)
  const corpus = corpusFor(active)
  const tokens = corpusTokens(corpus)
  const original = String(text || '')
  const body = original.replace(URL_RE, ' ')
  const lower = body.toLowerCase()

  for (const term of CLAIM_TERMS) {
    const re = new RegExp('(^|[^a-z0-9])' + escapeRegExp(term) + '($|[^a-z0-9])', 'i')
    // Advice such as "it's best to check" does not rank a business.
    const claimText = term === 'best' ? lower.replace(/\bit(?:['’]s| is) best to\b/g, ' ') : lower
    if (!re.test(claimText)) continue
    if (phraseSupported(term, corpus, tokens)) continue
    out.push(
      finding(
        'CAP-UNVERIFIED-CLAIM',
        'Truth and quality',
        'correction',
        'This wording is not backed by an approved fact: "' + term + '".',
        'Approve a fact that contains this claim or remove the wording from the draft.',
        POLICY_SOURCES.guidance,
      ),
    )
  }

  const offerSeen = new Set<string>()
  for (const m of body.matchAll(OFFER_RE)) {
    const phrase = m[0].trim()
    const key = phrase.toLowerCase()
    if (offerSeen.has(key)) continue
    offerSeen.add(key)
    if (phraseSupported(phrase, corpus, tokens)) continue
    out.push(
      finding(
        'CAP-UNVERIFIED-OFFER',
        'Truth and quality',
        'correction',
        'Offer or price wording is not backed by an approved fact: "' + phrase + '".',
        'Approve a current offer fact with its terms and expiry, or remove the offer wording.',
        POLICY_SOURCES.guidance,
      ),
    )
  }

  for (const re of REVIEW_CLAIM_PATTERNS) {
    for (const m of body.matchAll(re)) {
      const phrase = m[0].trim()
      if (phraseSupported(phrase, corpus, tokens)) continue
      out.push(
        finding(
          'CAP-FABRICATED-REVIEW',
          'Truth and quality',
          'correction',
          'Review or customer count wording is not backed by an approved fact: "' + phrase + '".',
          'Remove the review claim or approve a fact with the exact documented wording.',
          POLICY_SOURCES.restricted,
        ),
      )
    }
  }

  const numberRe = /(?:\$|€|£)\s?\d[\d,.]*|\b\d+(?:[.,:/]\d+)*\b/g
  const numberSeen = new Set<string>()
  for (const m of body.matchAll(numberRe)) {
    const token = m[0].trim()
    const key = token.toLowerCase()
    if (numberSeen.has(key)) continue
    numberSeen.add(key)
    const plain = key.replace(/[,$€£\s]/g, '')
    if (corpus.includes(key) || corpus.includes(plain)) continue
    out.push(
      finding(
        'CAP-UNVERIFIED-NUMBER',
        'Truth and quality',
        'correction',
        'This number or price is not backed by an approved fact: "' + token + '".',
        'Approve a fact with this exact number or remove it from the draft.',
        POLICY_SOURCES.guidance,
      ),
    )
  }

  const approvedUrls = new Set(
    active
      .flatMap((f) => [f.url, f.sourceUrl])
      .filter((u): u is string => !!u)
      .map(normalizeUrl),
  )
  for (const m of original.matchAll(URL_RE)) {
    const url = m[0].replace(/\/+$/, '')
    if (approvedUrls.has(normalizeUrl(url))) continue
    out.push(
      finding(
        'CAP-URL-UNVERIFIED',
        'Truth and quality',
        'correction',
        'This link is not backed by an approved fact: ' + url + '.',
        'Remove the link from the caption text and use a button with an approved destination page.',
        POLICY_SOURCES.types,
      ),
    )
  }

  const unsafeSeen = new Set<string>()
  for (const m of body.matchAll(UNSAFE_RE)) {
    const phrase = m[0].trim()
    if (unsafeSeen.has(phrase.toLowerCase())) continue
    unsafeSeen.add(phrase.toLowerCase())
    out.push(
      finding(
        'CAP-UNSAFE-INSTRUCTION',
        'Truth and quality',
        'correction',
        'This wording could encourage an unsafe action: "' + phrase + '".',
        'Rewrite the advice and tell readers to contact a professional or follow the manufacturer guidance.',
        POLICY_SOURCES.restricted,
      ),
    )
  }

  return out
}
