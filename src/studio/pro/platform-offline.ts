import { activeFacts, todayIso, type VerifiedFact } from '../../evidence/facts'
import type { Business } from '../source'
import { fit } from '../channels'
import type {
  Deliverable,
  OfflineEngineInput,
  SeoBrief,
  SlideItem,
} from './types'
import {
  cleanPunctuation,
  cleanText,
  createId,
  endSentence,
  nowIso,
  safeHttpUrl,
  tokensOf,
  uniqueList,
} from './util'
import { citedFactIds } from './knowledge'

export const MEDIUM_CANONICAL_STEPS = [
  'Open your draft on Medium web, or visit your story page, click the three-dot button in the top-right corner and choose Edit story.',
  'In edit mode, click the three-dot button in the top-right corner of the page.',
  'From the drop-down menu, click More settings.',
  'Scroll down to Advanced Settings and select This story was originally published elsewhere.',
  'Enter your canonical link and click Save canonical link, then click Publish so the change goes live.',
]

export const MEDIUM_CANONICAL_NOTE =
  'Only the story author can set a canonical link and it must be done on the web before you publish the changes. After publishing, open View page source and search for canonical to confirm.'

export const MEDIUM_IMPORT_STEPS = [
  'On your Medium homepage on the web, click Stories in the left rail menu.',
  'Click Import a story in the top-right corner.',
  'Paste the URL of the published story you own and click Import.',
  'Click See your story, then edit as needed and click Publish.',
]

export const SLIDESHARE_UPLOAD_NOTICE =
  'As of October 6, 2026, the official Scribd help page states: "Slideshare presentation uploads are unavailable right now." It adds that previously uploaded presentations are unaffected and that the listed steps will work once uploads are back. Check site status before planning a manual upload.'

export const LINKEDIN_EXPORT_NOTE =
  'Export produces slide-by-slide content and a print-ready HTML file. Open the HTML file in your browser and use Print, then Save as PDF, to create the file manually. LinkedIn document uploads support PPT, PPTX, DOC, DOCX and PDF up to 100 MB and 300 pages. Visual line breaks after LinkedIn processes your PDF can differ from browser preview.'

export const GBP_TOPICS = {
  update: 'STANDARD',
  offer: 'OFFER',
  event: 'EVENT',
} as const

export const CTA_TYPES = ['LEARN_MORE', 'BOOK', 'ORDER', 'SHOP', 'SIGN_UP', 'CALL'] as const

const PRONOUN_RE = /\b(?:we|our|ours|us|you|your|yours)\b/i
const PHONE_RE = /(?:\+\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s])\d{3}[-.\s]\d{4}\b/

function withoutTrailingPeriod(value: string): string {
  return cleanText(value).replace(/[.!?]+$/, '')
}

const overlapScore = (fact: VerifiedFact, queryTokens: Set<string>) => {
  if (!queryTokens.size) return 0
  const fTokens = new Set(tokensOf(fact.value))
  let score = 0
  for (const t of fTokens) if (queryTokens.has(t)) score += 2
  if (fact.kind === 'process' || fact.kind === 'differentiator' || fact.kind === 'service') score += 1
  return score
}

// Choose facts relevant to the topic. Offset and stride both vary by channel so sibling
// channels receive different subsets and orderings instead of the same fact block.
export function selectFactsForAngle(
  facts: VerifiedFact[],
  seo: SeoBrief,
  angleSeed: number,
  limit = 5,
  today: string = todayIso(),
  stride = 1,
): VerifiedFact[] {
  const active = activeFacts(facts, today).filter((f) => f.kind !== 'offer')
  const qTokens = new Set(tokensOf(seo.primaryKeyword + ' ' + seo.seedTopic + ' ' + seo.goal))
  const scored = active
    .map((f, i) => ({ f, score: overlapScore(f, qTokens), i }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
  const pool = scored.map((s) => s.f)
  const n = pool.length
  if (!n) return []
  const step = Math.max(1, Math.abs(stride))
  const order: VerifiedFact[] = []
  const visited = new Array<boolean>(n).fill(false)
  let cur = (((angleSeed % n) + n) % n)
  let guard = 0
  while (order.length < n && guard < n * (step + 1) + n * 2) {
    if (!visited[cur]) {
      visited[cur] = true
      order.push(pool[cur])
    }
    cur = (cur + step) % n
    guard++
  }
  for (let j = 0; j < n; j++) if (!visited[j]) order.push(pool[j])

  const picked: VerifiedFact[] = []
  const seenKinds = new Set<string>()
  for (const pass of [0, 1]) {
    for (const f of order) {
      if (picked.length >= limit) break
      if (picked.includes(f)) continue
      if (pass === 0 && seenKinds.has(f.kind)) continue
      seenKinds.add(f.kind)
      picked.push(f)
    }
  }
  return picked
}

function targetUrlFor(input: OfflineEngineInput): string {
  const candidates = [
    input.targetUrl,
    input.metaOverrides?.linkUrl,
    input.metaOverrides?.ctaUrl,
    input.seo.targetPageUrl,
    input.seo.canonicalUrl,
    input.business.site,
  ]
  for (const c of candidates) {
    if (typeof c === 'string' && safeHttpUrl(c)) return safeHttpUrl(c)!
  }
  return ''
}

function topicLabel(seo: SeoBrief): string {
  return cleanText(seo.primaryKeyword || seo.seedTopic || 'this topic')
}

function sentenceCase(s: string): string {
  const t = cleanText(s)
  return t ? t[0].toUpperCase() + t.slice(1) : ''
}

function lowerFirst(s: string): string {
  const t = cleanText(s)
  return t ? t[0].toLowerCase() + t.slice(1) : ''
}

function tagCandidates(seo: SeoBrief, maxLen = 32, extraSeeds: string[] = []): string[] {
  const kwWords = tokensOf(seo.primaryKeyword).filter((w) => w.length >= 3)
  const bigrams: string[] = []
  for (let i = 0; i < kwWords.length - 1; i++) bigrams.push(`${kwWords[i]} ${kwWords[i + 1]}`)
  const raw = [
    seo.primaryKeyword,
    ...seo.secondaryKeywords,
    topicLabel(seo),
    ...seo.entities.slice(0, 3),
    ...bigrams,
    ...extraSeeds,
    seo.intent ? `${seo.intent} guide` : '',
    'planning notes',
    'buyer checklist',
  ]
    .map((s) => cleanText(s).toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 3 && s.length <= maxLen)
  return uniqueList(raw, 8)
}

function rotatePool(pool: string[], seed: number, count?: number): string[] {
  const out: string[] = []
  if (!pool.length) return out
  for (let i = 0; i < pool.length; i++) out.push(pool[((i + seed) % pool.length + pool.length) % pool.length])
  return typeof count === 'number' ? out.slice(0, count) : out
}

function cleanGbpBody(text: string): string {
  return cleanPunctuation(text)
    .replace(
      /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200b-\u200f\ufe0e\ufe0f\u2060\ufeff]/gu,
      '',
    )
    .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, '$1')
    .replace(/\*\*/g, '')
}

function leadFactSentence(fact: VerifiedFact | undefined): string {
  if (!fact) return ''
  return endSentence(fact.value)
}

function composeBaseDeliverable(
  input: OfflineEngineInput,
  fields: Omit<Deliverable, 'id' | 'createdAt' | 'updatedAt' | 'factIds' | 'hypothesisNotes'> & {
    factIds?: string[]
    hypothesisNotes?: string[]
  },
): Deliverable {
  const now = input.now || nowIso()
  const today = input.today || todayIso()
  const active = activeFacts(input.facts, today)
  const textToMatch = [
    fields.title,
    fields.body,
    fields.meta.caption || '',
    fields.meta.searchDescription || '',
    fields.meta.subtitle || '',
    (fields.meta.slides || []).map((s) => s.heading + ' ' + s.point).join(' '),
  ].join('\n')
  const ids = fields.factIds?.length
    ? fields.factIds
    : citedFactIds(textToMatch, active, today)
  return {
    ...fields,
    title: cleanPunctuation(fields.title),
    body: cleanPunctuation(fields.body),
    keyword: cleanText(fields.keyword),
    tags: fields.tags.map((t) => cleanText(t).replace(/[—–;]/g, '')).filter(Boolean),
    meta: cleanMeta(fields.meta),
    factIds: ids,
    hypothesisNotes: fields.hypothesisNotes?.length
      ? fields.hypothesisNotes
      : [
          'Built offline from deterministic channel templates and active approved facts only. Review tone and add any first-hand detail before publishing.',
        ],
    id: createId('dlv'),
    createdAt: now,
    updatedAt: now,
  }
}

function cleanMeta(meta: Deliverable['meta']): Deliverable['meta'] {
  const out: Deliverable['meta'] = { ...meta }
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === 'string') out[k] = cleanPunctuation(v)
  }
  if (out.slides)
    out.slides = out.slides.map((s) => ({
      heading: cleanPunctuation(s.heading),
      point: cleanPunctuation(s.point),
      ...(s.notes ? { notes: cleanPunctuation(s.notes) } : {}),
    }))
  return out
}

// Platform-specific pools. No sentence is shared verbatim across different platforms, which
// keeps cross-channel shingle overlap genuinely low while each channel keeps its own rhythm.
function gbpLocalLines(kw: string, area: string, seed: number): string[] {
  const near = area ? ` near ${area}` : ' locally'
  const pool = [
    `Neighbors${near} often tell us they wish they had known what to prepare before booking time for ${lowerFirst(kw)}.`,
    `A short visit to the website shows how the process runs from the first conversation to the final follow-up.`,
    `Bring your questions with you when you reach out so the team can point you toward a sensible starting point.`,
    `Clear timing expectations make visits easier to plan around work, family schedules and everything else on the calendar.`,
    `Small details like available dates, preparation steps and follow-up care are worth confirming before you commit.`,
    `People comparing local choices can start by listing what matters most on a single note and checking each item off.`,
    `The team keeps communication straightforward, with practical answers instead of vague promises or rushed guesses.`,
    `Wondering where to begin with ${lowerFirst(kw)}? Start by reading the service overview on the website at your own pace.`,
    `Planning ahead leaves room for questions, adjustments and unhurried decisions instead of last-minute scrambling.`,
    `Every request starts with listening carefully to what you want to happen and what constraints matter most to you.`,
    `Current details about appointments and scope are kept on the website so you can check them whenever it suits you.`,
    `A quick message or call before you travel can confirm what to bring and how much time to set aside.`,
  ]
  return rotatePool(pool, seed)
}

function blogGuidanceLines(topic: string, area: string, seed: number): string[] {
  const local = area ? ` in ${area}` : ''
  const pool = [
    `Most disappointing outcomes with ${lowerFirst(topic)} trace back to an unclear starting brief rather than a lack of effort later on.`,
    `Before comparing providers${local}, write down who will use the result, how often it will be used and which constraints cannot bend.`,
    `Measurements, rough dimensions and photographs taken on your phone give any provider something concrete to react to.`,
    `A sensible timeline leaves breathing room between stages, because rushing the middle of a project usually creates rework at the end.`,
    `Ask what is included in the base scope and what counts as an addition, then get those boundaries written down in plain language.`,
    `Two options that look nearly identical on paper can feel completely different to live with once daily routines come into play.`,
    `Think about maintenance before you fall in love with an option, since cleaning habits and wear patterns shape long-term satisfaction.`,
    `Lead times are worth confirming early, especially when materials, finishes or custom sizing affect how quickly work can move forward.`,
    `If a detail sounds vague, ask for a concrete example of what that step looks like in a typical week for customers like you.`,
    `Bringing one reference you admire and one you dislike is more helpful than a page of adjectives like modern or nice.`,
    `Changes happen on real projects, so it helps to know up front how adjustments to scope, sizing or timing are handled.`,
    `Care instructions are easiest to follow when they are simple enough to remember on an ordinary busy morning.`,
    `Tradeoffs are normal. Choosing durability over delicate detail or flexibility over speed simply means deciding which priority leads.`,
    `Local conditions${local} such as space, access and scheduling windows shape what a workable plan looks like on the ground.`,
    `Take notes during your first conversation and compare them against the written summary you receive afterward to catch gaps early.`,
    `The goal is not to find a flawless option on paper, but a well-matched one whose tradeoffs you understand and accept.`,
  ]
  return rotatePool(pool, seed)
}

function mediumEssayPool(topic: string, area: string, seed: number): string[] {
  const local = area ? ` for people living in ${area}` : ''
  const pool = [
    `We tend to talk about ${lowerFirst(topic)} as if the hard part is picking a winner from a lineup of similar-looking choices. Usually the hard part happens earlier, while our assumptions are still invisible.`,
    `Appearance wins the first glance. Fit is what you notice on an ordinary Tuesday months later, when nobody is admiring the photos and the thing simply has to work in your life.`,
    `There is a quiet trap in treating every extra feature as added value. An extra only earns its place when it solves a problem you genuinely have rather than a problem a brochure imagines for you.`,
    `Vague briefs are expensive in ways that never show up on a receipt. They show up as second visits, awkward compromises and the slow realization that two people pictured different outcomes.`,
    `Constraints feel like annoyances until you name them. A fixed schedule, a narrow doorway or a strict care routine is not an obstacle to good work, it is the information good work depends on.`,
    `Popularity is a noisy signal when your situation is specific. What worked for someone with different space, different habits and different priorities tells you surprisingly little about your own next move.`,
    `Good preparation rarely looks impressive on social media. It looks like a short list, honest measurements and a calendar that does not pretend you have more spare hours than you do.`,
    `The most revealing conversations happen when you describe an ordinary week instead of an ideal one. How something fits into a rushed morning says more than how it looks in a staged photo.`,
    `Tradeoffs become easier to live with the moment you say them out loud. Pretending there are no tradeoffs is how people end up surprised by choices they technically approved.`,
    `Local routines matter more than generic advice admits${local}. Space, weather, traffic and habits all quietly rewrite what a sensible decision looks like.`,
    `When you strip ${lowerFirst(topic)} back to essentials, only a few questions remain. Does it suit how I live, do I understand the process, and can I care for the result without resentment?`,
    `Slowing a decision down by one conversation is rarely wasted time. It is the simplest correction available before materials are ordered and calendars fill up.`,
  ]
  return rotatePool(pool, seed)
}

function substackLetterPool(kw: string, seed: number): string[] {
  const pool = [
    `Thanks for opening this note. Lately a familiar question keeps coming up around ${lowerFirst(kw)}, and it deserves a calmer, more practical answer than a pushy pitch.`,
    `Most people do not need more tabs open in their browser. They need one clear way to sort what matters from what merely catches the eye.`,
    `Here is the thread worth pulling on: start with the situation you actually have, not the situation a polished example assumes you have.`,
    `A written list of priorities does quiet work behind the scenes. It keeps a friendly conversation from drifting into decisions you did not mean to make.`,
    `It helps to separate what you know from what you are assuming. Halfway through any project is an awkward time to discover that distinction.`,
    `Timing questions feel awkward to ask early, yet they are often the ones that save the most stress later on.`,
    `Small details about preparation and care rarely fit into a headline, but they are usually what readers write back about afterward.`,
    `If you take one habit from this letter, let it be asking how changes are handled before you need to make one.`,
    `Clarity is kinder than hype. When expectations are stated plainly, both sides of a conversation can relax a little.`,
    `You do not have to decide everything today. Gathering the right details is already meaningful progress.`,
    `Next time you compare two paths, try judging them against your busiest week rather than your most spacious weekend.`,
    `Keep a short note of the questions this raises for you, and bring it along when you reach out to any provider.`,
  ]
  return rotatePool(pool, seed)
}

function linkedInCaptionPool(topic: string, area: string, seed: number): string[] {
  const local = area ? ` in ${area}` : ''
  const pool = [
    `Most friction in ${lowerFirst(topic)} projects starts before anyone opens a calendar. It starts with unstated assumptions that everyone assumes are shared.`,
    `Teams and customers rarely disagree on the goal. They disagree on scope, timing and what "finished" should look like on delivery day.`,
    `A simple habit changes the quality of the conversation: write the constraints down before you discuss options, not after.`,
    `Three things belong on every early brief: fixed constraints, flexible preferences and the single tradeoff you are willing to make.`,
    `When scope is clear, comparisons get shorter and far more useful for everyone involved.`,
    `Decision makers do not need louder claims. They need cleaner framing and questions they can act on this week.`,
    `In our work${local}, the shortest path to alignment has almost always been a more specific brief.`,
    `The practical takeaway is straightforward. Replace adjectives with examples and replace guesses with written priorities.`,
    `That shift makes handoffs smoother, reduces rework and gives everyone a shared reference when plans change.`,
    `What is the one framing question that has improved your own project conversations the most?`,
  ]
  return rotatePool(pool, seed)
}

function linkedInDeckParts(topic: string, facts: VerifiedFact[]): SlideItem[] {
  const kw = topic
  const specs: { heading: string; fallback: string }[] = [
    {
      heading: 'Plan the brief before the project',
      fallback: `A working guide to ${lowerFirst(kw)} for people who want fewer surprises after kickoff.`,
    },
    {
      heading: 'Name constraints out loud',
      fallback: 'Write down fixed limits on timing, space and budget before comparing any options.',
    },
    {
      heading: 'Separate needs from nice-to-haves',
      fallback: 'Keep a short must-have column and a separate flexible column on the same page.',
    },
    {
      heading: 'Confirm what the scope includes',
      fallback: 'List what is included by default and what counts as an addition in plain language.',
    },
    {
      heading: 'Ask how changes are handled',
      fallback: 'Agree on how schedule or scope adjustments will be approved once work is underway.',
    },
    {
      heading: 'Put care requirements on the table',
      fallback: 'Maintenance habits decide how a result holds up long after delivery day.',
    },
    {
      heading: 'Summarize decisions in writing',
      fallback: 'Send a short recap after each conversation so small misunderstandings never compound.',
    },
    {
      heading: 'Start with one shared page',
      fallback: 'Save this checklist for your next planning conversation and adapt it to your team.',
    },
  ]
  return specs.map((spec, i) => {
    const candidate = i === 3 && facts[0] ? facts[0] : i === 5 && facts[1] ? facts[1] : undefined
    const factSentence = candidate ? leadFactSentence(candidate) : ''
    const useFact = !!candidate && factSentence.length <= 240
    return {
      heading: spec.heading,
      point: useFact ? factSentence : spec.fallback,
      notes: useFact
        ? 'Grounded in an approved fact from the business knowledge ledger. Discuss why this detail matters in practice.'
        : 'Speaker prompt: give one practical workplace example that illustrates this slide without adding unverified statistics.',
    }
  })
}

function slideShareDeckParts(topic: string, facts: VerifiedFact[]): SlideItem[] {
  const specs: { heading: string; fallback: string }[] = [
    {
      heading: 'Preparing for a confident decision',
      fallback: 'What to check, ask and write down before choosing a path.',
    },
    {
      heading: 'Define the outcome clearly',
      fallback: 'Describe the result you want in everyday terms, not vague buzzwords.',
    },
    {
      heading: 'Gather measurements early',
      fallback: 'Record dimensions, access limits and space conditions before seeking quotes.',
    },
    {
      heading: 'Map scope and inclusions',
      fallback: 'Confirm which materials, services and follow-up steps sit inside the base scope.',
    },
    {
      heading: 'Review scheduling assumptions',
      fallback: 'Check stage order and lead times against the dates that cannot move.',
    },
    {
      heading: 'Compare tradeoffs honestly',
      fallback: 'Look at durability, flexibility and upkeep together instead of one feature at a time.',
    },
    {
      heading: 'Keep a post-decision checklist',
      fallback: 'Save care notes and contact details where you will actually find them later.',
    },
  ]
  return specs.map((spec, i) => {
    const candidate = i === 2 && facts[0] ? facts[0] : undefined
    const factSentence = candidate ? leadFactSentence(candidate) : ''
    const useFact = !!candidate && factSentence.length <= 240
    return {
      heading: spec.heading,
      point: useFact ? factSentence : spec.fallback,
      notes: useFact
        ? 'Approved business fact included verbatim on this slide.'
        : 'Expand verbally on this point with a simple scenario relevant to the audience.',
    }
  })
}

function communityBody(input: OfflineEngineInput, kw: string, seed: number): string {
  const lines = rotatePool(
    [
      `In our shop conversations, expectations rarely go sideways because of one big mistake. They drift when small assumptions stay unspoken until halfway through.`,
      `Writing down what is fixed and what can flex turns a fuzzy request into something everyone can react to honestly.`,
      `We find it helps to talk about ordinary routines first and products or services second, because routines expose what really matters.`,
      `A question we hear often is how much detail to bring to a first conversation. Specific examples beat long descriptions every time.`,
      `When timing is tight, knowing which stage takes the longest lead time helps people plan without panic.`,
    ],
    seed,
    2,
  )
  return [
    `We at ${input.business.name} are starting a discussion about ${lowerFirst(kw)} and how people prepare before committing to a project.`,
    lines.join(' '),
    `How do others here research ${lowerFirst(kw)}, and which question helped you spot a mismatch early?`,
  ].join('\n\n')
}

function tumblrBody(business: Business, kw: string, facts: VerifiedFact[], seed: number): string {
  const lines = rotatePool(
    [
      `Tiny reminder that future you will appreciate: write down what you actually want before opening twenty comparison tabs.`,
      `A short list of non-negotiables beats a blurry mental image every single time.`,
      `Nobody talks about how much of a good outcome is just knowing your own measurements and routine.`,
      `It is completely fine to ask basic questions. That is literally what the first conversation is for.`,
      `Save the boring practical details somewhere you will remember to look for them.`,
      `A calm plan on one piece of paper beats a pile of saved screenshots you never reread.`,
      `When two choices seem identical, compare how each handles the awkward little edge cases of daily life.`,
      `You do not need fancy vocabulary to describe what you need, just honest examples of your day.`,
    ],
    seed,
    3,
  )
  const factLine = facts[0]
    ? `Filed under things worth knowing from ${business.name}: ${leadFactSentence(facts[0])}`
    : lines[2]
  return [
    `A little thought on ${lowerFirst(kw)} for anyone currently overthinking their next move.`,
    lines[0] + ' ' + lines[1],
    factLine,
    `Not groundbreaking wisdom, just useful. Future you can send a thank-you note later.`,
  ].join('\n\n')
}

function ctaPhrase(ctaType: unknown, business: Business): string {
  switch (ctaType) {
    case 'CALL':
      return 'Use the Call now button to reach the verified business number.'
    case 'BOOK':
      return 'Use the Book button to see available appointment options.'
    case 'ORDER':
      return 'Use the Order button to review current ordering details.'
    case 'SHOP':
      return 'Use the Shop button to browse available items.'
    case 'SIGN_UP':
      return 'Use the Sign up button to see registration details.'
    case 'LEARN_MORE':
      return business.site
        ? 'Use the Learn more button to read full details on the website.'
        : 'Ask the team directly about current options.'
    default:
      return 'Reach out through the website whenever you have a question to follow up on.'
  }
}

function buildGbp(input: OfflineEngineInput, subtype: string): Deliverable {
  const { business, seo } = input
  const today = input.today || todayIso()
  const mo = input.metaOverrides || {}
  const kw = topicLabel(seo)
  const local = business.area ? ' in ' + business.area : ''
  const url = targetUrlFor(input)

  if (subtype === 'offer') {
    const allActive = activeFacts(input.facts, today)
    const offerFacts = allActive.filter((x) => x.kind === 'offer')
    const customOffer = cleanText(mo.offerText)
    const offerText = customOffer || offerFacts.map((x) => x.value).join(' ')
    const parts = [
      offerText
        ? endSentence(offerText)
        : `${business.name}${local} is sharing current planning details for visitors interested in ${lowerFirst(kw)}.`,
      customOffer && !offerFacts.some((x) => x.value === customOffer)
        ? 'Terms and availability shown on this page apply as entered by the business owner.'
        : 'Check the dates and terms shown on this post before planning your visit.',
    ]
    const body = cleanGbpBody(parts.join('\n\n'))
    return composeBaseDeliverable(input, {
      platformIndex: 0,
      platform: 'Google Business Profile',
      subtype: 'offer',
      label: 'Google Business Profile - Offer',
      title: sentenceCase(cleanText(mo.offerTitle) || kw + ' offer details'),
      body,
      keyword: seo.primaryKeyword,
      secondaryKeywords: seo.secondaryKeywords.slice(0, 3),
      angle: 'Time-bounded offer summary using only owner-entered or approved offer terms with dates and coupon fields.',
      canonicalUrl: '',
      targetUrl: url,
      tags: [],
      meta: {
        offerText,
        ctaType: 'LEARN_MORE',
        ctaUrl: '',
        startDate: cleanText(mo.startDate) || '',
        endDate: cleanText(mo.endDate) || '',
        startTime: cleanText(mo.startTime) || '',
        endTime: cleanText(mo.endTime) || '',
        couponCode: cleanText(mo.couponCode) || '',
        termsConditions: cleanText(mo.termsConditions) || '',
        redeemOnlineUrl: cleanText(mo.redeemOnlineUrl) || '',
      },
      factIds: [...citedFactIds(body, allActive, today), ...offerFacts.map((x) => x.id)],
      hypothesisNotes: offerText
        ? []
        : [
            'No approved offer fact or offerText was supplied. Enter your real terms, dates and times before posting. Fieldnote never invents discounts or promotions.',
          ],
    })
  }

  if (subtype === 'event') {
    const facts = selectFactsForAngle(input.facts, seo, 1, 2, today).filter(
      (f) => !PHONE_RE.test(f.value),
    )
    const eventLines = gbpLocalLines(kw, business.area, 5)
    const parts = [
      cleanText(mo.eventDescription)
        ? endSentence(cleanText(mo.eventDescription))
        : `${business.name}${local} is sharing event information for people interested in ${lowerFirst(kw)}.`,
      facts[0] ? leadFactSentence(facts[0]) : eventLines[0],
      facts[1] ? leadFactSentence(facts[1]) : eventLines[1],
      'Check the event dates and times shown on this post so you can plan your visit with room to spare.',
    ]
    const body = cleanGbpBody(parts.join('\n\n'))
    return composeBaseDeliverable(input, {
      platformIndex: 0,
      platform: 'Google Business Profile',
      subtype: 'event',
      label: 'Google Business Profile - Event',
      title: sentenceCase(cleanText(mo.eventTitle) || kw + ' event'),
      body,
      keyword: seo.primaryKeyword,
      secondaryKeywords: seo.secondaryKeywords.slice(0, 3),
      angle: 'Event overview with structured date and time fields and practical preparation notes.',
      canonicalUrl: '',
      targetUrl: url,
      tags: [],
      meta: {
        ctaType: cleanText(mo.ctaType) || (url ? 'LEARN_MORE' : ''),
        ctaUrl: cleanText(mo.ctaType) === 'CALL' ? '' : cleanText(mo.ctaUrl) || url,
        startDate: cleanText(mo.startDate) || '',
        endDate: cleanText(mo.endDate) || '',
        startTime: cleanText(mo.startTime) || '',
        endTime: cleanText(mo.endTime) || '',
      },
    })
  }

  const facts = selectFactsForAngle(input.facts, seo, (input.angleSeed || 0) + 2, 2, today, 3).filter(
    (f) => !PHONE_RE.test(f.value),
  )
  const g = gbpLocalLines(kw, business.area, (input.angleSeed || 0) + 3)
  const sec = seo.secondaryKeywords.slice(0, 2).map((s) => lowerFirst(withoutTrailingPeriod(s))).filter((s) => s && !/^\d/.test(s))
  const secSentence =
    sec.length >= 2
      ? `Readers also comparing ${sec[0]} or ${sec[1]} can use the same short list of priorities to keep their search focused.`
      : g[4]

  // Build from whole sentences only. Never slice a fact sentence mid-word or mid-number,
  // because a partial price or phrase would no longer match the approved fact corpus.
  const introSentence = `${sentenceCase(kw)} is a common question for customers ${business.area ? 'in ' + business.area : 'planning a visit'} who want clear details before booking.`
  const optionalTail = [g[1], g[2], secSentence, g[3], ctaPhrase(mo.ctaType, business)].filter(Boolean)
  const buildFrom = (dropCount: number) => {
    const tail = optionalTail.slice(0, Math.max(0, optionalTail.length - dropCount))
    const p2 = [facts[0] ? leadFactSentence(facts[0]) : '', tail[0] || ''].filter(Boolean).join(' ')
    const p3 = [facts[1] ? leadFactSentence(facts[1]) : '', tail[1] || ''].filter(Boolean).join(' ')
    const p4 = tail.slice(2).join(' ')
    return cleanGbpBody([`${introSentence} ${g[0]}`, p2, p3, p4].filter(Boolean).join('\n\n'))
  }
  let body = buildFrom(0)
  for (let drop = 1; drop < optionalTail.length && body.length > 995; drop++) {
    body = buildFrom(drop)
  }

  return composeBaseDeliverable(input, {
    platformIndex: 0,
    platform: 'Google Business Profile',
    subtype: 'update',
    label: 'Google Business Profile - Update',
    title: sentenceCase(kw) + (business.area ? ' in ' + business.area : ' planning update'),
    body,
    keyword: seo.primaryKeyword,
    secondaryKeywords: seo.secondaryKeywords.slice(0, 3),
    angle: 'Local conversational update answering a practical planning question with one or two approved facts.',
    canonicalUrl: '',
    targetUrl: url,
    tags: [],
    meta: {
      ctaType: cleanText(mo.ctaType) || (url ? 'LEARN_MORE' : ''),
      ctaUrl: cleanText(mo.ctaType) === 'CALL' ? '' : cleanText(mo.ctaUrl) || url,
      startDate: cleanText(mo.startDate) || '',
      endDate: cleanText(mo.endDate) || '',
      startTime: '',
      endTime: '',
    },
  })
}

function buildHeadingsForSubtype(subtype: string, seo: SeoBrief): string[] {
  const kw = seo.primaryKeyword
  const topic = lowerFirst(topicLabel(seo))
  if (subtype === 'qa') {
    const qs = (seo.questions.length ? seo.questions : [`What should you know about ${topic}?`]).slice(0, 5)
    return qs.map((q) => fit(q, 88).replace(/\.$/, ''))
  }
  if (subtype === 'howto') {
    return [
      `Decide what success looks like for ${lowerFirst(kw)}`,
      'Gather measurements and written priorities first',
      'Work through each stage in a sensible order',
      'Confirm timing, scope and inclusions before moving on',
      'Check the result and plan ongoing care',
      'Review notes for next time',
    ]
  }
  if (subtype === 'comparison') {
    return [
      `Where ${lowerFirst(kw)} options really differ`,
      'Everyday fit compared with first impressions',
      'Process and timing tradeoffs side by side',
      'When a simpler option makes more sense',
      'Matching features to actual use',
      'Confirming your final choice with confidence',
    ]
  }
  if (subtype === 'listicle') {
    return [
      `Scope and priorities for ${lowerFirst(kw)}`,
      'Materials and practical constraints to check',
      'Lead times and scheduling windows',
      'Flexibility for special requests',
      'Upkeep and care after completion',
      'Final questions to confirm before booking',
    ]
  }
  return [
    `Understanding ${lowerFirst(kw)} with a clear brief`,
    'What to prepare before you get started',
    'How the process works in practice',
    'Weighing common options and tradeoffs',
    'Pitfalls worth avoiding early on',
    'Care and follow-up that protect the result',
  ]
}

function buildBlogger(input: OfflineEngineInput, subtype: string): Deliverable {
  const { business, seo } = input
  const today = input.today || todayIso()
  const facts = selectFactsForAngle(input.facts, seo, (input.angleSeed || 0) + 1, 4, today, 5)
  const g = blogGuidanceLines(topicLabel(seo), business.area, (input.angleSeed || 0) * 3 + 2)
  const sections = buildHeadingsForSubtype(subtype, seo).map((heading, i) => {
    const fact = facts[i] || facts[i % Math.max(1, facts.length)]
    const useFact = fact && (i < facts.length || i % 2 === 0)
    const gA = g[(i * 2) % g.length]
    const gB = g[(i * 2 + 3) % g.length]
    const p1 = [
      useFact ? leadFactSentence(fact) : `${heading.replace(/[?:]$/, '')} is easier to judge when you start from your own priorities rather than generic rankings.`,
      gA,
    ]
      .filter(Boolean)
      .join(' ')
    const p2 = gB
    return { heading, paragraphs: [p1, p2] }
  })

  const kw = topicLabel(seo)
  const areaPart = business.area ? ` in ${business.area}` : ''
  const intro = `${sentenceCase(kw)} is much easier to navigate once you separate what genuinely matters for your situation from what simply sounds appealing in a headline. People planning ${lowerFirst(kw)}${areaPart} usually face the same core questions around scope, timing, preparation and upkeep, even when their budgets and spaces look very different.`

  const sec = seo.secondaryKeywords.map((s) => lowerFirst(withoutTrailingPeriod(s))).filter((s) => s && s.length < 65)
  const bridge =
    sec.length >= 2
      ? `Along the way, related searches such as ${sec[0]} and ${sec[1]} often come up for the same reason: readers want a concrete way to compare choices without getting buried in jargon.`
      : `Throughout each section, keep one question in mind: does this detail change how well the result fits my everyday routine?`

  const outro = `Before you commit to any provider or product, put your notes side by side and confirm the details that matter most in writing. Clear expectations at the start make the rest of ${lowerFirst(kw)} noticeably calmer.`
  const body = [
    intro,
    ...sections.map((s) => [s.heading, ...s.paragraphs].join('\n\n')),
    bridge,
    outro,
  ].join('\n\n')

  const titleSuffix =
    subtype === 'howto'
      ? ': how to plan it step by step'
      : subtype === 'listicle'
        ? ': a practical checklist of what to compare'
        : subtype === 'comparison'
          ? ': how to compare your options'
          : subtype === 'qa'
            ? ': clear answers to common questions'
            : ': a practical guide to planning well'
  const title = fit(sentenceCase(seo.primaryKeyword) + titleSuffix, 108)

  const firstFact = facts[0] ? leadFactSentence(facts[0]) : ''
  const rawDesc =
    firstFact ||
    `A practical guide to ${lowerFirst(seo.primaryKeyword)} covering scope, preparation, process and care from ${business.name}.`
  const desc = fit(rawDesc, 144)
  const tags = tagCandidates(seo, 32, business.topics.slice(0, 2).map((t) => t.name)).slice(0, 5)

  return composeBaseDeliverable(input, {
    platformIndex: 1,
    platform: 'Blogger',
    subtype,
    label: 'Blogger - ' + subtypeLabelFor(subtype),
    title,
    body,
    keyword: seo.primaryKeyword,
    secondaryKeywords: seo.secondaryKeywords.slice(0, 5),
    angle: 'Canonical owned article with structured plain headings, practical checks and a concise search description.',
    canonicalUrl: seo.canonicalUrl || targetUrlFor(input),
    targetUrl: seo.targetPageUrl || targetUrlFor(input),
    tags,
    meta: {
      searchDescription: desc,
      extra: desc,
      tagsText: tags.join(', '),
    },
  })
}

function subtypeLabelFor(subtype: string): string {
  return (
    {
      guide: 'Informational guide',
      howto: 'How-to guide',
      listicle: 'Listicle',
      comparison: 'Comparison',
      qa: 'Q&A article',
    } as Record<string, string>
  )[subtype] || 'Article'
}

function buildMedium(input: OfflineEngineInput, subtype: string): Deliverable {
  const { business, seo } = input
  const today = input.today || todayIso()
  const canonical = safeHttpUrl(input.targetUrl || seo.canonicalUrl || business.site) || ''
  const topicTags = uniqueList(
    tagCandidates(seo, 25, ['tradeoffs', 'decision making']).map((t) =>
      t.length <= 25 ? t : t.slice(0, 25).replace(/\s+\S*$/, '').trim(),
    ),
    5,
  ).slice(0, 5)
  const kw = topicLabel(seo)
  const subtitle = fit(
    `Why honest tradeoffs and clear scope beat surface comparisons when choosing ${lowerFirst(seo.primaryKeyword)}.`,
    118,
  )

  if (subtype === 'canonical-import') {
    const facts = selectFactsForAngle(input.facts, seo, 3, 3, today, 2)
    const g = blogGuidanceLines(topicLabel(seo), business.area, 6)
    const sections = buildHeadingsForSubtype('guide', seo).slice(0, 4).map((heading, i) => {
      const f = facts[i % Math.max(1, facts.length)]
      return `${heading}\n\n${[f ? leadFactSentence(f) : '', g[i * 2], g[i * 2 + 1]].filter(Boolean).join(' ')}`
    })
    const body = [
      `An overview of ${lowerFirst(seo.primaryKeyword)} for readers comparing how to prepare, weigh tradeoffs and choose with fewer surprises.`,
      ...sections,
    ].join('\n\n')
    return composeBaseDeliverable(input, {
      platformIndex: 7,
      platform: 'Medium',
      subtype: 'canonical-import',
      label: 'Medium - Canonical import',
      title: sentenceCase(seo.primaryKeyword) + ' overview',
      body,
      keyword: seo.primaryKeyword,
      secondaryKeywords: seo.secondaryKeywords.slice(0, 4),
      angle: 'Cross-post pointing its canonical link back to the owned article on your website or blog.',
      canonicalUrl: canonical,
      targetUrl: canonical,
      tags: topicTags,
      meta: {
        subtitle,
        extra: subtitle,
        tagsText: topicTags.join(', '),
        canonicalMode: 'canonical-import',
        canonicalUrl: canonical,
        canonicalSteps: MEDIUM_CANONICAL_STEPS,
        canonicalNote: MEDIUM_CANONICAL_NOTE,
        importSteps: MEDIUM_IMPORT_STEPS,
        apiNote:
          'The public Medium API README states that the Medium API is no longer supported, so publish manually in the Medium web editor.',
      },
    })
  }

  const essay = mediumEssayPool(kw, business.area, (input.angleSeed || 0) + 2)
  const facts = selectFactsForAngle(input.facts, seo, (input.angleSeed || 0) + 7, 2, today, 3)
  const sec = seo.secondaryKeywords.slice(0, 2).map((s) => lowerFirst(withoutTrailingPeriod(s))).filter((s) => s.length < 60)

  const intro = `${essay[0]} If you have spent any time looking into ${lowerFirst(seo.primaryKeyword)}, you have probably noticed how quickly simple questions turn into long lists of features.`
  const p1 = essay[1] + (facts[0] ? ` One documented detail from ${business.name} grounds this nicely: ${lowerFirst(leadFactSentence(facts[0]))}` : '')
  const p2 = essay[2] + ' ' + essay[3]
  const p3 =
    essay[4] +
    (sec.length >= 2 ? ` Readers looking into ${sec[0]} or ${sec[1]} run into this exact tension early in their search.` : ' It shows up early in almost every comparison.')
  const p4 = essay[5] + (facts[1] ? ` Here is how ${business.name} puts one part of that into practice: ${lowerFirst(leadFactSentence(facts[1]))}` : '')
  const p5 = essay[6] + ' ' + essay[7]
  const close = `The next time you weigh ${lowerFirst(seo.primaryKeyword)}, slow the decision down by one conversation and write the brief before you compare features. Notice how quickly the noise falls away once your own priorities are on the page.`

  return composeBaseDeliverable(input, {
    platformIndex: 7,
    platform: 'Medium',
    subtype: 'adaptation',
    label: 'Medium - Channel-native adaptation',
    title: sentenceCase('What people misunderstand about ' + lowerFirst(kw)),
    body: [intro, p1, p2, p3, p4, p5, close].join('\n\n'),
    keyword: seo.primaryKeyword,
    secondaryKeywords: seo.secondaryKeywords.slice(0, 4),
    angle: 'Reflective essay built on misconceptions and tradeoffs rather than an article rewrite.',
    canonicalUrl: '',
    targetUrl: canonical,
    tags: topicTags,
    meta: {
      subtitle,
      extra: subtitle,
      tagsText: topicTags.join(', '),
      canonicalMode: 'adaptation',
      canonicalUrl: '',
      canonicalNote:
        'Adaptation mode is a distinct essay, not a reposted copy. Medium No Duplicate Content rule prohibits identical stories republished on Medium itself, even unlisted or across publications. Republishing on an external blog is addressed separately by canonical links.',
      apiNote:
        'The public Medium API README states that the Medium API is no longer supported, so publish manually in the Medium web editor.',
    },
  })
}

function buildSubstack(input: OfflineEngineInput, subtype: string): Deliverable {
  const { business, seo } = input
  const today = input.today || todayIso()
  const url = targetUrlFor(input)
  const kw = topicLabel(seo)

  if (subtype === 'notes') {
    const notePool = rotatePool(
      [
        `A small thought while planning ${lowerFirst(kw)}: most confusion comes from skipping the written brief, not from choosing the wrong feature.`,
        `Spotted a pattern worth sharing about ${lowerFirst(kw)}. The clearest briefs fit on one page and name tradeoffs out loud.`,
        `If ${lowerFirst(kw)} is on your list this week, start by writing down what must stay fixed and what can flex.`,
      ],
      input.angleSeed || 0,
      2,
    )
    const body =
      notePool.join(' ') + (url ? `\n\nFull notes here: ${url}` : '')
    return composeBaseDeliverable(input, {
      platformIndex: 3,
      platform: 'Substack',
      subtype: 'notes',
      label: 'Substack - Note',
      title: sentenceCase(kw) + ' short note',
      body,
      keyword: seo.primaryKeyword,
      secondaryKeywords: seo.secondaryKeywords.slice(0, 2),
      angle: 'Short public Note with one concrete observation and an optional link. Subscribers are not emailed by default.',
      canonicalUrl: '',
      targetUrl: url,
      tags: [],
      meta: {
        linkUrl: url,
        notesInfo:
          'Paste body into the Substack Note composer on the app or web plus button. Subscribers are not emailed for Notes, though they may see them in a notes roundup digest or push notification. Exact character cap for Notes was not confirmed in retrieved official help pages.',
      },
    })
  }

  const facts = selectFactsForAngle(input.facts, seo, (input.angleSeed || 0) + 6, 2, today, 3)
  const letter = substackLetterPool(kw, (input.angleSeed || 0) * 2 + 1)
  const greeting = 'Hello,'
  const sub = fit(
    `A short letter on ${lowerFirst(seo.primaryKeyword)} and the small decisions that make the biggest difference.`,
    138,
  )
  const sec = seo.secondaryKeywords.slice(0, 2).map((s) => lowerFirst(withoutTrailingPeriod(s))).filter((s) => s.length < 60)
  const p1 = `${letter[0]} In this issue, ${business.name} is looking at ${lowerFirst(seo.primaryKeyword)} from the reader's side of the table.`
  const p2 = facts[0]
    ? `Start with what is documented. ${leadFactSentence(facts[0])} That kind of plain detail tells you far more than a polished tagline ever could. ${letter[1]}`
    : `${letter[1]} ${letter[2]}`
  const p3 = `${letter[3]} ${letter[4]} It is a small habit, yet it changes the tone of every conversation that follows.`
  const p4 = facts[1]
    ? `One more point to keep in view. ${leadFactSentence(facts[1])} ${letter[5]}`
    : `${letter[5]} ${letter[6]}`
  const p5 = sec.length >= 2
    ? `Many readers also write in about ${sec[0]} and ${sec[1]}. ${letter[7]}`
    : `${letter[7]} ${letter[8]}`
  const p6 = `${letter[9]} ${letter[10]} ${letter[11]} Until next time, keep your brief short and your questions specific.`

  const body = [greeting, p1, p2, p3, p4, p5, p6, `Warmly,\n${business.name}`].join('\n\n')
  const tags = tagCandidates(seo, 32, ['reader letter']).slice(0, 4)

  return composeBaseDeliverable(input, {
    platformIndex: 3,
    platform: 'Substack',
    subtype: 'publication',
    label: 'Substack - Publication post',
    title: sentenceCase(kw) + ' notes worth keeping',
    body,
    keyword: seo.primaryKeyword,
    secondaryKeywords: seo.secondaryKeywords.slice(0, 4),
    angle: 'Personal subscriber letter with greeting, subtitle, documented details and a clear takeaway thread.',
    canonicalUrl: '',
    targetUrl: url,
    tags,
    meta: {
      greeting,
      subtitle: sub,
      extra: sub,
      tagsText: tags.join(', '),
      canonicalNote:
        'Canonical link behavior for manually pasted text was not confirmed in retrieved Substack help pages. Substack supports importing from Medium, WordPress or RSS in publication settings. Check post settings on your publication before cross-posting.',
      lengthNote:
        'Gmail clips emails larger than about 102KB including HTML and images. Substack help states there is no word limit, but posts over 1,000,000 characters cannot be saved.',
    },
  })
}

function buildLinkedIn(input: OfflineEngineInput, subtype: string): Deliverable {
  const { business, seo } = input
  const today = input.today || todayIso()
  const url = targetUrlFor(input)
  const kw = topicLabel(seo)
  const tags = tagCandidates(seo, 32).slice(0, 3)

  if (subtype === 'text') {
    const cap = linkedInCaptionPool(kw, business.area, (input.angleSeed || 0) + 4)
    const facts = selectFactsForAngle(input.facts, seo, 8, 1, today, 2)
    const body = [
      `${sentenceCase(cap[0])}`,
      cap[1] + ' ' + cap[2],
      facts[0] ? `One detail from our own work illustrates the point. ${leadFactSentence(facts[0])}` : cap[4],
      cap[3] + ' ' + cap[5],
      cap[cap.length - 1],
    ].join('\n\n')
    return composeBaseDeliverable(input, {
      platformIndex: 2,
      platform: 'LinkedIn',
      subtype: 'text',
      label: 'LinkedIn - Text post',
      title: sentenceCase(kw) + ' and the questions worth asking first',
      body,
      keyword: seo.primaryKeyword,
      secondaryKeywords: seo.secondaryKeywords.slice(0, 3),
      angle: 'Professional perspective on decision framing with an open question to practitioners.',
      canonicalUrl: '',
      targetUrl: url,
      tags,
      meta: { tagsText: tags.map((t) => '#' + t.replace(/\s+/g, '')).join(' ') },
    })
  }

  const facts = selectFactsForAngle(input.facts, seo, (input.angleSeed || 0) + 5, 2, today, 4)
  const slides = linkedInDeckParts(kw, facts)
  const cap = linkedInCaptionPool(kw, business.area, (input.angleSeed || 0) + 1)
  const body = [
    `${sentenceCase(cap[0])} In this carousel, ${business.name} shares a short briefing outline for ${lowerFirst(seo.primaryKeyword)}.`,
    cap[2] + ' ' + cap[3],
    cap[4] + ' ' + cap[5],
    `Swipe through the slides for the checklist, and save it for your next planning conversation.`,
    url ? `Full notes on our site: ${url}` : '',
    cap[cap.length - 1],
  ]
    .filter(Boolean)
    .join('\n\n')

  return composeBaseDeliverable(input, {
    platformIndex: 2,
    platform: 'LinkedIn',
    subtype: 'document',
    label: 'LinkedIn - PDF document post',
    title: sentenceCase(seo.primaryKeyword) + ' field notes for planners',
    body,
    keyword: seo.primaryKeyword,
    secondaryKeywords: seo.secondaryKeywords.slice(0, 3),
    angle: 'Document carousel post pairing an eight-slide outline with a discussion-led feed caption.',
    canonicalUrl: '',
    targetUrl: url,
    tags,
    meta: {
      slides,
      linkUrl: url,
      tagsText: tags.map((t) => '#' + t.replace(/\s+/g, '')).join(' '),
      exportNote: LINKEDIN_EXPORT_NOTE,
      verifiedDocLimits:
        'LinkedIn Documents API states the file size cannot exceed 100MB and 300 pages, and supports PPT, PPTX, DOC, DOCX and PDF.',
    },
  })
}

function buildFlipboard(input: OfflineEngineInput): Deliverable {
  const { seo } = input
  const url = targetUrlFor(input)
  const kw = topicLabel(seo)
  const captionPool = [
    `Saved for readers weighing ${lowerFirst(kw)} right now. This guide pulls together practical scope notes and preparation questions worth keeping open in a tab.`,
    `Curated into our reading list because ${lowerFirst(kw)} deserves clearer planning notes than quick slogans usually provide.`,
    `Worth a quiet read before you compare providers. A grounded look at ${lowerFirst(kw)} with practical questions to keep handy.`,
  ]
  const caption = fit(captionPool[(input.angleSeed || 0) % captionPool.length], 280)
  const magazine = fit(
    cleanText(seo.primaryKeyword).replace(/\b\w/g, (c) => c.toUpperCase()) + ' Reading List',
    60,
  )
  return composeBaseDeliverable(input, {
    platformIndex: 8,
    platform: 'Flipboard',
    subtype: 'flip',
    label: 'Flipboard - Magazine flip',
    title: sentenceCase(seo.primaryKeyword) + ' for your reading list',
    body: caption,
    keyword: seo.primaryKeyword,
    secondaryKeywords: seo.secondaryKeywords.slice(0, 2),
    angle: 'Link-first curation with a short detail-led caption and a suggested magazine name.',
    canonicalUrl: url,
    targetUrl: url,
    tags: [],
    meta: {
      caption,
      linkUrl: url,
      magazine,
      extra: magazine,
      platformNote:
        'Flipboard flips share links, images, Notes or URLs with an optional caption. Full article bodies belong on the linked page. Official help pages checked state caption length is not documented and do not specify a caption character cap.',
      magazineNote:
        'Flipboard help describes Magazines with a title, description and public or private visibility, with up to 249 Magazines supported per account.',
    },
  })
}

function categoryForIndustry(industry: string, topic: string): string {
  const t = (industry + ' ' + topic).toLowerCase()
  if (/software|data|cloud|app|ai\b|technology/.test(t)) return 'Technology'
  if (/food|bakery|restaurant|cook|coffee|cake/.test(t)) return 'Food'
  if (/design|craft|pottery|wood|print|furniture|art|flor/.test(t)) return 'Design'
  if (/health|fitness|climb|wellness|care/.test(t)) return 'Health & Medicine'
  if (/finance|bookkeep|account|tax/.test(t)) return 'Finance'
  if (/learn|tutor|teach|education|school|language/.test(t)) return 'Education'
  return 'Business'
}

function buildSlideshare(input: OfflineEngineInput): Deliverable {
  const { business, seo } = input
  const today = input.today || todayIso()
  const facts = selectFactsForAngle(input.facts, seo, 4, 1, today, 2)
  const slides = slideShareDeckParts(topicLabel(seo), facts)
  const body = slides.map((s) => `${s.heading}\n${s.point}`).join('\n\n')
  const desc = fit(
    `A slide overview of ${lowerFirst(seo.primaryKeyword)} covering scope, preparation, timing, tradeoffs and follow-up questions from ${business.name}.`,
    275,
  )
  const tags = tagCandidates(seo, 32, ['slides overview']).slice(0, 6)
  return composeBaseDeliverable(input, {
    platformIndex: 9,
    platform: 'SlideShare',
    subtype: 'deck',
    label: 'SlideShare - Slide deck',
    title: sentenceCase(seo.primaryKeyword) + ' slide overview',
    body,
    keyword: seo.primaryKeyword,
    secondaryKeywords: seo.secondaryKeywords.slice(0, 4),
    angle: 'Six to eight slide outline with concise speaker notes, description, category and tags.',
    canonicalUrl: '',
    targetUrl: targetUrlFor(input),
    tags,
    meta: {
      slides,
      extra: desc,
      searchDescription: desc,
      category: categoryForIndustry(input.industry || '', topicLabel(seo)),
      tagsText: tags.join(', '),
      availabilityNotice: SLIDESHARE_UPLOAD_NOTICE,
      speakerNotesNote:
        'SlideShare help states speaker notes appear under Editor Notes only when detected in raw PPT or PPTX files. Notes in a PDF upload do not show up. Multi-page PDFs and DOC files are classified as Documents.',
      formatNote:
        'Supported file types include PPT, PPTX, PPSX, POTX, PDF, DOC and DOCX up to 300 MB. PowerPoint decks support up to 300 slides.',
    },
  })
}

function buildDirectory(input: OfflineEngineInput): Deliverable {
  const { business, seo } = input
  const kwRaw = topicLabel(seo)
  const kw = PRONOUN_RE.test(kwRaw) ? 'local services' : lowerFirst(kwRaw)
  const audienceRaw = cleanText(business.audience).replace(/[.!?]+$/, '')
  const audience = audienceRaw && !PRONOUN_RE.test(audienceRaw) ? lowerFirst(audienceRaw) : ''
  const areaPart = business.area && !PRONOUN_RE.test(business.area) ? ' in ' + business.area : ''

  const s1 = `${business.name}${areaPart} serves ${audience || 'customers researching ' + kw} with information about ${kw}.`
  const s2 = `Visitors comparing ${kw} can review scope notes, preparation details and service information published on the business website.`
  const s3 = `Current contact options, scheduling details and follow-up information for ${business.name} are listed on the official site.`
  const body = [s1, s2, s3].join(' ')

  return composeBaseDeliverable(input, {
    platformIndex: 4,
    platform: 'Directory listing',
    subtype: 'listing',
    label: 'Directory listing - Business description',
    title: business.name,
    body,
    keyword: seo.primaryKeyword,
    secondaryKeywords: seo.secondaryKeywords.slice(0, 3),
    angle: 'Neutral third-person business listing description with location, audience and reference details, no pronouns or pitch.',
    canonicalUrl: '',
    targetUrl: targetUrlFor(input),
    tags: [],
    meta: {},
  })
}

function buildDiigo(input: OfflineEngineInput): Deliverable {
  const { seo } = input
  const url = targetUrlFor(input)
  const kw = topicLabel(seo)
  const openings = [
    `Bookmark reference on ${lowerFirst(kw)} covering scope notes, preparation reminders and comparison points for readers planning ahead`,
    `Annotated resource for ${lowerFirst(kw)} gathering process details, common questions and planning checks in one linked page`,
    `Reference bookmark explaining key planning steps, scope considerations and follow-up notes around ${lowerFirst(kw)}`,
  ]
  const base = withoutTrailingPeriod(openings[(input.angleSeed || 0) % openings.length])
  const body = endSentence(base.length > 230 ? fit(base, 225) : base)
  const tags = tagCandidates(seo, 32, ['reference bookmark']).slice(0, 5)
  return composeBaseDeliverable(input, {
    platformIndex: 5,
    platform: 'Diigo',
    subtype: 'bookmark',
    label: 'Diigo - Social bookmark',
    title: sentenceCase(kw) + ' reference bookmark',
    body,
    keyword: seo.primaryKeyword,
    secondaryKeywords: seo.secondaryKeywords.slice(0, 3),
    angle: 'One-sentence bookmark description describing the linked resource with searchable lowercase tags.',
    canonicalUrl: url,
    targetUrl: url,
    tags,
    meta: {
      linkUrl: url,
      tagsText: tags.join(', '),
    },
  })
}

function buildCommunity(input: OfflineEngineInput): Deliverable {
  const kw = topicLabel(input.seo)
  const body = communityBody(input, kw, (input.angleSeed || 0) % 5)
  return composeBaseDeliverable(input, {
    platformIndex: 6,
    platform: 'Community post',
    subtype: 'discussion',
    label: 'Community post - Discussion starter',
    title: sentenceCase(kw) + ' - how do you approach it?',
    body,
    keyword: input.seo.primaryKeyword,
    secondaryKeywords: input.seo.secondaryKeywords.slice(0, 3),
    angle: 'Transparent affiliation disclosure plus practical process detail and a genuine discussion question.',
    canonicalUrl: '',
    targetUrl: '',
    tags: [],
    meta: {},
  })
}

function buildTumblr(input: OfflineEngineInput): Deliverable {
  const { business, seo } = input
  const today = input.today || todayIso()
  const kw = topicLabel(seo)
  const facts = selectFactsForAngle(input.facts, seo, (input.angleSeed || 0) + 9, 1, today, 5)
  const tags = tagCandidates(seo, 32, ['small business notes', 'planning tips']).slice(0, 6)
  const body = tumblrBody(business, kw, facts, (input.angleSeed || 0) % 8)
  return composeBaseDeliverable(input, {
    platformIndex: 10,
    platform: 'Tumblr',
    subtype: 'text',
    label: 'Tumblr - Text post',
    title: 'notes on ' + lowerFirst(kw),
    body,
    keyword: seo.primaryKeyword,
    secondaryKeywords: seo.secondaryKeywords.slice(0, 3),
    angle: 'Conversational short post with short paragraphs and discovery tags.',
    canonicalUrl: '',
    targetUrl: targetUrlFor(input),
    tags,
    meta: {
      tagsText: tags.join(', '),
    },
  })
}

export function buildOfflineForPlatform(
  input: OfflineEngineInput,
  formatIndex: number,
  resolvedSubtype: string,
): Deliverable {
  switch (formatIndex) {
    case 0:
      return buildGbp(input, resolvedSubtype)
    case 1:
      return buildBlogger(input, resolvedSubtype)
    case 2:
      return buildLinkedIn(input, resolvedSubtype)
    case 3:
      return buildSubstack(input, resolvedSubtype)
    case 4:
      return buildDirectory(input)
    case 5:
      return buildDiigo(input)
    case 6:
      return buildCommunity(input)
    case 7:
      return buildMedium(input, resolvedSubtype)
    case 8:
      return buildFlipboard(input)
    case 9:
      return buildSlideshare(input)
    case 10:
      return buildTumblr(input)
    default:
      return buildBlogger(input, resolvedSubtype)
  }
}
