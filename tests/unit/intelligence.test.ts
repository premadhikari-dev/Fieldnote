import { describe, it, expect, vi } from 'vitest'
import { evidenceFindings } from '../../src/evidence/policy'
import fixture from '../studio-fixture.json'
import {
  articleRevision,
  planTask,
  writeTask,
  readPlan,
  readPosts,
  reviewNotes,
  decode,
  execute,
} from '../../src/studio/intelligence'
import { gemini } from '../../src/studio/models'
import { responseSchema } from '../../src/studio/schema'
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
  const ideas = [
    idea,
    {
      ...idea,
      title: 'Choosing a wheel class',
      query: 'beginner workshops',
      need: 'Pick a workshop that fits my experience.',
    },
    { ...idea, title: 'A gift for a friend', query: 'pottery gift', need: 'Plan a birthday surprise.' },
    {
      ...idea,
      title: 'Tools for shaping a vase',
      query: 'ceramic vase equipment',
      need: 'Decide which tools to bring.',
    },
    {
      ...idea,
      title: 'What to wear in the studio',
      query: 'pottery class outfit',
      need: 'Avoid damaging my clothes.',
    },
  ]
  it.each([1, 3, 5])('requests and checks exactly %i ideas', (count) => {
    const task = planTask(b, '', [], count)
    expect(task.data).toMatchObject({ count })
    expect(task.system).toContain('exactly ' + count + ' new content idea')
    const batch = { ...fixture.plan, ideas: ideas.slice(0, count) }
    expect(readPlan(batch, b, [], count).ideas).toHaveLength(count)
  })
  it('checks every idea before accepting a batch', () => {
    const batch = (...items: typeof ideas) => readPlan({ ...fixture.plan, ideas: items }, b, [], 3)
    expect(() => batch(idea)).toThrow(/exactly 3/)
    expect(() => batch(...ideas)).toThrow(/exactly 3/)
    expect(() => batch(idea, ideas[1], idea)).toThrow(/same/)
    expect(() => batch(idea, ideas[1], { ...ideas[2], topic: 1 })).toThrow(/quote/)
    expect(() => batch()).toThrow(/complete ideas/)
    expect(() => batch(...ideas, idea)).toThrow(/complete ideas/)
  })
  it('flags editorial problems without rewriting the author’s draft', () => {
    const [sample] = readPosts({ posts: [posts()[6]] }, b, idea, [], [6])
    expect(reviewNotes(sample, 6, b)).toEqual([])
    const body = 'When it comes to pottery, ask [business name] about collection.'
    const edit = { ...sample, body: body + '\n\n' + body }
    const notes = reviewNotes(edit, 6, b).join(' ')
    expect(notes).toMatch(/placeholder/)
    expect(notes).toMatch(/connection/)
    expect(notes).toMatch(/repeated/)
    expect(notes).toMatch(/Open with/)
    expect(reviewNotes({ ...sample, articleType: 'howto' }, 1, b).join()).toMatch(/700/)
    expect(reviewNotes(sample, 0, b).join()).toMatch(/600/)
    expect(edit.body).toBe(body + '\n\n' + body)
  })
  it('spots missing preparation details and unsupported assurances after edits', () => {
    const business = { ...b, notes: 'Customers bring the shoes they will wear.' }
    const [sample] = readPosts({ posts: [posts()[4]] }, business, idea, [], [4])
    const notes = reviewNotes({ ...sample, body: 'We ensure a perfect result.' }, 4, business).join(' ')
    expect(notes).toMatch(/shoes/)
    expect(notes).toMatch(/promises/)
    expect(notes).toMatch(/third person/)
    expect(
      reviewNotes({ ...sample, body: 'They will notify you when it is ready.' }, 4, business).join(),
    ).toMatch(/Confirm that the business/)
    expect(reviewNotes({ ...sample, body: 'Customers bring their shoes.' }, 4, business)).toEqual([])
  })
  it('accepts a field label only when the quote itself matches', () => {
    const plan = structuredClone(fixture.plan)
    plan.ideas[0].evidence = 'detail: includes clay and firing'
    plan.ideas[0].title = 'How to choose a workshop?'
    const [first] = readPlan(plan, b, []).ideas
    expect(first.evidence).toBe('includes clay and firing')
    expect(first.title).toBe('How to choose a workshop.')
    plan.ideas[0].evidence = 'detail: includes free delivery'
    expect(() => readPlan(plan, b, [])).toThrow(/quote/)
  })
  it('keeps structured article headings and checks facts inside numbered steps', () => {
    const body = {
      introduction: 'A guide to your first pottery class.',
      sections: Array.from({ length: 5 }, (_, i) => ({
        heading: 'Step ' + (i + 1) + ': Prepare for the workshop',
        practicalAdvice: 'Ask the studio about the workshop.',
        readerCheck: 'For example, ask about firing.',
      })),
      takeaway: 'Check the details before you travel.',
    }
    const read = () => readPosts({ posts: [{ ...posts()[1], body }] }, b, idea, [], [1], 'howto')
    expect(read()[0].body).toContain('\n\nStep 1: Prepare for the workshop\n\n')
    body.sections[0].readerCheck = 'Firing takes 30 days.'
    expect(read).toThrow(/number/i)
  })
  it('assembles local community copy in reading order and catches a missing field', () => {
    const fields = {
      questionForReaders: 'How do you plan for collection?',
      businessAffiliation: 'We teach at Moss Studio.',
      practicalTip: 'Ask about firing before scheduling a gift.',
    }
    const read = (body: object) => readPosts({ posts: [{ ...posts()[6], body }] }, b, idea, [], [6])
    expect(read(fields)[0].body).toBe(
      'We teach at Moss Studio. Ask about firing before scheduling a gift. How do you plan for collection?',
    )
    const overlap = {
      ...fields,
      businessAffiliation: fields.businessAffiliation + ' ' + fields.practicalTip,
    }
    expect(read(overlap)[0].body).toBe(read(fields)[0].body)
    expect(() => read({ ...fields, questionForReaders: '' })).toThrow(/complete post/)
  })
  it('distinguishes advice from an unsupported superlative', () => {
    const advice = "It's best to check the date before printing."
    expect(evidenceFindings(advice, [])).toEqual([])
    expect(
      evidenceFindings(advice + ' We have the best studio.', []).some((f) => f.message.includes('best')),
    ).toBe(true)
  })
  it('gives Flash-Lite article requests the reviewed intent and a bounded medium thinking level', async () => {
    const mock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ candidates: [{ content: { parts: [{ text: '{"posts":[]}' }] } }] }),
      )
    vi.stubGlobal('fetch', mock)
    try {
      const task = writeTask(b, '', '', idea, [], [1], 0, 'howto')
      await gemini(task, 'packet', 'gemini-3.1-flash-lite', 'fixture', new AbortController().signal)
      const request = JSON.parse(mock.mock.calls[0][1].body)
      expect(request.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'medium' })
      const data = JSON.parse(request.contents[0].parts[0].text)
      expect(data.idea.intent).toBe(idea.intent)
      expect(data.idea.context).toBe(idea.context)
      expect(data.business.topic.detail).toBe(b.topics[0].detail)
      expect(data.platforms[0].direction).toBeUndefined()
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('requests structured Gemini paragraphs only for article batches', () => {
    const schemaFor = (ids: number[]) =>
      JSON.stringify(responseSchema(writeTask(b, '', '', idea, [], ids), 'packet', false, true))
    expect(schemaFor([1, 7])).toContain('practicalAdvice')
    expect(schemaFor([7])).toContain('readerCheck')
    expect(schemaFor([0, 1])).not.toContain('readerCheck')
    const sections = [
      'Choose the clay',
      'Set up your space',
      'Centre the clay',
      'Shape the bowl',
      'Check the rim',
    ].map((heading) => ({
      heading,
      practicalAdvice: 'Ask the instructor.',
      example: 'Try a small bowl.',
      readerCheck: 'Is the rim even?',
    }))
    const sample = {
      ...posts()[1],
      body: { introduction: 'Plan your first session.', sections, takeaway: 'Ask about collection.' },
    }
    const [draft] = readPosts({ posts: [sample] }, b, idea, [], [1], 'howto')
    expect(draft.body).toContain(
      'Check the rim\n\nAsk the instructor.\n\nTry a small bowl.\n\nIs the rim even?',
    )
    expect(reviewNotes(draft, 1, b).join()).not.toMatch(/subheadings/)
  })
  it('targets weak articles only and keeps the original when new factual concerns appear', () => {
    const task = writeTask(b, '', '', idea, [], [1, 5], 0, 'howto')
    const original = {
      posts: [
        posts()[5],
        { ...posts()[1], body: posts()[1].body.split('\n\n').slice(0, 2).join('\n\n') },
      ],
    }
    const validate = (raw: unknown) => readPosts(raw, b, idea, [], [1, 5], 'howto')
    const revision = articleRevision(task, original, [1, 5], b, validate)!
    expect(revision.task.data).toMatchObject({
      platforms: [{ platform: 'Blogger' }],
      articlesToEdit: [{ body: original.posts[1].body }],
    })
    expect(revision.choose({ posts: [] })).toBe(original)
    const revised = {
      ...posts()[1],
      body:
        'Choose the clay\n\n' +
        posts()[1].body +
        '\n\nGlaze the bowl\n\nCheck the rim\n\nAsk about firing',
    }
    expect(revision.choose({ posts: [revised] })).toEqual({ posts: [posts()[5], revised] })
    const risky = { ...revised, body: revised.body + '\n\nWe will deliver the piece to your door.' }
    expect(revision.choose({ posts: [risky] })).toBe(original)
  })
  it('skips an extra request for a clean full-length article', () => {
    const original = { posts: [posts()[1]] }
    const [draft] = readPosts(original, b, idea, [], [1], 'howto')
    const body = ['Clay', 'Tools', 'Wheel', 'Firing', 'Collection']
      .map((topic) => topic + '\n\n' + (topic + ' guidance ').repeat(75) + '.')
      .join('\n\n')
    const task = writeTask(b, '', '', idea, [], [1], 0, 'howto')
    expect(articleRevision(task, original, [1], b, () => [{ ...draft, body }])).toBeUndefined()
  })
  it('uses a complete sentence instead of chopping an oversized search description', () => {
    const lead = 'Ask when your finished bowl will be ready to collect.'
    const article = {
      ...posts()[1],
      body: lead + ' More details follow.\n\nHere is how firing works.',
      extra: 'A very long search description '.repeat(8),
    }
    const [draft] = readPosts({ posts: [article] }, b, idea, [], [1])
    expect(draft.extra).toBe(lead)
    expect(reviewNotes({ ...draft, body: 'Sign a contract.' }, 1, b).join()).toMatch(/contract/)
    expect(
      reviewNotes({ ...draft, body: 'Sign a contract.' }, 1, { ...b, notes: 'Sign a contract.' }).join(),
    ).not.toMatch(/contract/)
  })
  it('points to unsupported document requirements and ambiguous approval wording', () => {
    const [draft] = readPosts({ posts: [posts()[1]] }, b, idea, [], [1])
    const business = { ...b, notes: 'We start only after written approval.' }
    const locations = new Map<string, string>()
    const body =
      'Verify spelling against legal identification. Send one file with corrections. We will start after this written approval.'
    reviewNotes({ ...draft, body }, 1, business, locations)
    expect([...locations.values()]).toEqual(['legal identification', 'this written approval'])
    expect(
      reviewNotes(
        { ...draft, body: 'Send one file with corrections. Give separate written approval.' },
        1,
        business,
      ).join(),
    ).not.toMatch(/two actions/)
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
          String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26)) +
          ' explains a practical part of the pottery process without adding unsupported facts or claims to the story.',
      ).join('\n\n'),
    }
    expect(readPosts({ posts: [long] }, b, idea, [], [7], 'qa')[0].articleType).toBe('qa')

    const repeated = { ...long, body: long.body + '\n\n' + long.body.split('\n\n')[0] }
    expect(() => readPosts({ posts: [repeated] }, b, idea, [], [7], 'qa')).toThrow(
      /duplicate paragraphs/,
    )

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
  it('scopes the local schema to the chosen platforms and falls back on an unsupported format', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(new Response('unsupported response_format schema', { status: 400 }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'ok' } }] }))
    vi.stubGlobal('fetch', request)
    try {
      const config = {
        endpoint: 'http://127.0.0.1:18732/v1/chat/completions',
        apiKey: 'test',
        model: 'example',
      }
      const result = await execute(
        writeTask(b, '', '', idea, [], [0, 4]),
        config,
        new AbortController().signal,
      )
      expect(result).toBe('ok')
      const [first, second] = request.mock.calls.map(([, options]) => JSON.parse(options.body))
      const items = first.response_format.json_schema.schema.properties.posts.prefixItems
      expect(
        items.map(
          (p: { properties: { platform: { enum: string[] } } }) => p.properties.platform.enum[0],
        ),
      ).toEqual([formats[0], formats[4]])
      expect(items[0].properties.body).toMatchObject({ type: 'array', minItems: 4, maxItems: 4 })
      expect(first.max_tokens).toBeGreaterThan(1000)
      expect(second.max_tokens).toBeUndefined()
      expect(second.response_format).toEqual({ type: 'json_object' })
      expect(second.messages[0].content).not.toContain('array of four paragraphs')
    } finally {
      vi.unstubAllGlobals()
    }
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

describe('different business niches', () => {
  const niches = [
    {
      name: 'Harbor Bread Co.',
      site: 'https://harbor.example',
      area: 'Seabrook',
      audience: 'Home bakers and local cafés',
      notes: 'Harbor Bread Co. bakes sourdough and rye loaves in a wood-fired oven every morning. The bakery opens at 7am and takes custom cake orders with two days notice.',
      topics: [
        { name: 'Sourdough bread', url: 'https://harbor.example/sourdough', detail: 'A 48-hour fermented sourdough loaf baked in a wood-fired oven.' },
        { name: 'Custom celebration cakes', url: 'https://harbor.example/cakes', detail: 'Cakes for birthdays and weddings, ordered at least 48 hours ahead.' },
      ],
      faq: 'Do you deliver? We deliver within Seabrook for orders over $30.',
      process: 'Mix the dough the night before, shape it in the morning, bake at dawn.',
      mistake: 'Buying pre-made dough instead of fermenting your own.',
      difference: 'We use a 20-year-old sourdough starter and a wood-fired oven.',
      sample: 'Fresh bread, baked with care, ready when you are.',
    },
    {
      name: 'Clear Flow Plumbing',
      site: 'https://clearflow.example',
      area: 'Riverside',
      audience: 'Homeowners and landlords',
      notes: 'Clear Flow Plumbing fixes burst pipes, unblocks drains and installs new bathroom fixtures. Emergency call-outs are available evenings and weekends.',
      topics: [
        { name: 'Burst pipe repair', url: 'https://clearflow.example/burst-pipe', detail: 'We locate and repair burst pipes the same day, with the water supply shut off first.' },
        { name: 'Drain unblocking', url: 'https://clearflow.example/drains', detail: 'We clear blocked kitchen and bathroom drains using drain rods and high-pressure jetting.' },
      ],
      faq: 'Are you insured? Yes, all work is covered by public liability insurance.',
      process: 'Turn off the water, diagnose the fault, quote the repair, fix it, test for leaks.',
      mistake: 'Using chemical drain cleaners that damage pipes.',
      difference: 'Fixed pricing with no call-out charge for local jobs.',
      sample: 'No job too small, no leak too tricky.',
    },
    {
      name: 'Sunrise Yoga Studio',
      site: 'https://sunrise.example',
      area: 'Hillside',
      audience: 'Beginners and stressed office workers',
      notes: 'Sunrise Yoga Studio teaches gentle hatha and restorative yoga. Classes run morning and evening, with mats and blocks provided.',
      topics: [
        { name: 'Beginner yoga classes', url: 'https://sunrise.example/beginner', detail: 'A gentle introduction to yoga poses, breathing and relaxation for people new to yoga.' },
        { name: 'Evening restorative yoga', url: 'https://sunrise.example/restorative', detail: 'Slow, supported poses to unwind after work, with props provided.' },
      ],
      faq: 'Do I need to be flexible? No, yoga is for every body and every level.',
      process: 'Arrive ten minutes early, remove your shoes, collect a mat and block, settle on your mat.',
      mistake: 'Eating a heavy meal right before class.',
      difference: 'Small classes of eight people or fewer, with individual adjustments.',
      sample: 'Breathe in, breathe out, let the day go.',
    },
    {
      name: 'Northlight Web Design',
      site: 'https://northlight.example',
      area: 'Midtown',
      audience: 'Small businesses and charities',
      notes: 'Northlight Web Design builds accessible, mobile-friendly websites for small businesses and charities. Each site includes a content management system and training.',
      topics: [
        { name: 'Small business websites', url: 'https://northlight.example/websites', detail: 'A five-page website with a contact form, map and content management system, launched in two weeks.' },
        { name: 'Charity website discounts', url: 'https://northlight.example/charity', detail: 'Reduced rates for registered charities, including free hosting for the first year.' },
      ],
      faq: 'Do you provide hosting? Yes, UK-based hosting is included with every site.',
      process: 'Agree the brief, design the homepage, build the pages, train you to edit, launch.',
      mistake: 'Publishing without alt text on images.',
      difference: 'Plain-English training so you can update your own site.',
      sample: 'Clear design, plain language, built to last.',
    },
  ]

  it.each(niches)('builds an article task for %s', (niche) => {
    const b = {
      name: niche.name,
      site: niche.site,
      area: niche.area,
      audience: niche.audience,
      notes: niche.notes,
      topics: niche.topics,
      faq: niche.faq,
      process: niche.process,
      mistake: niche.mistake,
      difference: niche.difference,
      sample: niche.sample,
    }
    const idea = {
      topic: 0,
      title: 'Getting the most out of ' + niche.topics[0].name,
      customer: niche.audience,
      need: 'Understand what to expect',
      query: niche.topics[0].name.toLowerCase(),
      intent: 'Decide whether to book',
      angle: 'Practical preparation',
      context: 'First-time customers',
      evidence: niche.topics[0].detail,
    }
    const task = writeTask(b, 'Help readers book', 'Positioning', idea, [], [1], 0, 'howto')
    const data = task.data as {
      business: { name: string; area: string; notes: string; ownerAnswers: Record<string, string> }
      idea: { title: string; query: string; intent: string }
      platforms: { platform: string; articleType: string; direction: string }[]
    }
    expect(data.business.name).toBe(niche.name)
    expect(data.business.area).toBe(niche.area)
    expect(data.idea.title).toContain(niche.topics[0].name)
    expect(data.platforms[0].platform).toBe('Blogger')
    expect(data.platforms[0].articleType).toBe('howto')
    expect(JSON.stringify(task.system + JSON.stringify(data))).toContain(niche.topics[0].detail)
    expect(JSON.stringify(task.system + JSON.stringify(data))).toContain(niche.process)
  })

  it.each(niches)('validates and reviews articles for %s', (niche) => {
    const b = {
      name: niche.name,
      site: niche.site,
      area: niche.area,
      audience: niche.audience,
      notes: niche.notes,
      topics: niche.topics,
      faq: niche.faq,
      process: niche.process,
      mistake: niche.mistake,
      difference: niche.difference,
      sample: niche.sample,
    }
    const idea = {
      topic: 0,
      title: niche.topics[0].name,
      customer: niche.audience,
      need: 'Understand what to expect',
      query: niche.topics[0].name.toLowerCase(),
      intent: 'Decide whether to book',
      angle: 'Practical preparation',
      context: 'First-time customers',
      evidence: niche.topics[0].detail,
    }
    const steps = niche.process.split('. ').filter(Boolean)
    const goodBody =
      'A first ' +
      niche.topics[0].name.toLowerCase() +
      ' raises practical questions about what to expect and how to prepare.\n\n' +
      '1. Book ahead.\n' +
      'Contact ' +
      niche.name +
      ' to reserve your spot and ask about what to bring. It helps to book early so you get the time slot that works for you.\n\n' +
      '2. Prepare in advance.\n' +
      steps.slice(0, 2).join('. ') +
      '. ' +
      steps.slice(2).join('. ') +
      '.\n\nRead any preparation guidance carefully and arrive a little early so you are not rushed.\n\n' +
      '3. Know what happens next.\n' +
      'Check the details and plan your visit. Confirm the location, the start time and anything you need to bring before you set off.\n\n' +
      '4. Ask the right questions.\n' +
      'Ask ' +
      niche.name +
      ' about any conditions that apply, what is included and what you would need to arrange yourself. Write the answers down so you can compare them later.\n\n' +
      '5. Follow up after your visit.\n' +
      'If anything was unclear, get in touch. A quick message can save time and help you get the most out of the service.\n\n' +
      niche.difference +
      ' This is worth keeping in mind when you decide whether it fits your needs.'
    const [draft] = readPosts(
      {
        posts: [
          {
            ...fixture.posts[1],
            platform: 'Blogger',
            title: niche.topics[0].name,
            body: goodBody,
            evidence: niche.topics[0].detail,
          },
        ],
      },
      b,
      idea,
      [],
      [1],
      'howto',
    )
    expect(draft.articleType).toBe('howto')
    expect(draft.title).toBe(niche.topics[0].name)
    const notes = reviewNotes(draft, 1, b)
    // Test bodies are short, so length/subheading notes are expected. What matters is
    // that no unsupported claim or promotional wording slips through for any niche.
    expect(notes.some((n) => /best|cheapest|guaranteed|expert|trusted|#1/i.test(n))).toBe(false)

    const bad = { ...draft, body: draft.body + ' We ensure guaranteed results and perfect outcomes.' }
    const badNotes = reviewNotes(bad, 1, b).join(' ')
    expect(badNotes).toMatch(/ensure|guaranteed|promises/)
  })

  it.each(niches)('revises weak articles for %s', (niche) => {
    const b = {
      name: niche.name,
      site: niche.site,
      area: niche.area,
      audience: niche.audience,
      notes: niche.notes,
      topics: niche.topics,
      faq: niche.faq,
      process: niche.process,
      mistake: niche.mistake,
      difference: niche.difference,
      sample: niche.sample,
    }
    const idea = {
      topic: 0,
      title: niche.topics[0].name,
      customer: niche.audience,
      need: 'Understand what to expect',
      query: niche.topics[0].name.toLowerCase(),
      intent: 'Decide whether to book',
      angle: 'Practical preparation',
      context: 'First-time customers',
      evidence: niche.topics[0].detail,
    }
    const task = writeTask(b, '', '', idea, [], [1], 0, 'howto')
    const validate = (raw: unknown) => readPosts(raw, b, idea, [], [1], 'howto')
    // A short article with reassurance language passes validation but draws review notes.
    const original = {
      posts: [
        {
          ...fixture.posts[1],
          platform: 'Blogger',
          title: niche.topics[0].name,
          evidence: niche.topics[0].detail,
          body:
            'A short first visit.\n\nWe ensure a smooth experience and you will love the result. Rest assured everything is perfect.',
        },
      ],
    }
    const revision = articleRevision(task, original, [1], b, validate)
    expect(revision).toBeDefined()
    // The revision pass should be proposed (the weak article was flagged).
    expect(revision!.task.data).toMatchObject({
      platforms: [{ platform: 'Blogger' }],
      articlesToEdit: [{ notes: expect.any(Array) }],
    })

    // A candidate that does not parse as a valid replacement keeps the original.
    expect(revision!.choose({ posts: [] })).toBe(original)
  })
})

describe('article variation', () => {
  const b = {
    name: 'Test Business',
    site: 'https://test.example',
    area: 'Testville',
    audience: 'Local customers',
    notes: 'Test business details.',
    topics: [{ name: 'Service', url: 'https://test.example/service', detail: 'A test service detail.' }],
    faq: '',
    process: 'Step one, step two, step three.',
    mistake: 'Skipping step one.',
    difference: 'We care about quality.',
    sample: 'Friendly service.',
  }
  const idea = {
    topic: 0,
    title: 'Test Service Guide',
    customer: 'Local customers',
    need: 'Understand the service',
    query: 'test service',
    intent: 'Learn about the service',
    angle: 'Practical preparation',
    context: 'First-time customers',
    evidence: 'A test service detail.',
  }
  it('produces different system prompts for different variation indices', () => {
    const prompts = []
    for (let i = 0; i < 5; i++) {
      const task = writeTask(b, '', '', idea, [], [1], 0, 'howto', i)
      prompts.push(task.system)
    }
    // Each variation should inject a different angle instruction.
    expect(prompts[0]).toContain('what to do first')
    expect(prompts[1]).toContain('what commonly goes wrong')
    expect(prompts[2]).toContain('two or three practical approaches')
    expect(prompts[3]).toContain('full experience in order')
    expect(prompts[4]).toContain('specific reader situation')
  })

  it('cycles variation angles after 5', () => {
    const p0 = writeTask(b, '', '', idea, [], [1], 0, 'howto', 0).system
    const p5 = writeTask(b, '', '', idea, [], [1], 0, 'howto', 5).system
    expect(p0).toBe(p5)
  })
})
