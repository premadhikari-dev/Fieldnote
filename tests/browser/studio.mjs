import { launch } from './launch.mjs'
import { pathToFileURL } from 'node:url'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('test-results', { recursive: true })
const file = 'dist/share/Fieldnote.html'
assert.doesNotMatch(readFileSync(file, 'utf8'), /furnace tune|heat pump|gbp-local-v3-|HVAC repair/i)
const fixture = JSON.parse(readFileSync('tests/studio-fixture.json', 'utf8'))
// Exercise a folder and filename change with a clean, isolated browser profile.
const previousFile = 'test-results/previous/GMB Planner.html'
mkdirSync('test-results/previous', { recursive: true })
copyFileSync(file, previousFile)
const browser = await launch()
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1360, height: 910 } })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  page.on('dialog', (d) => d.accept())
  await page.addInitScript(() => {
    window.calls = []
    Object.defineProperty(window, 'LanguageModel', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    })
    window.fetch = async (url, opts) => {
      window.calls.push(url)
      if (url.includes('loom.example')) {
        const html = url.endsWith('/kits')
          ? '<title>Weaving kits</title><meta name="description" content="Each weaving kit includes yarn and a wooden frame.">'
          : '<title>River Loom</title><a href="/kits">Weaving kits</a><a href="https://external.example/catalog">External catalog</a>'
        return new Response('<html><head></head><body>' + html + ' '.repeat(320) + '</body></html>')
      }
      if (url.includes('blocked.example')) throw Error('offline')
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        const req = JSON.parse(opts.body)
        window.lastTask = JSON.parse(req.contents[0].parts[0].text)
        window.validKey =
          opts.headers['x-goog-api-key'] === 'fixture-only' &&
          !opts.body.includes('fixture-only') &&
          !url.includes('fixture-only')
        if (!window.validKey) return Response.json({}, { status: 403 })
        if (!req.generationConfig.responseJsonSchema) throw Error('Missing schema')
        const requested = window.lastTask.platforms
        const output = requested
          ? {
              posts: window.sample.posts.filter((p) => requested.some((x) => x.platform === p.platform)),
            }
          : window.sample.plan
        if (requested) {
          const field = req.generationConfig.responseJsonSchema.properties.posts
          if (
            field.maxItems !== requested.length ||
            field.items.properties.platform.enum.length !== requested.length
          )
            throw Error('Unselected platform requested')
        }
        return Response.json({
          usageMetadata: { totalTokenCount: 625 },
          candidates: [{ content: { parts: [{ text: JSON.stringify(output) }] } }],
        })
      }
      if (url.includes('strategy.example')) {
        const req = JSON.parse(opts.body)
        window.lastTask = JSON.parse(req.messages[1].content)
        return Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify(
                  window.lastTask.platforms ? { posts: window.sample.posts } : window.sample.plan,
                ),
              },
            },
          ],
        })
      }
      if (url.includes('provider.example'))
        return Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'How does wheel throwing work?',
                  body: 'A clay bowl can look ready as soon as you lift your hands from the wheel. Pick it up by the rim too soon, though, and you might change the curve you just spent the better part of the session shaping.\n\nAt Moss Studio, the beginner workshop includes clay and firing. If you’re planning to make a gift, it helps to ask a few questions before choosing your date.\n\n• How long might the piece take to dry?\n• How will I know when it’s ready?\n• What happens if I can’t collect it right away?\n\nTake a photo while the clay is still wet. When you get the bowl back, look for the little ridges your fingers left behind. Those are often the details that make it feel like yours.',
                  factIds: ['f0'],
                }),
              },
            },
          ],
        })
      const html = url.includes('orbit.example')
        ? '<title>Orbit</title><script type="application/ld+json">' +
          JSON.stringify({
            '@graph': [
              {
                '@type': 'Organization',
                name: 'Orbit',
                audience: { audienceType: 'Bookkeepers' },
                address: { addressLocality: 'Bath' },
              },
              {
                '@type': 'SoftwareApplication',
                name: 'Invoice automation',
                description: 'Sync invoices with your accounting workflow.',
                url: '/invoices',
              },
            ],
          }) +
          '</script>'
        : '<title>Moss Studio</title><meta name="description" content="Moss Studio is a small pottery studio."><img src="https://bad.example/img"><h2>Wheel throwing</h2><p>The beginner workshop includes clay and firing.</p><a href="/wheel">Wheel throwing</a><h2>Glazing</h2><p>Explore hand painted tiles in our glazing sessions.</p><script>throw Error(1)</script>'
      return new Response('<!doctype html><html><body>' + html + ' '.repeat(300) + '</body></html>')
    }
  })
  await page.goto(pathToFileURL(previousFile).href)
  const $ = (s) => page.locator(s).first()
  const click = (s) => $(s).click()
  const val = (s) => $(s).inputValue()
  const snap = (name) =>
    page.screenshot({ path: 'test-results/studio-' + name + '.png', fullPage: true })
  const mobile = async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await snap('home')
  await mobile()
  await snap('phone')
  await page.setViewportSize({ width: 1360, height: 910 })
  assert.deepEqual(await page.evaluate(() => window.calls), [])
  const start = async (site) => {
    await $('#website').fill(site)
    await click('#analyze')
    await $('#review').waitFor()
  }
  await $('#website').fill('moss.example')
  await $('#review').waitFor()
  assert.match(await val('#audience'), /Beginners/)
  assert.match(await val('#goal'), /Wheel throwing/)
  assert.equal(await $('.row').isVisible(), false)
  await click('#saveSite')
  await page.reload()
  await click('#sites button')
  assert.deepEqual(await page.evaluate(() => window.calls), [])
  assert.equal(await val('#business'), 'Moss Studio')
  await snap('profile')
  await click('#pageCount')
  await click('.row label button')
  await page.getByText('Details added for review').first().waitFor()
  await $('.row textarea').fill('The beginner workshop includes clay and firing.')
  await click('#offline')
  assert.match(await val('#body'), /clay and firing/)
  assert.doesNotMatch(await val('#body'), /glazing|hvac|plumbing/i)
  assert.equal(await val('#url'), 'https://moss.example/wheel')
  await snap('editor')
  assert.equal(await page.locator('#ideas button').count(), 1)
  await click('#writer summary')
  await click('#session')
  await $('#method').selectOption('api')
  await $('#apiUrl').fill('https://provider.example/completions')
  await $('#apiModel').fill('fiction')
  await $('#apiSecret').fill('test-only')
  await click('#sendAI')
  await click('#suggest')
  await click('#apply')
  assert.match(await val('#body'), /clay bowl/)
  await $('#body').fill('My personal edit')
  await click('#copy')
  assert.equal(await page.evaluate(() => window.copied), 'My personal edit')
  await click('#brief')
  assert.match(await page.evaluate(() => window.copied), /https:\/\/moss.example\/wheel/)
  const results = new Set()
  for (let i = 1; i < 7; i++) {
    await $('#platform').selectOption(String(i))
    results.add(await val('#body'))
  }
  assert.equal(results.size, 6)
  await $('#platform').selectOption('0')
  assert.equal(await val('#body'), 'My personal edit')
  await click('#vary')
  assert.notEqual(await val('#body'), 'My personal edit')
  await click('#previous')
  assert.equal(await val('#body'), 'My personal edit')
  const [download] = await Promise.all([page.waitForEvent('download'), click('#download')])
  assert.match(readFileSync(await download.path(), 'utf8'), /My personal edit/)
  await click('#reset')
  await start('orbit.example')
  assert.equal(await val('#area'), 'Bath')
  assert.equal(await val('#audience'), 'Bookkeepers')
  assert.equal(await $('#historyPanel').isVisible(), false)
  await click('#offline')
  assert.match(await val('#body'), /accounting workflow/)
  assert.doesNotMatch(await val('#body'), /Moss|clay|heating/i)
  await mobile()
  await snap('mobile-editor')
  await click('#reset')
  await start('blocked.example')
  assert.match(await $('#notice').innerText(), /couldn’t read/)
  await $('#business').fill('Pine')
  await $('.row input').fill('Wedding stationery')
  await $('#notes').fill('Hand printed invitations on recycled paper.')
  await click('#offline')
  assert.match(await val('#body'), /recycled paper/)
  await click('#reset')
  await page.reload()
  await click('#manual')
  await $('#site').fill('https://garden.example')
  await $('#business').fill('Garden')
  await $('.row input').fill('Seed exchange')
  await click('#offline')
  assert.deepEqual(await page.evaluate(() => window.calls), [])
  await click('#reset')
  await page.setViewportSize({ width: 1360, height: 910 })
  await start('moss.example')
  await page.evaluate((f) => (window.sample = f), fixture)
  await $('#goal').fill('Help a newcomer decide')
  await click('#session')
  await snap('gemini')
  await $('#apiSecret').fill('fixture-only')
  await $('#remember').check()
  await click('#sendAI')
  await click('#planAI')
  await $('#strategy').waitFor()
  assert.equal(await page.evaluate(() => window.lastTask.goal), 'Help a newcomer decide')
  assert.equal(await page.evaluate(() => window.validKey), true)
  assert.equal(await page.locator('#ideaTitle').count(), 1)
  assert.equal(await $('#ideaHistory').isVisible(), false)
  await $('#intent').fill('Coordinate collection with a trip')
  await click('#usageButton')
  assert.match(await $('#usageText').innerText(), /625 tokens/)
  await $('#cap').fill('2')
  await click('#budget button')
  assert.match(await $('#usageButton').innerText(), /1 \/ 2/)
  await snap('strategy')
  await mobile()
  await snap('strategy-mobile')
  await click('#session')
  await $('#method').selectOption('gemini-3.8-flash')
  await click('#sendAI')
  await page.locator('#targetList input').first().uncheck()
  assert(await $('#writeSelected').isDisabled())
  await page.locator('#targetList input').nth(5).check()
  await page.evaluate(
    () => (window.sample.posts[5].title = 'A beginner-friendly choice: clay and firing'),
  )
  const before = await page.evaluate(() => window.calls.length)
  await click('#writeSelected')
  await $('#workspace').waitFor()
  assert.equal(await page.evaluate(() => window.calls.length), before + 1)
  assert.match(await page.evaluate(() => window.calls.at(-1)), /gemini-3.8-flash:generateContent$/)
  assert.equal(
    await page.evaluate(() => window.lastTask.idea.intent),
    'Coordinate collection with a trip',
  )
  assert.equal(await page.evaluate(() => window.lastTask.platforms.length), 1)
  assert.equal(await val('#title'), 'A beginner friendly choice, clay and firing.')
  assert.equal(await val('#platform'), '5')
  assert.equal(await page.locator('#platform option').count(), 1)
  await mobile()
  assert.match(await $('#platformFields').innerText(), /Bookmark tags/)
  await $('#platformFields textarea').fill('clay, pottery')
  await $('#body').fill('Retain my revision')
  await click('#backPlan')
  await click('#more')
  await page.getByText(/Two ideas cover/).waitFor()
  assert.equal(await $('#setup').isVisible(), false)
  assert.match(await page.evaluate(() => window.lastTask.validationFeedback), /Two ideas cover/)
  await click('#closeAI')
  await page.evaluate(() => {
    window.sample.plan.ideas[0] = {
      ...window.sample.plan.ideas[0],
      title: 'How do painted tiles change in the kiln?',
      query: 'glazing painted tiles',
      need: 'Learn how glaze affects hand painted color.',
      evidence: 'hand painted tiles',
    }
  })
  await $('#focusTopic').selectOption('1')
  await click('#more')
  await $('#ideaHistory').waitFor()
  assert.equal(await page.evaluate(() => window.lastTask.business.topics.length), 1)
  assert.match(await $('#sourceQuote').innerText(), /Glazing/)
  await click('#older')
  assert.equal(await val('#intent'), 'Coordinate collection with a trip')
  await click('#openDrafts')
  assert.equal(await val('#body'), 'Retain my revision')
  const [bundle] = await Promise.all([page.waitForEvent('download'), click('#all')])
  const saved = readFileSync(await bundle.path(), 'utf8')
  assert.match(saved, /Retain my revision/)
  assert.doesNotMatch(saved, /fixture-only/)
  assert(saved.includes('Diigo'))
  assert(saved.includes('clay, pottery'))
  assert(!saved.includes('Blogger'))
  await click('#backPlan')
  await page.locator('#targetList input').nth(5).uncheck()
  await page.locator('#targetList input').nth(1).check()
  await page.locator('#targetList input').nth(3).check()
  await click('#writeSelected')
  await $('#workspace').waitFor()
  assert.equal(await page.locator('#platform option').count(), 2)
  assert.equal(await val('#platform'), '1')
  await $('#platform').selectOption('3')
  assert.equal(await val('#body'), fixture.posts[3].body)
  assert.match(await $('#platformFields').innerText(), /Email subtitle/)
  await click('#backPlan')
  for (const i of [1, 3]) await page.locator('#targetList input').nth(i).uncheck()
  for (const i of [0, 7, 8, 9, 10]) await page.locator('#targetList input').nth(i).check()
  await $('#googleStyle').selectOption('2')
  await click('#writeSelected')
  await $('#workspace').waitFor()
  assert.match(await page.evaluate(() => window.lastTask.platforms[0].direction), /checklist/)
  assert.match(await $('#hint').innerText(), /Practical checklist/)
  assert.match(await $('#counter').innerText(), /Target 600/)
  await $('#platform').selectOption('7')
  assert.match(await $('#platformFields').innerText(), /Topics/)
  await $('#platform').selectOption('8')
  await click('#copy')
  assert.equal(await page.evaluate(() => window.copied), fixture.posts[8].body)
  await $('#platform').selectOption('9')
  assert.match(await $('#platformFields').innerText(), /Suggested category/)
  assert.equal((await val('#body')).split('\n').length, 6)
  await $('#platform').selectOption('10')
  assert.match(await $('#platformFields').innerText(), /Tags/)
  await mobile()
  await click('#reset')
  const stored = () =>
    page.evaluate(() =>
      Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('fieldnote.'))),
    )
  const beforeRename = await stored()
  assert(beforeRename['fieldnote.providers.v2'] && beforeRename['fieldnote.sites.v1'])
  await page.goto(pathToFileURL(file).href)
  assert.deepEqual(await stored(), beforeRename)
  await click('#sites button')
  assert(await $('#historyPanel').isVisible())
  assert.equal(await page.locator('#savedWork button').count(), 18)
  await page.locator('#savedWork button').filter({ hasText: 'A beginner friendly choice' }).click()
  assert.equal(await val('#body'), 'Retain my revision')
  assert.equal(await val('#platform'), '5')
  assert.equal(await val('#platformFields textarea'), 'clay, pottery')
  await click('#backPlan')
  assert.equal(await val('#intent'), 'Coordinate collection with a trip')
  await click('#editProfile')
  await page.locator('#savedWork button').filter({ hasText: 'How do painted tiles' }).click()
  assert.match(await $('#sourceQuote').innerText(), /Glazing/)
  assert.match(await val('#ideaTitle'), /painted tiles/)
  await click('#editProfile')
  await page
    .locator('#savedWork button')
    .filter({ hasText: 'How does wheel throwing work' })
    .first()
    .click()
  assert.equal(await val('#body'), 'My personal edit')
  assert.deepEqual(await page.evaluate(() => window.calls), [])
  await click('#session')
  assert.equal(await val('#apiSecret'), 'fixture-only')
  assert.equal(await val('#method'), 'gemini-3.8-flash')
  await click('#removeModel')
  assert.equal(await val('#method'), 'gemini-3.1-flash-lite')
  await click('#removeModel')
  assert.equal(await val('#apiSecret'), '')
  await click('#closeAI')
  await click('#reset')
  await click('#sites button:last-child')
  assert.equal(await $('#library').isVisible(), false)
  await start('loom.example')
  assert.equal(await page.locator('.row').count(), 1)
  assert.match(await val('.row textarea'), /yarn and a wooden frame/)
  assert.match(await val('#notes'), /weaving kit/)
  assert.equal(
    await page.evaluate(() => window.calls.some((x) => x.includes('external.example'))),
    false,
  )
  assert.deepEqual(errors, [])
  console.log('Studio browser checks passed')
} finally {
  await browser.close()
}
