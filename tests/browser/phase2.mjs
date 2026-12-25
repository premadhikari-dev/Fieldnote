import { launch } from './launch.mjs'
import { pathToFileURL } from 'node:url'
import { readFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'

const browser = await launch()
mkdirSync('test-results', { recursive: true })
try {
  const page = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 1000 },
  })
  page.setDefaultTimeout(5000)
  const errors = []
  const network = []
  const dialogs = []
  page.on('pageerror', (e) => {
    console.error('PAGEERROR', e)
    errors.push(e.message)
  })
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) network.push(req.url())
  })
  page.on('dialog', async (d) => {
    dialogs.push({ type: d.type(), message: d.message() })
    await d.accept()
  })
  const $ = (s) => page.locator(s).first()
  const click = (s) => $(s).click()
  const fill = (s, v) => $(s).fill(v)
  const text = (s) => $(s).innerText()
  const download = async (s) => {
    const [file] = await Promise.all([page.waitForEvent('download'), click(s)])
    return file
  }
  const open = () => page.goto(pathToFileURL('dist/share/GMB Planner.html').href)

  await open()
  assert.equal(await page.locator('#startView').isVisible(), true)
  assert.match(await text('#startPlans'), /Example posting sheet/)
  assert.equal(await page.locator('[data-facts-plan]').count(), 1)
  await page.screenshot({ path: 'test-results/phase2-start.png' })
  await click('[data-view="sheet"]')

  /* ---------- Verified facts ---------- */
  await click('#factsOpen')
  await page.locator('#factsModal.is-open').waitFor({ state: 'visible' })
  assert.match(await text('#factsBody'), /No facts for this profile yet/)
  await click('[data-facts-action="seed"]')
  await page.locator('[data-facts-action="approve"]').first().waitFor()
  const pendingBefore = await page.locator('[data-facts-action="approve"]').count()
  assert.equal(pendingBefore, 3)
  assert.match(await text('#factsSummary'), /0 approved\s+3 pending/)
  // Approve service area and home page, reject the demo website suggestion.
  await page
    .locator('.fact-card', { hasText: 'Sample City' })
    .locator('[data-facts-action="approve"]')
    .click()
  await page
    .locator('.fact-card', { hasText: 'Home page' })
    .locator('[data-facts-action="approve"]')
    .click()
  await page
    .locator('.fact-card', { hasText: 'Demo website' })
    .locator('[data-facts-action="reject"]')
    .click()
  assert.match(await text('#factsSummary'), /2 approved\s+0 pending\s+1 rejected/)
  // Correct the approved service area.
  await page
    .locator('.fact-card', { hasText: 'Sample City' })
    .locator('[data-facts-action="edit"]')
    .click()
  await fill('#factEditValue', 'Sample City, PA')
  await click('#factEditForm button[type="submit"]')
  assert.match(await text('#factsBody'), /Sample City, PA/)
  // Add manual approved facts.
  const addFact = async (kind, value, url, expires) => {
    if (!(await page.locator('#factAddForm').isVisible())) await click('.fact-add summary')
    await $('#factAddKind').selectOption(kind)
    await fill('#factAddValue', value)
    await fill('#factAddUrl', url || '')
    await fill('#factAddExpires', expires || '')
    await fill('#factAddExcerpt', 'Confirmed with the owner.')
    await click('#factAddBtn')
    await page.waitForTimeout(60)
  }
  await addFact('service', 'AC tune-up', 'https://example.org/')
  await addFact('credential', 'Licensed and insured', '', '')
  await addFact(
    'offer',
    'Save $50 on an AC tune-up through June 30',
    'https://example.org/',
    '2027-12-31',
  )
  assert.match(await text('#factsSummary'), /5 approved\s+0 pending\s+1 rejected/)
  await page.screenshot({ path: 'test-results/phase2-facts.png' })
  await click('#factsClose')
  await page.locator('#factsModal').waitFor({ state: 'hidden' })
  assert.match(await text('#factsOpen'), /Verified facts · 5 approved/)

  /* ---------- Caption editor ---------- */
  await click('.caption-link')
  await page.locator('#captionModal.is-open').waitFor({ state: 'visible' })
  await $('#captionTitleInput').waitFor()
  assert.match(await text('#captionStatusPill'), /Ready for editor|Needs review/)
  let caption = await $('#captionBodyInput').inputValue()
  let title = await $('#captionTitleInput').inputValue()
  assert.match(caption, /AC tune-up/)
  assert.match(caption, /Licensed and insured/)
  assert.match(caption, /Serving Sample City, PA/)
  assert.doesNotMatch(caption, /Unverified|Example only/)
  assert.doesNotMatch(title, /[—–\-:;]/)
  assert.equal(await text('#captionStatusPill'), 'Ready for editor')
  assert.equal(await page.locator('[data-caption-action="copy"]').count(), 0)
  await page.screenshot({ path: 'test-results/phase2-caption.png' })

  // Variations
  await click('[data-caption-action="opening"]')
  const opened = await $('#captionBodyInput').inputValue()
  assert.notEqual(opened, caption)
  await click('[data-caption-action="angle"]')
  const angled = await $('#captionBodyInput').inputValue()
  assert.notEqual(angled, opened)
  const longLen = angled.length
  await click('[data-caption-action="shorten"]')
  const shortBody = await $('#captionBodyInput').inputValue()
  assert(shortBody.length < longLen)
  assert.doesNotMatch(shortBody, /Licensed and insured/)
  assert.equal(await text('#captionStatusPill'), 'Ready for editor')

  // Manual edit checks: strict contact info and unapproved price.
  await fill('#captionBodyInput', shortBody + ' Call (555) 555-0100 to book.')
  assert.equal(await text('#captionStatusPill'), 'Needs correction')
  assert.match(await text('#captionChecks'), /CAP-CONTACT-PHONE/)
  assert.equal(await $('#captionApproveBtn').isDisabled(), true)
  await fill('#captionBodyInput', shortBody + ' Only $99 this week.')
  assert.match(await text('#captionChecks'), /CAP-UNVERIFIED-NUMBER/)
  assert.match(await text('#captionChecks'), /CAP-UNVERIFIED-OFFER|CAP-UNVERIFIED-CLAIM/)
  // Fix the caption and title by hand.
  await fill('#captionTitleInput', 'What to expect during an AC tune up visit')
  await fill('#captionBodyInput', shortBody)
  assert.equal(await text('#captionStatusPill'), 'Ready for editor')

  // Revisions are kept.
  await page.locator('.caption-revisions summary').click()
  assert((await page.locator('.revision-item').count()) >= 4)

  // Approve, export and lock.
  await click('#captionApproveBtn')
  assert.match(await text('#captionStatusPill'), /Ready for editor/)
  assert.equal(await text('#captionKicker'), 'APPROVED CAPTION')
  assert.equal(await $('#captionTitleInput').getAttribute('readonly'), '')
  assert.equal(await page.locator('[data-caption-action="opening"]').isDisabled(), true)
  assert.equal(await page.locator('[data-caption-action="ai"]').isDisabled(), true)
  assert.equal(await page.locator('[data-caption-action="copy"]').count(), 1)
  const approvedBody = await $('#captionBodyInput').inputValue()
  const approvedTitle = await $('#captionTitleInput').inputValue()
  await page.screenshot({ path: 'test-results/phase2-approved.png' })
  await click('[data-caption-action="copy"]')
  assert.match(await text('#toastText'), /copied/i)
  const txt = await download('[data-caption-action="download-txt"]')
  assert.equal(readFileSync(await txt.path(), 'utf8'), approvedBody)
  const jsonFile = await download('[data-caption-action="download-json"]')
  const postJson = JSON.parse(readFileSync(await jsonFile.path(), 'utf8'))
  assert.equal(postJson.title, approvedTitle)
  assert.equal(postJson.caption, approvedBody)
  assert.equal(postJson.cta, 'Learn more')
  assert.equal(Object.keys(postJson).sort().join(','), 'caption,cta,ctaUrl,targetLabel,targetPage,title')
  // Locked work cannot be regenerated.
  await page.evaluate(() => {
    const btn = document.querySelector('[data-caption-action="opening"]')
    if (btn) btn.click()
  })
  assert.equal(await $('#captionBodyInput').inputValue(), approvedBody)
  await page.screenshot({ path: 'test-results/phase2-approved.png' })

  // Facts shortcut returns to the same caption editor.
  await click('[data-caption-action="reopen"]')
  assert.equal(await page.locator('[data-caption-action="approve"]').count(), 1)
  await click('[data-caption-action="facts"]')
  await page.locator('#factsModal.is-open').waitFor({ state: 'visible' })
  await page.locator('#captionModal').waitFor({ state: 'hidden' })
  await click('#factsClose')
  await page.locator('#captionModal.is-open').waitFor({ state: 'visible' })
  assert.match(await text('#captionKicker'), /Caption draft/i)
  // Approve again for the Excel handoff.
  await click('#captionApproveBtn')
  await click('#captionClose')
  await page.locator('#captionModal').waitFor({ state: 'hidden' })
  assert.match(await text('.caption-link'), /Caption approved/)

  /* ---------- Excel handoff ---------- */
  await click('#historyOpen')
  await page.locator('#history').waitFor({ state: 'visible' })
  await click('#newBook')
  await click('#historyClose')
  await page.locator('#history').waitFor({ state: 'hidden' })
  await click('.details-btn')
  await page.locator('#modal.is-open').waitFor({ state: 'visible' })
  assert.match(await text('.modal-caption-bar'), /Caption approved/)
  await click('#recordBrief')
  await page.locator('#history').waitFor({ state: 'visible' })
  await page.locator('#postForm').waitFor({ state: 'visible' })
  assert.equal(await $('#postForm [name="title"]').inputValue(), approvedTitle)
  assert.equal(await $('#postForm [name="caption"]').inputValue(), approvedBody)
  assert.equal(await $('#postForm [name="target"]').inputValue(), 'https://example.org/')
  const editedAtPublish = approvedBody + '\n\nEdited before publishing.'
  await fill('#postForm [name="caption"]', editedAtPublish)
  await click('#confirmed')
  await click('#postForm button[type="submit"]')
  assert.match(await text('#totals'), /1 unsaved/)
  const xlsx = await download('#saveBook')
  const xlsxPath = await xlsx.path()
  const zip = unzipSync(readFileSync(xlsxPath))
  const allXml = Object.values(zip)
    .map((b) => strFromU8(b))
    .join('\n')
  assert(allXml.includes('Edited before publishing'))
  await click('#ackSave')
  await $('#excelFile').setInputFiles({
    name: xlsx.suggestedFilename(),
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: readFileSync(xlsxPath),
  })
  await page.locator('#preview').waitFor({ state: 'visible' })
  await click('#useBook')
  assert.match(await text('#totals'), /1 records/)
  assert.match(await text('#totals'), /1 published/)
  await click('#historyClose')
  await page.locator('#history').waitFor({ state: 'hidden' })

  /* ---------- Backup and restore ---------- */
  const backup = await download('#backup')
  const backupPath = await backup.path()
  const backupRaw = readFileSync(backupPath, 'utf8')
  const backupJson = JSON.parse(backupRaw)
  assert(backupJson.workspace.facts.demo.length === 6)
  const backedDrafts = backupJson.workspace.plans['demo-plan'].drafts
  const backedDraftKeys = Object.keys(backedDrafts)
  assert.equal(backedDraftKeys.length, 1)
  assert.equal(backedDrafts[backedDraftKeys[0]].status, 'approved')
  assert(!backupRaw.includes('Edited before publishing'))
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  assert.equal(await page.locator('#startView').isVisible(), true)
  assert.doesNotMatch(await text('#startPlans'), /1 of 1 caption approved/i)
  await $('#backupFile').setInputFiles(backupPath)
  await page.waitForFunction(() =>
    /1 of 1 caption approved/i.test(document.querySelector('#startPlans')?.innerText || ''),
  )
  const cards = await text('#startPlans')
  assert.match(cards, /5 facts/)
  assert.match(cards, /1 of 1 caption approved/)
  await click('[data-view="sheet"]')
  assert.match(await text('.caption-link'), /Caption approved/)
  await click('#factsOpen')
  assert.match(await text('#factsSummary'), /5 approved\s+0 pending\s+1 rejected/)
  await click('#factsClose')

  /* ---------- Optional AI writer (mocked, off by default) ---------- */
  await page.evaluate(() => {
    window.__aiRequests = []
    window.__aiMode = 'valid'
    window.fetch = async (url, opts) => {
      window.__aiRequests.push({
        url: String(url),
        method: opts && opts.method,
        auth: opts && opts.headers && opts.headers.Authorization,
        body: opts && opts.body,
      })
      const mode = window.__aiMode
      if (mode === 'fail') throw new Error('network down')
      if (mode === 'bad-json') return new Response('not json', { status: 200 })
      const payload = JSON.parse(opts.body)
      const user = JSON.parse(payload.messages[1].content)
      const svc = user.approvedFacts.find((f) => f.kind === 'service')
      const cred = user.approvedFacts.find((f) => f.kind === 'credential')
      const area = user.approvedFacts.find((f) => f.kind === 'service_area')
      let out
      if (mode === 'fabricated') {
        out = {
          title: 'AI caption title for the team',
          body: 'Ask about our team and save $99 today with our friendly staff right now.',
          factIds: ['made_up'],
          visualBrief: 'Photo',
          missingFacts: [],
        }
      } else {
        out = {
          title: 'AI caption title for the service team',
          body:
            'Ask about ' +
            svc.value +
            ' with our team. ' +
            (cred ? cred.value + '. ' : '') +
            (area ? 'Serving ' + area.value + '. ' : '') +
            'Use the Learn more button for the full details.',
          factIds: [svc.id, cred && cred.id, area && area.id].filter(Boolean),
          visualBrief: 'Photo',
          missingFacts: [],
        }
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  })
  // Open the second post caption. It starts from the template writer with no AI requests.
  await page.locator('.caption-link').nth(1).click()
  await page.locator('#captionModal.is-open').waitFor({ state: 'visible' })
  await $('#captionTitleInput').waitFor()
  assert.equal(await page.evaluate(() => window.__aiRequests.length), 0)
  assert.equal(await page.locator('.caption-ai').getAttribute('open'), null)
  await page.locator('.caption-ai summary').click()
  await fill('#aiEndpoint', 'https://ai.example.test/v1/chat/completions')
  await fill('#aiModel', 'fixture-model')
  await fill('#aiKey', 'secret-test-key')
  const templateBody = await $('#captionBodyInput').inputValue()
  const beforeDialogs = dialogs.length
  await click('#aiGenerateBtn')
  await page.waitForFunction(() =>
    /drafted with AI/i.test(document.querySelector('#toastText')?.textContent || ''),
  )
  const requests = await page.evaluate(() => window.__aiRequests)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, 'https://ai.example.test/v1/chat/completions')
  assert.equal(requests[0].auth, 'Bearer secret-test-key')
  const sent = JSON.parse(requests[0].body)
  const sentUser = JSON.parse(sent.messages[1].content)
  assert(sentUser.approvedFacts.every((f) => f.id && f.id !== 'made_up'))
  assert(!requests[0].body.includes('Unverified'))
  assert(!requests[0].body.includes('Edited before publishing'))
  assert(
    dialogs
      .slice(beforeDialogs)
      .some((d) => /Send this brief/.test(d.message) && /ai\.example\.test/.test(d.message)),
  )
  const aiBody = await $('#captionBodyInput').inputValue()
  assert.match(aiBody, /Ask about AC tune-up with our team/)
  assert.notEqual(aiBody, templateBody)
  assert.equal(await text('#captionStatusPill'), 'Ready for editor')
  await page.screenshot({ path: 'test-results/phase2-ai.png' })

  // Invalid JSON falls back to the local template writer.
  const ensureAiOpen = async () => {
    if (!(await page.locator('#aiGenerateBtn').isVisible()))
      await page.locator('.caption-ai summary').click()
  }
  await page.evaluate(() => (window.__aiMode = 'bad-json'))
  await ensureAiOpen()
  await click('#aiGenerateBtn')
  await page.waitForFunction(() =>
    /Used the local template writer instead/i.test(
      document.querySelector('#toastText')?.textContent || '',
    ),
  )
  const afterBadJson = await $('#captionBodyInput').inputValue()
  assert.notEqual(afterBadJson, aiBody)
  assert.doesNotMatch(afterBadJson, /AI caption title/)
  // Fabricated fact id / unverified price falls back.
  await ensureAiOpen()
  await page.evaluate(() => (window.__aiMode = 'fabricated'))
  await click('#aiGenerateBtn')
  await page.waitForFunction(() =>
    /evidence check/i.test(document.querySelector('#toastText')?.textContent || ''),
  )
  assert.doesNotMatch(await $('#captionBodyInput').inputValue(), /\$99/)
  // Provider failure falls back.
  await ensureAiOpen()
  await page.evaluate(() => (window.__aiMode = 'fail'))
  await click('#aiGenerateBtn')
  await page.waitForFunction(() =>
    /AI request failed/i.test(document.querySelector('#toastText')?.textContent || ''),
  )
  assert.match(await $('#captionBodyInput').inputValue(), /AC tune-up/)
  await click('#captionClose')

  assert.deepEqual(errors, [])
  assert.deepEqual(network, [])

  /* ---------- Website analysis to approved facts to captions ---------- */
  const sitePage = await browser.newPage({ offline: true, viewport: { width: 1440, height: 950 } })
  sitePage.setDefaultTimeout(6000)
  const siteErrors = []
  const siteNetwork = []
  sitePage.on('pageerror', (e) => {
    console.error('SITE PAGEERROR', e)
    siteErrors.push(e.message)
  })
  sitePage.on('request', (req) => {
    if (/^https?:/.test(req.url())) siteNetwork.push(req.url())
  })
  sitePage.on('dialog', async (d) => {
    await d.accept()
  })
  await sitePage.goto(pathToFileURL('dist/share/GMB Planner.html').href)
  await sitePage.evaluate(() => {
    const html =
      '<html><head><title>Fixture Heating and Cooling</title><script type="application/ld+json">' +
      JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'HVACBusiness',
        name: 'Fixture Heating and Cooling',
        telephone: '(555) 555-0199',
        address: { addressLocality: 'Fixture City', addressRegion: 'PA' },
      }) +
      '</script></head><body><h1>Fixture Heating and Cooling</h1>' +
      '<p>Licensed and insured. Family owned since 2005. Save $50 on heating tune-ups this fall. Free estimates available. Proudly serving Fixture City, PA and nearby neighborhoods with careful heating and cooling service.</p>' +
      '<a href="/services/heating">Heating service</a> <a href="/services/cooling">AC repair</a> <a href="/about">About us</a> <a href="/contact">Contact us</a> <a href="/offers">Offers</a>' +
      '</body></html>'
    window.fetch = async (url) => {
      if (!String(url).startsWith('https://r.jina.ai/https://fixture.example/'))
        throw Error('Unexpected reader URL ' + url)
      return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } })
    }
  })
  await sitePage.fill('#startSiteInput', 'fixture.example')
  await sitePage.click('#startAnalyzeBtn')
  await sitePage.locator('#siteNameInput').waitFor({ state: 'visible' })
  assert.equal(await sitePage.inputValue('#siteNameInput'), 'Fixture Heating and Cooling')
  assert.match(await sitePage.inputValue('#siteCityInput'), /Fixture City/)
  assert.match(await sitePage.inputValue('#sitePhoneInput'), /555/)
  await sitePage.click('#siteGenerateBtn')
  await sitePage.locator('#sheetView').waitFor({ state: 'visible' })
  assert.equal(await sitePage.locator('.post-row').count(), 8)
  assert.match(await sitePage.locator('#chips').innerText(), /Fixture Heating/)
  await sitePage.click('#factsOpen')
  await sitePage.locator('#factsModal.is-open').waitFor({ state: 'visible' })
  assert.match(await sitePage.locator('#factsSummary').innerText(), /^0 approved/)
  assert.match(await sitePage.locator('#factsSummary').innerText(), /pending/)
  // Correct the service area candidate.
  let areaIndex = -1
  const cardCount = await sitePage.locator('.fact-card').count()
  for (let i = 0; i < cardCount; i++) {
    const k = (
      await sitePage.locator('.fact-card').nth(i).locator('.fact-kind').innerText()
    ).toLowerCase()
    if (k === 'service area') {
      areaIndex = i
      break
    }
  }
  assert(areaIndex >= 0)
  await sitePage.locator('.fact-card').nth(areaIndex).locator('[data-facts-action="edit"]').click()
  await sitePage.fill('#factEditValue', 'Fixture City, PA and nearby')
  await sitePage.click('#factEditForm button[type="submit"]')
  // Reject one candidate and remember its wording.
  let rejectedValue = ''
  const pendingCards = sitePage.locator('.fact-card.is-pending')
  const pendingCount = await pendingCards.count()
  assert(pendingCount >= 5)
  for (let i = 0; i < pendingCount; i++) {
    const k = (await pendingCards.nth(i).locator('.fact-kind').innerText()).toLowerCase()
    if (k === 'trust detail') {
      rejectedValue = await pendingCards.nth(i).locator('.fact-value').innerText()
      await pendingCards.nth(i).locator('[data-facts-action="reject"]').click()
      break
    }
  }
  assert(rejectedValue.length > 0)
  let leftPending = await sitePage.locator('.fact-card.is-pending [data-facts-action="approve"]').count()
  while (leftPending > 0) {
    await sitePage.locator('.fact-card.is-pending [data-facts-action="approve"]').first().click()
    leftPending = await sitePage.locator('.fact-card.is-pending [data-facts-action="approve"]').count()
  }
  assert.match(await sitePage.locator('#factsSummary').innerText(), /0 pending/)
  assert.match(await sitePage.locator('#factsSummary').innerText(), /1 rejected/)
  await sitePage.click('#factsClose')
  // Generate a caption for all eight website-plan posts.
  assert.equal(await sitePage.locator('.caption-link').count(), 8)
  let readyCount = 0
  for (let i = 0; i < 8; i++) {
    await sitePage.locator('.caption-link').nth(i).click()
    await sitePage.locator('#captionModal.is-open').waitFor({ state: 'visible' })
    await sitePage.locator('#captionTitleInput').waitFor({ timeout: 4000 })
    const body = await sitePage.locator('#captionBodyInput').inputValue()
    const ttl = await sitePage.locator('#captionTitleInput').inputValue()
    assert(body.trim().length > 80)
    assert(ttl.trim().length > 5)
    assert.doesNotMatch(ttl, /[—–\-:;]/)
    assert(!body.includes(rejectedValue))
    const status = await sitePage.locator('#captionStatusPill').innerText()
    assert.match(status, /Ready for editor|Needs review/)
    if (status === 'Ready for editor') readyCount++
    await sitePage.click('#captionClose')
    await sitePage.locator('#captionModal').waitFor({ state: 'hidden' })
  }
  assert(readyCount >= 4)
  assert.equal(await sitePage.locator('.caption-link.is-draft').count(), 8)
  await sitePage.screenshot({ path: 'test-results/phase2-site-sheet.png' })
  assert.deepEqual(siteErrors, [])
  assert.deepEqual(siteNetwork, [])

  console.log('Phase 2 browser checks OK, zero web requests')
} finally {
  await browser.close()
}
