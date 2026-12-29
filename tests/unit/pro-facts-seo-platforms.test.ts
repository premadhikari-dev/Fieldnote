import { describe, expect, it } from 'vitest'
import { buildOfflineSeoBrief, parseKeywordImport } from '../../src/studio/pro/seo'
import { PLATFORM_CITATIONS, PLATFORM_ENGINES, engineFor } from '../../src/studio/pro/platform-engines'
import { validateDeliverable } from '../../src/studio/pro/quality'
import type { Deliverable, DeliverableMeta, OfferMetaInput } from '../../src/studio/pro/types'
import type { FactKind, VerifiedFact } from '../../src/evidence/facts'
import type { Business } from '../../src/studio/source'

const TODAY = '2027-01-15'

function mkFact(id: string, kind: FactKind, value: string, extra: Partial<VerifiedFact> = {}): VerifiedFact {
  const at = '2026-12-01T09:00:00.000Z'
  return {
    id,
    profileId: 'https://moss.example',
    kind,
    value,
    label: kind,
    sourceExcerpt: value,
    sourceUrl: 'https://moss.example/wheel',
    checkedAt: at,
    status: 'approved',
    source: 'manual',
    createdAt: at,
    updatedAt: at,
    ...extra,
  }
}

const business: Business = {
  name: 'Moss Studio',
  site: 'https://moss.example',
  area: 'Portland',
  audience: 'Beginners and hobbyists',
  notes: 'Owner private memo only.',
  topics: [
    { name: 'pottery wheel classes', url: 'https://moss.example/wheel', detail: '' },
    { name: 'handbuilding workshops', url: 'https://moss.example/handbuilding', detail: '' },
  ],
  sample: 'Tone sample only, never factual.',
  faq: '',
  process: '',
  mistake: '',
  difference: '',
}

const facts: VerifiedFact[] = [
  mkFact('f1', 'service', 'Moss Studio runs small group pottery wheel classes for beginners in Portland.'),
  mkFact('f2', 'process', 'Instructors teach wedging clay, centering on the wheel, pulling walls and trimming.'),
  mkFact('f3', 'differentiator', 'Every student gets one-to-one feedback at their own pottery wheel.'),
  mkFact('f4', 'service', 'Handbuilding workshops cover pinch pots, slab construction and coil vessels.'),
  mkFact('f5', 'phone', 'Call Moss Studio on 503-555-0142 to ask about class times.'),
  mkFact('f-expired', 'offer', 'Old winter special of $88 off with guaranteed savings.', { expiresAt: '2026-12-01' }),
]

const seo = buildOfflineSeoBrief(business, 'pottery wheel classes', 'Help beginners plan a class', facts, {
  targetPageUrl: 'https://moss.example/wheel',
  now: '2027-01-15T12:00:00.000Z',
})

function draftFor(
  formatIndex: number,
  subtype?: string,
  metaOverrides?: Record<string, unknown>,
  opts: { biz?: Business; facts?: VerifiedFact[]; isHotel?: boolean; industry?: string } = {},
): Deliverable {
  const biz = opts.biz || business
  const useFacts = opts.facts || facts
  const targetUrl = biz.topics[0]?.url || biz.site
  const localSeo = buildOfflineSeoBrief(biz, targetUrl ? biz.topics[0].name : biz.name, 'Plan a visit', useFacts, {
    targetPageUrl: targetUrl,
    now: '2027-01-15T12:00:00.000Z',
  })
  return engineFor(formatIndex).offlineDraft({
    business: biz,
    industry: opts.industry || 'Ceramics studio',
    isHotel: opts.isHotel || false,
    facts: useFacts,
    seo: localSeo,
    subtype,
    targetUrl,
    metaOverrides: metaOverrides as DeliverableMeta & OfferMetaInput,
    angleSeed: 3,
    today: TODAY,
    now: '2027-01-15T12:00:00.000Z',
  })
}

function check(d: Deliverable, opts: { isHotel?: boolean } = {}) {
  const isHotel = !!opts.isHotel
  return validateDeliverable(d, {
    business,
    industry: isHotel ? 'Hotel' : 'Ceramics studio',
    isHotel,
    facts,
    seo,
    siblings: [],
    today: TODAY,
  })
}

function hasRule(d: Deliverable, ruleId: string, severity?: string) {
  return check(d).findings.some((f) => f.ruleId === ruleId && (!severity || f.severity === severity))
}

describe('SEO research metrics and user keyword imports', () => {
  it('never fabricates search volume, difficulty or CPC in offline briefs', () => {
    expect(seo.keywords.length).toBeGreaterThan(0)
    for (const k of seo.keywords) {
      expect(k.metrics.volume).toBe('unavailable')
      expect(k.metrics.difficulty).toBe('unavailable')
      expect(k.metrics.cpc).toBe('unavailable')
    }
  })

  it('refuses an off-domain target URL in favor of a verified same-origin page', () => {
    const off = buildOfflineSeoBrief(business, 'pottery wheel classes', 'Goal', facts, {
      targetPageUrl: 'https://unrelated-domain.example/spam',
      now: '2027-01-15T12:00:00.000Z',
    })
    expect(off.targetPageUrl).not.toContain('unrelated-domain.example')
    expect(off.targetPageUrl.startsWith('https://moss.example')).toBe(true)
  })

  it('keeps numeric metrics from CSV imports with User import source attribution', () => {
    const csv = [
      'Keyword,Volume,Difficulty,CPC,Intent',
      'pottery wheel classes,1200,34,1.85,commercial',
      '"handbuilding workshops, beginners",640,18,0.95,informational',
      'keyword only row,,,,',
    ].join('\n')
    const res = parseKeywordImport(csv, 'moss-keywords.csv')
    expect(res.format).toBe('csv')
    expect(res.sourceLabel).toBe('User import from moss-keywords.csv')
    expect(res.items).toHaveLength(3)
    const first = res.items[0]
    expect(first.metrics.volume).toBe(1200)
    expect(first.metrics.difficulty).toBe(34)
    expect(first.metrics.cpc).toBeCloseTo(1.85)
    expect(first.metrics.source).toBe('User import from moss-keywords.csv')
    expect(first.metrics.source).not.toContain('keyword only')
    expect(res.metricsSummary).toContain('User import from moss-keywords.csv')
    expect(res.metricsSummary).toContain('not live-verified')

    const third = res.items[2]
    expect(third.metrics.volume).toBe('unavailable')
    expect(third.metrics.difficulty).toBe('unavailable')
    expect(third.metrics.cpc).toBe('unavailable')
    expect(third.metrics.source).toContain('User import from moss-keywords.csv')
    expect(third.metrics.source).toContain('keyword only')
  })

  it('supports TSV, JSON and plain keyword lists and rejects broken JSON safely', () => {
    const tsv = parseKeywordImport('query\tvolume\nwheel classes\t2200\n', 'import.tsv')
    expect(tsv.format).toBe('tsv')
    expect(tsv.items[0].metrics.volume).toBe(2200)
    expect(tsv.items[0].metrics.source).toContain('import.tsv')

    const json = parseKeywordImport(
      JSON.stringify({ keywords: [{ query: 'slab roller basics', volume: 410 }, { keyword: 'coil building' }] }),
      'keywords.json',
    )
    expect(json.format).toBe('json')
    expect(json.items).toHaveLength(2)
    expect(json.items[0].metrics.volume).toBe(410)
    expect(json.items[1].metrics.volume).toBe('unavailable')

    const stringList = parseKeywordImport(JSON.stringify(['wheel throwing basics', 'kiln care']), 'list.json')
    expect(stringList.items).toHaveLength(2)
    expect(stringList.items[0].metrics.volume).toBe('unavailable')

    const mixed = parseKeywordImport(
      JSON.stringify({ keywords: [{ query: 'slab roller basics', volume: 410 }, 'bare string ignored'] }),
      'mixed.json',
    )
    expect(mixed.items).toHaveLength(1)
    expect(mixed.skipped).toBe(1)

    const bad = parseKeywordImport('{not valid json', 'bad.json')
    expect(bad.items).toEqual([])
    expect(bad.warnings.length).toBeGreaterThan(0)
  })

  it('deduplicates imported keywords case-insensitively and skips empty keyword cells', () => {
    const csv = 'keyword,volume\nWheel Classes,100\nwheel classes,999\n,50\n'
    const res = parseKeywordImport(csv, 'dedupe.csv')
    expect(res.items).toHaveLength(1)
    expect(res.items[0].metrics.volume).toBe(100)
    expect(res.skipped).toBeGreaterThanOrEqual(1)
  })
})

describe('Platform citations and engines', () => {
  it('covers all 11 platforms with ordered numeric format indices 0..10', () => {
    expect(PLATFORM_ENGINES).toHaveLength(11)
    expect(PLATFORM_ENGINES.map((e) => e.formatIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it('records 2026-12-29 retrieval date, official URLs and direct vs reader-proxy method on citations', () => {
    const entries = Object.values(PLATFORM_CITATIONS)
    expect(entries.length).toBeGreaterThanOrEqual(11)
    for (const c of entries) {
      expect(c.retrievedAt).toBe('2026-12-29')
      expect(c.url.startsWith('https://')).toBe(true)
      expect(c.url.includes('r.jina.ai')).toBe(false)
      expect(['direct', 'reader-proxy']).toContain(c.method)
    }
  })

  it('produces clean baseline drafts on all 11 platforms with zero hard errors', () => {
    const subtypes: [number, string | undefined][] = [
      [0, 'update'],
      [1, 'guide'],
      [2, 'text'],
      [3, 'publication'],
      [4, 'listing'],
      [5, 'bookmark'],
      [6, 'discussion'],
      [7, 'adaptation'],
      [8, 'flip'],
      [9, 'deck'],
      [10, 'text'],
    ]
    for (const [fi, sub] of subtypes) {
      const d = draftFor(fi, sub)
      const report = check(d)
      const errors = report.findings.filter((f) => f.severity === 'error').map((f) => f.ruleId)
      expect(errors, `clean baseline for format ${fi} ${sub}: ${errors.join(', ')}`).toEqual([])
      expect(report.gate).not.toBe('blocked')
    }
  })
})

describe('Verified platform hard caps stay errors and unverified caps stay soft', () => {
  it('enforces Medium 5-topic limit and treats legacy tag length and title length as info', () => {
    const sixTopics = { ...draftFor(7, 'adaptation'), tags: ['one', 'two', 'three', 'four', 'five', 'six'] }
    expect(hasRule(sixTopics, 'MEDIUM-TOPICS-MAX', 'error')).toBe(true)
    expect(check(sixTopics).gate).toBe('blocked')

    const fiveTopics = { ...sixTopics, tags: sixTopics.tags.slice(0, 5) }
    expect(hasRule(fiveTopics, 'MEDIUM-TOPICS-MAX')).toBe(false)

    const longTag = { ...fiveTopics, tags: ['thoughtful pottery preparation notes for first visits'] }
    expect(hasRule(longTag, 'MEDIUM-TAG-LENGTH', 'info')).toBe(true)
    expect(hasRule(longTag, 'MEDIUM-TOPICS-MAX')).toBe(false)

    const longTitle = {
      ...fiveTopics,
      title:
        'Careful pottery preparation and studio planning notes for readers comparing local workshop options before their first visit',
    }
    expect(longTitle.title.length).toBeGreaterThan(100)
    expect(hasRule(longTitle, 'MEDIUM-TITLE-LEN', 'info')).toBe(true)
    expect(check(longTitle).findings.some((f) => f.ruleId === 'MEDIUM-TITLE-LEN' && f.severity === 'error')).toBe(false)
  })

  it('requires canonical URL for Medium canonical-import only on that subtype', () => {
    const ci = draftFor(7, 'canonical-import', {}, { facts })
    const withCanonical = {
      ...ci,
      canonicalUrl: 'https://moss.example/wheel',
      meta: { ...ci.meta, canonicalMode: 'canonical-import' as const, canonicalUrl: 'https://moss.example/wheel' },
    }
    expect(hasRule(withCanonical, 'MEDIUM-CANONICAL-REQUIRED')).toBe(false)
    const missing = {
      ...withCanonical,
      canonicalUrl: '',
      meta: { ...withCanonical.meta, canonicalUrl: '' },
    }
    expect(hasRule(missing, 'MEDIUM-CANONICAL-REQUIRED', 'error')).toBe(true)
  })

  it('separates Substack 1M hard cap from Gmail 102KB warning and unverified Note length info', () => {
    const pub = draftFor(3, 'publication')
    const filler =
      'Clay preparation starts with clean tools and a calm workspace where readers can focus on each step. '
    const nearGmail = { ...pub, body: pub.body + '\n\n' + filler.repeat(1200) }
    expect(new TextEncoder().encode(nearGmail.body).length).toBeGreaterThan(102_400)
    expect(nearGmail.body.length).toBeLessThan(1_000_000)
    expect(hasRule(nearGmail, 'SUBSTACK-GMAIL-102KB', 'warning')).toBe(true)
    expect(hasRule(nearGmail, 'SUBSTACK-1M-HARD')).toBe(false)
    expect(check(nearGmail).gate).not.toBe('blocked')

    const over1m = { ...pub, body: pub.body + filler.repeat(11_500) }
    expect(over1m.body.length).toBeGreaterThan(1_000_000)
    expect(hasRule(over1m, 'SUBSTACK-1M-HARD', 'error')).toBe(true)
    expect(check(over1m).gate).toBe('blocked')

    const note = draftFor(3, 'notes')
    const longNote = { ...note, body: (note.body + ' ' + filler).repeat(4).slice(0, 720) }
    expect(longNote.body.length).toBeGreaterThan(600)
    expect(hasRule(longNote, 'SUBSTACK-NOTE-LONG-SOFT', 'info')).toBe(true)
    expect(hasRule(longNote, 'SUBSTACK-NOTE-BODY')).toBe(false)

    const emptyNote = { ...note, body: '   ' }
    expect(hasRule(emptyNote, 'SUBSTACK-NOTE-BODY', 'error')).toBe(true)
  })

  it('enforces GBP offer/event/CTA rules and hotel offer ban with documented severities', () => {
    const offerMeta = {
      startDate: '2027-01-10',
      endDate: '2027-01-31',
      startTime: '10:00',
      endTime: '13:00',
      offerText: 'Seasonal offer: $18 off with code STUDIO18, valid through 2027-02-28.',
    }
    const offer = draftFor(0, 'offer', offerMeta)
    expect(hasRule(offer, 'GBP-OFFER-TITLE')).toBe(false)
    expect(hasRule({ ...offer, title: '' }, 'GBP-OFFER-TITLE', 'error')).toBe(true)
    const noDates = { ...offer, meta: { ...offer.meta, startDate: '', endDate: '' } }
    expect(hasRule(noDates, 'GBP-OFFER-DATES', 'error')).toBe(true)
    const noTime = { ...offer, meta: { ...offer.meta, startTime: '', endTime: '' } }
    expect(hasRule(noTime, 'GBP-OFFER-TIME', 'error')).toBe(true)
    const offerCta = { ...offer, meta: { ...offer.meta, ctaType: 'GET_OFFER' } }
    expect(hasRule(offerCta, 'GBP-CTA-TYPE')).toBe(false)

    const update = draftFor(0, 'update')
    const badCta = { ...update, meta: { ...update.meta, ctaType: 'GET_OFFER', ctaUrl: 'https://moss.example/wheel' } }
    expect(hasRule(badCta, 'GBP-CTA-TYPE', 'error')).toBe(true)

    const bookNoUrl = { ...update, meta: { ...update.meta, ctaType: 'BOOK', ctaUrl: '' } }
    expect(hasRule(bookNoUrl, 'GBP-CTA-URL', 'error')).toBe(true)

    const callWithUrl = { ...update, meta: { ...update.meta, ctaType: 'CALL', ctaUrl: 'https://moss.example/wheel' } }
    expect(hasRule(callWithUrl, 'GBP-CALL-URL', 'warning')).toBe(true)
    expect(hasRule(callWithUrl, 'GBP-CTA-URL')).toBe(false)

    const phoneBody = { ...update, body: update.body + ' Call 503-555-0142 today.' }
    expect(hasRule(phoneBody, 'GBP-PHONE-IN-BODY', 'warning')).toBe(true)
    expect(hasRule(phoneBody, 'CAP-UNVERIFIED-NUMBER')).toBe(false)

    const longGbp = { ...update, body: ('Moss Studio welcomes beginners to pottery wheel classes in Portland. ').repeat(16) }
    expect(longGbp.body.length).toBeGreaterThan(1000)
    expect(hasRule(longGbp, 'GBP-SOFT-LENGTH', 'info')).toBe(true)

    const eventMeta = { startDate: '2027-02-12', endDate: '2027-02-12', startTime: '10:00', endTime: '12:00' }
    const ev = draftFor(0, 'event', eventMeta)
    expect(hasRule({ ...ev, title: '' }, 'GBP-EVENT-TITLE', 'error')).toBe(true)
    const evNoDates = { ...ev, meta: { ...ev.meta, startDate: '', endDate: '' } }
    expect(hasRule(evNoDates, 'GBP-EVENT-DATES', 'error')).toBe(true)
    const evNoTime = { ...ev, meta: { ...ev.meta, startTime: '', endTime: '' } }
    expect(hasRule(evNoTime, 'GBP-EVENT-24H', 'info')).toBe(true)
    const evPartial = { ...ev, meta: { ...ev.meta, endTime: '' } }
    expect(hasRule(evPartial, 'GBP-EVENT-PARTIAL-TIME', 'warning')).toBe(true)
    expect(hasRule(evPartial, 'GBP-EVENT-24H')).toBe(false)

    const hotelBiz: Business = {
      ...business,
      name: 'Harbor View Lodge',
      site: 'https://harborview.example',
      area: 'Galway',
      topics: [{ name: 'coastal rooms', url: 'https://harborview.example/rooms', detail: '' }],
    }
    const hotelOffer = draftFor(0, 'offer', offerMeta, { biz: hotelBiz, isHotel: true, industry: 'Hotel' })
    const hotelReport = validateDeliverable(hotelOffer, {
      business: hotelBiz,
      industry: 'Hotel',
      isHotel: true,
      facts,
      seo,
      siblings: [],
      today: TODAY,
    })
    expect(hotelReport.findings.some((f) => f.ruleId === 'GBP-HOTEL-OFFER-BAN' && f.severity === 'error')).toBe(true)
  })

  it('enforces document slide limits and treats SlideShare upload availability as info only', () => {
    const cleanSlides = Array.from({ length: 301 }, (_, i) => ({
      heading: `Workshop planning note letter ${String.fromCharCode(97 + (i % 26))}`,
      point: 'Clear guidance for studio visitors.',
    }))
    const li = draftFor(2, 'document')
    const li301 = { ...li, meta: { ...li.meta, slides: cleanSlides } }
    expect(hasRule(li301, 'LI-DOC-PAGES', 'error')).toBe(true)
    expect(hasRule({ ...li, body: '' }, 'LI-CAPTION', 'error')).toBe(true)

    const ss = draftFor(9, 'deck')
    expect(hasRule(ss, 'SLIDESHARE-UPLOAD-NOTICE', 'info')).toBe(true)
    expect(hasRule(ss, 'SLIDESHARE-300-SLIDES')).toBe(false)
    const ss301 = { ...ss, meta: { ...ss.meta, slides: cleanSlides } }
    expect(hasRule(ss301, 'SLIDESHARE-300-SLIDES', 'error')).toBe(true)
  })

  it('enforces Directory, Diigo, Flipboard and Blogger structural rules', () => {
    const listing = draftFor(4, 'listing')
    const pronounBody = `${business.name} offers pottery classes in Portland. We help you learn at your own pace with friendly guidance.`
    expect(hasRule({ ...listing, body: pronounBody }, 'DIRECTORY-PRONOUNS', 'error')).toBe(true)

    const diigo = draftFor(5, 'bookmark')
    expect(hasRule({ ...diigo, targetUrl: '', meta: { ...diigo.meta, linkUrl: '' } }, 'DIIGO-URL', 'error')).toBe(true)

    const flip = draftFor(8, 'flip')
    expect(
      hasRule({ ...flip, targetUrl: '', meta: { ...flip.meta, linkUrl: 'not a url' } }, 'FLIPBOARD-LINK-REQUIRED', 'error'),
    ).toBe(true)

    const blogger = draftFor(1, 'guide')
    expect(hasRule({ ...blogger, title: '' }, 'BLOGGER-TITLE', 'error')).toBe(true)
  })
})
