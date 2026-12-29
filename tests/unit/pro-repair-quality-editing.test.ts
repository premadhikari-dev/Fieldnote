import { describe, expect, it } from 'vitest'
import { parseDeliverables, parseEditorialReview, isValidDeliverableShape } from '../../src/studio/pro/repair'
import { aiDeliverableSchema } from '../../src/studio/pro/schemas'
import {
  applySafeFixes,
  crossDeliverableSimilarity,
  curatedPublicText,
  similarityBetween,
  validateDeliverable,
} from '../../src/studio/pro/quality'
import {
  pushRevision,
  replaceSection,
  restoreRevision,
  rewriteIntroOffline,
  setApproval,
  setPlanning,
  splitSections,
  updateDeliverable,
  wordDelta,
} from '../../src/studio/pro/editing'
import {
  csvEscape,
  exportCalendarIcs,
  exportContentPlanCsv,
  exportDeckHtml,
  exportFilename,
  exportPlainHtml,
  exportProjectsJson,
  exportProjectsMarkdown,
  icsEscape,
  icsFoldLine,
  projectFileSlug,
} from '../../src/studio/pro/exporters'
import { engineFor, PLATFORM_ENGINES } from '../../src/studio/pro/platform-engines'
import { buildOfflineSeoBrief } from '../../src/studio/pro/seo'
import { buildCleanCases, buildParseCases, BENCHMARK_TODAY, profileById } from '../../src/studio/pro/benchmarks'
import { defaultStudioSettings } from '../../src/studio/pro/storage'
import type { Deliverable, StudioProject } from '../../src/studio/pro/types'
import type { Business } from '../../src/studio/source'

function makeBusiness(): Business {
  return profileById('moss').business
}

function makeDraft(overrides: Partial<Deliverable> = {}): Deliverable {
  const profile = profileById('moss')
  const targetUrl = profile.business.topics[0].url
  const seo = buildOfflineSeoBrief(
    profile.business,
    profile.seeds[0],
    profile.goal,
    profile.facts,
    { targetPageUrl: targetUrl, now: '2027-01-15T12:00:00.000Z' },
  )
  const base = engineFor(1).offlineDraft({
    business: profile.business,
    industry: profile.industry,
    isHotel: false,
    facts: profile.facts,
    seo,
    subtype: 'guide',
    targetUrl,
    angleSeed: 1,
    today: BENCHMARK_TODAY,
    now: '2027-01-15T12:00:00.000Z',
  })
  return { ...base, ...overrides, meta: { ...base.meta, ...(overrides.meta || {}) } }
}

function makeProject(overrides: Partial<StudioProject> = {}): StudioProject {
  const d = overrides.deliverable || makeDraft()
  const now = '2027-01-15T12:00:00.000Z'
  return {
    id: 'proj-test-1',
    profileId: 'https://moss.example',
    title: d.title,
    briefId: 'brief-test-1',
    formatIndex: d.platformIndex,
    subtype: d.subtype,
    deliverable: d,
    approval: 'draft',
    planning: 'unplanned',
    revisions: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('JSON repair and Zod schema validation', () => {
  it('passes the full 14-case repair benchmark including truncation salvage and negative controls', () => {
    for (const c of buildParseCases()) {
      const res = parseDeliverables(c.raw, c.expectedSlots, {
        now: '2027-01-15T12:00:00.000Z',
        facts: profileById('moss').facts,
        today: BENCHMARK_TODAY,
      })
      expect(res.valid.length, `${c.id} count`).toBe(c.expectedRecoverableItems)
      for (const item of c.expectedItems) {
        expect(
          res.valid.some(
            (d) => d.platformIndex === item.formatIndex && d.subtype === item.subtype,
          ),
          `${c.id} expected ${item.formatIndex}:${item.subtype}`,
        ).toBe(true)
      }
      for (const d of res.valid) {
        expect(aiDeliverableSchema.safeParse(d).success, `${c.id} schema`).toBe(true)
        expect(isValidDeliverableShape(d)).toBe(true)
      }
      if (c.kind === 'clean-json') expect(res.repaired).toBe(false)
      // Text-level repair flag is set only when JSON syntax text itself had to be repaired or salvaged.
      if (
        [
          'parse-03-trailing-commas',
          'parse-04-comments',
          'parse-05-raw-newlines',
          'parse-06-truncated-third',
          'parse-08-field-aliases',
          'parse-09-label-and-slot-fill',
          'parse-10-slides-without-body',
          'parse-12-single-object-root',
        ].includes(c.id)
      )
        expect(res.repaired, `${c.id} repaired flag`).toBe(true)
    }
  })

  it('never invents deliverables for unfilled slots and reports failures instead', () => {
    const raw = JSON.stringify({
      deliverables: [
        {
          platformIndex: 0,
          subtype: 'update',
          title: 'Moss Studio wheel classes update',
          body: 'Moss Studio runs small group pottery wheel classes for beginners in Portland.',
        },
      ],
    })
    const res = parseDeliverables(
      raw,
      [
        { formatIndex: 0, subtype: 'update' },
        { formatIndex: 7, subtype: 'adaptation' },
      ],
      { now: '2027-01-15T12:00:00.000Z', today: BENCHMARK_TODAY },
    )
    expect(res.valid).toHaveLength(1)
    expect(res.failed.length).toBeGreaterThan(0)
    expect(res.valid.every((d) => d.platformIndex === 0)).toBe(true)
  })

  it('rejects out-of-range platform indices and non-positive or out-of-range review scores', () => {
    expect(
      aiDeliverableSchema.safeParse({ ...makeDraft(), platformIndex: 11 }).success,
    ).toBe(false)
    expect(aiDeliverableSchema.safeParse({ ...makeDraft(), platformIndex: -1 }).success).toBe(false)
    expect(aiDeliverableSchema.safeParse({ ...makeDraft(), body: '' }).success).toBe(false)

    const review = parseEditorialReview(
      'Here is my review:\n```json\n' +
        JSON.stringify({
          score: 88,
          summary: 'Solid structure and grounded facts.',
          findings: [{ severity: 'warning', area: 'Hook', message: 'Opening is generic.', fix: 'Lead with a reader question.' }],
        }) +
        '\n```',
    )
    expect(review?.score).toBe(88)
    expect(review?.findings).toHaveLength(1)

    expect(
      parseEditorialReview(JSON.stringify({ score: 140, summary: 'Too high', findings: [] })),
    ).toBeNull()
    expect(parseEditorialReview('No JSON in this editorial response at all.')).toBeNull()
  })
})

describe('Quality gates, curated public text and cross-deliverable similarity', () => {
  it('curatedPublicText strips list ordinals and excludes internal metadata notes', () => {
    const d = makeDraft({
      body: '1. Wedging clay removes air pockets from each bag.\n\n2) Centering keeps the pot steady on the wheel.',
      meta: {
        termsConditions: 'Terms valid until 2035 with $777 handling charge',
        availabilityNotice: 'Checked 2027 with code 998877',
      },
    })
    const pub = curatedPublicText(d)
    expect(pub).not.toMatch(/^\d{1,2}[.)]/m)
    expect(pub).toContain('Wedging clay removes air pockets')
    expect(pub).not.toContain('2035')
    expect(pub).not.toContain('998877')
    expect(pub).not.toContain('$777')

    const report = validateDeliverable(d, {
      business: makeBusiness(),
      facts: profileById('moss').facts,
      seo: makeSeo(),
      siblings: [],
      today: BENCHMARK_TODAY,
    })
    expect(report.findings.some((f) => f.ruleId === 'CAP-UNVERIFIED-NUMBER')).toBe(false)
  })

  it('scopes similarity findings to supplied siblings and excludes self by id', () => {
    const d = makeDraft()
    const identicalSibling = { ...d, id: 'sibling-copy-id', platformIndex: 7, platform: 'Medium' }
    const report = validateDeliverable(d, {
      business: makeBusiness(),
      facts: profileById('moss').facts,
      seo: makeSeo(),
      siblings: [identicalSibling, d],
      today: BENCHMARK_TODAY,
    })
    expect(report.findings.some((f) => f.ruleId === 'SIM-HIGH' && f.severity === 'error')).toBe(true)
    expect(report.gate).toBe('blocked')
    expect(report.metrics.maxSiblingSimilarity).toBeCloseTo(1, 2)
    // report.similarity lists pairs touching d.id against siblings only (self with same id filtered out).
    expect(report.similarity.some((p) => p.aId === identicalSibling.id || p.bId === identicalSibling.id)).toBe(true)

    const solo = validateDeliverable(d, {
      business: makeBusiness(),
      facts: profileById('moss').facts,
      seo: makeSeo(),
      siblings: [],
      today: BENCHMARK_TODAY,
    })
    expect(solo.findings.some((f) => f.ruleId.startsWith('SIM-'))).toBe(false)
    expect(solo.metrics.maxSiblingSimilarity).toBe(0)
  })

  it('exempts canonical-import pairs from SIM findings and maxSiblingSimilarity', () => {
    const base = makeDraft()
    const mediumCi: Deliverable = {
      ...base,
      id: 'medium-ci-id',
      platformIndex: 7,
      platform: 'Medium',
      subtype: 'canonical-import',
      canonicalUrl: 'https://moss.example/wheel',
      meta: { canonicalMode: 'canonical-import', canonicalUrl: 'https://moss.example/wheel' },
    }
    const report = validateDeliverable(mediumCi, {
      business: makeBusiness(),
      facts: profileById('moss').facts,
      seo: makeSeo(),
      siblings: [base],
      today: BENCHMARK_TODAY,
    })
    expect(report.findings.some((f) => f.ruleId.startsWith('SIM-'))).toBe(false)
    expect(report.metrics.maxSiblingSimilarity).toBe(0)
    // report.similarity still lists the raw pair touching mediumCi for transparency.
    expect(report.similarity.length).toBe(1)
    expect(report.similarity[0].containment).toBeGreaterThan(0.9)
  })

  it('computes crossDeliverableSimilarity matrix pairs and similarity levels', () => {
    const a = makeDraft({ id: 'a' })
    const b = makeDraft({ id: 'b' })
    const c = makeDraft({ id: 'c', body: 'Completely different copy about bicycle chains, gears, oil and rims for commuters.' })
    expect(crossDeliverableSimilarity([a, b, c])).toHaveLength(3)
    expect(similarityBetween(a, b).level).toBe('high')
    expect(similarityBetween(a, c).level).toBe('low')
  })

  it('applySafeFixes cleans punctuation and unsafe platform formatting without removing active facts', () => {
    const d = makeDraft({
      title: 'Pottery basics\u2014what to expect; a guide',
      body: '## Getting started\n\n**Wedging clay** matters\u2014it removes air; bubbles stay out.\n\nWe use #pottery every week.',
      tags: ['a', 'b', 'c', 'd', 'e', 'f'],
      meta: { searchDescription: 'Start here\u2013today' },
    })
    // Verify Medium tag trim + hashtag removal on non-hashtag channels (GBP).
    const mediumFixed = applySafeFixes({ ...d, platformIndex: 7, tags: ['a', 'b', 'c', 'd', 'e', 'f'] })
    expect(mediumFixed.deliverable.tags).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(mediumFixed.deliverable.title).not.toContain('\u2014')
    expect(mediumFixed.deliverable.title).not.toContain(';')
    expect(mediumFixed.deliverable.body).not.toContain('**')
    expect(mediumFixed.deliverable.body).not.toMatch(/^## /m)
    expect(mediumFixed.deliverable.body).toContain('\n\n')
    expect(mediumFixed.changes.length).toBeGreaterThan(0)

    const gbpFixed = applySafeFixes({
      ...d,
      platformIndex: 0,
      meta: { ...d.meta, ctaType: 'CALL', ctaUrl: 'https://moss.example/wheel' },
    })
    expect(gbpFixed.deliverable.body).toContain('pottery')
    expect(gbpFixed.deliverable.body).not.toContain('#pottery')
    expect(gbpFixed.deliverable.meta.ctaUrl).toBe('')

    // applySafeFixes clears MEDIUM-TOPICS-MAX on an over-tagged Medium draft.
    const overTagged: Deliverable = {
      ...d,
      platformIndex: 7,
      tags: ['one', 'two', 'three', 'four', 'five', 'six'],
    }
    const fixed = applySafeFixes(overTagged)
    expect(
      validateDeliverable(overTagged, {
        business: makeBusiness(),
        facts: profileById('moss').facts,
        seo: makeSeo(),
        today: BENCHMARK_TODAY,
      }).findings.some((f) => f.ruleId === 'MEDIUM-TOPICS-MAX'),
    ).toBe(true)
    expect(
      validateDeliverable(fixed.deliverable, {
        business: makeBusiness(),
        facts: profileById('moss').facts,
        seo: makeSeo(),
        today: BENCHMARK_TODAY,
      }).findings.some((f) => f.ruleId === 'MEDIUM-TOPICS-MAX'),
    ).toBe(false)
  })
})

function makeSeo() {
  const profile = profileById('moss')
  return buildOfflineSeoBrief(profile.business, profile.seeds[0], profile.goal, profile.facts, {
    targetPageUrl: profile.business.topics[0].url,
    now: '2027-01-15T12:00:00.000Z',
  })
}

describe('Editing, revisions and strict approval/planning separation', () => {
  const multiBody = [
    'Opening paragraph about preparing clay before sitting down at a pottery wheel.',
    'Wedging and centering\n\nPress clay firmly onto the wheel head and keep your elbows tucked in for control.',
    'Pulling walls\n\nUse steady fingers and light water so the cylinder rises without tearing.',
    'Final thoughts\n\nTake your time, clean your tools and enjoy the process of learning something new.',
  ].join('\n\n')

  it('splits sections and replaces exactly one section while leaving others byte-identical', () => {
    const sections = splitSections(multiBody)
    expect(sections.length).toBeGreaterThanOrEqual(3)
    expect(sections[0].part).toBe('intro')
    expect(sections[sections.length - 1].part).toBe('conclusion')

    const target = sections[1]
    const updated = replaceSection(multiBody, target.index, 'Centering first\n\nCone the clay up and down three times.')
    const afterSections = splitSections(updated)
    expect(afterSections[0].text).toBe(sections[0].text)
    expect(afterSections[afterSections.length - 1].text).toBe(sections[sections.length - 1].text)
    expect(updated).toContain('Centering first\n\nCone the clay up and down three times.')
    // Out-of-range index leaves body untouched.
    expect(replaceSection(multiBody, 99, 'Nope')).toBe(multiBody)
  })

  it('rewrites intro offline without injecting em dashes or semicolons', () => {
    const out = rewriteIntroOffline(multiBody, { topic: 'pottery wheel classes', businessName: 'Moss Studio' })
    expect(out).not.toMatch(/[\u2014\u2013;]/)
    expect(out.length).toBeGreaterThan(40)
  })

  it('pushRevision caps history and restoreRevision preserves deliverable identity and clears review cache', () => {
    let p = makeProject()
    const originalBody = p.deliverable.body
    for (let i = 1; i <= 5; i++) {
      p = updateDeliverable(p, { body: originalBody + '\n\nExtra revision paragraph ' + 'word '.repeat(i * 5) }, {
        revisionLabel: 'Edit ' + i,
        cap: 3,
      })
    }
    expect(p.revisions.length).toBe(3)
    // Snapshot body of the latest revision is the body BEFORE the last update.
    const snapBody = p.revisions[p.revisions.length - 1].snapshot.body
    expect(snapBody).not.toBe(p.deliverable.body)

    const withReview: StudioProject = {
      ...p,
      quality: undefined,
      deliverable: {
        ...p.deliverable,
        editorialReview: { at: '2027-01-15T11:00:00Z', model: 'gemini-3.8-flash', score: 80, summary: 'ok', findings: [] },
      },
    }
    const keepRev = withReview.revisions[withReview.revisions.length - 1]
    const beforeCount = withReview.revisions.length
    const restored = restoreRevision(withReview, keepRev.id)
    expect(restored.deliverable.id).toBe(withReview.deliverable.id)
    expect(restored.deliverable.createdAt).toBe(withReview.deliverable.createdAt)
    expect(restored.deliverable.body).toBe(keepRev.snapshot.body)
    expect(restored.deliverable.editorialReview).toBeUndefined()
    expect(restored.quality).toBeUndefined()
    expect(restored.revisions.length).toBe(beforeCount + 1)
    expect(restored.revisions[restored.revisions.length - 1].label).toBe('Before restore')
    expect(() => restoreRevision(restored, 'missing-rev')).toThrowError(/Revision not found/)

    const directPush = pushRevision(p, 'Manual snapshot')
    expect(directPush.revisions.length).toBe(p.revisions.length + 1)
  })

  it('updateDeliverable preserves id/createdAt and merges meta patches', () => {
    const p = makeProject({ deliverable: makeDraft({ meta: { subtitle: 'Old subtitle', category: 'Crafts' } }) })
    const next = updateDeliverable(p, { meta: { subtitle: 'New subtitle' } }, { revisionLabel: 'Meta edit' })
    expect(next.deliverable.id).toBe(p.deliverable.id)
    expect(next.deliverable.createdAt).toBe(p.deliverable.createdAt)
    expect(next.deliverable.meta.subtitle).toBe('New subtitle')
    expect(next.deliverable.meta.category).toBe('Crafts')
    expect(next.revisions).toHaveLength(1)
    expect(next.deliverable.editorialReview).toBeUndefined()
  })

  it('keeps editorial approval and planning/posted markers strictly independent', () => {
    const p0 = makeProject()
    expect(p0.approval).toBe('draft')
    expect(p0.planning).toBe('unplanned')

    const approved = setApproval(p0, 'approved')
    expect(approved.approval).toBe('approved')
    expect(approved.planning).toBe('unplanned')
    expect(approved.plannedDate).toBeUndefined()
    expect(approved.markedPostedAt).toBeUndefined()

    const scheduled = setPlanning(approved, 'scheduled', '2027-03-05')
    expect(scheduled.approval).toBe('approved')
    expect(scheduled.planning).toBe('scheduled')
    expect(scheduled.plannedDate).toBe('2027-03-05')
    expect(scheduled.markedPostedAt).toBeUndefined()

    const posted = setPlanning(scheduled, 'marked-posted')
    expect(posted.approval).toBe('approved')
    expect(posted.planning).toBe('marked-posted')
    expect(posted.plannedDate).toBe('2027-03-05')
    expect(posted.markedPostedAt).toBeTruthy()

    // Marking a brand-new draft posted never auto-approves it.
    const postedDraft = setPlanning(makeProject(), 'marked-posted')
    expect(postedDraft.approval).toBe('draft')

    const unplanned = setPlanning(posted, 'unplanned')
    expect(unplanned.plannedDate).toBeUndefined()
    expect(unplanned.approval).toBe('approved')

    // Invalid values are ignored safely.
    expect(setApproval(approved, 'published' as never)).toBe(approved)
    expect(setPlanning(approved, 'auto-post' as never)).toBe(approved)
    expect(wordDelta('one two three', 'one two')).toBe(-1)
  })
})

describe('Exporters produce manual-first, offline-safe files', () => {
  const scheduledProject = makeProject({
    id: 'proj-sched-1',
    approval: 'in-review',
    planning: 'scheduled',
    plannedDate: '2027-03-05',
    deliverable: makeDraft({
      title: 'Wheel classes, what to bring; <script>alert(1)</script>',
      meta: { slides: [{ heading: 'Slide <b>one</b>', point: 'Point & note', notes: 'Note <script>x</script>' }] },
    }),
  })

  it('exports Markdown and JSON with manual publishing reminders and no credentials', () => {
    const md = exportProjectsMarkdown([scheduledProject])
    expect(md).toContain('Manual publishing checklist')
    expect(md).toContain('Approval status: in-review')
    expect(md).toContain('Planning status: scheduled on 2027-03-05')
    expect(md).toContain(scheduledProject.deliverable.body.trim())

    const json = JSON.parse(exportProjectsJson([scheduledProject], { businessName: 'Moss Studio' }))
    expect(json.fieldnoteStudioExport).toBe(1)
    expect(json.projects).toHaveLength(1)
    expect(json.note).toContain('No API keys')
  })

  it('exports RFC 4180 CSV with BOM, CRLF and escaped quotes', () => {
    expect(csvEscape('He said "hi", ok')).toBe('"He said ""hi"", ok"')
    const csv = exportContentPlanCsv([scheduledProject], [
      { id: 'camp-1', profileId: 'https://moss.example', name: 'Spring, 2027', goal: '', projectIds: [scheduledProject.id], createdAt: '', updatedAt: '' },
    ])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('\r\n')
    expect(csv).toContain('"in-review"')
    expect(csv).toContain('"scheduled"')
  })

  it('exports valid RFC 5545 ICS reminders for scheduled items only with 75-octet folding', () => {
    const unplannedWithDate = makeProject({ id: 'unplanned-dated', planning: 'unplanned', plannedDate: '2027-03-06' })
    const allDated = exportCalendarIcs([scheduledProject, unplannedWithDate], {
      now: new Date('2027-01-15T12:00:00.000Z'),
    })
    expect(allDated.eventCount).toBe(2)

    const { ics, eventCount } = exportCalendarIcs([scheduledProject, unplannedWithDate], {
      now: new Date('2027-01-15T12:00:00.000Z'),
      includeAllWithDate: false,
    })
    expect(eventCount).toBe(1)
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('DTSTART;VALUE=DATE:20270305')
    expect(ics).toContain('DTEND;VALUE=DATE:20270306')
    expect(ics).not.toContain('UID:unplanned-dated@fieldnote.local')
    expect(ics).toContain('Publish manually')
    expect(ics.split('\r\n').length).toBeGreaterThan(10)
    // Every physical line (excluding CRLF) is at most 74 ASCII characters.
    for (const line of ics.split('\r\n')) {
      expect(line.length).toBeLessThanOrEqual(74)
    }
    expect(icsEscape('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne')
  })

  it('icsFoldLine never splits a surrogate pair across folded lines', () => {
    const line = 'X:' + 'a'.repeat(72) + '\u{1F331}' + 'b'.repeat(20)
    const folded = icsFoldLine(line)
    for (const l of folded.split('\r\n')) {
      for (let i = 0; i < l.length; i++) {
        const code = l.charCodeAt(i)
        if (code >= 0xd800 && code <= 0xdbff) {
          const next = l.charCodeAt(i + 1)
          expect(next >= 0xdc00 && next <= 0xdfff).toBe(true)
          i++
        }
      }
    }
  })

  it('exports self-contained print-ready HTML decks and plain HTML with full escaping', () => {
    const html = exportDeckHtml(scheduledProject.deliverable)
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).toContain('@media print')
    expect(html).toContain('Save as PDF')
    expect(html).toContain('Ctrl+P')
    expect(html).not.toContain('<script')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<link ')
    expect(html).not.toContain('<img ')
    expect(html).not.toContain('https://fonts.')

    const plain = exportPlainHtml(scheduledProject.deliverable)
    expect(plain).toContain('&lt;script&gt;')
    expect(plain).not.toContain('<script>alert(1)</script>')

    expect(projectFileSlug(scheduledProject.deliverable)).not.toContain(' ')
    expect(exportFilename('Moss Draft!', 'md', new Date('2027-01-15T12:00:00Z'))).toBe(
      'fieldnote-moss-draft-2027-01-15.md',
    )
  })

  it('verifies all 20 canonical subtype pairs are unique and map to known platforms', () => {
    const clean = buildCleanCases()
    expect(clean).toHaveLength(40)
    const keys = new Set(clean.map((c) => `${c.formatIndex}:${c.subtype}`))
    expect(keys.size).toBe(20)
    for (const c of clean) {
      expect(PLATFORM_ENGINES.some((e) => e.formatIndex === c.formatIndex)).toBe(true)
      expect(defaultStudioSettings().concurrency).toBeGreaterThanOrEqual(1)
    }
  })
})
