import { it, expect, describe } from 'vitest'
import type {
  Brief,
  PhotoAsset,
  Plan,
  Profile,
  Store,
  VerifiedFact,
  VisualPlan,
} from '../../src/core/types'
import {
  PHOTO_LIMITS,
  PHOTO_RULES_REVIEWED,
  checkPhoto,
  checkPhotoFile,
} from '../../src/core/photos/policy'
import {
  approvedImageFor,
  aspectMeta,
  clampCrop,
  computeCropRect,
  defaultCrop,
  exportFileName,
  parsePhotoTags,
  photoOriginLabel,
  shotListForPost,
  suggestPhotosForPost,
} from '../../src/core/photos/matching'
import { buildConceptPrompt, conceptPromptText } from '../../src/core/photos/concept'
import { parseConceptImageResponse, requestConceptImage } from '../../src/adapters/ai/image'
import { previewBackup } from '../../src/adapters/browser/backup'

const NOW = '2026-12-25T12:00:00.000Z'
const TODAY = '2026-12-25'
const PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII='
const PNG_URL = 'data:image/png;base64,' + PNG_B64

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
    trust: 'Licensed and insured.',
    angle: 'Describe a concrete step the customer can take.',
    visual: 'Team photo of a technician servicing an outdoor AC unit.',
    targetLabel: 'Tune-up page',
    targetUrl: 'https://example.org/tune',
    cta: 'Learn more',
    ctaUrl: 'https://example.org/tune',
    tag: 'Evergreen',
    ...over,
  }
}

function asset(over: Partial<PhotoAsset> = {}): PhotoAsset {
  return {
    id: 'photo_1',
    profileId: 'site_demo',
    name: 'AC tune-up team',
    dataUrl: PNG_URL,
    mime: 'image/png',
    width: 800,
    height: 600,
    bytes: 24000,
    originalBytes: 24000,
    originalWidth: 800,
    originalHeight: 600,
    optimized: false,
    tags: ['AC tune-up', 'team'],
    origin: 'original',
    rightsConfirmed: true,
    reviewed: true,
    people: false,
    sensitiveDetails: false,
    contactInfo: false,
    overlay: false,
    heavilyAltered: false,
    source: 'upload',
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  }
}

function visual(over: Partial<VisualPlan> = {}): VisualPlan {
  return {
    postId: 'p1',
    profileId: 'site_demo',
    photoId: 'photo_1',
    aspect: '1:1',
    format: 'image/jpeg',
    crop: defaultCrop(),
    strict: true,
    status: 'draft',
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  }
}

function plan(over: Partial<Plan> = {}): Plan {
  return {
    id: 'plan_1',
    monthKey: '2027-03',
    label: 'March 2027',
    shortLabel: 'Mar 2027',
    startDate: '2027-03-01',
    endDate: '2027-03-31',
    season: 'Spring',
    source: 'generated',
    posts: [brief()],
    used: {},
    drafts: {},
    visuals: {},
    createdAt: NOW,
    ...over,
  }
}

const cleanFinal = {
  mime: 'image/jpeg',
  bytes: 180000,
  width: 1080,
  height: 1080,
}

describe('photo policy checks', () => {
  it('checks JPG and PNG file type, size and dimensions', () => {
    const bad = checkPhotoFile({ mime: 'image/gif', bytes: 500, width: 100, height: 100 })
    expect(bad.map((f) => f.ruleId).sort()).toEqual([
      'PHOTO-FILE-DIMENSIONS',
      'PHOTO-FILE-SIZE',
      'PHOTO-FILE-TYPE',
    ])
    expect(bad.every((f) => f.severity === 'correction')).toBe(true)
    expect(bad.every((f) => f.source && f.fix && f.reviewed === PHOTO_RULES_REVIEWED)).toBe(true)
    expect(checkPhotoFile({ mime: 'image/png', bytes: 200000, width: 800, height: 800 })).toEqual([])
    const tooBig = checkPhotoFile({
      mime: 'image/jpeg',
      bytes: PHOTO_LIMITS.maxBytes + 1,
      width: 1200,
      height: 900,
    })
    expect(tooBig.map((f) => f.ruleId)).toEqual(['PHOTO-FILE-SIZE'])
  })

  it('reports a missing photo and blocks with a correction', () => {
    const result = checkPhoto(null, null)
    expect(result.status).toBe('Needs correction')
    expect(result.findings.map((f) => f.ruleId)).toEqual(['PHOTO-MISSING'])
    expect(result.counts).toEqual({ correction: 1, review: 0 })
  })

  it('returns Ready for editor for a clean reviewed original with a checked final file', () => {
    const result = checkPhoto(asset(), visual(), {
      strictMode: true,
      finalFile: cleanFinal,
      targetWidth: 1080,
      targetHeight: 1080,
      cropWidth: 800,
      cropHeight: 800,
    })
    expect(result.status).toBe('Ready for editor')
    expect(result.findings).toEqual([])
    expect(result.counts).toEqual({ correction: 0, review: 0 })
  })

  it('requires rights and visual review before export', () => {
    const result = checkPhoto(asset({ rightsConfirmed: false, reviewed: false }), visual(), {
      strictMode: true,
      cropWidth: 800,
      cropHeight: 800,
    })
    expect(result.status).toBe('Needs correction')
    expect(result.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(['PHOTO-RIGHTS', 'PHOTO-REVIEW']),
    )
  })

  it('flags low resolution crop as review and mismatched exported dimensions as correction', () => {
    const low = checkPhoto(asset(), visual(), {
      strictMode: true,
      cropWidth: 400,
      cropHeight: 300,
    })
    expect(low.status).toBe('Needs review')
    expect(low.findings.map((f) => f.ruleId)).toContain('PHOTO-RESOLUTION-LOW')

    const mismatch = checkPhoto(asset(), visual(), {
      strictMode: true,
      finalFile: { ...cleanFinal, width: 1000, height: 1000 },
      targetWidth: 1080,
      targetHeight: 1080,
      cropWidth: 800,
      cropHeight: 800,
    })
    expect(mismatch.status).toBe('Needs correction')
    expect(mismatch.findings.map((f) => f.ruleId)).toContain('PHOTO-FILE-DIMENSIONS')
  })

  it('applies strict mode rules for stock, synthetic, altered and contact details', () => {
    const stockStrict = checkPhoto(asset({ origin: 'stock' }), visual(), {
      strictMode: true,
      cropWidth: 800,
      cropHeight: 800,
    })
    expect(stockStrict.status).toBe('Needs correction')
    expect(stockStrict.findings.map((f) => f.ruleId)).toContain('PHOTO-STRICT-ORIGIN')

    const stockOpen = checkPhoto(asset({ origin: 'stock' }), visual(), {
      strictMode: false,
      cropWidth: 800,
      cropHeight: 800,
    })
    expect(stockOpen.findings.map((f) => f.ruleId)).toContain('PHOTO-ORIGIN-REVIEW')
    expect(stockOpen.findings.map((f) => f.ruleId)).not.toContain('PHOTO-STRICT-ORIGIN')
    expect(stockOpen.status).toBe('Needs review')

    const concept = checkPhoto(
      asset({ origin: 'synthetic', source: 'concept', rightsConfirmed: true, reviewed: true }),
      visual(),
      { strictMode: true, cropWidth: 800, cropHeight: 800 },
    )
    expect(concept.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(['PHOTO-SYNTHETIC-NOTICE', 'PHOTO-STRICT-ORIGIN']),
    )
    expect(concept.status).toBe('Needs correction')

    const conceptOpen = checkPhoto(
      asset({ origin: 'synthetic', source: 'concept', rightsConfirmed: true, reviewed: true }),
      visual({ strict: false }),
      { strictMode: false, cropWidth: 800, cropHeight: 800 },
    )
    expect(conceptOpen.status).toBe('Needs review')
    expect(conceptOpen.findings.map((f) => f.ruleId)).toContain('PHOTO-SYNTHETIC-NOTICE')
    expect(conceptOpen.findings.map((f) => f.ruleId)).not.toContain('PHOTO-STRICT-ORIGIN')

    const altered = checkPhoto(asset({ heavilyAltered: true, contactInfo: true }), visual(), {
      strictMode: true,
      cropWidth: 800,
      cropHeight: 800,
    })
    expect(altered.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(['PHOTO-STRICT-ALTERED', 'PHOTO-CONTACT-STRICT']),
    )
    const open = checkPhoto(asset({ heavilyAltered: true, contactInfo: true }), visual(), {
      strictMode: false,
      cropWidth: 800,
      cropHeight: 800,
    })
    expect(open.findings.map((f) => f.ruleId)).not.toContain('PHOTO-STRICT-ALTERED')
    expect(open.findings.map((f) => f.ruleId)).not.toContain('PHOTO-CONTACT-STRICT')
    expect(open.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(['PHOTO-ALTERED-REVIEW', 'PHOTO-CONTACT-REVIEW']),
    )
    expect(open.status).toBe('Needs review')

    const unknownSource = checkPhoto(asset({ source: 'other' as PhotoAsset['source'] }), visual(), {
      strictMode: true,
      cropWidth: 800,
      cropHeight: 800,
    })
    expect(unknownSource.findings.map((f) => f.ruleId)).toContain('PHOTO-SOURCE-UNKNOWN')
    expect(unknownSource.status).toBe('Needs correction')
  })

  it('reviews people, sensitive details, overlays and composition additions', () => {
    const result = checkPhoto(
      asset({ people: true, sensitiveDetails: true, overlay: true }),
      visual({
        composition: {
          frame: false,
          shape: true,
          headline: 'Call (555) 555-0100',
          areaLabel: 'Sample City',
        },
      }),
      { strictMode: true, cropWidth: 800, cropHeight: 800 },
    )
    expect(result.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining([
        'PHOTO-VISUAL-PEOPLE',
        'PHOTO-VISUAL-DETAILS',
        'PHOTO-VISUAL-OVERLAY',
        'PHOTO-CONTACT-COMPOSITION',
        'PHOTO-COMPOSITION-REVIEW',
      ]),
    )
    expect(result.status).toBe('Needs correction')

    const open = checkPhoto(
      asset(),
      visual({
        composition: {
          frame: false,
          shape: false,
          headline: 'Call (555) 555-0100',
          areaLabel: '',
        },
      }),
      { strictMode: false, cropWidth: 800, cropHeight: 800 },
    )
    expect(open.findings.map((f) => f.ruleId)).toContain('PHOTO-COMPOSITION-REVIEW')
    expect(open.findings.map((f) => f.ruleId)).toContain('PHOTO-CONTACT-REVIEW')
    expect(open.findings.map((f) => f.ruleId)).not.toContain('PHOTO-CONTACT-COMPOSITION')
    expect(open.status).toBe('Needs review')
  })
})

describe('photo matching, crop and approved image helpers', () => {
  it('parses comma or newline tags with dedupe and limits', () => {
    expect(parsePhotoTags(' AC tune-up, team , ac tune-up, , van\nheat pump ')).toEqual([
      'AC tune-up',
      'team',
      'van',
      'heat pump',
    ])
    const many = Array.from({ length: 15 }, (_, i) => 'tag' + i).join(',')
    expect(parsePhotoTags(many)).toHaveLength(12)
  })

  it('suggests and ranks photos by tags, name, notes and approved services', () => {
    const relevant = asset({ id: 'a', tags: ['AC tune-up'], name: 'Technician at work' })
    const less = asset({ id: 'b', tags: ['van'], name: 'Service van' })
    const unrelated = asset({ id: 'c', tags: ['drain cleaning'], name: 'Plumbing', notes: '' })
    const facts = [fact({ id: 'f1', kind: 'service', value: 'AC tune-up' })]
    const results = suggestPhotosForPost(brief(), [unrelated, less, relevant], facts, TODAY)
    expect(results.map((r) => r.asset.id)).toEqual(['a', 'b', 'c'])
    expect(results[0].score).toBeGreaterThan(results[1].score)
    expect(results[0].matched).toContain('tune')
    expect(results.at(-1)!.score).toBe(0)
  })

  it('builds a four item shot list from the brief and approved facts', () => {
    const ideas = shotListForPost(
      brief(),
      { name: 'Example Home Services', tableName: 'Example Home Services' } as Profile,
      [
        fact({ id: 'f1', kind: 'service', value: 'AC tune-up' }),
        fact({ id: 'f2', kind: 'service_area', value: 'Sample City' }),
      ],
      TODAY,
    )
    expect(ideas).toHaveLength(4)
    expect(ideas.map((i) => i.id)).toEqual(['main-action', 'close-detail', 'local-team', 'no-photo'])
    expect(ideas[0].direction).toMatch(/Example Home Services/)
    expect(ideas[1].direction).toMatch(/Sample City/)
    expect(ideas[0].direction).not.toMatch(/Unverified|Free furnace/)
    expect(ideas[3].avoid).toMatch(/Never present a synthetic/i)
  })

  it('clamps crop values and computes centered crop rectangles per aspect and zoom', () => {
    expect(clampCrop({ x: -1, y: 2, zoom: 9 })).toEqual({ x: 0, y: 1, zoom: 4 })
    expect(clampCrop(null)).toEqual({ x: 0, y: 0, zoom: 1 })
    expect(aspectMeta('4:3')).toMatchObject({ width: 1200, height: 900 })
    expect(aspectMeta('unknown')).toMatchObject({ width: 1080, height: 1080 })

    expect(computeCropRect(1200, 900, '1:1', { x: 0.5, y: 0.5, zoom: 1 })).toEqual({
      sx: 150,
      sy: 0,
      sw: 900,
      sh: 900,
    })
    expect(computeCropRect(1200, 900, '4:3', { x: 0.5, y: 0.5, zoom: 1 })).toEqual({
      sx: 0,
      sy: 0,
      sw: 1200,
      sh: 900,
    })
    expect(computeCropRect(1200, 900, '4:3', { x: 0, y: 1, zoom: 2 })).toEqual({
      sx: 0,
      sy: 450,
      sw: 600,
      sh: 450,
    })
    expect(computeCropRect(1200, 900, '4:3', { x: 1, y: 0, zoom: 2 })).toEqual({
      sx: 600,
      sy: 0,
      sw: 600,
      sh: 450,
    })
  })

  it('creates safe export filenames and origin labels', () => {
    expect(
      exportFileName(
        { id: 'p1', title: 'What to expect during an AC tune-up (2027)!' },
        1080,
        1080,
        'image/jpeg',
      ),
    ).toBe('what-to-expect-during-an-ac-tune-up-2027-1080x1080.jpg')
    expect(exportFileName({ id: 'p1', title: '' }, 1200, 900, 'image/png')).toBe('p1-1200x900.png')
    expect(photoOriginLabel(asset())).toBe('Original photo')
    expect(photoOriginLabel(asset({ origin: 'stock' }))).toBe('Stock image')
    expect(photoOriginLabel(asset({ origin: 'synthetic', source: 'concept' }))).toBe('Synthetic concept')
    expect(photoOriginLabel(null)).toBe('No photo')
  })

  it('only returns an approved exported non concept image for history and post.json', () => {
    const exported = {
      fileName: 'what-to-expect-1080x1080.jpg',
      mime: 'image/jpeg' as const,
      width: 1080,
      height: 1080,
      bytes: 180000,
      exportedAt: NOW,
    }
    const store: Pick<Store, 'photos'> = { photos: { site_demo: [asset()] } }
    expect(approvedImageFor(plan({ visuals: { p1: visual() } }), store, 'p1')).toBeNull()
    expect(approvedImageFor(plan({ visuals: { p1: visual({ exported }) } }), store, 'p1')).toBeNull()
    const approved = approvedImageFor(
      plan({ visuals: { p1: visual({ status: 'approved', exported }) } }),
      store,
      'p1',
    )
    expect(approved).toEqual(exported)
    expect(approved).not.toBe(exported)

    const conceptStore: Pick<Store, 'photos'> = {
      photos: {
        site_demo: [asset({ origin: 'synthetic', source: 'concept' })],
      },
    }
    expect(
      approvedImageFor(
        plan({ visuals: { p1: visual({ status: 'approved', exported }) } }),
        conceptStore,
        'p1',
      ),
    ).toBeNull()
    expect(
      approvedImageFor(
        plan({ visuals: { p1: visual({ status: 'approved', exported }) } }),
        { photos: {} },
        'p1',
      ),
    ).toBeNull()
  })
})

describe('concept prompt and image response', () => {
  const payload = buildConceptPrompt({
    brief: brief(),
    profile: { name: 'Example Home Services', tableName: 'Example Home Services' },
    facts: [
      fact({ id: 'f1', kind: 'service', value: 'AC tune-up' }),
      fact({ id: 'f2', kind: 'service_area', value: 'Sample City' }),
      fact({ id: 'f3', kind: 'service', value: 'Free furnace giveaway', status: 'pending' }),
      fact({ id: 'f4', kind: 'service', value: 'Expired service', expiresAt: '2026-01-01' }),
      fact({ id: 'f5', kind: 'offer', value: 'Save $999 today' }),
    ],
    today: TODAY,
  })

  it('uses only approved services and areas and keeps synthetic guardrails', () => {
    expect(payload.approvedServices).toEqual(['AC tune-up'])
    expect(payload.approvedAreas).toEqual(['Sample City'])
    const text = conceptPromptText(payload)
    expect(text).toMatch(/text-free/i)
    expect(text).toMatch(/AC tune-up/)
    expect(text).toMatch(/Sample City/)
    expect(text).toMatch(/Illustrative concept only/)
    expect(text).toMatch(/No text, letters, numbers/)
    expect(text).toMatch(/excluded from strict export/i)
    expect(text).not.toMatch(/Free furnace|Expired service|Save \$999|Example only/)
    expect(payload.rules.join(' ')).not.toMatch(/workbook|api key/i)
  })

  it('parses inline PNG and JPEG responses and rejects invalid data', () => {
    const png = parseConceptImageResponse({ data: [{ b64_json: PNG_B64 }] })
    expect(png.ok).toBe(true)
    if (png.ok) {
      expect(png.mime).toBe('image/png')
      expect(png.dataUrl).toBe(PNG_URL)
      expect(png.bytes).toBeGreaterThan(0)
    }
    const jpegB64 = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x01]).toString('base64')
    const jpeg = parseConceptImageResponse({ data: [{ b64_json: jpegB64 }] })
    expect(jpeg.ok && jpeg.mime).toBe('image/jpeg')
    expect(parseConceptImageResponse({}).ok).toBe(false)
    expect(parseConceptImageResponse({ data: [{ b64_json: '' }] }).ok).toBe(false)
    expect(parseConceptImageResponse({ data: [{ b64_json: '***' }] }).ok).toBe(false)
    const textB64 = Buffer.from('not an image').toString('base64')
    const unsupported = parseConceptImageResponse({ data: [{ b64_json: textB64 }] })
    expect(unsupported.ok).toBe(false)
    if (!unsupported.ok) expect(unsupported.error).toMatch(/PNG or JPG/)
  })

  it('validates config before calling fetch and sends the prompt only on request', async () => {
    let calls = 0
    const stub = (async () => {
      calls++
      return new Response(JSON.stringify({ data: [{ b64_json: PNG_B64 }] }), { status: 200 })
    }) as unknown as typeof fetch
    const invalid = await requestConceptImage(
      { endpoint: 'not-a-url', model: '', apiKey: '' },
      'prompt',
      stub,
    )
    expect(invalid.ok).toBe(false)
    expect(calls).toBe(0)

    let captured: { url?: string; init?: RequestInit } = {}
    const okStub = (async (url: string, init: RequestInit) => {
      calls++
      captured = { url, init }
      return new Response(JSON.stringify({ data: [{ b64_json: PNG_B64 }] }), { status: 200 })
    }) as unknown as typeof fetch
    const result = await requestConceptImage(
      {
        endpoint: 'https://api.example.com/v1/images/generations',
        model: 'image-model',
        apiKey: 'tab-only-key',
      },
      conceptPromptText(payload),
      okStub,
    )
    expect(result.ok).toBe(true)
    expect(calls).toBe(1)
    expect(captured.url).toBe('https://api.example.com/v1/images/generations')
    expect(captured.init?.method).toBe('POST')
    expect((captured.init?.headers as Record<string, string>).Authorization).toBe('Bearer tab-only-key')
    const body = JSON.parse(String(captured.init?.body))
    expect(body).toMatchObject({
      model: 'image-model',
      n: 1,
      size: '1024x1024',
      response_format: 'b64_json',
    })
    expect(body.prompt).toMatch(/AC tune-up/)

    const failStub = (async () => new Response('no', { status: 503 })) as unknown as typeof fetch
    const failed = await requestConceptImage(
      {
        endpoint: 'https://api.example.com/v1/images/generations',
        model: 'image-model',
        apiKey: 'tab-only-key',
      },
      'prompt',
      failStub,
    )
    expect(failed.ok).toBe(false)
    if (!failed.ok) expect(failed.error).toMatch(/503/)
  })
})

describe('photo and visual backup validation', () => {
  const builtins = ['site_demo']
  const baseStore = (): Store => ({
    currentPlanId: 'plan_1',
    plans: { plan_1: plan() },
    profiles: {},
    facts: {},
    photos: {},
  })

  it('restores photos and visuals from a backup', () => {
    const approvedVisual = visual({
      status: 'approved',
      approvedAt: NOW,
      exported: {
        fileName: 'what-to-expect-during-an-ac-tune-up-1080x1080.jpg',
        mime: 'image/jpeg',
        width: 1080,
        height: 1080,
        bytes: 180000,
        exportedAt: NOW,
      },
      composition: {
        frame: true,
        shape: true,
        headline: 'AC tune-up',
        areaLabel: 'Sample City',
        logoDataUrl: PNG_URL,
        logoName: 'logo.png',
      },
    })
    const backup = JSON.stringify({
      workspace: {
        currentPlanId: 'plan_1',
        plans: { plan_1: plan({ visuals: { p1: approvedVisual } }) },
        profiles: {},
        facts: {},
        photos: { site_demo: [asset()] },
      },
    })
    const result = previewBackup(backup, baseStore(), plan(), builtins)
    expect(result.conflicts).toEqual([])
    expect(result.next.photos?.site_demo?.[0]).toEqual(asset())
    expect(result.next.plans.plan_1.visuals?.p1).toEqual(approvedVisual)
    expect(result.preview).toMatch(/1 photos with 1 visuals added/)
    const again = previewBackup(
      JSON.stringify({ workspace: result.next }),
      baseStore(),
      plan(),
      builtins,
    )
    expect(again.conflicts).toEqual([])
    expect(again.next.plans.plan_1.visuals?.p1).toEqual(approvedVisual)
  })

  it('restores older backups without photos or visuals', () => {
    const oldPlan = plan()
    delete (oldPlan as any).visuals
    const backup = JSON.stringify({
      workspace: {
        currentPlanId: 'plan_1',
        plans: { plan_1: oldPlan },
        profiles: {},
        facts: {},
      },
    })
    const result = previewBackup(backup, baseStore(), plan(), builtins)
    expect(result.conflicts).toEqual([])
    expect(result.next.plans.plan_1.visuals).toEqual({})
    expect(result.next.photos).toEqual({})
    expect(result.preview).toMatch(/0 photos with 0 visuals added/)
  })

  it('rejects unsafe photo data and mismatched synthetic labels', () => {
    const html = JSON.stringify({
      workspace: {
        currentPlanId: 'plan_1',
        plans: { plan_1: plan() },
        profiles: {},
        facts: {},
        photos: {
          site_demo: [asset({ dataUrl: 'data:text/html;base64,PHNjcmlwdD4=' })],
        },
      },
    })
    expect(() => previewBackup(html, baseStore(), plan(), builtins)).toThrow(/Invalid photo entry/)
    const badMime = JSON.stringify({
      workspace: {
        currentPlanId: 'plan_1',
        plans: { plan_1: plan() },
        profiles: {},
        facts: {},
        photos: {
          site_demo: [asset({ mime: 'image/jpeg' })],
        },
      },
    })
    expect(() => previewBackup(badMime, baseStore(), plan(), builtins)).toThrow(/Invalid photo entry/)
    const badConcept = JSON.stringify({
      workspace: {
        currentPlanId: 'plan_1',
        plans: { plan_1: plan() },
        profiles: {},
        facts: {},
        photos: {
          site_demo: [asset({ origin: 'original', source: 'concept' })],
        },
      },
    })
    expect(() => previewBackup(badConcept, baseStore(), plan(), builtins)).toThrow(
      /Concept images must be labeled synthetic/,
    )
    const badSynthetic = JSON.stringify({
      workspace: {
        currentPlanId: 'plan_1',
        plans: { plan_1: plan() },
        profiles: {},
        facts: {},
        photos: {
          site_demo: [asset({ origin: 'synthetic', source: 'upload' })],
        },
      },
    })
    expect(() => previewBackup(badSynthetic, baseStore(), plan(), builtins)).toThrow(
      /Synthetic images must use the concept source/,
    )
  })

  it('rejects a visual that references a missing photo or an unknown post', () => {
    const missingPhoto = JSON.stringify({
      workspace: {
        currentPlanId: 'plan_1',
        plans: { plan_1: plan({ visuals: { p1: visual() } }) },
        profiles: {},
        facts: {},
        photos: {},
      },
    })
    expect(() => previewBackup(missingPhoto, baseStore(), plan(), builtins)).toThrow(
      /Visual references a missing photo/,
    )
    const unknownPost = JSON.stringify({
      workspace: {
        currentPlanId: 'plan_1',
        plans: { plan_1: plan({ visuals: { missing: visual() } }) },
        profiles: {},
        facts: {},
        photos: { site_demo: [asset()] },
      },
    })
    expect(() => previewBackup(unknownPost, baseStore(), plan(), builtins)).toThrow(
      /Visual does not match a post/,
    )
  })

  it('reports conflicting photo records instead of overwriting', () => {
    const store = baseStore()
    store.photos = { site_demo: [asset({ name: 'Existing name' })] }
    const backup = JSON.stringify({
      workspace: {
        currentPlanId: 'plan_1',
        plans: { plan_1: plan() },
        profiles: {},
        facts: {},
        photos: { site_demo: [asset({ name: 'Changed name' })] },
      },
    })
    const result = previewBackup(backup, store, plan(), builtins)
    expect(result.conflicts).toContain('photo photo_1')
    expect(result.next.photos?.site_demo?.[0].name).toBe('Existing name')
  })
})
