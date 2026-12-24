import { fixtures } from './fixtures.mjs'
import { launch } from './launch.mjs'
import { build } from 'vite'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
const [{ output }] = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    lib: { entry: resolve('tests/browser/excel-entry.ts'), name: 'adapter', formats: ['iife'] },
  },
})
const browser = await launch()
try {
  const page = await browser.newPage({ offline: true })
  await page.addScriptTag({ content: output[0].code })
  for (const [name, total, live, implemented] of [
    ...(fixtures
      ? [
          ['reference-compact', 41, 0, 40],
          ['reference-keyword', 40, 13, 22],
        ]
      : []),
    ['compact', 0, 0, 0],
    ['keyword', 0, 0, 0],
  ]) {
    const bytes = total ? readFileSync(fixtures[name.slice('reference-'.length)]).toString('base64') : ''
    const report = await page.evaluate(
      ({ bytes, name }) => {
        const { readWorkbook, blankWorkbook, makeCopy, collision, indexHistory } = window.adapter
        const book = bytes
          ? readWorkbook(Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)))
          : blankWorkbook(name)
        const sheet = book.sheets[0]
        const post = {
          title: '=Literal test',
          date: '2026-01-02',
          caption: 'Line 1 & < >\n\nLine 2 — ✓',
          target: 'https://example.org/?a=1&b=2',
          image: 'test.png',
          targets: { image: 'https://example.org/test.png' },
          link: 'https://example.org/live',
          coordinates: '',
          keyword: sheet.layout === 'keyword' ? 'test' : '',
          status: 'Live',
        }
        const copy = makeCopy(book, sheet, [post], true)
        const restored = copy.sheet.rows.at(-1)
        const doc = new DOMParser().parseFromString(
          new TextDecoder().decode(copy.book.files[sheet.path]),
          'application/xml',
        )
        const check = doc.querySelector('c[r="D' + restored.source + '"] f')?.textContent
        if (
          check !== 'LEN(C' + restored.source + ')' ||
          !collision(indexHistory(copy.sheet.rows), post)?.same
        )
          throw Error('Formula or duplicate check failed')
        if (
          Object.keys(book.files).some(
            (k) =>
              k !== sheet.path &&
              k !== sheet.relPath &&
              !(
                name === 'reference-keyword' &&
                [
                  'xl/comments1.xml',
                  'xl/threadedComments/threadedComment1.xml',
                  'xl/drawings/vmlDrawing1.vml',
                ].includes(k)
              ) &&
              book.files[k].some((x, i) => x !== copy.book.files[k][i]),
          )
        )
          throw Error('Changed unrelated part')
        const counts = sheet.rows.map((r) => r.status.toLowerCase())
        return {
          total: sheet.rows.length,
          live: counts.filter((x) => x === 'live').length,
          implemented: counts.filter((x) => x === 'implemented').length,
          after: copy.sheet.rows.length,
          formula: check,
          legacy: book.sheets.find((s) => s.name === 'June')?.rows.length,
        }
      },
      { bytes, name },
    )
    console.log(name, report)
    assert.deepEqual(
      [report.total, report.live, report.implemented, report.after],
      [total, live, implemented, total + 1],
    )
    if (total === 41) assert.equal(report.legacy, 17)
  }
} finally {
  await browser.close()
}
