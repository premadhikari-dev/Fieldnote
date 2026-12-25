import type { DraftVariants, Profile, VerifiedFact, Brief } from '../types'
import { activeFacts, factSentence, todayIso } from '../facts/facts'
import { overlapScore, sanitizeSentenceTitle, tokens } from './text'

export interface GenerateCaptionInput {
  brief: Pick<
    Brief,
    | 'title'
    | 'keyword'
    | 'secondary'
    | 'variation'
    | 'intent'
    | 'recurrence'
    | 'focus'
    | 'angle'
    | 'targetLabel'
    | 'targetUrl'
    | 'cta'
    | 'ctaUrl'
    | 'visual'
  >
  profile: Pick<Profile, 'name' | 'tableName'>
  facts: VerifiedFact[]
  variants?: DraftVariants
  today?: string
}

export interface GeneratedCaption {
  ok: boolean
  title: string
  body: string
  factIds: string[]
  missingFacts: string[]
  cta: string
  ctaUrl: string | null
  targetLabel: string
  targetUrl: string
  visualBrief: string
  generatedBy: 'template'
  variants: DraftVariants
}

function stripEnd(value: string): string {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/, '')
}

function ctaSentence(cta: string): string {
  if (cta === 'Call now') return 'Call now if you would like help with the next step.'
  if (cta === 'Book') return 'Use the Book button when you are ready to schedule.'
  if (cta === 'Learn more') return 'Use the Learn more button for the full details.'
  if (cta === 'Sign up') return 'Use the Sign up button to get started.'
  return 'Use the button below to take the next step.'
}

const HOOKS: Record<string, Array<(c: { svc: string; biz: string }) => string>> = {
  tips: [
    (c) => 'Wondering when to schedule ' + c.svc + '?',
    (c) => 'Have a question about ' + c.svc + '?',
    (c) => 'Looking for a simple way to think about ' + c.svc + '?',
    (c) => 'Planning ahead for ' + c.svc + '?',
  ],
  service: [
    (c) => 'Need help with ' + c.svc + '?',
    (c) => 'Looking for ' + c.svc + '?',
    (c) => 'Have a question about ' + c.svc + '?',
    (c) => 'Ready to ask about ' + c.svc + '?',
  ],
  local: [
    (c) => 'Looking for local help with ' + c.svc + '?',
    (c) => 'Want to know who to call for ' + c.svc + '?',
    (c) => 'Searching for ' + c.svc + '?',
    (c) => 'Here is a local team to ask about ' + c.svc + '.',
  ],
  seasonal: [
    () => 'Getting ready for the season?',
    () => 'Planning ahead this season?',
    () => 'Making your seasonal to do list?',
    (c) => 'Thinking about ' + c.svc + ' this season?',
  ],
  event: [
    () => 'Making plans for the season?',
    () => 'Getting ready for a busier home?',
    (c) => 'Have ' + c.svc + ' on your list before guests arrive?',
    (c) => 'Planning ahead for ' + c.svc + '?',
  ],
  generic: [
    (c) => 'Here is a quick update from ' + c.biz + '.',
    (c) => 'Sharing a quick reminder about ' + c.svc + '.',
    (c) => 'Here is a quick note about ' + c.svc + '.',
    () => 'Here is what is on our mind this week.',
  ],
  offer: [
    (c) => 'Here is the latest from ' + c.biz + '.',
    () => 'Looking for a current offer?',
    (c) => 'Have you checked the latest from ' + c.biz + '?',
    () => 'A quick update on current offers.',
  ],
}

const ANGLES: Record<string, Array<(c: { svc: string; biz: string }) => string>> = {
  tips: [
    (c) =>
      'A good first step is to ask what the visit includes before you book ' +
      c.svc +
      ' with ' +
      c.biz +
      '.',
    (c) => 'Before you book, ask which details matter most for your home and how the appointment works.',
    (c) =>
      'A simple place to start is a quick question about what ' +
      c.svc +
      ' covers and what happens next.',
  ],
  service: [
    (c) => 'Our team at ' + c.biz + ' can help with ' + c.svc + '.',
    (c) => 'If ' + c.svc + ' is on your list, start with a quick conversation with ' + c.biz + '.',
    (c) => 'Ask about ' + c.svc + ' and we will explain the next step.',
  ],
  local: [
    (c) => 'Our team at ' + c.biz + ' is here to help with ' + c.svc + '.',
    (c) => 'Ask ' + c.biz + ' about ' + c.svc + ' and what the visit includes.',
    (c) => 'Here is a simple way to start. Tell us what you need and ask about ' + c.svc + '.',
  ],
  seasonal: [
    (c) => 'If ' + c.svc + ' is on your list, our team at ' + c.biz + ' can help.',
    (c) => 'A quick check now can make the season easier. Ask ' + c.biz + ' about ' + c.svc + '.',
    (c) => 'Make room in your plans for ' + c.svc + ' with ' + c.biz + '.',
  ],
  event: [
    (c) => 'If you are planning around a gathering or busy week, ask ' + c.biz + ' about ' + c.svc + '.',
    (c) => 'Before the calendar fills up, ask whether ' + c.svc + ' fits your plans.',
    (c) =>
      'A little planning goes a long way. Ask ' +
      c.biz +
      ' about ' +
      c.svc +
      ' before the busy stretch.',
  ],
  generic: [
    (c) => 'Ask about ' + c.svc + ' with our team at ' + c.biz + '.',
    (c) => 'Our team at ' + c.biz + ' is ready to answer questions about ' + c.svc + '.',
    (c) => 'If you have been meaning to ask about ' + c.svc + ', start here.',
  ],
  offer: [
    () => 'See the linked page for the details before you book.',
    () => 'Check the details on the linked page and confirm they fit what you need.',
    () => 'Take a look at the details and ask if you have a question.',
  ],
}

function briefKind(brief: GenerateCaptionInput['brief']): string {
  const v = String(brief.variation || '').toLowerCase()
  const kw = String(brief.keyword || '').toLowerCase()
  const isOffer =
    /sale|discount|deal|offer|promo/.test(v) ||
    /\b(specials?|offers?|discounts?|coupons?|deals?|financing|free (?:estimates?|audits?))\b/.test(kw)
  if (isOffer) return 'offer'
  if (v.includes('local spotlight') || brief.intent === 'Local') return 'local'
  if (brief.intent === 'Event' || v.includes('event')) return 'event'
  if (v.includes('tips') || v.includes('faq') || brief.intent === 'Informational') return 'tips'
  if (v.includes('service')) return 'service'
  if (brief.recurrence === 'Seasonal' || v.includes('seasonal')) return 'seasonal'
  return 'generic'
}

export function generateCaption(input: GenerateCaptionInput): GeneratedCaption {
  const brief = input.brief
  const profile = input.profile
  const today = input.today || todayIso()
  const variants: DraftVariants = {
    opening: Math.max(0, Number(input.variants?.opening) || 0),
    angle: Math.max(0, Number(input.variants?.angle) || 0),
    shorten: !!input.variants?.shorten,
  }
  const biz = String(profile.tableName || profile.name || 'our team')
  const title = sanitizeSentenceTitle(brief.title, 'A local update from ' + biz)
  const active = activeFacts(input.facts, today)
  const kind = briefKind(brief)
  const briefTokens = tokens(
    [
      brief.keyword,
      brief.targetLabel,
      brief.title,
      brief.focus,
      brief.angle,
      ...(brief.secondary || []),
    ].join(' '),
  )
  const keywordTokens = tokens(brief.keyword || '')
  const normalizedTarget = String(brief.targetUrl || '')
    .replace(/\/+$/, '')
    .toLowerCase()
  const score = (f: VerifiedFact) => {
    const factTokens = tokens([f.value, f.label || '', f.kind].join(' '))
    let s = overlapScore(factTokens, briefTokens)
    s += overlapScore(tokens(f.value), keywordTokens) * 2
    if (f.url && String(f.url).replace(/\/+$/, '').toLowerCase() === normalizedTarget) s += 4
    return s
  }
  const sorted = (list: VerifiedFact[]) => list.slice().sort((a, b) => score(b) - score(a))
  const missingFacts: string[] = []
  const used = new Map<string, VerifiedFact>()
  const use = (fact: VerifiedFact) => {
    used.set(fact.id, fact)
    return fact
  }

  const textHook = (fact: VerifiedFact) => factSentence(fact.value)
  const offerPool = sorted(active.filter((f) => f.kind === 'offer'))
  const servicePool = sorted(active.filter((f) => f.kind === 'service'))
  const detailPool = sorted(
    active.filter((f) => ['credential', 'differentiator', 'process', 'seasonal'].includes(f.kind)),
  )
  const areaPool = sorted(active.filter((f) => f.kind === 'service_area'))

  const fallback: GeneratedCaption = {
    ok: false,
    title,
    body: '',
    factIds: [],
    missingFacts,
    cta: brief.cta,
    ctaUrl: brief.ctaUrl ?? null,
    targetLabel: brief.targetLabel,
    targetUrl: brief.targetUrl,
    visualBrief: brief.visual || '',
    generatedBy: 'template',
    variants,
  }

  if (kind === 'offer') {
    const offer = offerPool[0]
    if (!offer) {
      missingFacts.push('Approved offer or promotion fact with current terms')
      return fallback
    }
  } else if (!servicePool.length) {
    missingFacts.push('Approved service fact')
    return fallback
  }

  const hooks = HOOKS[kind] || HOOKS.generic
  const angles = ANGLES[kind] || ANGLES.generic
  const hookIdx = (variants.opening + variants.angle) % hooks.length
  const angleIdx = variants.angle % angles.length

  const paragraphsOut: string[] = []
  let hook = ''
  let angleLine = ''
  let detailLine = ''
  let areaLine = ''

  if (kind === 'offer') {
    const offer = use(offerPool[0])
    const offerLine = textHook(offer)
    hook = hooks[hookIdx]({ svc: '', biz })
    angleLine = angles[angleIdx]({ svc: '', biz })
    const detail = detailPool.find((f) => f.id !== offer.id)
    if (detail && !variants.shorten) {
      use(detail)
      detailLine = textHook(detail)
    }
    const area = areaPool[0]
    if (area && !variants.shorten) {
      use(area)
      areaLine = 'Serving ' + stripEnd(area.value) + '.'
    }
    if (variants.shorten) {
      paragraphsOut.push(hook + ' ' + offerLine)
      paragraphsOut.push(ctaSentence(brief.cta))
    } else {
      paragraphsOut.push(hook)
      paragraphsOut.push([offerLine, angleLine, detailLine, areaLine].filter(Boolean).join(' '))
      paragraphsOut.push(ctaSentence(brief.cta))
    }
  } else {
    const primary = use(servicePool[0])
    const svc = stripEnd(primary.value)
    hook = hooks[hookIdx]({ svc, biz })
    angleLine = angles[angleIdx]({ svc, biz })
    const detail = detailPool.find((f) => f.id !== primary.id)
    const area = areaPool.find((f) => f.id !== primary.id)
    if (variants.shorten) {
      if (area) {
        use(area)
        areaLine = 'Serving ' + stripEnd(area.value) + '.'
      }
      paragraphsOut.push(hook)
      paragraphsOut.push([angleLine, areaLine].filter(Boolean).join(' '))
      paragraphsOut.push(ctaSentence(brief.cta))
    } else {
      if (detail) {
        use(detail)
        detailLine = textHook(detail)
      }
      if (area) {
        use(area)
        areaLine = 'Serving ' + stripEnd(area.value) + '.'
      }
      paragraphsOut.push(hook)
      paragraphsOut.push([angleLine, detailLine, areaLine].filter(Boolean).join(' '))
      paragraphsOut.push(ctaSentence(brief.cta))
    }
  }

  const body = paragraphsOut
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n')
  const factIds = [...used.keys()]
  return {
    ...fallback,
    ok: !!body && factIds.length > 0,
    body,
    factIds,
  }
}

export function variantAction(
  variants: DraftVariants | undefined,
  action: 'opening' | 'angle' | 'shorten',
): DraftVariants {
  const base: DraftVariants = {
    opening: Math.max(0, Number(variants?.opening) || 0),
    angle: Math.max(0, Number(variants?.angle) || 0),
    shorten: !!variants?.shorten,
  }
  if (action === 'opening') return { ...base, opening: base.opening + 1 }
  if (action === 'angle') return { ...base, angle: base.angle + 1, opening: base.opening + 1 }
  return { ...base, shorten: true, opening: base.opening + 1 }
}
