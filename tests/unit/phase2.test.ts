import { it, expect, describe } from 'vitest'
import type { Brief, CaptionDraft, Profile, VerifiedFact } from '../../src/core/types'
import {
  candidateFactsFromReview,
  candidateFactsFromProfile,
  mergeFactCandidates,
  activeFacts,
} from '../../src/core/facts/facts'
import { generateCaption, variantAction } from '../../src/core/captions/writer'
import { checkCaption, evidenceFindings } from '../../src/core/captions/policy'
import { checkVariation } from '../../src/core/captions/variation'
import { aiDraftEvidenceErrors, buildAiPayload, parseAiDraft } from '../../src/core/captions/ai'
import { sanitizeSentenceTitle } from '../../src/core/captions/text'
import { previewBackup } from '../../src/adapters/browser/backup'
import data from '../../resources/demo/catalog.json'
import type { Store } from '../../src/core/types'

const NOW = '2026-12-24T12:00:00.000Z'
const TODAY = '2026-12-24'

function fact(over: Partial<VerifiedFact> & Pick<VerifiedFact, 'id' | 'kind' | 'value'>): VerifiedFact {
  return {
    profileId: 'site_demo',
    label: over.kind,
    sourceExcerpt: 'Seen on the site.',
    sourceUrl: 'https://example.org/',
    checkedAt: '2026-12-20',
    status: 'approved',
    source: 'site',
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  }
}

const profile: Pick<Profile, 'name' | 'tableName'> = {
  name: 'Example Home Services',
  tableName: 'Example Home Services',
}

const baseFacts: VerifiedFact[] = [
  fact({ id: 'f_service', kind: 'service', value: 'AC tune-up', url: 'https://example.org/tune' }),
  fact({ id: 'f_detail', kind: 'credential', value: 'Licensed and insured' }),
  fact({ id: 'f_area', kind: 'service_area', value: 'Sample City' }),
  fact({ id: 'f_home', kind: 'page', value: 'Home page', url: 'https://example.org/' }),
  fact({ id: 'f_tune', kind: 'page', value: 'Tune-up page', url: 'https://example.org/tune' }),
  fact({
    id: 'f_offer',
    kind: 'offer',
    value: 'Save $50 on an AC tune-up through June 30',
    url: 'https://example.org/offers',
  }),
  fact({ id: 'f_offers_page', kind: 'page', value: 'Offers page', url: 'https://example.org/offers' }),
  fact({ id: 'f_phone', kind: 'phone', value: '(555) 555-0100' }),
]

function brief(over: Partial<Brief> = {}): Brief {
  return {
    id: 'p1',
    profileId: 'site_demo',
    date: '2027-03-01',
    day: 'Mon',
    week: 1,
    title: 'What to expect during an AC tune-up',
    keyword: 'AC tune-up Sample City',
    secondary: ['AC tune-up near me'],
    intent: 'Informational',
    variation: 'Tips',
    recurrence: 'Generic',
    focus: 'Answer one customer question about AC tune-ups.',
    trust: 'Unverified planning trust line.',
    angle: 'Describe a concrete step the customer can take.',
    visual: 'Team photo.',
    targetLabel: 'Tune-up page',
    targetUrl: 'https://example.org/tune',
    cta: 'Learn more',
    ctaUrl: 'https://example.org/tune',
    tag: 'Evergreen',
    ...over,
  }
}

describe('verified facts', () => {
  it('turns site review fields into pending facts with sources', () => {
    const facts = candidateFactsFromReview(
      'site_demo',
      { name: 'Example', phone: '(555) 555-0100', city: 'Sample City', site: 'example.org' },
      {
        url: 'https://example.org/',
        domain: 'example.org',
        pages: {
          home: { url: 'https://example.org/' },
          contact: { url: 'https://example.org/contact' },
          offers: { url: 'https://example.org/offers' },
        },
        services: [{ name: 'AC tune-up', url: 'https://example.org/tune' }],
        trustSignals: ['Licensed and insured', 'Family owned since 1998'],
        hasOffers: true,
        hasFreeEstimate: true,
      },
      NOW,
    )
    expect(facts.every((f) => f.status === 'pending')).toBe(true)
    expect(facts.find((f) => f.kind === 'service')?.url).toBe('https://example.org/tune')
    expect(facts.find((f) => f.kind === 'credential')?.value).toBe('Licensed and insured')
    expect(facts.find((f) => f.kind === 'page' && f.url === 'https://example.org/contact')).toBeTruthy()
    expect(facts.some((f) => f.kind === 'offer')).toBe(true)
    expect(facts.find((f) => f.kind === 'phone')?.sourceUrl).toBe('https://example.org/')
  })

  it('seeds profile suggestions without approving them and merges without duplicates', () => {
    const seeded = candidateFactsFromProfile(
      'demo',
      { ...(profile as Profile), location: 'Sample City', site: 'example.org', chipMeta: 'Demo' },
      { generic: [{ targetLabel: 'Demo website', targetUrl: 'https://example.org/' }], seasonal: {} },
      NOW,
    )
    expect(seeded.every((f) => f.status === 'pending')).toBe(true)
    expect(seeded.some((f) => f.kind === 'service')).toBe(false)
    const once = mergeFactCandidates([], seeded)
    const twice = mergeFactCandidates(once, seeded)
    expect(twice.length).toBe(once.length)
    const approved = once.map((f) =>
      f.kind === 'service_area' ? { ...f, status: 'approved' as const } : f,
    )
    const kept = mergeFactCandidates(approved, seeded)
    expect(kept.find((f) => f.kind === 'service_area')?.status).toBe('approved')
  })

  it('excludes pending, rejected and expired facts from active facts', () => {
    const list = [
      fact({ id: 'a', kind: 'service', value: 'A' }),
      fact({ id: 'b', kind: 'service', value: 'B', status: 'pending' }),
      fact({ id: 'c', kind: 'service', value: 'C', status: 'rejected' }),
      fact({ id: 'd', kind: 'offer', value: 'D', expiresAt: '2026-12-23' }),
    ]
    expect(activeFacts(list, TODAY).map((f) => f.id)).toEqual(['a'])
  })
})

describe('deterministic caption writer', () => {
  it('uses approved facts only and produces a caption ready for the editor', () => {
    const gen = generateCaption({ brief: brief(), profile, facts: baseFacts, today: TODAY })
    expect(gen.ok).toBe(true)
    expect(gen.body).toContain('AC tune-up')
    expect(gen.body).toContain('Licensed and insured')
    expect(gen.body).toContain('Serving Sample City')
    expect(gen.body).not.toContain('Unverified planning trust line')
    expect(gen.factIds).toEqual(expect.arrayContaining(['f_service', 'f_detail', 'f_area']))
    expect(gen.factIds.every((id) => baseFacts.find((f) => f.id === id)?.status === 'approved')).toBe(
      true,
    )
    const check = checkCaption(
      {
        title: gen.title,
        body: gen.body,
        cta: gen.cta,
        ctaUrl: gen.ctaUrl,
        targetUrl: gen.targetUrl,
        factIds: gen.factIds,
        missingFacts: gen.missingFacts,
      },
      {
        facts: baseFacts,
        briefKeyword: 'AC tune-up Sample City',
        profilePhone: '(555) 555-0100',
        strictMode: true,
        today: TODAY,
      },
    )
    expect(check.status).toBe('Ready for editor')
    expect(check.counts).toEqual({ correction: 0, review: 0 })
  })

  it('omits pending facts and reports a gap when no service fact is approved', () => {
    const pendingOnly = baseFacts.map((f) =>
      f.id === 'f_detail' ? { ...f, status: 'pending' as const } : f,
    )
    const gen = generateCaption({ brief: brief(), profile, facts: pendingOnly, today: TODAY })
    expect(gen.ok).toBe(true)
    expect(gen.body).not.toContain('Licensed and insured')
    const none = generateCaption({
      brief: brief(),
      profile,
      facts: baseFacts.filter((f) => f.kind !== 'service'),
      today: TODAY,
    })
    expect(none.ok).toBe(false)
    expect(none.body).toBe('')
    expect(none.missingFacts.join(' ')).toContain('Approved service fact')
  })

  it('requires an approved offer fact for sale and deal posts', () => {
    const sale = brief({
      variation: 'Sale',
      title: 'Ask About Current AC Tune-Up Specials Before You Book',
      keyword: 'AC tune-up specials Sample City',
      intent: 'Transactional',
      targetLabel: 'Offers page',
      targetUrl: 'https://example.org/offers',
      cta: 'Learn more',
      ctaUrl: 'https://example.org/offers',
    })
    const withoutOffer = generateCaption({
      brief: sale,
      profile,
      facts: baseFacts.filter((f) => f.kind !== 'offer'),
      today: TODAY,
    })
    expect(withoutOffer.ok).toBe(false)
    expect(withoutOffer.missingFacts.join(' ')).toContain('Approved offer or promotion fact')
    const withOffer = generateCaption({ brief: sale, profile, facts: baseFacts, today: TODAY })
    expect(withOffer.ok).toBe(true)
    expect(withOffer.body).toContain('Save $50')
    expect(withOffer.factIds).toContain('f_offer')
    const check = checkCaption(
      {
        title: withOffer.title,
        body: withOffer.body,
        cta: withOffer.cta,
        ctaUrl: withOffer.ctaUrl,
        targetUrl: withOffer.targetUrl,
        factIds: withOffer.factIds,
        missingFacts: withOffer.missingFacts,
      },
      { facts: baseFacts, strictMode: true, today: TODAY },
    )
    // The brief title says Specials while the approved offer wording only mentions an offer, so the claim check catches it.
    expect(
      check.findings.some(
        (f) => f.ruleId === 'CAP-UNVERIFIED-OFFER' || f.ruleId === 'CAP-UNVERIFIED-CLAIM',
      ),
    ).toBe(true)
  })

  it('supports another opening, another angle and shorten', () => {
    const base = generateCaption({ brief: brief(), profile, facts: baseFacts, today: TODAY })
    const opening = generateCaption({
      brief: brief(),
      profile,
      facts: baseFacts,
      variants: variantAction(base.variants, 'opening'),
      today: TODAY,
    })
    expect(opening.body).not.toBe(base.body)
    expect(opening.body.split('\n\n')[0]).not.toBe(base.body.split('\n\n')[0])
    const angle = generateCaption({
      brief: brief(),
      profile,
      facts: baseFacts,
      variants: variantAction(base.variants, 'angle'),
      today: TODAY,
    })
    expect(angle.body).not.toBe(base.body)
    const short = generateCaption({
      brief: brief(),
      profile,
      facts: baseFacts,
      variants: variantAction(base.variants, 'shorten'),
      today: TODAY,
    })
    expect(short.body.length).toBeLessThan(base.body.length)
    expect(short.body).not.toContain('Licensed and insured')
  })

  it('sanitizes titles with banned punctuation', () => {
    expect(sanitizeSentenceTitle('AC tune-up: what to know; before booking')).toBe(
      'AC tune up what to know before booking',
    )
    expect(sanitizeSentenceTitle('', 'Fallback title')).toBe('Fallback title')
  })
})

describe('caption policy checks', () => {
  const ready = generateCaption({ brief: brief(), profile, facts: baseFacts, today: TODAY })
  const readyInput = (over: Record<string, unknown> = {}) => ({
    title: ready.title,
    body: ready.body,
    cta: ready.cta,
    ctaUrl: ready.ctaUrl,
    targetUrl: ready.targetUrl,
    factIds: ready.factIds,
    missingFacts: ready.missingFacts,
    ...over,
  })
  const ctx = (over: Record<string, unknown> = {}) => ({
    facts: baseFacts,
    briefKeyword: brief().keyword,
    profilePhone: '(555) 555-0100',
    strictMode: true,
    today: TODAY,
    ...over,
  })

  it('flags title punctuation, empty content and missing gaps', () => {
    const punct = checkCaption(readyInput({ title: 'AC tune-up: what to know' }), ctx())
    expect(punct.findings.some((f) => f.ruleId === 'CAP-TITLE-PUNCT')).toBe(true)
    const empty = checkCaption(
      readyInput({ title: '', body: '', factIds: [], missingFacts: ['Approved service fact'] }),
      ctx(),
    )
    expect(empty.status).toBe('Needs correction')
    expect(empty.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(['CAP-TITLE-EMPTY', 'CAP-BODY-EMPTY', 'CAP-EVIDENCE-GAP', 'CAP-FACT-NONE']),
    )
  })

  it('blocks expired, rejected and missing cited facts', () => {
    const expired = baseFacts.map((f) =>
      f.id === 'f_offer' ? { ...f, expiresAt: '2026-12-01', url: 'https://example.org/offers' } : f,
    )
    const res = checkCaption(
      readyInput({ factIds: ['f_offer', 'f_service', 'f_missing'] }),
      ctx({ facts: expired }),
    )
    expect(res.findings.some((f) => f.ruleId === 'CAP-FACT-EXPIRED')).toBe(true)
    expect(res.findings.some((f) => f.ruleId === 'CAP-FACT-NOT-APPROVED')).toBe(true)
    expect(res.sources.find((s) => s.id === 'f_offer')?.state).toBe('expired')
    expect(res.sources.find((s) => s.id === 'f_missing')?.state).toBe('missing')
  })

  it('flags unapproved numbers, claim words, offers and review counts', () => {
    const body = 'Get a guaranteed $99 tune-up with 5-star service and 200 happy customers today!'
    const res = checkCaption(readyInput({ body }), ctx())
    const ids = res.findings.map((f) => f.ruleId)
    expect(ids).toEqual(
      expect.arrayContaining([
        'CAP-UNVERIFIED-NUMBER',
        'CAP-UNVERIFIED-CLAIM',
        'CAP-UNVERIFIED-OFFER',
        'CAP-FABRICATED-REVIEW',
      ]),
    )
    expect(res.status).toBe('Needs correction')
  })

  it('allows numbers and claims found in approved facts only', () => {
    const body =
      'Our current offer is simple. Save $50 on an AC tune-up through June 30. Ask about AC tune-up with our licensed and insured team.'
    expect(evidenceFindings(body, baseFacts, TODAY).filter((f) => f.severity === 'correction')).toEqual(
      [],
    )
  })

  it('handles strict contact rules and call now', () => {
    const withPhone = checkCaption(
      readyInput({ body: ready.body + ' Call (555) 555-0100 or email hello@example.org.' }),
      ctx(),
    )
    expect(withPhone.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(['CAP-CONTACT-PHONE', 'CAP-CONTACT-EMAIL']),
    )
    const relaxed = checkCaption(
      readyInput({ body: ready.body + ' Call (555) 555-0100.' }),
      ctx({ strictMode: false, facts: baseFacts.filter((f) => f.kind !== 'phone') }),
    )
    expect(relaxed.findings.some((f) => f.ruleId === 'CAP-CONTACT-UNVERIFIED')).toBe(true)
    const call = checkCaption(readyInput({ cta: 'Call now', ctaUrl: 'https://example.org/tune' }), ctx())
    expect(call.findings.some((f) => f.ruleId === 'CAP-CTA-CALL-LINK')).toBe(true)
    const callNoPhone = checkCaption(
      readyInput({ cta: 'Call now', ctaUrl: null }),
      ctx({ facts: baseFacts.filter((f) => f.kind !== 'phone' && f.kind !== 'service_area') }),
    )
    expect(callNoPhone.findings.some((f) => f.ruleId === 'CAP-CTA-PHONE')).toBe(true)
  })

  it('checks CTA destinations and target page facts', () => {
    const bad = checkCaption(readyInput({ cta: 'Learn more', ctaUrl: '' }), ctx())
    expect(bad.findings.some((f) => f.ruleId === 'CAP-CTA-LINK')).toBe(true)
    const noFact = checkCaption(
      readyInput(),
      ctx({ facts: baseFacts.filter((f) => f.url !== 'https://example.org/tune') }),
    )
    expect(
      noFact.findings.some(
        (f) => f.ruleId === 'CAP-CTA-DEST-UNVERIFIED' || f.ruleId === 'CAP-TARGET-UNVERIFIED',
      ),
    ).toBe(true)
  })
})

const historyRow = (over: Record<string, string> = {}) => ({
  date: '2026-12-10',
  title: 'A different winter title',
  caption: 'A completely different caption about heating that does not repeat anything here.',
  keyword: 'heating tune-up',
  target: '',
  image: '',
  coordinates: '',
  link: '',
  status: 'Live',
  ...over,
})

describe('variation checks', () => {
  const baseInput = () => ({
    postId: 'p1',
    profileId: 'site_demo',
    draftTitle: 'What to expect during an AC tune-up',
    draftBody:
      'Wondering when to schedule AC tune-up? A simple place to start is a quick question about what the visit includes. Serving Sample City. Use the Learn more button for details.',
    keyword: 'AC tune-up Sample City',
    variation: 'Tips',
    planPosts: [] as any[],
    planDrafts: {} as Record<string, any>,
    history: null as any[] | null,
    otherLocations: [] as any[],
    ownCity: 'Sample City',
    today: TODAY,
  })

  it('notes when no workbook is loaded and checks local plan duplicates', () => {
    const input = baseInput()
    input.planPosts = [
      {
        id: 'p1',
        profileId: 'site_demo',
        title: input.draftTitle,
        keyword: input.keyword,
        variation: 'Tips',
      },
      {
        id: 'p2',
        profileId: 'site_demo',
        title: 'Another post',
        keyword: input.keyword,
        variation: 'Tips',
      },
      {
        id: 'p3',
        profileId: 'site_demo',
        title: 'Third post',
        keyword: 'other keyword',
        variation: 'Tips',
      },
    ]
    input.planDrafts = {
      p2: { title: 'Different', body: input.draftBody, status: 'draft' },
      p3: { title: input.draftTitle, body: 'Short other body that is here.', status: 'draft' },
    }
    const res = checkVariation(input)
    expect(res.historyLoaded).toBe(false)
    expect(res.notes.join(' ')).toMatch(/History not loaded/)
    expect(res.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(['VAR-BATCH-ANGLE', 'VAR-BATCH-DUPLICATE']),
    )
  })

  it('blocks recent duplicate titles and captions, and flags recent openings and keywords', () => {
    const input = baseInput()
    input.history = [
      historyRow({
        date: '2026-12-01',
        title: input.draftTitle,
        caption: input.draftBody,
        keyword: input.keyword,
      }),
    ]
    const res = checkVariation(input)
    expect(res.historyLoaded).toBe(true)
    const ids = res.findings.map((f) => f.ruleId)
    expect(ids).toEqual(expect.arrayContaining(['VAR-60-TITLE', 'VAR-60-CAPTION', 'VAR-30-KEYWORD']))
    const openingOnly = baseInput()
    openingOnly.history = [
      historyRow({
        date: '2026-12-10',
        title: 'Different title for this one',
        caption:
          'Wondering when to schedule AC tune-up? Here is another older post with the same opening.',
        keyword: 'something else',
      }),
    ]
    expect(checkVariation(openingOnly).findings.map((f) => f.ruleId)).toContain('VAR-30-OPENING')
  })

  it('ignores history older than sixty days', () => {
    const input = baseInput()
    input.history = [
      historyRow({
        date: '2026-09-01',
        title: input.draftTitle,
        caption: input.draftBody,
        keyword: input.keyword,
      }),
    ]
    const res = checkVariation(input)
    expect(res.findings).toEqual([])
    expect(res.notes.join(' ')).toMatch(/No history rows fall within the last 60 days/)
  })

  it('flags city swaps between sister locations', () => {
    const input = baseInput()
    input.draftTitle = 'AC tune-up in Sample City'
    input.draftBody =
      'Wondering when to schedule AC tune-up in Sample City? A simple place to start is a quick question about what the visit includes. Serving Sample City. Use the Learn more button for details.'
    input.otherLocations = [
      {
        profileId: 'site_other',
        label: 'Sister Heating',
        city: 'Other Town',
        rows: [
          historyRow({
            date: '2026-12-01',
            title: 'AC tune-up in Other Town',
            caption:
              'Wondering when to schedule AC tune-up in Other Town? A simple place to start is a quick question about what the visit includes. Serving Other Town. Use the Learn more button for details.',
          }),
        ],
      },
    ]
    const res = checkVariation(input)
    expect(res.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(['VAR-SISTER-TITLE', 'VAR-SISTER-CAPTION']),
    )
  })
})

describe('optional AI draft validation', () => {
  it('validates the structured response shape', () => {
    const ok = parseAiDraft({
      title: 'A careful title',
      body: 'A caption body that is long enough to pass the schema requirements.',
      factIds: ['f_service'],
      visualBrief: 'A photo idea',
      missingFacts: [],
    })
    expect(ok.ok).toBe(true)
    expect(parseAiDraft({ title: 'Only title' }).ok).toBe(false)
    expect(parseAiDraft({ title: 'T', body: 'short', factIds: [] }).ok).toBe(false)
  })

  it('sends only approved facts and recent openings in the AI payload', () => {
    const payload = buildAiPayload({
      brief: brief(),
      profile,
      facts: baseFacts,
      recentOpenings: ['An old opener'],
      today: TODAY,
    })
    const ids = payload.approvedFacts.map((f) => f.id)
    expect(ids).toContain('f_service')
    expect(ids).not.toContain('f_pending')
    expect(JSON.stringify(payload)).not.toContain('Unverified planning trust line')
    const pending = baseFacts.concat([
      fact({ id: 'f_pending', kind: 'service', value: 'Pending secret', status: 'pending' }),
    ])
    const withPending = buildAiPayload({ brief: brief(), profile, facts: pending, today: TODAY })
    expect(JSON.stringify(withPending)).not.toContain('Pending secret')
    expect(payload.recentOpenings).toEqual(['An old opener'])
  })

  it('rejects fabricated fact ids, unapproved numbers and missing evidence', () => {
    const draft = {
      title: 'Save $50 on your AC tune-up',
      body: 'Save $50 on an AC tune-up this month with our team.',
      factIds: ['f_offer'],
      visualBrief: '',
      missingFacts: [] as string[],
    }
    expect(aiDraftEvidenceErrors(draft, baseFacts, TODAY)).toEqual([])
    const badId = aiDraftEvidenceErrors({ ...draft, factIds: ['f_made_up'] }, baseFacts, TODAY)
    expect(badId.join(' ')).toMatch(/Unknown or unapproved fact id/)
    const badNumber = aiDraftEvidenceErrors(
      {
        ...draft,
        title: 'Save $99 on your AC tune-up',
        body: 'Save $99 on an AC tune-up this month with our team.',
      },
      baseFacts,
      TODAY,
    )
    expect(badNumber.join(' ')).toMatch(/CAP-UNVERIFIED-NUMBER/)
    const gap = aiDraftEvidenceErrors({ ...draft, missingFacts: ['Offer terms'] }, baseFacts, TODAY)
    expect(gap.join(' ')).toMatch(/missing evidence/i)
  })
})

describe('backup compatibility for facts and drafts', () => {
  const starter = { ...data.INITIAL_PLAN_META, posts: data.STARTER_POSTS, used: {}, drafts: {} } as any
  const bundle: Store = {
    currentPlanId: starter.id,
    plans: { [starter.id]: starter },
    profiles: {},
    facts: {},
  }
  const postId = data.STARTER_POSTS[0].id
  const savedFact = fact({
    id: 'fact_demo_1',
    profileId: 'demo',
    kind: 'service',
    value: 'Demo service',
  })
  const savedDraft: CaptionDraft = {
    postId,
    profileId: 'demo',
    title: 'Saved caption title',
    body: 'Saved caption body about Demo service.',
    cta: 'Learn more',
    ctaUrl: 'https://example.org/',
    targetLabel: 'Demo website',
    targetUrl: 'https://example.org/',
    factIds: ['fact_demo_1'],
    visualBrief: 'Team photo.',
    missingFacts: [],
    status: 'approved',
    generatedBy: 'template',
    revisions: [
      {
        id: 'rev_1',
        at: NOW,
        action: 'generated',
        title: 'Saved caption title',
        body: 'Saved caption body about Demo service.',
        factIds: ['fact_demo_1'],
        missingFacts: [],
        generatedBy: 'template',
      },
    ],
    variants: { opening: 0, angle: 0, shorten: false },
    createdAt: NOW,
    updatedAt: NOW,
    approvedAt: NOW,
  }
  const withData: Store = structuredClone(bundle)
  withData.facts = { demo: [savedFact] }
  withData.plans[starter.id].drafts = { [postId]: savedDraft }
  const restore = (x: unknown, base = bundle) =>
    previewBackup(JSON.stringify(x), base, structuredClone(starter), ['demo'])

  it('round-trips facts and drafts without conflicts', () => {
    const first = restore({ workspace: withData })
    expect(first.conflicts).toEqual([])
    expect(first.next.facts?.demo).toEqual([savedFact])
    expect(first.next.plans[starter.id].drafts?.[postId]).toEqual(savedDraft)
    const again = restore({ workspace: first.next }, first.next)
    expect(again.conflicts).toEqual([])
    expect(again.next).toEqual(first.next)
  })

  it('still restores older backups without facts or drafts', () => {
    const old = restore({ workspace: bundle })
    expect(old.conflicts).toEqual([])
    expect(old.next.facts).toEqual({})
    expect(old.next.plans[starter.id].drafts).toEqual({})
  })

  it('stops conflicting facts and invalid facts', () => {
    const changed = structuredClone(withData)
    changed.facts!.demo[0].status = 'rejected'
    const conflict = restore({ workspace: changed }, withData)
    expect(conflict.conflicts.some((c) => c.startsWith('fact '))).toBe(true)
    const invalid = structuredClone(withData)
    invalid.facts!.demo[0].kind = 'made-up' as any
    expect(() => restore({ workspace: invalid })).toThrow()
  })
})
