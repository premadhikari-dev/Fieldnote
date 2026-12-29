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
    window.generationCalls = []
    window.limitModel = null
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
      if (url.startsWith('https://generativelanguage.googleapis.com/v1beta/models?')) {
        const key = opts.headers['x-goog-api-key']
        if (!['fixture-only', 'fixture-backup'].includes(key)) return Response.json({}, { status: 403 })
        return Response.json({
          models: ['gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-new-text', 'gemini-image'].map(
            (id) => ({ name: 'models/' + id, supportedGenerationMethods: ['generateContent'] }),
          ),
        })
      }
      if (
        url === 'https://api.openai.com/v1/models' &&
        opts.headers.Authorization === 'Bearer test-only'
      )
        return Response.json({ data: [{ id: 'gpt-example' }, { id: 'text-embedding-test' }] })
      if (url.includes('loom.example')) {
        const html = url.endsWith('/kits')
          ? '<title>Weaving kits</title><meta name="description" content="Each weaving kit includes yarn and a wooden frame.">'
          : '<title>River Loom</title><a href="/kits">Weaving kits</a><a href="https://external.example/catalog">External catalog</a>'
        return new Response('<html><head></head><body>' + html + ' '.repeat(320) + '</body></html>')
      }
      if (url.includes('blocked.example')) throw Error('offline')
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        const keyUsed = opts.headers['x-goog-api-key']
        const modelName = (url.match(/\/models\/([^:]+):/) || [])[1] || ''
        window.generationCalls.push({ model: modelName, key: keyUsed })
        window.validKey =
          ['fixture-only', 'fixture-backup'].includes(keyUsed) &&
          !opts.body.includes(keyUsed) &&
          !url.includes(keyUsed)
        if (!window.validKey) return Response.json({}, { status: 403 })
        if (window.limitModel && modelName === window.limitModel)
          return Response.json({ error: { message: 'quota reached' } }, { status: 429 })
        const req = JSON.parse(opts.body)
        window.lastTask = JSON.parse(req.contents[0].parts[0].text)
        if (!req.generationConfig.responseJsonSchema) throw Error('Missing schema')
        const requested = window.lastTask.platforms
        if (!requested) {
          const { minItems, maxItems } = req.generationConfig.responseJsonSchema.properties.ideas
          if (minItems !== window.lastTask.count || maxItems !== minItems)
            throw Error('Incorrect batch schema')
        }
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
  await click('#demo')
  await $('#workspace').waitFor()
  assert.match(await $('#modeLabel').innerText(), /fictional sample/i)
  assert.match(await val('#body'), /clay/i)
  await mobile()
  await click('#jumpDraft')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'body')
  await page.setViewportSize({ width: 1360, height: 910 })
  await click('#copyLink')
  assert.equal(await page.evaluate(() => window.copied), 'https://juniper-wheel.example/workshops')
  await $('#title').fill('A'.repeat(61))
  assert.match(await $('#titleCount').innerText(), /61 characters.*cut off/)
  await $('#title').fill('[insert title]')
  assert.match(await $('#reviewItems').innerText(), /placeholder/)
  await $('#title').fill('Clay')
  assert.doesNotMatch(await $('#reviewItems').innerText(), /placeholder/)
  assert.equal(await $('#titleCount').innerText(), '4 characters')
  const [sampleFile] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Control+s'),
  ])
  assert.match(readFileSync(await sampleFile.path(), 'utf8'), /Juniper Wheel Studio/)
  await click('#back')
  assert.equal(await val('#business'), 'Juniper Wheel Studio')
  assert.equal(await val('#ideaCount'), '3')
  await $('#ideaCount').selectOption('5')
  assert.match(await $('#planAI').innerText(), /5 ideas/)
  await click('#reset')
  assert.deepEqual(await page.evaluate(() => window.calls), [])
  await page.reload()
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
  await $('#method').selectOption('openai')
  assert.equal(await $('#apiUrl').isVisible(), false)
  await $('#apiSecret').fill('test-only')
  await page.waitForFunction(() => document.querySelector('#availableModel').value === 'gpt-example')
  await click('#sendAI')
  await click('#session')
  assert.equal(await val('#method'), 'openai')
  assert.equal(await val('#availableModel'), 'gpt-example')
  await click('#removeModel')
  await $('#method').selectOption('api')
  assert.equal(await $('#apiUrl').isVisible(), true)
  assert.equal(await val('#apiSecret'), '')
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
  await $('#apiSecret').fill('wrong-key')
  await page.getByText(/permission to list models/).waitFor()
  await $('#apiSecret').fill('fixture-only')
  await $('#availableModel').selectOption('gemini-3.1-flash-lite')
  assert.equal(await page.locator('#availableModel option').count(), 4)
  const modelChoices = await page.locator('#availableModel option').allTextContents()
  assert(modelChoices.some((text) => text.includes('gemini-3.1-flash-lite - Free tier')))
  assert(modelChoices.some((text) => text.includes('gemini-3.8-flash - Free tier')))
  assert(modelChoices.some((text) => text.includes('gemini-new-text - Paid')))
  assert.match(await $('#modelStatus').innerText(), /3 text models found\. 2 free, 1 paid\./)
  assert.match(await $('#modelAccess').innerText(), /Free tier/)
  await snap('models')
  await $('#remember').check()
  await click('#sendAI')
  await $('#ideaCount').selectOption('1')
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
  const savedChoices = await page.locator('#savedModel option').allTextContents()
  assert(
    savedChoices.some(
      (text) =>
        text.startsWith('Active:') &&
        text.includes('gemini-3.1-flash-lite') &&
        text.includes('Free tier'),
    ),
  )
  await click('#addModel')
  await $('#apiSecret').fill('fixture-backup')
  await page.waitForFunction(() =>
    [...document.querySelectorAll('#availableModel option')].some(
      (option) => option.value === 'gemini-3.8-flash',
    ),
  )
  await $('#remember').check()
  await $('#availableModel').selectOption('gemini-3.8-flash')
  await click('#sendAI')
  await page.locator('#targetList input').first().uncheck()
  assert(await $('#writeSelected').isDisabled())
  assert(await $('#quickWrite').isDisabled())
  await page.locator('#targetList input').nth(5).check()
  await page.evaluate(
    () => (window.sample.posts[5].title = 'A beginner-friendly choice: clay and firing'),
  )
  await page.evaluate(() => (window.limitModel = 'gemini-3.8-flash'))
  await click('#session')
  await $('#activeOnly').check()
  await click('#closeAI')
  const isolatedBefore = await page.evaluate(() => window.generationCalls.length)
  await page.keyboard.press('Control+Enter')
  await page
    .locator('#aiStatus')
    .filter({ hasText: /quota limit/ })
    .waitFor({ timeout: 5000 })
  assert.equal(await page.evaluate(() => window.generationCalls.length), isolatedBefore + 1)
  assert.match(await $('#disclosure').innerText(), /fallback is off/)
  await click('#closeAI')
  await click('#session')
  await $('#activeOnly').uncheck()
  await click('#closeAI')
  const before = await page.evaluate(() => window.calls.length)
  await page.keyboard.press('Control+Enter')
  await $('#workspace').waitFor()
  assert.equal(await page.evaluate(() => window.calls.length), before + 2)
  const fallbackCalls = await page.evaluate(() => window.generationCalls.slice(-2))
  assert.deepEqual(fallbackCalls, [
    { model: 'gemini-3.8-flash', key: 'fixture-backup' },
    { model: 'gemini-3.1-flash-lite', key: 'fixture-only' },
  ])
  assert.match(await page.evaluate(() => window.calls.at(-1)), /gemini-3\.1-flash-lite:generateContent$/)
  await page.evaluate(() => (window.limitModel = null))
  assert.equal(
    await page.evaluate(() => window.lastTask.idea.intent),
    'Coordinate collection with a trip',
  )
  assert.equal(await page.evaluate(() => window.lastTask.platforms.length), 1)
  assert.equal(await val('#title'), 'A beginner friendly choice, clay and firing.')
  assert.equal(await val('#platform'), '5')
  assert.equal(await page.locator('#platform option').count(), 1)
  await page.setViewportSize({ width: 1360, height: 910 })
  const layout = await page.evaluate(() => {
    const brief = document.querySelector('.brief-panel')?.getBoundingClientRect()
    const reader = document.querySelector('.reader')?.getBoundingClientRect()
    const inside = (selector, parent) =>
      !!document.querySelector(parent)?.contains(document.querySelector(selector))
    return {
      briefWidth: brief?.width || 0,
      readerWidth: reader?.width || 0,
      fieldsInBrief: [
        '#platform',
        '#title',
        '#keyword',
        '#secondary',
        '#angle',
        '#context',
        '#url',
      ].every((selector) => inside(selector, '.brief-panel')),
      bodyInReader: inside('#body', '.reader'),
      readerTitle: document.querySelector('#readerTitle')?.textContent,
    }
  })
  assert(layout.fieldsInBrief)
  assert(layout.bodyInReader)
  assert(layout.readerWidth > layout.briefWidth)
  assert.equal(layout.readerTitle, 'A beginner friendly choice, clay and firing.')
  assert.match(await $('#counter').innerText(), /No character limit/)
  await snap('workspace')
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
  await page.evaluate(
    () =>
      (window.sample.posts[1].body +=
        ' These sessions offer space to experiment. Claim our exclusive offer today.'),
  )
  assert(await $('#polishArticles').isChecked())
  const countBeforeBlog = await page.evaluate(() => window.calls.length)
  await click('#writeSelected')
  await $('#workspace').waitFor()
  assert.equal(await page.evaluate(() => window.calls.length), countBeforeBlog + 2)
  assert.deepEqual(await page.evaluate(() => window.lastTask.platforms.map((p) => p.platform)), [
    'Blogger',
  ])
  assert.equal(await page.evaluate(() => window.lastTask.articlesToEdit.length), 1)
  assert.match(await val('#body'), /offer space to experiment/)
  assert.doesNotMatch(await val('#body'), /exclusive offer/)
  assert.equal(await page.locator('#platform option').count(), 2)
  assert.equal(await val('#platform'), '1')
  assert.match(
    await page.evaluate(() => window.lastTask.platforms[0].articleTypeLabel),
    /Informational guide/,
  )
  assert.match(await $('#hint').innerText(), /Article structure: Informational guide/)
  const previousArticle = await val('#body')
  await $('#body').fill(previousArticle + '\n\nBring your passport.')
  await page.getByRole('button', { name: 'Find “passport” in draft' }).click()
  assert.equal(
    await $('#body').evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)),
    'passport',
  )
  await $('#body').fill(previousArticle)
  assert.equal(await page.getByRole('button', { name: 'Find “passport” in draft' }).count(), 0)
  await $('#platform').selectOption('3')
  assert.equal(await val('#body'), fixture.posts[3].body)
  assert.match(await $('#platformFields').innerText(), /Email subtitle/)
  await click('#backPlan')
  for (const i of [1, 3]) await page.locator('#targetList input').nth(i).uncheck()
  for (const i of [0, 7, 8, 9, 10]) await page.locator('#targetList input').nth(i).check()
  assert.equal(await $('#articleTypeLabel').isVisible(), true)
  const articleChoices = await page.locator('#articleType option').allTextContents()
  assert(articleChoices.includes('Listicle'))
  assert(articleChoices.includes('How-to guide'))
  await $('#polishArticles').uncheck()
  await $('#articleType').selectOption('informational')
  await $('#googleStyle').selectOption('2')
  await click('#writeSelected')
  await $('#workspace').waitFor()
  assert.match(await page.evaluate(() => window.lastTask.platforms[0].direction), /checklist/)
  assert.match(await $('#hint').innerText(), /Practical checklist/)
  assert.match(await $('#counter').innerText(), /Target 600/)
  await $('#platform').selectOption('7')
  assert.match(await $('#platformFields').innerText(), /Topics/)
  assert.match(await $('#hint').innerText(), /Article structure: Informational guide/)
  assert.match(await $('#counter').innerText(), /No character limit/)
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
  // A backup holds no keys and restores every saved site into empty storage.
  const [file_] = await Promise.all([page.waitForEvent('download'), click('#saveBackup')])
  const backupText = readFileSync(await file_.path(), 'utf8')
  assert.doesNotMatch(backupText, /fixture-only|fixture-backup/)
  const savedSites = beforeRename['fieldnote.sites.v1']
  await page.evaluate(() => localStorage.removeItem('fieldnote.sites.v1'))
  await page.reload()
  await $('#restoreBackup').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backupText),
  })
  await $('#library').waitFor()
  assert.deepEqual(JSON.parse((await stored())['fieldnote.sites.v1']), JSON.parse(savedSites))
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
  const endChoices = await page.locator('#savedModel option').allTextContents()
  assert(
    endChoices.some(
      (text) =>
        text.startsWith('Active:') && text.includes('gemini-3.8-flash') && text.includes('Free tier'),
    ),
  )
  assert(endChoices.some((text) => text.startsWith('Backup:') && text.includes('gemini-3.1-flash-lite')))
  assert.equal(await val('#apiSecret'), 'fixture-backup')
  assert.equal(await val('#availableModel'), 'gemini-3.8-flash')
  await click('#removeModel')
  assert.equal(await val('#apiSecret'), 'fixture-only')
  assert.equal(await val('#availableModel'), 'gemini-3.1-flash-lite')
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
  // Owner answers survive saving, reopening and a fresh website lookup.
  await $('#voice summary').click()
  await $('#mistake').fill('People cut the yarn too short.')
  await click('#saveSite')
  await page.reload()
  await click('#sites > div:first-child button:first-child')
  assert.equal(await val('#mistake'), 'People cut the yarn too short.')
  await page.reload()
  await start('loom.example')
  assert.equal(await val('#mistake'), 'People cut the yarn too short.')
  await click('#session')
  await $('#apiSecret').fill('gsk_' + 'a'.repeat(30))
  assert.equal(await val('#method'), 'groq')
  assert.match(await $('#providerDetect').innerText(), /Detected Groq/)
  assert.match(await $('#providerNote').innerText(), /free tier/i)
  await click('#closeAI')
  // Use a fresh simulated connection with no earlier budgets in this isolated test context.
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await page.reload()
  await start('moss.example')
  await click('#saveSite')
  await click('#session')
  await $('#apiSecret').fill('fixture-only')
  await $('#availableModel').selectOption('gemini-3.8-flash')
  await click('#sendAI')
  await page.evaluate((sample) => {
    window.sample = sample
    const first = sample.plan.ideas[0]
    sample.plan.ideas.push(
      { ...first, title: 'Tools for beginners', query: 'pottery equipment', need: 'Prepare my tools.' },
      { ...first, title: 'What to wear', query: 'studio clothing', need: 'Choose the right clothes.' },
    )
  }, fixture)
  await page.keyboard.press('Control+Enter')
  await $('#strategy').waitFor()
  assert.equal(await page.evaluate(() => window.generationCalls.length), 1)
  assert.equal(await val('#ideaCount'), '3')
  assert.equal(await $('#position').innerText(), 'Idea 1 of 3')
  await $('#jumpIdea').selectOption('2')
  await $('#ideaTitle').fill('My new title')
  await click('#older')
  await click('#newer')
  assert.equal(await val('#ideaTitle'), 'My new title')
  const selected = () => page.locator('#targetList label:has(input:checked)').allTextContents()
  await page.getByRole('button', { name: 'Local SEO', exact: true }).click()
  assert.deepEqual(await selected(), ['Google Business Profile', 'Directory listing'])
  await page.getByRole('button', { name: 'Off-page SEO', exact: true }).click()
  assert.deepEqual(await selected(), ['Diigo', 'Community post', 'Flipboard'])
  await page.getByRole('button', { name: 'Articles', exact: true }).click()
  assert.deepEqual(await selected(), ['Blogger', 'Medium'])
  await mobile()
  await snap('batch-mobile')
  await $('#jumpIdea').selectOption('0')
  await page.getByRole('button', { name: 'Google only' }).click()
  await click('#quickWrite')
  await $('#workspace').waitFor()
  assert.equal(await page.evaluate(() => window.lastTask.platforms.length), 1)
  await click('#browseIdeas')
  assert.equal(await $('#position').innerText(), 'Idea 1 of 3')
  await page.evaluate(() => {
    window.sample.plan.ideas = [
      'Glaze colors',
      'Tile designs',
      'Kiln temperature',
      'Brush care',
      'Paint coverage',
    ].map((label) => ({
      ...window.sample.plan.ideas[0],
      title: label,
      query: label,
      need: label,
      evidence: 'hand painted tiles',
    }))
  })
  await $('#focusTopic').selectOption('1')
  await $('#ideaCount').selectOption('5')
  await click('#more')
  await page.getByText('Idea 4 of 8').waitFor()
  assert.equal(await page.evaluate(() => window.generationCalls.length), 3)
  await $('#jumpIdea').selectOption('7')
  assert.match(await $('#sourceQuote').innerText(), /Glazing/)
  await page.reload()
  await click('#sites button')
  await page.locator('#savedWork button').filter({ hasText: 'Paint coverage' }).click()
  assert.equal(await $('#position').innerText(), 'Idea 8 of 8')
  assert.match(await $('#sourceQuote').innerText(), /Glazing/)
  await $('#jumpIdea').selectOption('2')
  assert.equal(await val('#ideaTitle'), 'My new title')
  await click('#reset')
  await click('.quick-offline')
  await $('#workspace').waitFor()
  assert.match(await val('#body'), /clay and firing/)
  assert.deepEqual(await page.evaluate(() => window.calls), [])
  assert.deepEqual(errors, [])
  console.log('Studio browser checks passed')
} finally {
  await browser.close()
}
