// Run after the native Excel checks to verify Excel's changes to saved files.
import { launch } from './launch.mjs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await launch()
try {
  const page = await browser.newPage({ offline: true })
  page.setDefaultTimeout(4500)
  page.on('pageerror', (e) => console.log(e.message))
  await page.goto(pathToFileURL('dist/share/GMB Planner.html').href)
  await page.click('[data-open-history]')
  for (const [name, count] of [
    ['reference-keyword', 41],
    ['reference-compact', 42],
    ['compact', 1],
    ['keyword', 1],
  ]) {
    await page.setInputFiles('#excelFile', 'test-results/native-' + name + '.xlsx')
    await page.click('#useBook')
    assert.match(await page.innerText('#totals'), new RegExp('^' + count + ' records'))
    await page.click('#recordPost')
    await page.fill('[name=title]', 'Second record')
    await page.fill('[name=caption]', 'Another caption')
    await page.click('#confirmed')
    await page.click('#postForm button[type=submit]')
    const download = page.waitForEvent('download')
    await page.click('#saveBook')
    const file = await download
    await file.saveAs('test-results/second-' + name + '.xlsx')
    await page.click('#ackSave')
    assert.match(await page.innerText('#totals'), new RegExp('^' + (count + 1) + ' records'))
    await page.click('#forget')
    console.log(name, count + 1, 'OK after native save')
  }
} finally {
  await browser.close()
}
