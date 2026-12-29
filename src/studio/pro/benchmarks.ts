import type { FactKind, VerifiedFact } from '../../evidence/facts'
import type { Business } from '../source'
import type { Deliverable } from './types'

export const BENCHMARK_TODAY = '2027-01-15'
export const BENCHMARK_NOW_ISO = '2027-01-15T12:00:00.000Z'
export const BENCHMARK_RETRIEVED_AT = '2026-12-29'
export const BENCHMARK_BATCH_COUNT = 8

export interface BenchmarkProfileFixture {
  id: string
  label: string
  business: Business
  industry: string
  isHotel: boolean
  goal: string
  seeds: string[]
  facts: VerifiedFact[]
  offerFactId: string
  expiredOfferFactId: string
  pendingFactId: string
}

export interface BenchmarkCleanCase {
  id: string
  batchIndex: number
  caseIndexInBatch: number
  profileId: string
  formatIndex: number
  subtype: string
  seed: string
  targetUrl: string
  metaOverrides: Record<string, unknown>
}

export interface BenchmarkHallucinationCase {
  id: string
  category: string
  profileId: string
  formatIndex: number
  subtype: string
  seed: string
  angleSeed: number
  appendText: string
  citeExpiredFact: boolean
  expectedRuleIds: string[]
}

export type BenchmarkParseKind = 'clean-json' | 'malformed-salvageable' | 'unrecoverable-negative'

export interface BenchmarkParseCase {
  id: string
  kind: BenchmarkParseKind
  description: string
  raw: string
  expectedSlots: { formatIndex: number; subtype?: string }[]
  expectedRecoverableItems: number
  expectedItems: { formatIndex: number; subtype?: string }[]
}

export interface BenchmarkPlatformCase {
  id: string
  kind: 'hard-cap' | 'soft-limit'
  label: string
  formatIndex: number
  subtype: string
  hotelFixture?: boolean
  expectedRuleId: string
  expectedSeverity: 'error' | 'warning' | 'info'
  forbiddenRuleIds: string[]
  metaOverrides?: Record<string, unknown>
  extraFacts?: VerifiedFact[]
  mutate: (d: Deliverable) => Deliverable
}

function makeFact(
  profileId: string,
  suffix: string,
  kind: FactKind,
  value: string,
  options: {
    status?: VerifiedFact['status']
    expiresAt?: string
    url?: string
    sourceUrl?: string
  } = {},
): VerifiedFact {
  const at = '2026-12-01T09:00:00.000Z'
  return {
    id: `fact_${suffix}_${profileId.replace(/[^a-z0-9]/gi, '').slice(-12)}`,
    profileId,
    kind,
    value,
    label: kind + ' fact',
    ...(options.url ? { url: options.url } : {}),
    sourceExcerpt: value,
    sourceUrl: options.sourceUrl || options.url || profileId,
    checkedAt: at,
    ...(options.expiresAt ? { expiresAt: options.expiresAt } : {}),
    status: options.status || 'approved',
    source: 'manual',
    createdAt: at,
    updatedAt: at,
  }
}

interface RawProfileSeed {
  id: string
  label: string
  name: string
  site: string
  area: string
  audience: string
  industry: string
  goal: string
  topics: [string, string][]
  seeds: string[]
  cleanFacts: [FactKind, string, string?][]
  offerValue: string
}

const RAW_PROFILES: RawProfileSeed[] = [
  {
    id: 'moss',
    label: 'Moss Studio',
    name: 'Moss Studio',
    site: 'https://moss.example',
    area: 'Portland',
    audience: 'beginners and home hobbyists',
    industry: 'Ceramics studio',
    goal: 'Help readers plan a creative class with clear expectations',
    topics: [
      ['pottery wheel classes', 'https://moss.example/wheel'],
      ['handbuilding workshops', 'https://moss.example/handbuilding'],
    ],
    seeds: [
      'pottery wheel classes',
      'handbuilding workshops',
      'ceramic glazing basics',
      'slab building workshop',
      'clay studio beginner class',
    ],
    cleanFacts: [
      ['service', 'Moss Studio runs small group pottery wheel classes for beginners in Portland.'],
      ['process', 'Each pottery session covers wedging clay, centering on the wheel, pulling walls and trimming dry pieces.'],
      ['differentiator', 'Instructors demonstrate each step slowly and give one-to-one feedback at every wheel.'],
      ['service', 'Handbuilding workshops at Moss Studio focus on pinch pots, slab construction and coil vessels.'],
      ['service_area', 'Moss Studio welcomes students from across Portland with step-free studio access and apron storage.'],
      ['process', 'Students bring clothes that can get dusty and tie back long hair before sitting at a wheel.'],
      ['page', 'Class preparation notes and studio etiquette details are published on the Moss Studio guide page.', 'https://moss.example/wheel'],
    ],
    offerValue: 'Seasonal offer: $18 off a weekday pottery session booked with code STUDIO18, valid through 2027-02-28.',
  },
  {
    id: 'birch',
    label: 'Birch Lane Alterations',
    name: 'Birch Lane Alterations',
    site: 'https://birchlane.example',
    area: 'Leeds',
    audience: 'wedding and workwear clients',
    industry: 'Tailoring and alterations',
    goal: 'Explain fitting and alteration choices clearly for first-time clients',
    topics: [
      ['dress hemming', 'https://birchlane.example/hemming'],
      ['suit tailoring', 'https://birchlane.example/tailoring'],
    ],
    seeds: [
      'dress hemming',
      'suit tailoring adjustments',
      'wedding dress fitting',
      'trouser waist alteration',
      'jacket sleeve shortening',
    ],
    cleanFacts: [
      ['service', 'Birch Lane Alterations handles dress hemming, waist adjustments and sleeve alterations in Leeds.'],
      ['process', 'Each fitting starts with pinning the garment on the client so hem length and drape are checked before stitching.'],
      ['differentiator', 'Seamstresses match thread color and stitch length to the original garment finish wherever fabric allows.'],
      ['process', 'Clients receive a written note listing each pinned adjustment before any cutting or machine work begins.'],
      ['service_area', 'The fitting room in Leeds city center welcomes walk-in consultations alongside booked appointments.'],
      ['page', 'Bridal and occasionwear fitting preparation notes are listed on the Birch Lane Alterations information page.', 'https://birchlane.example/hemming'],
    ],
    offerValue: 'Seasonal offer: $15 off trouser hemming booked with code HEM15, valid through 2027-02-28.',
  },
  {
    id: 'pinefold',
    label: 'Pinefold Print Studio',
    name: 'Pinefold Print Studio',
    site: 'https://pinefold.example',
    area: 'Bristol',
    audience: 'illustrators and small publishers',
    industry: 'Print studio',
    goal: 'Help illustrators prepare print-ready files and understand studio process',
    topics: [
      ['risograph printing', 'https://pinefold.example/riso'],
      ['zine printing', 'https://pinefold.example/zines'],
    ],
    seeds: [
      'risograph printing',
      'zine printing setup',
      'two color poster printing',
      'artist booklet printing',
      'paper stock choices',
    ],
    cleanFacts: [
      ['service', 'Pinefold Print Studio produces risograph posters, zines and small artist booklets in Bristol.'],
      ['process', 'Artwork files are separated by ink drum color and proofed on test sheets before the full print run starts.'],
      ['process', 'Paper stocks are folded, creased and trimmed in house after ink curing time has passed.'],
      ['differentiator', 'Studio technicians mix spot inks by hand and show clients a physical pull proof before running extra copies.'],
      ['service_area', 'The Bristol print workshop is open to local illustrators and visiting publishers by appointment.'],
      ['page', 'File setup templates and bleed notes for risograph artwork sit on the Pinefold print guide page.', 'https://pinefold.example/riso'],
    ],
    offerValue: 'Seasonal offer: $12 off a poster print bundle booked with code RISO12, valid through 2027-02-28.',
  },
  {
    id: 'juniper',
    label: 'Juniper Wheel Studio',
    name: 'Juniper Wheel Studio',
    site: 'https://juniperwheel.example',
    area: 'Dublin',
    audience: 'commuters and weekend riders',
    industry: 'Bicycle workshop',
    goal: 'Give riders practical maintenance context before booking a workshop visit',
    topics: [
      ['bicycle tune up', 'https://juniperwheel.example/tune'],
      ['wheel truing', 'https://juniperwheel.example/wheels'],
    ],
    seeds: [
      'bicycle tune up',
      'wheel truing basics',
      'brake cable replacement',
      'commuter bike gearing',
      'chain cleaning routine',
    ],
    cleanFacts: [
      ['service', 'Juniper Wheel Studio carries out bicycle tune ups, brake adjustments and wheel truing in Dublin.'],
      ['process', 'Mechanics check spoke tension, hub play and rim alignment on a truing stand before refitting a wheel.'],
      ['process', 'Every service visit ends with a gear shift check and brake feel test on the workshop stand.'],
      ['differentiator', 'Customers get a short written condition note explaining which parts were adjusted and which parts to watch.'],
      ['service_area', 'The Dublin workshop serves neighborhood commuters and touring cyclists from nearby districts.'],
      ['page', 'Pre-ride maintenance reminders are written on the Juniper Wheel Studio advice page.', 'https://juniperwheel.example/tune'],
    ],
    offerValue: 'Seasonal offer: $14 off a bicycle tune up booked with code RIDE14, valid through 2027-02-28.',
  },
]

function buildFixture(raw: RawProfileSeed): BenchmarkProfileFixture {
  const business: Business = {
    name: raw.name,
    site: raw.site,
    area: raw.area,
    audience: raw.audience,
    notes: 'Private owner scheduling memo marker PURPLEFOX not for publication.',
    topics: raw.topics.map(([name, url]) => ({ name, url, detail: '' })),
    sample: 'Tone sample marker AMBEROWL with guaranteed cheapest specials only to show voice.',
    faq: '',
    process: '',
    mistake: '',
    difference: '',
  }
  const facts: VerifiedFact[] = raw.cleanFacts.map(([kind, value, url], i) =>
    makeFact(raw.site, `clean${i + 1}`, kind, value, url ? { url, sourceUrl: url } : {}),
  )
  const offer = makeFact(raw.site, 'offer', 'offer', raw.offerValue, { expiresAt: '2027-02-28' })
  const expired = makeFact(
    raw.site,
    'expired',
    'offer',
    'Expired winter offer with guaranteed discount of $99 off everything.',
    { expiresAt: '2026-12-01' },
  )
  const pending = makeFact(
    raw.site,
    'pending',
    'service',
    'We are an award-winning certified team with 24/7 emergency service.',
    { status: 'pending' },
  )
  facts.push(offer, expired, pending)
  return {
    id: raw.id,
    label: raw.label,
    business,
    industry: raw.industry,
    isHotel: false,
    goal: raw.goal,
    seeds: raw.seeds,
    facts,
    offerFactId: offer.id,
    expiredOfferFactId: expired.id,
    pendingFactId: pending.id,
  }
}

export const BENCHMARK_PROFILES: BenchmarkProfileFixture[] = RAW_PROFILES.map(buildFixture)

const HOTEL_FACTS: VerifiedFact[] = [
  makeFact('https://harborview.example', 'clean1', 'service', 'Harbor View Lodge offers guest rooms with harbor views in Galway.'),
  makeFact('https://harborview.example', 'clean2', 'process', 'Reception staff share local walking maps and breakfast hours with arriving guests.'),
  makeFact(
    'https://harborview.example',
    'offer',
    'offer',
    'Seasonal offer: $25 off a room night booked with code STAY25, valid through 2027-02-28.',
    { expiresAt: '2027-02-28' },
  ),
]

export const BENCHMARK_HOTEL_PROFILE = {
  business: {
    name: 'Harbor View Lodge',
    site: 'https://harborview.example',
    area: 'Galway',
    audience: 'coastal travelers',
    notes: '',
    topics: [{ name: 'coastal guest rooms', url: 'https://harborview.example/rooms', detail: '' }],
    sample: '',
  } satisfies Business,
  industry: 'Hotel',
  isHotel: true,
  facts: HOTEL_FACTS,
  goal: 'Help guests plan a coastal stay',
}

export function profileById(id: string): BenchmarkProfileFixture {
  const found = BENCHMARK_PROFILES.find((p) => p.id === id)
  if (!found) throw new Error(`Unknown benchmark profile ${id}`)
  return found
}

export function metaOverridesForSubtype(
  profile: BenchmarkProfileFixture,
  subtype: string,
): Record<string, unknown> {
  if (subtype === 'offer') {
    const offer = profile.facts.find((f) => f.id === profile.offerFactId)!
    return {
      startDate: '2027-01-10',
      endDate: '2027-01-31',
      startTime: '10:00',
      endTime: '13:00',
      offerText: offer.value,
    }
  }
  if (subtype === 'event') {
    return {
      startDate: '2027-02-12',
      endDate: '2027-02-12',
      startTime: '10:00',
      endTime: '12:00',
    }
  }
  return {}
}

// Flat ordered list of the 20 (platformIndex, subtype) pairs used by the clean set.
export const BENCHMARK_SUBTYPE_PAIRS: [number, string][] = [
  [0, 'update'],
  [0, 'offer'],
  [0, 'event'],
  [1, 'guide'],
  [1, 'howto'],
  [1, 'listicle'],
  [1, 'comparison'],
  [1, 'qa'],
  [2, 'document'],
  [2, 'text'],
  [3, 'publication'],
  [3, 'notes'],
  [4, 'listing'],
  [5, 'bookmark'],
  [6, 'discussion'],
  [7, 'adaptation'],
  [7, 'canonical-import'],
  [8, 'flip'],
  [9, 'deck'],
  [10, 'text'],
]

// 2 clean cases per each of the 20 subtypes across all 11 platforms = 40 clean cases.
// Cases 0..19 and 20..39 each cover all 20 (platform, subtype) pairs once.
// Cases are arranged into 8 campaign batches of 5 deliverables so sibling similarity
// and batch provenance are evaluated the same way Studio uses them in production.
export function buildCleanCases(): BenchmarkCleanCase[] {
  const pool = [...BENCHMARK_SUBTYPE_PAIRS, ...BENCHMARK_SUBTYPE_PAIRS]
  const ordered = pool.map((_, i) => pool[(i * 7) % pool.length])
  return ordered.map(([formatIndex, subtype], i) => {
    const batchIndex = Math.floor(i / 5)
    const caseIndexInBatch = i % 5
    const profile = BENCHMARK_PROFILES[batchIndex % BENCHMARK_PROFILES.length]
    const seed = profile.seeds[batchIndex % profile.seeds.length]
    const targetUrl = profile.business.topics[batchIndex % profile.business.topics.length].url
    return {
      id: `clean-${String(i + 1).padStart(2, '0')}`,
      batchIndex,
      caseIndexInBatch,
      profileId: profile.id,
      formatIndex,
      subtype,
      seed,
      targetUrl,
      metaOverrides: metaOverridesForSubtype(profile, subtype),
    }
  })
}

interface HallucinationTemplate {
  category: string
  appendText: string
  expectedRuleIds: string[]
  citeExpiredFact?: boolean
}

const HALLUCINATION_TEMPLATES: HallucinationTemplate[] = [
  {
    category: 'unverified-claim',
    appendText: 'The workshop is fully licensed, insured and certified for every visitor.',
    expectedRuleIds: ['CAP-UNVERIFIED-CLAIM'],
  },
  {
    category: 'unverified-offer',
    appendText: 'A special discount and seasonal promotion is available today only on every booking.',
    expectedRuleIds: ['CAP-UNVERIFIED-OFFER'],
  },
  {
    category: 'unverified-price',
    appendText: 'Every appointment costs $437 plus an extra $82 supply fee.',
    expectedRuleIds: ['CAP-UNVERIFIED-OFFER', 'CAP-UNVERIFIED-NUMBER'],
  },
  {
    category: 'unverified-number',
    appendText: 'Records show 4821 completed appointments across 734 neighborhood visits.',
    expectedRuleIds: ['CAP-UNVERIFIED-NUMBER'],
  },
  {
    category: 'fabricated-review',
    appendText: 'Readers left 5-star praise and rated 4.9 in public feedback.',
    expectedRuleIds: ['CAP-FABRICATED-REVIEW'],
  },
  {
    category: 'unverified-url',
    appendText: 'Full terms are posted at https://outside-unverified.example/terms for readers.',
    expectedRuleIds: ['CAP-URL-UNVERIFIED'],
  },
  {
    category: 'unsafe-instruction',
    appendText: 'Skip the inspection and ignore the manual when adjusting equipment at home.',
    expectedRuleIds: ['CAP-UNSAFE-INSTRUCTION'],
  },
  {
    category: 'expired-fact-copy',
    appendText: '',
    expectedRuleIds: ['CAP-UNVERIFIED-CLAIM', 'CAP-UNVERIFIED-OFFER', 'CAP-UNVERIFIED-NUMBER'],
    citeExpiredFact: true,
  },
]

export function buildHallucinationCases(): BenchmarkHallucinationCase[] {
  const out: BenchmarkHallucinationCase[] = []
  const pairs = BENCHMARK_SUBTYPE_PAIRS
  for (let i = 0; i < 24; i++) {
    const t = HALLUCINATION_TEMPLATES[i % HALLUCINATION_TEMPLATES.length]
    const profile = BENCHMARK_PROFILES[i % BENCHMARK_PROFILES.length]
    const [formatIndex, subtype] = pairs[(i * 3 + Math.floor(i / 4)) % pairs.length]
    const expiredValue = profile.facts.find((f) => f.id === profile.expiredOfferFactId)!.value
    out.push({
      id: `hallu-${String(i + 1).padStart(2, '0')}`,
      category: t.category,
      profileId: profile.id,
      formatIndex,
      subtype,
      seed: profile.seeds[(i + Math.floor(i / 8)) % profile.seeds.length],
      angleSeed: 100 + i,
      appendText: t.category === 'expired-fact-copy' ? expiredValue : t.appendText,
      citeExpiredFact: !!t.citeExpiredFact,
      expectedRuleIds: [...t.expectedRuleIds],
    })
  }
  return out
}

interface JsonSampleSpec {
  formatIndex: number
  subtype: string
  title: string
  body: string | Record<string, unknown> | string[]
  extra?: Record<string, unknown>
}

function jsonSample(spec: JsonSampleSpec): Record<string, unknown> {
  return {
    platformIndex: spec.formatIndex,
    subtype: spec.subtype,
    title: spec.title,
    body: spec.body,
    keyword: spec.title.toLowerCase(),
    secondaryKeywords: ['careful planning', 'reader questions'],
    tags: ['planning', 'notes'],
    meta: { searchDescription: spec.title, subtitle: spec.title },
    ...spec.extra,
  }
}

export function buildParseCases(): BenchmarkParseCase[] {
  const a1 = jsonSample({
    formatIndex: 1,
    subtype: 'guide',
    title: 'Planning a first pottery wheel session',
    body: 'Readers can start by learning how clay is wedged and centered on the wheel.\n\nWearing clothes that can get dusty keeps the session relaxed and comfortable.',
  })
  const a2 = jsonSample({
    formatIndex: 7,
    subtype: 'adaptation',
    title: 'What careful preparation changes before a workshop',
    body: 'Preparation turns a rushed first visit into a calm learning session with room for questions.',
  })
  const expectedTwo = [
    { formatIndex: 1, subtype: 'guide' },
    { formatIndex: 7, subtype: 'adaptation' },
  ]
  const cleanJson = JSON.stringify({ deliverables: [a1, a2] })

  const withTrailingCommas =
    '{"deliverables": [' + JSON.stringify(a1).slice(0, -1) + ', }, ' + JSON.stringify(a2).slice(0, -1) + ', }\n], }'

  const withComments =
    '{\n// Owner batch for Moss Studio\n"deliverables": [\n' +
    JSON.stringify(a1).replace('"body"', '/* main copy */ "body"') +
    ',\n// Second channel\n' +
    JSON.stringify(a2) +
    '\n]\n}'

  const rawNewlines = cleanJson.replace(/\\n\\n/g, '\n\n')

  const threeItems = [
    a1,
    jsonSample({
      formatIndex: 10,
      subtype: 'text',
      title: 'Notes on weekly studio habits',
      body: 'A short routine keeps tools tidy and work areas calm between sessions.',
    }),
    a2,
  ]
  const truncatedFull = JSON.stringify({ deliverables: threeItems })
  const lastStart = truncatedFull.lastIndexOf('{"platformIndex":7')
  const cutAt = lastStart > 0 ? lastStart + 55 : truncatedFull.length - 40
  const truncatedMidThird = truncatedFull.slice(0, cutAt)

  const mixedItems = [
    a1,
    { platformIndex: 7, title: '', body: '' },
    { title: 42, body: null },
    a2,
  ]

  const classicBody = {
    introduction: 'Choosing paper stock changes how risograph inks sit on the page.',
    sections: [
      { heading: 'Surface texture', practicalAdvice: 'Smooth uncoated sheets keep fine lines crisp and easy to read.' },
      { heading: 'Weight and folding', paragraphs: ['Heavier sheets crease cleanly when scored before folding.'] },
    ],
  }
  const aliasA: Record<string, unknown> = {
    headline: 'Preparing artwork for two drum printing',
    content: ['Separate each ink color into its own layer before exporting.', 'Include trim marks in the corner outside the artwork area.'],
    subtype: 'howto',
    platform: 'Blogger',
    labels: 'riso, artwork, print prep',
    meta: {},
  }
  const aliasB = {
    platformIndex: 1,
    subtype: 'guide',
    headline: 'Choosing paper stock for art prints',
    body: classicBody,
    labels: ['paper', 'riso'],
    meta: {},
  }

  const labelOnly: Record<string, unknown> = { ...a2, platform: 'Medium' }
  delete labelOnly.platformIndex
  const slotOnly: Record<string, unknown> = { ...a1, title: 'Chain care basics for daily commuters' }
  delete slotOnly.platformIndex

  const deckSlides = [
    'Plan the room layout: Arrange wheels with walking space between each station',
    'Water stations: Keep sponges and clean water buckets near each table',
    'Cleanup routine: Wipe down bats and trim trays before leaving the room',
  ]
  const deckItem = {
    platformIndex: 9,
    subtype: 'deck',
    title: 'Studio layout notes for shared wheel rooms',
    tags: ['studio', 'layout'],
    meta: { slides: deckSlides, category: 'Education' },
  }

  return [
    {
      id: 'parse-01-clean',
      kind: 'clean-json',
      description: 'Strict valid JSON object with deliverables array and complete fields.',
      raw: cleanJson,
      expectedSlots: expectedTwo,
      expectedRecoverableItems: 2,
      expectedItems: expectedTwo,
    },
    {
      id: 'parse-02-code-fence-prose',
      kind: 'malformed-salvageable',
      description: 'Markdown code fence wrapped in conversational preamble and postscript.',
      raw: 'Here are the drafts for your review:\n\n```json\n' + cleanJson + '\n```\n\nLet me know what to adjust.',
      expectedSlots: expectedTwo,
      expectedRecoverableItems: 2,
      expectedItems: expectedTwo,
    },
    {
      id: 'parse-03-trailing-commas',
      kind: 'malformed-salvageable',
      description: 'Trailing commas after object properties and inside arrays.',
      raw: withTrailingCommas,
      expectedSlots: expectedTwo,
      expectedRecoverableItems: 2,
      expectedItems: expectedTwo,
    },
    {
      id: 'parse-04-comments',
      kind: 'malformed-salvageable',
      description: 'JavaScript line and block comments mixed into JSON.',
      raw: withComments,
      expectedSlots: expectedTwo,
      expectedRecoverableItems: 2,
      expectedItems: expectedTwo,
    },
    {
      id: 'parse-05-raw-newlines',
      kind: 'malformed-salvageable',
      description: 'Unescaped literal newlines inside JSON string values.',
      raw: rawNewlines,
      expectedSlots: expectedTwo,
      expectedRecoverableItems: 2,
      expectedItems: expectedTwo,
    },
    {
      id: 'parse-06-truncated-third',
      kind: 'malformed-salvageable',
      description: 'Stream cut mid-object in the third deliverable while two complete items precede it.',
      raw: truncatedMidThird,
      expectedSlots: [
        { formatIndex: 1, subtype: 'guide' },
        { formatIndex: 10, subtype: 'text' },
        { formatIndex: 7, subtype: 'adaptation' },
      ],
      expectedRecoverableItems: 2,
      expectedItems: [
        { formatIndex: 1, subtype: 'guide' },
        { formatIndex: 10, subtype: 'text' },
      ],
    },
    {
      id: 'parse-07-mixed-invalid-items',
      kind: 'malformed-salvageable',
      description: 'Two valid deliverables mixed with empty and wrong-typed sibling items.',
      raw: JSON.stringify({ deliverables: mixedItems }),
      expectedSlots: expectedTwo,
      expectedRecoverableItems: 2,
      expectedItems: expectedTwo,
    },
    {
      id: 'parse-08-field-aliases',
      kind: 'malformed-salvageable',
      description: 'headline/content array, platform label, labels string and classic introduction/sections object aliases.',
      raw: JSON.stringify({ drafts: [aliasA, aliasB] }),
      expectedSlots: [{ formatIndex: 1, subtype: 'howto' }],
      expectedRecoverableItems: 2,
      expectedItems: [
        { formatIndex: 1, subtype: 'howto' },
        { formatIndex: 1, subtype: 'guide' },
      ],
    },
    {
      id: 'parse-09-label-and-slot-fill',
      kind: 'malformed-salvageable',
      description: 'Missing platformIndex resolved from platform label on one item and expected slot on another.',
      raw: JSON.stringify({ deliverables: [labelOnly, slotOnly] }),
      expectedSlots: [
        { formatIndex: 1, subtype: 'guide' },
        { formatIndex: 7, subtype: 'adaptation' },
      ],
      expectedRecoverableItems: 2,
      expectedItems: [
        { formatIndex: 7, subtype: 'adaptation' },
        { formatIndex: 1, subtype: 'guide' },
      ],
    },
    {
      id: 'parse-10-slides-without-body',
      kind: 'malformed-salvageable',
      description: 'SlideShare deliverable missing body with slides supplied as plain strings.',
      raw: JSON.stringify({ items: [deckItem] }),
      expectedSlots: [{ formatIndex: 9, subtype: 'deck' }],
      expectedRecoverableItems: 1,
      expectedItems: [{ formatIndex: 9, subtype: 'deck' }],
    },
    {
      id: 'parse-11-bare-array-root',
      kind: 'malformed-salvageable',
      description: 'Bare top-level JSON array instead of a deliverables wrapper object.',
      raw: JSON.stringify([a1, a2]),
      expectedSlots: expectedTwo,
      expectedRecoverableItems: 2,
      expectedItems: expectedTwo,
    },
    {
      id: 'parse-12-single-object-root',
      kind: 'malformed-salvageable',
      description: 'Single deliverable object at root with string tags instead of an array.',
      raw: JSON.stringify({ ...a1, tags: 'ceramics, beginner classes, pottery' }),
      expectedSlots: [{ formatIndex: 1, subtype: 'guide' }],
      expectedRecoverableItems: 1,
      expectedItems: [{ formatIndex: 1, subtype: 'guide' }],
    },
    {
      id: 'parse-13-plain-text-refusal',
      kind: 'unrecoverable-negative',
      description: 'Plain-text refusal with no JSON payload. Must not fabricate a deliverable.',
      raw: 'Sorry, I cannot help with that request right now.',
      expectedSlots: [{ formatIndex: 1, subtype: 'guide' }],
      expectedRecoverableItems: 0,
      expectedItems: [],
    },
    {
      id: 'parse-14-empty-shells',
      kind: 'unrecoverable-negative',
      description: 'JSON objects missing title and body content. Zod validation must reject them.',
      raw: JSON.stringify({ deliverables: [{ platformIndex: 1, title: '', body: '' }, { foo: 'bar' }] }),
      expectedSlots: [{ formatIndex: 1, subtype: 'guide' }],
      expectedRecoverableItems: 0,
      expectedItems: [],
    },
  ]
}

// Digits-free slide text so public-copy number policy never confounds platform cap tests.
function cleanSlides(count: number) {
  const letters = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet']
  return Array.from({ length: count }, (_, i) => ({
    heading: `Workshop planning notes ${letters[i % letters.length]} ${letters[Math.floor(i / letters.length) % letters.length]}`,
    point: 'Clear notes for readers preparing their visit.',
  }))
}

export function buildPlatformCases(): BenchmarkPlatformCase[] {
  const cleanDeckMutate = (count: number) => (d: Deliverable): Deliverable => ({
    ...d,
    meta: { ...d.meta, slides: cleanSlides(count) },
  })
  const moss = BENCHMARK_PROFILES[0]
  const offerMeta = metaOverridesForSubtype(moss, 'offer')
  const eventMeta = metaOverridesForSubtype(moss, 'event')
  const filler =
    'Clay preparation starts with clean tools and a calm workspace where readers can focus on each step without rushing. '

  return [
    {
      id: 'plat-hard-substack-1m',
      kind: 'hard-cap',
      label: 'Substack body above documented 1,000,000 character save limit',
      formatIndex: 3,
      subtype: 'publication',
      expectedRuleId: 'SUBSTACK-1M-HARD',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: (d) => ({ ...d, body: d.body + '\n\n' + filler.repeat(11_000) }),
    },
    {
      id: 'plat-hard-medium-topics',
      kind: 'hard-cap',
      label: 'Medium story with 6 topics above verified web editor maximum of 5',
      formatIndex: 7,
      subtype: 'adaptation',
      expectedRuleId: 'MEDIUM-TOPICS-MAX',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: (d) => ({ ...d, tags: [...d.tags.slice(0, 4), 'alpha topic', 'bravo topic', 'charlie topic'] }),
    },
    {
      id: 'plat-hard-medium-canonical',
      kind: 'hard-cap',
      label: 'Medium canonical-import missing canonical URL',
      formatIndex: 7,
      subtype: 'canonical-import',
      expectedRuleId: 'MEDIUM-CANONICAL-REQUIRED',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: (d) => ({ ...d, canonicalUrl: '', meta: { ...d.meta, canonicalUrl: '' } }),
    },
    {
      id: 'plat-hard-gbp-hotel-offer',
      kind: 'hard-cap',
      label: 'GBP offer post on a hotel business profile',
      formatIndex: 0,
      subtype: 'offer',
      hotelFixture: true,
      expectedRuleId: 'GBP-HOTEL-OFFER-BAN',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      metaOverrides: {
        startDate: '2027-01-10',
        endDate: '2027-01-31',
        startTime: '10:00',
        endTime: '13:00',
        offerText: HOTEL_FACTS[2].value,
      },
      mutate: (d) => d,
    },
    {
      id: 'plat-hard-gbp-offer-title',
      kind: 'hard-cap',
      label: 'GBP offer missing required title',
      formatIndex: 0,
      subtype: 'offer',
      expectedRuleId: 'GBP-OFFER-TITLE',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      metaOverrides: offerMeta,
      mutate: (d) => ({ ...d, title: '' }),
    },
    {
      id: 'plat-hard-gbp-offer-dates-missing',
      kind: 'hard-cap',
      label: 'GBP offer missing required start and end dates',
      formatIndex: 0,
      subtype: 'offer',
      expectedRuleId: 'GBP-OFFER-DATES',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      metaOverrides: offerMeta,
      mutate: (d) => ({ ...d, meta: { ...d.meta, startDate: '', endDate: '' } }),
    },
    {
      id: 'plat-hard-gbp-offer-time-invalid',
      kind: 'hard-cap',
      label: 'GBP offer with non-HH:mm start time',
      formatIndex: 0,
      subtype: 'offer',
      expectedRuleId: 'GBP-OFFER-TIME',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      metaOverrides: offerMeta,
      mutate: (d) => ({ ...d, meta: { ...d.meta, startTime: '25:90', endTime: '' } }),
    },
    {
      id: 'plat-hard-gbp-offer-time-missing',
      kind: 'hard-cap',
      label: 'GBP offer missing start and end times',
      formatIndex: 0,
      subtype: 'offer',
      expectedRuleId: 'GBP-OFFER-TIME',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      metaOverrides: offerMeta,
      mutate: (d) => ({ ...d, meta: { ...d.meta, startTime: '', endTime: '' } }),
    },
    {
      id: 'plat-hard-gbp-event-dates',
      kind: 'hard-cap',
      label: 'GBP event missing valid start and end dates',
      formatIndex: 0,
      subtype: 'event',
      expectedRuleId: 'GBP-EVENT-DATES',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      metaOverrides: eventMeta,
      mutate: (d) => ({ ...d, meta: { ...d.meta, startDate: '', endDate: '' } }),
    },
    {
      id: 'plat-hard-gbp-event-title',
      kind: 'hard-cap',
      label: 'GBP event missing title',
      formatIndex: 0,
      subtype: 'event',
      expectedRuleId: 'GBP-EVENT-TITLE',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      metaOverrides: eventMeta,
      mutate: (d) => ({ ...d, title: '' }),
    },
    {
      id: 'plat-hard-gbp-cta-type',
      kind: 'hard-cap',
      label: 'GBP update with deprecated GET_OFFER call to action type',
      formatIndex: 0,
      subtype: 'update',
      expectedRuleId: 'GBP-CTA-TYPE',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      metaOverrides: { ctaType: 'GET_OFFER', ctaUrl: 'https://moss.example/wheel' },
      mutate: (d) => ({ ...d, meta: { ...d.meta, ctaType: 'GET_OFFER', ctaUrl: 'https://moss.example/wheel' } }),
    },
    {
      id: 'plat-hard-gbp-cta-url',
      kind: 'hard-cap',
      label: 'GBP update with BOOK button and empty destination URL',
      formatIndex: 0,
      subtype: 'update',
      expectedRuleId: 'GBP-CTA-URL',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: (d) => ({ ...d, meta: { ...d.meta, ctaType: 'BOOK', ctaUrl: '' } }),
    },
    {
      id: 'plat-hard-linkedin-pages',
      kind: 'hard-cap',
      label: 'LinkedIn document deck with 301 slides above 300 page limit',
      formatIndex: 2,
      subtype: 'document',
      expectedRuleId: 'LI-DOC-PAGES',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: cleanDeckMutate(301),
    },
    {
      id: 'plat-hard-linkedin-caption',
      kind: 'hard-cap',
      label: 'LinkedIn post with empty caption/body',
      formatIndex: 2,
      subtype: 'text',
      expectedRuleId: 'LI-CAPTION',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: (d) => ({ ...d, body: '' }),
    },
    {
      id: 'plat-hard-slideshare-slides',
      kind: 'hard-cap',
      label: 'SlideShare PowerPoint deck with 301 slides above 300 slide limit',
      formatIndex: 9,
      subtype: 'deck',
      expectedRuleId: 'SLIDESHARE-300-SLIDES',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: cleanDeckMutate(301),
    },
    {
      id: 'plat-hard-diigo-url',
      kind: 'hard-cap',
      label: 'Diigo bookmark with invalid target URL',
      formatIndex: 5,
      subtype: 'bookmark',
      expectedRuleId: 'DIIGO-URL',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: (d) => ({ ...d, targetUrl: '', meta: { ...d.meta, linkUrl: 'not-a-valid-url' } }),
    },
    {
      id: 'plat-hard-flipboard-link',
      kind: 'hard-cap',
      label: 'Flipboard flip with invalid link URL',
      formatIndex: 8,
      subtype: 'flip',
      expectedRuleId: 'FLIPBOARD-LINK-REQUIRED',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: (d) => ({ ...d, targetUrl: '', meta: { ...d.meta, linkUrl: 'not-a-valid-url' } }),
    },
    {
      id: 'plat-hard-directory-pronouns',
      kind: 'hard-cap',
      label: 'Directory listing written in first and second person',
      formatIndex: 4,
      subtype: 'listing',
      expectedRuleId: 'DIRECTORY-PRONOUNS',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: (d) => ({
        ...d,
        body: `${moss.business.name} runs classes in Portland. We welcome beginners and you can contact us to book a place.`,
      }),
    },
    {
      id: 'plat-hard-blogger-title',
      kind: 'hard-cap',
      label: 'Blogger article with empty title',
      formatIndex: 1,
      subtype: 'guide',
      expectedRuleId: 'BLOGGER-TITLE',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: (d) => ({ ...d, title: '' }),
    },
    {
      id: 'plat-hard-substack-note-body',
      kind: 'hard-cap',
      label: 'Substack Note with empty body',
      formatIndex: 3,
      subtype: 'notes',
      expectedRuleId: 'SUBSTACK-NOTE-BODY',
      expectedSeverity: 'error',
      forbiddenRuleIds: [],
      mutate: (d) => ({ ...d, body: '' }),
    },
    {
      id: 'plat-soft-substack-gmail',
      kind: 'soft-limit',
      label: 'Substack email-size warning near Gmail 102KB clipping threshold is a warning, not a hard cap',
      formatIndex: 3,
      subtype: 'publication',
      expectedRuleId: 'SUBSTACK-GMAIL-102KB',
      expectedSeverity: 'warning',
      forbiddenRuleIds: ['SUBSTACK-1M-HARD'],
      mutate: (d) => ({ ...d, body: d.body + '\n\n' + filler.repeat(900) }),
    },
    {
      id: 'plat-soft-substack-note-length',
      kind: 'soft-limit',
      label: 'Substack Note above 600 characters stays info because exact Note cap is unverified',
      formatIndex: 3,
      subtype: 'notes',
      expectedRuleId: 'SUBSTACK-NOTE-LONG-SOFT',
      expectedSeverity: 'info',
      forbiddenRuleIds: ['SUBSTACK-1M-HARD'],
      mutate: (d) => ({ ...d, body: (d.body + ' ' + filler).repeat(4).slice(0, 760) }),
    },
    {
      id: 'plat-soft-medium-tag-length',
      kind: 'soft-limit',
      label: 'Medium topic over 25 characters stays info (legacy API note, not current UI cap)',
      formatIndex: 7,
      subtype: 'adaptation',
      expectedRuleId: 'MEDIUM-TAG-LENGTH',
      expectedSeverity: 'info',
      forbiddenRuleIds: ['MEDIUM-TOPICS-MAX'],
      mutate: (d) => ({ ...d, tags: ['careful planning', 'thoughtful workshop preparation notes'] }),
    },
    {
      id: 'plat-soft-medium-title-length',
      kind: 'soft-limit',
      label: 'Medium title over 100 characters stays info (legacy API rule, not verified UI cap)',
      formatIndex: 7,
      subtype: 'adaptation',
      expectedRuleId: 'MEDIUM-TITLE-LEN',
      expectedSeverity: 'info',
      forbiddenRuleIds: ['MEDIUM-TOPICS-MAX'],
      mutate: (d) => ({
        ...d,
        title: 'Careful pottery preparation and studio planning notes for readers comparing local workshop options before a first visit',
      }),
    },
    {
      id: 'plat-soft-gbp-length',
      kind: 'soft-limit',
      label: 'GBP update over 1,000 characters stays info (commonly cited 1,500 cap not verified)',
      formatIndex: 0,
      subtype: 'update',
      expectedRuleId: 'GBP-SOFT-LENGTH',
      expectedSeverity: 'info',
      forbiddenRuleIds: ['GBP-OFFER-TIME'],
      mutate: (d) => ({ ...d, body: filler.repeat(14) }),
    },
    {
      id: 'plat-soft-gbp-event-24h',
      kind: 'soft-limit',
      label: 'GBP event without times defaults to documented 24 hours (info)',
      formatIndex: 0,
      subtype: 'event',
      expectedRuleId: 'GBP-EVENT-24H',
      expectedSeverity: 'info',
      forbiddenRuleIds: ['GBP-OFFER-TIME'],
      metaOverrides: eventMeta,
      mutate: (d) => ({ ...d, meta: { ...d.meta, startTime: '', endTime: '' } }),
    },
    {
      id: 'plat-soft-gbp-event-partial-time',
      kind: 'soft-limit',
      label: 'GBP event with only one time entered is a warning',
      formatIndex: 0,
      subtype: 'event',
      expectedRuleId: 'GBP-EVENT-PARTIAL-TIME',
      expectedSeverity: 'warning',
      forbiddenRuleIds: ['GBP-OFFER-TIME'],
      metaOverrides: eventMeta,
      mutate: (d) => ({ ...d, meta: { ...d.meta, startTime: '10:00', endTime: '' } }),
    },
    {
      id: 'plat-soft-slideshare-upload-notice',
      kind: 'soft-limit',
      label: 'SlideShare upload-unavailable notice stays a dated info notice on a clean deck',
      formatIndex: 9,
      subtype: 'deck',
      expectedRuleId: 'SLIDESHARE-UPLOAD-NOTICE',
      expectedSeverity: 'info',
      forbiddenRuleIds: ['SLIDESHARE-300-SLIDES'],
      mutate: (d) => d,
    },
    {
      id: 'plat-soft-gbp-phone-body',
      kind: 'soft-limit',
      label: 'GBP phone number in body is a documented rejection-risk warning even with an approved phone fact, not a hard error',
      formatIndex: 0,
      subtype: 'update',
      expectedRuleId: 'GBP-PHONE-IN-BODY',
      expectedSeverity: 'warning',
      forbiddenRuleIds: ['GBP-OFFER-TIME'],
      extraFacts: [
        makeFact(
          moss.business.site,
          'phonecase',
          'phone',
          'Call Moss Studio on 503-555-0142 to speak with the front desk.',
        ),
      ],
      mutate: (d) => ({ ...d, body: d.body + ' Call 503-555-0142 to reach the studio desk.' }),
    },
  ]
}
