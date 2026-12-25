import type { VerifiedFact } from '../types'
import { activeFacts, isFactExpired, safeExternalUrl, todayIso } from '../facts/facts'
import { normalizeForCompare, paragraphs, sentenceList } from './text'

export type FindingSeverity = 'correction' | 'review'
export type PolicyStatus = 'Ready for editor' | 'Needs review' | 'Needs correction'

export interface PolicyFinding {
  ruleId: string
  area: string
  severity: FindingSeverity
  message: string
  fix: string
  source: string
}

export interface PolicyDraftInput {
  title: string
  body: string
  cta: string
  ctaUrl: string | null
  targetUrl: string
  factIds: string[]
  missingFacts?: string[]
}

export interface PolicyContext {
  facts: VerifiedFact[]
  briefKeyword?: string
  profilePhone?: string
  strictMode?: boolean
  today?: string
  requireDestinationFacts?: boolean
}

export interface PolicyResult {
  status: PolicyStatus
  findings: PolicyFinding[]
  sources: Array<{
    id: string
    fact: VerifiedFact | undefined
    state: 'active' | 'expired' | 'pending' | 'rejected' | 'missing'
  }>
  counts: { correction: number; review: number }
  characterCount: number
}

export const POLICY_SOURCES = {
  types: 'https://support.google.com/business/answer/7342169?hl=en',
  contact: 'https://support.google.com/business/answer/7213077?hl=en',
  guidance: 'https://support.google.com/business/answer/7342169?hl=en',
  restricted: 'https://support.google.com/contributionpolicy/answer/7400114?hl=en',
}

const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/g
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const HANDLE_RE = /(?<![A-Za-z0-9._%+-])@[A-Za-z0-9_]{3,}/g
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
  /\b(?:specials?|discounts?|coupons?|deals?|promotions?|sales?|offers?|financing|free estimates?|free audits?|no cost)\b|%\s*off|\$\s*\d/gi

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
    if (!re.test(lower)) continue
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

function factState(
  fact: VerifiedFact | undefined,
  today: string,
): 'active' | 'expired' | 'pending' | 'rejected' | 'missing' {
  if (!fact) return 'missing'
  if (fact.status === 'pending') return 'pending'
  if (fact.status === 'rejected') return 'rejected'
  if (isFactExpired(fact, today)) return 'expired'
  return 'active'
}

function digitKey(s: string): string {
  return String(s || '').replace(/\D+/g, '')
}

export function checkCaption(draft: PolicyDraftInput, ctx: PolicyContext): PolicyResult {
  const today = ctx.today || todayIso()
  const findings: PolicyFinding[] = []
  const facts = ctx.facts || []
  const active = activeFacts(facts, today)
  const title = String(draft.title || '').trim()
  const body = String(draft.body || '').trim()
  const strict = ctx.strictMode !== false

  if (!title) {
    findings.push(
      finding(
        'CAP-TITLE-EMPTY',
        'Draft readiness',
        'correction',
        'Enter a title for this caption.',
        'Add a short complete sentence as the title.',
        POLICY_SOURCES.guidance,
      ),
    )
  } else {
    if (/[\u2014\u2013\-:;]/.test(title)) {
      findings.push(
        finding(
          'CAP-TITLE-PUNCT',
          'Draft readiness',
          'correction',
          'The title contains a dash, colon or semicolon.',
          'Remove dashes, colons and semicolons. Keep the title as one complete sentence.',
          POLICY_SOURCES.guidance,
        ),
      )
    }
    if (title.length > 90) {
      findings.push(
        finding(
          'CAP-TITLE-LENGTH',
          'Draft readiness',
          'review',
          'The title is longer than 90 characters.',
          'Tighten the title to one short sentence.',
          POLICY_SOURCES.guidance,
        ),
      )
    }
    const titleWords = title.split(/\s+/).filter((w) => w.length > 3)
    if (titleWords.length >= 2 && titleWords.every((w) => w === w.toUpperCase())) {
      findings.push(
        finding(
          'CAP-TITLE-CASE',
          'Truth and quality',
          'review',
          'The title uses all capital letters.',
          'Use normal sentence case for the title.',
          POLICY_SOURCES.guidance,
        ),
      )
    }
  }

  if (!body) {
    findings.push(
      finding(
        'CAP-BODY-EMPTY',
        'Draft readiness',
        'correction',
        'Write a caption before approving.',
        'Generate a caption or write one from the approved facts.',
        POLICY_SOURCES.guidance,
      ),
    )
  } else {
    if (body.length < 120) {
      findings.push(
        finding(
          'CAP-BODY-LENGTH-MIN',
          'Draft readiness',
          'review',
          'The caption is very short. It is ' + body.length + ' characters.',
          'Add one useful sentence from an approved fact or a clear next step.',
          POLICY_SOURCES.guidance,
        ),
      )
    }
    if (body.length > 1500) {
      findings.push(
        finding(
          'CAP-BODY-LENGTH-MAX',
          'Draft readiness',
          'correction',
          'The caption is ' + body.length + ' characters. Google updates allow up to 1,500.',
          'Shorten the caption below 1,500 characters.',
          POLICY_SOURCES.guidance,
        ),
      )
    }
    const paras = paragraphs(body)
    if (paras.length > 5) {
      findings.push(
        finding(
          'CAP-BODY-PARAGRAPHS',
          'Draft readiness',
          'review',
          'The caption uses ' + paras.length + ' paragraphs.',
          'Group the text into two to four short paragraphs.',
          POLICY_SOURCES.guidance,
        ),
      )
    }
    const upper = body.match(/\b[A-Z]{4,}\b/g) || []
    const allowedCaps = new Set(['HVAC', 'FAQ', 'USA', 'EPA', 'NATE', 'BBB'])
    const badCaps = upper.filter((w) => !allowedCaps.has(w))
    if (badCaps.length) {
      findings.push(
        finding(
          'CAP-CAPS',
          'Truth and quality',
          'review',
          'Some words use all capital letters: ' + [...new Set(badCaps)].slice(0, 4).join(', ') + '.',
          'Use normal sentence case.',
          POLICY_SOURCES.guidance,
        ),
      )
    }
    if ((body.match(/!/g) || []).length > 2) {
      findings.push(
        finding(
          'CAP-PUNCTUATION',
          'Truth and quality',
          'review',
          'The caption uses more than two exclamation marks.',
          'Use at most one exclamation mark and prefer a period.',
          POLICY_SOURCES.guidance,
        ),
      )
    }
    const sentences = sentenceList(body)
    const seenSentences = new Set<string>()
    const dup = new Set<string>()
    for (const s of sentences) {
      const key = normalizeForCompare(s)
      if (key.length < 12) continue
      if (seenSentences.has(key)) dup.add(s)
      seenSentences.add(key)
    }
    if (dup.size) {
      findings.push(
        finding(
          'CAP-REPEAT-SENTENCE',
          'Truth and quality',
          'review',
          'A sentence repeats inside the caption.',
          'Remove the repeated sentence.',
          POLICY_SOURCES.guidance,
        ),
      )
    }
    if (ctx.briefKeyword && ctx.briefKeyword.trim().length >= 4) {
      const kw = ctx.briefKeyword.trim().toLowerCase()
      const count = body.toLowerCase().split(kw).length - 1
      if (count > 4) {
        findings.push(
          finding(
            'CAP-KEYWORD-STUFFING',
            'Truth and quality',
            'review',
            'The focus keyword appears ' + count + ' times.',
            'Use the focus keyword once or twice and write naturally.',
            POLICY_SOURCES.guidance,
          ),
        )
      }
    }
  }

  const combined = [title, body].filter(Boolean).join('\n')
  const allTextCorpus = corpusFor(active)
  const activeDigits = new Set(
    active.flatMap((f) => [digitKey(f.value), digitKey(f.sourceExcerpt || '')]).filter(Boolean),
  )

  const phoneMatches = [...combined.matchAll(PHONE_RE)].map((m) => m[0].trim())
  if (strict) {
    if (phoneMatches.length) {
      findings.push(
        finding(
          'CAP-CONTACT-PHONE',
          'Contact and category',
          'correction',
          'Phone numbers are not allowed in caption text in strict mode.',
          'Remove the phone number and use the Call now button with the profile number.',
          POLICY_SOURCES.contact,
        ),
      )
    }
    if (EMAIL_RE.test(combined)) {
      findings.push(
        finding(
          'CAP-CONTACT-EMAIL',
          'Contact and category',
          'correction',
          'Email addresses are not allowed in caption text in strict mode.',
          'Remove the email address and use a contact page through the button.',
          POLICY_SOURCES.contact,
        ),
      )
    }
    EMAIL_RE.lastIndex = 0
    const handles = [...combined.matchAll(HANDLE_RE)].map((m) => m[0])
    if (handles.length) {
      findings.push(
        finding(
          'CAP-CONTACT-HANDLE',
          'Contact and category',
          'review',
          'Social handles are in the caption text.',
          'Remove handle text and link to an approved page instead.',
          POLICY_SOURCES.contact,
        ),
      )
    }
  } else {
    for (const phone of phoneMatches) {
      const digits = digitKey(phone)
      if (digits.length >= 7 && !activeDigits.has(digits)) {
        findings.push(
          finding(
            'CAP-CONTACT-UNVERIFIED',
            'Contact and category',
            'correction',
            'This phone number is not backed by an approved fact: ' + phone + '.',
            'Approve a phone fact or remove the number from the caption.',
            POLICY_SOURCES.contact,
          ),
        )
      }
    }
    for (const m of combined.matchAll(EMAIL_RE)) {
      const email = m[0].toLowerCase()
      if (!allTextCorpus.includes(email)) {
        findings.push(
          finding(
            'CAP-CONTACT-UNVERIFIED',
            'Contact and category',
            'correction',
            'This email address is not backed by an approved fact: ' + email + '.',
            'Approve a contact fact or remove the email address.',
            POLICY_SOURCES.contact,
          ),
        )
      }
    }
  }
  PHONE_RE.lastIndex = 0
  HANDLE_RE.lastIndex = 0

  // Caption evidence checks, including the title.
  findings.push(...evidenceFindings(combined, facts, today))

  if (draft.missingFacts && draft.missingFacts.length) {
    findings.push(
      finding(
        'CAP-EVIDENCE-GAP',
        'Truth and quality',
        'correction',
        'Missing approved evidence: ' + draft.missingFacts.join(' '),
        'Open Verified facts, approve or add the missing detail, then generate the caption again.',
        POLICY_SOURCES.guidance,
      ),
    )
  }

  const sources = (draft.factIds || []).map((id) => {
    const fact = facts.find((f) => f.id === id)
    return { id, fact, state: factState(fact, today) }
  })
  if (!draft.factIds || !draft.factIds.length) {
    findings.push(
      finding(
        'CAP-FACT-NONE',
        'Truth and quality',
        'review',
        'No approved fact is linked to this draft.',
        'Use an approved fact in the caption or link one from Verified facts.',
        POLICY_SOURCES.guidance,
      ),
    )
  }
  for (const s of sources) {
    if (s.state === 'active') continue
    if (s.state === 'expired') {
      findings.push(
        finding(
          'CAP-FACT-EXPIRED',
          'Truth and quality',
          'correction',
          'A cited fact has expired: ' + (s.fact?.value || s.id) + '.',
          'Approve current wording in Verified facts, then regenerate the caption.',
          POLICY_SOURCES.guidance,
        ),
      )
    } else {
      findings.push(
        finding(
          'CAP-FACT-NOT-APPROVED',
          'Truth and quality',
          'correction',
          'A cited fact is no longer approved or is missing: ' + (s.fact?.value || s.id) + '.',
          'Review the fact in Verified facts or remove the claim from the draft.',
          POLICY_SOURCES.guidance,
        ),
      )
    }
  }
  // Type and CTA checks.
  const validTarget = safeExternalUrl(draft.targetUrl)
  if (!validTarget) {
    findings.push(
      finding(
        'CAP-TARGET-URL',
        'Type and CTA',
        'correction',
        'The target page needs a complete HTTP or HTTPS link.',
        'Choose a plan with a valid target page or update the plan link.',
        POLICY_SOURCES.types,
      ),
    )
  }
  const approvedUrls = new Set(
    active
      .flatMap((f) => [f.url, f.sourceUrl])
      .filter((u): u is string => !!u)
      .map(normalizeUrl),
  )
  if (
    validTarget &&
    ctx.requireDestinationFacts !== false &&
    !approvedUrls.has(normalizeUrl(validTarget))
  ) {
    findings.push(
      finding(
        'CAP-TARGET-UNVERIFIED',
        'Truth and quality',
        'review',
        'The target page is not backed by an approved page fact.',
        'Approve a page fact for this link in Verified facts or confirm the destination.',
        POLICY_SOURCES.types,
      ),
    )
  }
  if (draft.cta === 'Call now') {
    if (draft.ctaUrl) {
      findings.push(
        finding(
          'CAP-CTA-CALL-LINK',
          'Type and CTA',
          'correction',
          'Call now must not have a CTA link.',
          'Leave the CTA link empty. Call now dials the verified phone on the profile.',
          POLICY_SOURCES.types,
        ),
      )
    }
    const approvedPhones = active.filter((f) => f.kind === 'phone')
    const profileDigits = digitKey(ctx.profilePhone || '')
    if (!approvedPhones.length) {
      findings.push(
        finding(
          'CAP-CTA-PHONE',
          'Contact and category',
          'review',
          'Call now dials the profile phone, but no phone fact is approved.',
          'Approve the phone number in Verified facts so the CTA is confirmed.',
          POLICY_SOURCES.contact,
        ),
      )
    } else if (profileDigits && !approvedPhones.some((f) => digitKey(f.value) === profileDigits)) {
      findings.push(
        finding(
          'CAP-CTA-PHONE-MISMATCH',
          'Contact and category',
          'correction',
          'Call now will dial the profile phone, which does not match an approved phone fact.',
          'Approve the correct phone fact or update the profile phone.',
          POLICY_SOURCES.contact,
        ),
      )
    }
  } else {
    const validCta = safeExternalUrl(draft.ctaUrl || '')
    if (!validCta) {
      findings.push(
        finding(
          'CAP-CTA-LINK',
          'Type and CTA',
          'correction',
          'The ' + (draft.cta || 'selected') + ' button needs a complete HTTP or HTTPS link.',
          'Regenerate the plan or attach an approved destination page.',
          POLICY_SOURCES.types,
        ),
      )
    } else if (ctx.requireDestinationFacts !== false && !approvedUrls.has(normalizeUrl(validCta))) {
      findings.push(
        finding(
          'CAP-CTA-DEST-UNVERIFIED',
          'Type and CTA',
          'review',
          'The CTA link is not backed by an approved page fact.',
          'Approve a page fact for this CTA destination in Verified facts or confirm the link.',
          POLICY_SOURCES.types,
        ),
      )
    }
  }

  const counts = {
    correction: findings.filter((f) => f.severity === 'correction').length,
    review: findings.filter((f) => f.severity === 'review').length,
  }
  const status: PolicyStatus = counts.correction
    ? 'Needs correction'
    : counts.review
      ? 'Needs review'
      : 'Ready for editor'
  return { status, findings, sources, counts, characterCount: body.length }
}
