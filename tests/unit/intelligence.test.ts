import { describe, it, expect, vi } from 'vitest'
import fixture from '../studio-fixture.json'
import { planTask, writeTask, readPlan, readPosts, decode, execute } from '../../src/studio/intelligence'
import { resolveArticleType } from '../../src/studio/channels'
import { ModelError, fallbackAllowed } from '../../src/studio/providers'
import { formats } from '../../src/studio/write'
const b = {
  name: 'Moss Studio',
  site: 'https://moss.example',
  notes: '',
  area: '',
  audience: '',
  topics: [
    {
      name: 'Wheel throwing',
      url: 'https://moss.example/wheel',
      detail: 'The beginner workshop includes clay and firing.',
    },
    {
      name: 'Glazing',
      url: 'https://moss.example/glaze',
      detail: 'Explore hand painted tiles in our glazing sessions.',
    },
  ],
}
const idea = fixture.plan.ideas[0]
const posts = () => structuredClone(fixture.posts)
describe('Customer research and platform writing', () => {
  it('plans from evidence and carries reviewed intent into a scoped request', () => {
    const plan = readPlan(fixture.plan, b, [])
    const edited = { ...idea, intent: 'Plan collection around travel' }
    const request = writeTask(b, 'No hype', plan.positioning, edited, [])
    expect(request.data).toMatchObject({ goal: 'No hype', idea: edited })
    expect(JSON.stringify(request.data)).not.toContain('hand painted tiles')
    expect(planTask(b, '', plan.ideas).data).toMatchObject({ previous: expect.any(Array) })
  })
  it('rejects unknown sources and repeated intents', () => {
    expect(() => readPlan(fixture.plan, b, [idea])).toThrow(/same/)
    const p = structuredClone(fixture.plan)
    p.ideas[0].topic = 1
    expect(() => readPlan(p, b, [])).toThrow(/quote/)
  })
  it('maps out of order drafts and keeps authoritative target links', () => {
    const drafts = readPosts({ posts: posts().reverse() }, b, idea, [])
    expect(drafts).toHaveLength(formats.length)
    expect(drafts[1].body).toContain('There is a moment')
    expect(drafts.every((d) => d.url === b.topics[0].url)).toBe(true)
    expect(() => readPosts(fixture, b, idea, [{ idea, drafts }])).toThrow(/repeats/)
  })
  it.each([
    'Our workshop costs 899 euros.',
    'Visit https://fake.example.',
    'Call 555 555 5555.',
    'Email me@example.com.',
  ])('blocks unsupported copy %s', (bad) => {
    const p = posts()
    p[0].body += ' ' + bad
    expect(() => readPosts({ posts: p }, b, idea, [])).toThrow()
  })
  it('keeps descriptive verbs and removes unsupported promotion sentences', () => {
    const post = posts()[1]
    const safe =
      'These sessions offer more time for practice. Each class offers space for special projects.'
    post.body += ' ' + safe + ' Claim our limited time offer. Buy now for $899. We offer free shipping.'
    const [draft] = readPosts({ posts: [post] }, b, idea, [], [1])
    expect(draft.body).toContain(safe)
    expect(draft.body).not.toMatch(/limited time|899|free shipping/)
  })
  it('never accepts an unsupported promotion as a complete draft or title', () => {
    const post = posts()[5]
    post.title = 'Claim our exclusive offer.'
    post.tags = 'clay, special offer, firing'
    const [clean] = readPosts({ posts: [post] }, b, idea, [], [5])
    expect(clean.title).toBe(idea.title)
    expect(clean.tags).toBe('clay, firing')
    expect(() => readPosts({ posts: [post] }, b, { ...idea, title: post.title }, [], [5])).toThrow(
      /offer/i,
    )
    post.body = 'Claim our exclusive offer today and save on all classes.'
    expect(() => readPosts({ posts: [post] }, b, idea, [], [5])).toThrow(/complete/)
  })
  it('rejects missing platforms, duplicates, article outlines and invented evidence', () => {
    const p = posts()
    expect(() => readPosts({ posts: p.slice(1) }, b, idea, [])).toThrow()
    for (const patch of [
      { body: p[0].body },
      { evidence: 'fictional text' },
      { platform: p[0].platform },
      { title: p[1].title },
    ]) {
      const altered = posts()
      Object.assign(altered[4], patch)
      expect(() => readPosts({ posts: altered }, b, idea, [])).toThrow()
    }
    p[1].body = p[2].body
    expect(() => readPosts({ posts: p }, b, idea, [])).toThrow(
      /Blogger: Write a complete article|repeats/,
    )
  })
  it('writes proper articles with chosen structures and flexible non-Google lengths', () => {
    const listicle =
      'Planning a first pottery class is easier when you know what to expect.\n\n' +
      '1. Ask about the clay.\nThe beginner workshop includes clay and firing, so you can focus on learning the wheel.\n\n' +
      '2. Wear comfortable clothes.\nChoose something you do not mind marking while you work at the wheel.\n\n' +
      '3. Ask about collection.\nCheck when the studio will let you know the piece is ready to take home.\n\n' +
      'A little preparation makes the first session more comfortable.'
    const post = { ...posts()[1], body: listicle }
    const [draft] = readPosts({ posts: [post] }, b, idea, [], [1], 'listicle')
    expect(draft.articleType).toBe('listicle')
    expect(draft.body).toContain('1. Ask about the clay.')
    expect(draft.body.split('\n\n').length).toBeGreaterThan(3)

    const short = {
      ...posts()[1],
      body: 'A first pottery class raises questions about what happens after the wheel stops.\n\nAsk the studio when your piece will be ready to collect, then plan around that timing.',
    }
    expect(readPosts({ posts: [short] }, b, idea, [], [1], 'informational')[0].body).toBe(short.body)

    const long = {
      ...posts()[7],
      body: Array.from(
        { length: 40 },
        (_, i) =>
          'Short paragraph ' +
          String.fromCharCode(97 + (i % 26)) +
          ' explains a practical part of the pottery process without adding unsupported facts or claims to the story.',
      ).join('\n\n'),
    }
    expect(readPosts({ posts: [long] }, b, idea, [], [7], 'qa')[0].articleType).toBe('qa')

    const broken = {
      ...posts()[1],
      body: 'A listicle needs items.\n\nIt needs more than one paragraph.',
    }
    expect(() => readPosts({ posts: [broken] }, b, idea, [], [1], 'listicle')).toThrow(
      /numbered list items/,
    )

    const proseNumber = {
      ...posts()[1],
      body: 'Prepare for a class with a few simple checks.\n\n1. Ask about collection.\nWait 30 days before collecting the piece from the studio.\n\n2. Check your clothing.\nWear something comfortable for the session.\n\n3. Confirm the time.\nCheck the start time before you leave.',
    }
    expect(() => readPosts({ posts: [proseNumber] }, b, idea, [], [1], 'listicle')).toThrow(/number/i)

    const googleShort = {
      ...posts()[0],
      body: 'A short Google update below the required character count.',
    }
    expect(() => readPosts({ posts: [googleShort] }, b, idea, [], [0])).toThrow(/600/)
  })
  it('resolves article types and sends structure and character guidance only where needed', () => {
    expect(resolveArticleType('auto', { title: 'Questions to ask before a first pottery class' })).toBe(
      'listicle',
    )
    expect(resolveArticleType('auto', { title: 'How to prepare for a first pottery class' })).toBe(
      'howto',
    )
    expect(resolveArticleType('auto', { title: 'Wheel throwing versus hand building' })).toBe(
      'comparison',
    )
    expect(resolveArticleType('auto', { title: 'What happens to a bowl after class?' })).toBe(
      'informational',
    )
    expect(resolveArticleType('auto', { title: 'What happens to a bowl after class?' }, 1)).toBe(
      'listicle',
    )
    expect(resolveArticleType('auto', { title: 'A studio visit' }, 1)).toBe('listicle')
    expect(resolveArticleType('qa', { title: 'How to prepare' })).toBe('qa')
    const task = writeTask(b, '', '', idea, [], [0, 1, 7], 0, 'listicle')
    const platforms = (task.data as { platforms: Record<string, unknown>[] }).platforms
    expect(platforms[0]).toMatchObject({
      platform: 'Google Business Profile',
      characterLimit: '600 to 1000 characters',
    })
    expect(platforms[0]).not.toHaveProperty('articleType')
    expect(platforms[1]).toMatchObject({
      platform: 'Blogger',
      articleType: 'listicle',
      articleTypeLabel: 'Listicle',
    })
    expect(String(platforms[1].direction)).toMatch(/numbered items/i)
    expect(String(platforms[1].direction)).toMatch(/search description/i)
    expect(String(platforms[1].direction)).not.toMatch(/minimumWords|350 to 600/)
    expect(platforms[2]).toMatchObject({ platform: 'Medium', articleType: 'listicle' })
    expect(String(platforms[2].direction)).toMatch(/Medium topics/i)
    expect(String(platforms[1].direction)).not.toMatch(/[—;]/)
  })
  it('repairs title punctuation and requests only the chosen platforms', () => {
    const post = posts()[5]
    post.title = 'how can first-time potters prepare: clay and firing'
    const task = writeTask(b, '', '', idea, [], [5])
    expect(task.data).toMatchObject({ platforms: [{ platform: formats[5] }] })
    const result = readPosts({ posts: [post] }, b, idea, [], [5])
    expect(result[0].title).toBe('How can first time potters prepare, clay and firing?')
    const plan = structuredClone(fixture.plan)
    plan.ideas[0].title = '  first steps — throwing and firing; clay  '
    expect(readPlan(plan, b, []).ideas[0].title).toBe('First steps, throwing and firing, clay.')
  })
  it('keeps idea requests compact so generation starts quickly', () => {
    const long = {
      ...b,
      notes: 'A'.repeat(4000),
      topics: Array.from({ length: 14 }, (_, i) => ({
        name: 'Topic ' + i,
        url: 'https://moss.example/topic-' + i,
        detail: 'B'.repeat(3000),
      })),
    }
    const data = planTask(long, '', []).data as {
      business: { notes: string; topics: { index: number; name: string; detail: string }[] }
    }
    expect(data.business.notes.length).toBeLessThanOrEqual(3000)
    expect(data.business.topics).toHaveLength(14)
    expect(data.business.topics[0]).toEqual({
      index: 0,
      name: 'Topic 0',
      detail: expect.any(String),
    })
    expect(data.business.topics[0].detail.length).toBeLessThanOrEqual(400)
    expect(JSON.stringify(data.business)).not.toContain('https://moss.example')
    expect(JSON.stringify(data).length).toBeLessThan(10000)
  })
  it('rotates Google formats, checks length and cleans generated artifacts', () => {
    const p = posts()[0]
    p.body = '🎨 ' + p.body.replace('though,', 'though —') + '\nGenerated by AI'
    const [d] = readPosts({ posts: [p] }, b, idea, [], [0])
    expect(d.body).not.toMatch(/🎨|—|Generated by/)
    expect(d.body.length).toBeGreaterThanOrEqual(600)
    expect(d.body.length).toBeLessThanOrEqual(1000)
    expect(writeTask(b, '', '', idea, [], [0], 2).data).toMatchObject({
      platforms: [{ direction: expect.stringMatching(/checklist/) }],
    })
    const m = { ...posts()[7], tags: 'clay, tools, kiln, glazing, arts, pottery' }
    expect(readPosts({ posts: [m] }, b, idea, [], [7])[0].tags?.split(',')).toHaveLength(5)
  })
  it('rejects malformed data and insecure remote endpoints', async () => {
    expect(() => decode('not json')).toThrow()
    await expect(
      execute(
        planTask(b, '', []),
        { endpoint: 'http://provider.example', apiKey: 'fake', model: 'test' },
        new AbortController().signal,
      ),
    ).rejects.toThrow(/HTTPS/)
  })
  it('classifies provider failures so another saved model can take over', async () => {
    const task = planTask(b, '', [])
    const config = { endpoint: 'https://provider.example/chat', apiKey: 'fake', model: 'test' }
    for (const [status, kind] of [
      [429, 'quota'],
      [402, 'quota'],
      [401, 'auth'],
      [404, 'unavailable'],
      [500, 'server'],
    ] as const) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(null, { status })),
      )
      try {
        await execute(task, config, new AbortController().signal)
        throw Error('Expected execute to reject')
      } catch (error) {
        expect(error).toBeInstanceOf(ModelError)
        expect((error as ModelError).kind).toBe(kind)
        expect(fallbackAllowed(error)).toBe(true)
      }
    }
    vi.unstubAllGlobals()
    expect(fallbackAllowed(new ModelError('Stop here.', 'config', false))).toBe(false)
    expect(fallbackAllowed(Object.assign(new Error('Aborted'), { name: 'AbortError' }))).toBe(false)
    expect(fallbackAllowed(new TypeError('Network failed'))).toBe(true)
  }, 10000)
})
describe('owner answers', () => {
  it('reach the writer as facts while the writing sample only sets tone', () => {
    const business = {
      name: 'Moss',
      notes: '',
      audience: '',
      site: 'https://moss.example',
      area: '',
      topics: [{ name: 'Clay', detail: 'Workshop', url: 'https://moss.example' }],
      mistake: 'People glaze a pot before it is fully dry.',
      sample: 'Hiya, come get muddy with us.',
    }
    const idea = {
      topic: 0,
      title: 'When is a pot ready to glaze?',
      customer: 'New potters',
      need: 'Timing',
      query: 'when to glaze',
      intent: 'Learn timing',
      angle: 'Drying',
      context: 'Common mistake',
      evidence: 'before it is fully dry',
    }
    const plan = { positioning: 'Pottery', gaps: [], ideas: [idea] }
    expect(readPlan(plan, business, []).ideas).toHaveLength(1)
    const data = writeTask(business, '', '', idea, [], [1]).data as any
    expect(data.business.ownerAnswers.customerMistake).toBe(business.mistake)
    expect(data.writingSample).toBe(business.sample)
    expect(() =>
      readPlan({ ...plan, ideas: [{ ...idea, evidence: 'come get muddy' }] }, business, []),
    ).toThrow(/quote/)
  })
})
describe('reusing an idea', () => {
  it('accepts the same title on a second platform but not on a different idea', () => {
    const idea = fixture.plan.ideas[0]
    const post = fixture.posts[5]
    const read = (earlierIdea: typeof idea) =>
      readPosts(
        { posts: [post] },
        b,
        idea,
        [{ idea: earlierIdea, drafts: [{ title: post.title, body: 'Other wording.' } as any] }],
        [5],
      )
    expect(read(idea)).toHaveLength(1)
    expect(() => read({ ...idea, title: 'Another idea.' })).toThrow(/repeats/)
  })
})
