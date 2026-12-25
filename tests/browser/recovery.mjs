import { fixtures } from './fixtures.mjs'
import { launch } from './launch.mjs'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate'
const browser = await launch()
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(4000)
  const errors = [],
    dialogs = [],
    network = []
  page.on('dialog', async (d) => {
    dialogs.push(d.message())
    await d.accept()
  })
  page.on('pageerror', (e) => {
    console.log(e)
    errors.push(e.message)
  })
  page.on('request', (r) => {
    if (/^http/.test(r.url())) network.push(r.url())
  })
  const first = (s) => page.locator(s).first()
  const click = (s) => first(s).click()
  const text = (s) => first(s).innerText()
  const fill = (s, v) => first(s).fill(v)
  const open = (p) => page.goto(pathToFileURL(p).href)
  await open('GMB-Post-Planner_Winter-2026-27.html')
  await click('.used-check')
  const result = page.waitForEvent('download')
  await page.evaluate(readFileSync('tools/export-original.js', 'utf8'))
  const backup = await (await result).path()
  await open('dist/owner/GMB Planner - Owner.html')
  for (let i = 0; i < 2; i++) {
    await first('#backupFile').setInputFiles(backup)
    await page.waitForFunction(() => document.querySelectorAll('.used-check:checked').length === 1)
    await page.waitForTimeout(100)
  }
  assert.equal(dialogs.filter((m) => m.includes('Restore these plans')).length, 2)
  console.log('Original export, import and repeat succeeded')
  await click('[data-view="sheet"]')
  await click('.details-btn')
  const title = await text('#modalTitle')
  await click('#recordBrief')
  await click('#newBook')
  assert.equal(await first('[name=title]').inputValue(), title)
  await fill('[name=caption]', 'Recovered test')
  await click('#confirmed')
  await click('#postForm button[type=submit]')
  assert.match(await text('#totals'), /1 unsaved/)
  await page.evaluate(() => {
    window.realClick = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = () => {
      throw Error('Simulated download failure')
    }
  })
  await click('#saveBook')
  assert.match(await text('#historyNotice'), /Simulated/)
  assert.match(await text('#totals'), /1 unsaved/)
  await page.evaluate(() => {
    HTMLAnchorElement.prototype.click = window.realClick
  })
  const dl = page.waitForEvent('download')
  await click('#saveBook')
  const file = await (await dl).path()
  await first('#excelFile').setInputFiles([])
  assert.match(await text('#totals'), /1 unsaved/)
  const openBytes = (buffer) =>
    first('#excelFile').setInputFiles({
      name: 'fixture.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer,
    })
  await openBytes(Buffer.from('invalid'))
  await first('#historyNotice').waitFor()
  assert.match(await text('#totals'), /1 unsaved/)
  const contents = unzipSync(readFileSync(file))
  const sheet = 'xl/worksheets/sheet1.xml'
  const source = strFromU8(contents[sheet])
  for (const [wrong, blob] of [
    ['wrong headers', source.replace('Date Posted', 'Anything')],
    ['empty sheet', source.replace(/<sheetData>[\s\S]+?<\/sheetData>/, '<sheetData/>')],
  ]) {
    contents[sheet] = strToU8(blob)
    await openBytes(Buffer.from(zipSync(contents)))
    await page.waitForFunction(() =>
      document.querySelector('#historyNotice').textContent.includes('No matching'),
    )
    assert.match(await text('#totals'), /1 unsaved/)
    console.log(wrong, 'preserved pending changes')
  }
  await openBytes(readFileSync(file))
  await click('#useBook')
  assert.match(await text('#totals'), /1 records .*0 unsaved/)
  await page.screenshot({ path: 'test-results/mobile.png' })
  assert(
    await page.evaluate(
      () =>
        document.querySelector('#history').scrollWidth <= document.querySelector('#history').clientWidth,
    ),
  )
  await click('#historyClose')
  if (fixtures) {
    assert.equal(await page.locator('.history-match').count(), 1)
    await click(`[data-client="${fixtures.first}"]`)
    assert.equal(await page.locator('.history-match').count(), 0)
    await click('#historyOpen')
    await first('#excelFile').setInputFiles(fixtures.compact)
    await first('#preview').waitFor()
    const june = await page
      .locator('#sheetChoice option')
      .evaluateAll((opts) => opts.find((o) => o.text.startsWith('June '))?.value)
    await first('#sheetChoice').selectOption(june)
    await click('#useBook')
    assert.match(await text('#totals'), /^17 records/)
    assert(await first('#recordPost').isHidden())
    await click('#historyClose')
  }
  console.log('Mobile, legacy, title warnings, duplicate re-open and interrupted save OK')
  await page.setViewportSize({ width: 1420, height: 940 })
  await click('#siteBtn')
  assert.match(await text('#siteBody'), /Jina Reader and Microlink/)
  await page.evaluate(() => {
    window.fetch = async (url) => {
      if (!String(url).startsWith('https://r.jina.ai/https://example.org/'))
        throw Error('Unexpected reader')
      return new Response(
        '<html><head><title>Example Services</title><script type="application/ld+json">' +
          JSON.stringify({
            '@type': 'LocalBusiness',
            name: 'Example Services',
            address: { addressLocality: 'Demo City', addressRegion: 'CA' },
          }) +
          '</script></head><body><h1>Example Services</h1><a href="/services/heating">Heating service</a><p>Heating and cooling services for your home in Demo City. Our team offers maintenance services and repairs.</p></body></html>',
      )
    }
  })
  await fill('#siteUrlInput', 'https://example.org/')
  await click('#siteAnalyzeBtn')
  await first('#siteNameInput').waitFor()
  await fill('#siteNameInput', 'Offline fixture')
  await click('#siteGenerateBtn')
  assert.match(await text('#chips'), /Offline fixture/)
  assert.deepEqual(network, [])
  assert.deepEqual(errors, [])
  console.log('Site review via local fixture OK')
} finally {
  await browser.close()
}
