import { fixtures } from './fixtures.mjs'
import { launch } from './launch.mjs'
import { pathToFileURL } from 'node:url'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await launch()
mkdirSync('test-results', { recursive: true })
try {
  for (const owner of fixtures && existsSync('dist/owner/GMB Planner - Owner.html')
    ? [true, false]
    : [false]) {
    const edition = owner ? 'owner' : 'share'
    const page = await browser.newPage({
      offline: true,
      acceptDownloads: true,
      viewport: { width: 1420, height: 940 },
    })
    page.setDefaultTimeout(3600)
    const errors = [],
      network = [],
      unexpectedAlerts = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e)
    })
    page.on('request', (req) => {
      if (/^https?:/.test(req.url())) network.push(req.url())
    })
    page.on('dialog', async (d) => {
      if (d.type() === 'alert') unexpectedAlerts.push(d.message())
      console.log('dialog', d.message().slice(0, 100))
      await d.accept()
    })
    const open = (path) => page.goto(pathToFileURL(path).href)
    const $ = (s) => page.locator(s).first()
    const click = (s) => $(s).click()
    const fill = (s, v) => $(s).fill(v)
    const text = (s) => $(s).innerText()
    const count = () => page.locator('.post-row').count()
    const download = async (s) => {
      const [file] = await Promise.all([page.waitForEvent('download'), click(s)])
      return file
    }
    const path = owner ? 'dist/owner/GMB Planner - Owner.html' : 'dist/share/GMB Planner.html'
    await open(path)
    await page.screenshot({ path: 'test-results/' + edition + '.png' })
    assert.equal(await count(), owner ? 48 : 8)
    console.log(edition, 'loaded', await count())
    if (owner) {
      await click(`[data-client="${fixtures.first}"]`)
      assert.equal(await count(), 8)
      await $('#weekFilter').selectOption('1')
      assert.equal(await count(), 2)
      await fill('#searchInput', (await text('.post-title')).slice(0, 28))
      assert.equal(await count(), 1)
      const csv = await download('#exportBtn')
      assert.equal(
        readFileSync(await csv.path(), 'utf8')
          .trim()
          .split(/\r?\n/).length,
        2,
      )
      await click('#clearFilters')
      await click('.used-check')
      await $('#statusFilter').selectOption('used')
      assert.equal(await count(), 1)
      await click('#clearFilters')
      await click('.details-btn')
      await click('[data-modal-copy-title]')
      console.log('clipboard', await text('#toastText'))
      await click('#modalClose')
      await click('#renewBtn')
      await click('#genSubmitBtn')
      assert.equal(await count(), 48)
      assert.equal(await page.locator('.used-check:checked').count(), 1)
      await click('#resetBtn')
      assert.equal(await page.locator('.used-check:checked').count(), 0)
      await click('#generateBtn')
      await $('#genMonthSelect').selectOption('6')
      await $('#genYearSelect').selectOption('2027')
      await click('#genSubmitBtn')
      assert.equal(await count(), 48)
      await $('#planSelect').selectOption('winter-2026-27')
      await click(`[data-client="${fixtures.first}"]`)
    }
    if (owner) {
      await $('#dayFilter').selectOption('Mon')
      assert.equal(await count(), 4)
      await click('#clearFilters')
      await $('#intentFilter').selectOption('Informational')
      assert((await count()) > 0 && (await count()) < 48)
      await click('#clearFilters')
      await $('#variationFilter').selectOption({ index: 1 })
      assert((await count()) > 0 && (await count()) < 48)
      await click('#clearFilters')
      await click(`[data-client="${fixtures.first}"]`)
    }
    await click('#historyOpen')
    if (owner) assert.equal(await $('#location').inputValue(), fixtures.first)
    for (const [name, n] of owner
      ? [
          ['reference-compact', 41],
          ['reference-keyword', 40],
        ]
      : [
          ['keyword', 0],
          ['compact', 0],
        ]) {
      if (n) {
        await $('#excelFile').setInputFiles(fixtures[name.slice('reference-'.length)])
        await $('#preview').waitFor()
        console.log(name, await text('#mapping'))
        if (n === 41) {
          assert.equal((await page.locator('#sheetChoice option').count()) > 1, true)
          await page.screenshot({ path: 'test-results/preview.png' })
        }
        await click('#useBook')
      } else {
        await $('#newLayout').selectOption(name)
        await click('#newBook')
      }
      assert.match(await text('#totals'), new RegExp('^' + n + ' records'))
      await click('#recordPost')
      await fill('[name=date]', '2026-01-01')
      await fill('[name=title]', '=Literal & title')
      await fill('[name=caption]', 'A test caption\n\nSecond line — verified ✓')
      await fill('[name=target]', 'https://example.org/')
      await fill('[name=link]', 'https://example.org/post')
      await fill('[name=image]', 'img.png')
      await fill('[name=imageLink]', 'https://example.org/img.png')
      if (await $('#keywordField').isVisible()) await fill('[name=keyword]', 'test keyword')
      await click('#confirmed')
      await click('#postForm [type=submit]')
      assert.match(await text('#totals'), /1 unsaved/)
      const out = await download('#saveBook')
      const outpath = 'test-results/' + name + '.xlsx'
      await out.saveAs(outpath)
      assert.match(await text('#totals'), /1 unsaved/)
      await click('#ackSave')
      await $('#excelFile').setInputFiles(outpath)
      await click('#useBook')
      assert.match(await text('#totals'), new RegExp('^' + (n + 1) + ' records'))
      await click('#recordPost')
      await fill('[name=title]', 'another')
      await fill('[name=caption]', 'another')
      await fill('[name=link]', 'https://example.org/post')
      await click('#confirmed')
      await click('#postForm [type=submit]')
      assert.match(await text('#historyNotice'), /already recorded/)
      await click('#cancelRecord')
      await click('#forget')
      console.log(name, 'UI round trip and duplicate guard OK')
      if (n === 41) await $('#location').selectOption(fixtures.second)
    }
    await click('#historyClose')
    await click('#addProfile')
    await fill('#siteNameInput', 'Synthetic Studio')
    await fill('#siteCityInput', 'Example Town')
    await fill('#siteServicesInput', 'Training | https://example.org/learn')
    await click('#siteGenerateBtn')
    assert.equal(await count(), 8)
    assert.match(await text('#chips'), /Synthetic/)
    const backup = await download('#backup')
    const raw = readFileSync(await backup.path(), 'utf8')
    assert(!raw.includes('A test caption'))
    await $('#backupFile').setInputFiles({
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(raw),
    })
    await page.waitForTimeout(250)
    await page.reload()
    assert.match(await text('#chips'), /Synthetic/)
    assert.deepEqual(errors, [])
    assert.deepEqual(unexpectedAlerts, [])
    assert.deepEqual(network, [])
    console.log(edition, 'offline OK, zero web requests')
    await page.close()
  }
} finally {
  await browser.close()
}
