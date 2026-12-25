import { launch } from './launch.mjs'
import { pathToFileURL } from 'node:url'
import { readFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'

/* ---------- Synthetic PNG fixtures (no external image assets) ---------- */
function crc32(buf) {
  let c
  let crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const t = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])))
  return Buffer.concat([len, t, data, crc])
}
function makePng(width, height, seed) {
  const raw = Buffer.alloc((width * 3 + 1) * height)
  let s = seed >>> 0
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s >>> 24
  }
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0
    for (let x = 0; x < width; x++) {
      const i = y * (width * 3 + 1) + 1 + x * 3
      const bx = Math.floor(x / 60)
      const by = Math.floor(y / 60)
      const n = bx === 1 && by === 1 ? rnd() : 0
      raw[i] = (bx * 37 + by * 11 + n * 0.4) & 255
      raw[i + 1] = (bx * 13 + by * 71 + n * 0.4) & 255
      raw[i + 2] = (bx * 53 + by * 29 + n * 0.4) & 255
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}
const photo1 = makePng(720, 720, 11)
const photo2 = makePng(720, 720, 29)
const conceptPng = makePng(800, 800, 41)
for (const [label, buf] of [
  ['photo1', photo1],
  ['photo2', photo2],
  ['concept', conceptPng],
]) {
  assert(buf.length > 10 * 1024 && buf.length < 5 * 1024 * 1024, label + ' fixture size')
}
const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const pngMagicBuffer = () => Buffer.from(pngMagic)
const jpgMagic = [0xff, 0xd8, 0xff]
const finalJpg4x3 = 'what-to-expect-during-a-service-visit-1200x900.jpg'
const finalPng4x3 = 'what-to-expect-during-a-service-visit-1200x900.png'
const conceptJpg = 'preparing-for-a-home-inspection-1080x1080.jpg'

const browser = await launch()
mkdirSync('test-results', { recursive: true })
try {
  const page = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 1000 },
  })
  page.setDefaultTimeout(6000)
  const errors = []
  const network = []
  const dialogs = []
  let dialogAction = 'accept'
  page.on('pageerror', (e) => {
    console.error('PAGEERROR', e)
    errors.push(e.message)
  })
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) network.push(req.url())
  })
  page.on('dialog', async (d) => {
    dialogs.push({ type: d.type(), message: d.message() })
    if (dialogAction === 'dismiss') {
      dialogAction = 'accept'
      await d.dismiss()
    } else await d.accept()
  })

  const $ = (s) => page.locator(s).first()
  const click = (s) => $(s).click()
  const fill = (s, v) => $(s).fill(v)
  const text = (s) => $(s).innerText()
  const waitUntil = async (check, label = 'condition', timeout = 6000) => {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      if (await check()) return
      await page.waitForTimeout(50)
    }
    throw Error('Timed out waiting for ' + label)
  }
  const getStore = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('gbp-local-v3-'))
      return key ? JSON.parse(localStorage.getItem(key)) : null
    })
  const waitForStore = async (predicate, label = 'store update') => {
    let found = null
    await waitUntil(async () => {
      const s = await getStore()
      if (s && predicate(s)) {
        found = s
        return true
      }
      return false
    }, label)
    return found
  }
  const storedKey = () =>
    page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('gbp-local-v3-')) || '')
  const localStorageHas = (needle) =>
    page.evaluate((value) => {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key && String(localStorage.getItem(key)).includes(value)) return true
      }
      return false
    }, needle)
  const download = async (selector) => {
    const [file] = await Promise.all([page.waitForEvent('download'), $(selector).click()])
    return file
  }
  const inspectImage = async (buffer, mime) => {
    const info = await page.evaluate(
      async ({ b64, type }) => {
        const bin = atob(b64)
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        const bitmap = await createImageBitmap(new Blob([bytes], { type }))
        const out = { width: bitmap.width, height: bitmap.height, bytes: bytes.length }
        if (typeof bitmap.close === 'function') bitmap.close()
        return out
      },
      { b64: buffer.toString('base64'), type: mime },
    )
    return info
  }
  const setRange = (selector, value) =>
    $(selector).evaluate((el, v) => {
      el.value = String(v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, value)
  const visualFor = (s, postId) => s.plans[s.currentPlanId].visuals[postId]
  const assetById = (s, id) => s.photos.demo.find((a) => a.id === id)
  const open = () => page.goto(pathToFileURL('dist/share/GMB Planner.html').href)

  await open()
  assert.equal(await page.locator('#startView').isVisible(), true)
  assert.match(await text('#startPlans'), /Photos/)
  await click('[data-view="sheet"]')
  await page.locator('#sheetView').waitFor({ state: 'visible' })

  /* ---------- Empty state: shot list and missing photo policy ---------- */
  await click('.photo-link')
  await page.locator('#photoModal.is-open').waitFor({ state: 'visible' })
  assert.equal(await text('#photoModalTitle'), 'What to expect during a service visit')
  assert.equal(await text('#photoKicker'), 'PHOTO REVIEW')
  assert.equal(await page.locator('.photo-shot-item').count(), 4)
  assert.match(await text('.photo-empty-panel'), /Shot list from the visual brief/)
  assert.equal(await text('#photoStatusPill'), 'Needs correction')
  assert.match(await text('#photoChecks'), /PHOTO-MISSING/)
  assert.equal(await page.locator('#photoFileInput').count(), 1)

  /* ---------- Unsupported and oversized uploads fail clearly ---------- */
  await $('#photoFileInput').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not an image'),
  })
  await page.waitForFunction(
    () => /Use a JPG or PNG file/.test(document.querySelector('#photoError')?.textContent || ''),
    null,
    { timeout: 6000 },
  )
  assert.equal(await page.locator('#photoFileInput').count(), 1)
  await $('#photoFileInput').setInputFiles({
    name: 'too-large.png',
    mimeType: 'image/png',
    buffer: Buffer.concat([pngMagicBuffer(), Buffer.alloc(5 * 1024 * 1024)]),
  })
  await page.waitForFunction(
    () => /larger than 5 MB/.test(document.querySelector('#photoError')?.textContent || ''),
    null,
    { timeout: 6000 },
  )
  const rejectState = await getStore()
  assert.equal(rejectState.photos?.demo?.length || 0, 0)
  assert.equal(visualFor(rejectState, 'demo-0'), undefined)

  /* ---------- Upload a local JPG/PNG and preserve the original ---------- */
  await $('#photoFileInput').setInputFiles({
    name: 'job-photo.png',
    mimeType: 'image/png',
    buffer: photo1,
  })
  await page.waitForFunction(
    () => /720 x 720 original/.test(document.querySelector('#photoPreviewMeta')?.textContent || ''),
    null,
    { timeout: 6000 },
  )
  let state = await waitForStore(
    (s) => s.photos.demo?.length === 1 && visualFor(s, 'demo-0')?.photoId,
    'upload saved',
  )
  const firstAssetId = state.photos.demo[0].id
  let asset = assetById(state, firstAssetId)
  assert.equal(asset.name, 'job-photo.png')
  assert.equal(asset.mime, 'image/png')
  assert.equal(asset.width, 720)
  assert.equal(asset.height, 720)
  assert.equal(asset.bytes, photo1.length)
  assert.equal(asset.originalBytes, photo1.length)
  assert.equal(asset.originalWidth, 720)
  assert.equal(asset.originalHeight, 720)
  assert.equal(asset.source, 'upload')
  assert.equal(asset.origin, 'original')
  assert.equal(asset.rightsConfirmed, false)
  assert.equal(asset.reviewed, false)
  assert.equal(asset.dataUrl, 'data:image/png;base64,' + photo1.toString('base64'))
  assert(
    Buffer.from(asset.dataUrl.split(',')[1], 'base64').equals(photo1),
    'original photo bytes preserved',
  )
  let vis = visualFor(state, 'demo-0')
  assert.equal(vis.photoId, firstAssetId)
  assert.equal(vis.aspect, '1:1')
  assert.equal(vis.format, 'image/jpeg')
  assert.equal(vis.strict, true)
  assert.equal(vis.status, 'draft')
  assert.equal(vis.exported, undefined)
  assert.match(await text('#photoPreviewMeta'), /Square 1:1 · 1080 x 1080 export · 720 x 720 original/)

  assert.equal(await text('#photoStatusPill'), 'Needs correction')
  assert.match(await text('#photoChecks'), /PHOTO-RIGHTS/)
  assert.match(await text('#photoChecks'), /PHOTO-REVIEW/)
  assert.match(await text('#photoChecks'), /Rules reviewed 2026-12-25/)
  assert.match(await text('#photoChecks'), /Source guidance/)
  assert.equal(await $('#photoApproveBtn').isDisabled(), true)
  assert.equal(await page.locator('[data-photo-action="export"]').isDisabled(), true)

  /* ---------- Rights, review and visual accuracy flags ---------- */
  await $('#photoPeople').check()
  await $('#photoSensitive').check()
  await $('#photoOverlay').check()
  assert.match(await text('#photoChecks'), /PHOTO-VISUAL-PEOPLE/)
  assert.match(await text('#photoChecks'), /PHOTO-VISUAL-DETAILS/)
  assert.match(await text('#photoChecks'), /PHOTO-VISUAL-OVERLAY/)
  await $('#photoAltered').check()
  assert.match(await text('#photoChecks'), /PHOTO-STRICT-ALTERED/)
  assert.equal(await text('#photoStatusPill'), 'Needs correction')
  await $('#photoAltered').uncheck()
  await $('#photoContact').check()
  assert.match(await text('#photoChecks'), /PHOTO-CONTACT-STRICT/)
  await $('#photoContact').uncheck()
  await $('#photoRights').check()
  await $('#photoReviewed').check()
  assert.equal(await text('#photoStatusPill'), 'Needs review')
  await $('#photoPeople').uncheck()
  await $('#photoSensitive').uncheck()
  await $('#photoOverlay').uncheck()
  assert.equal(await text('#photoStatusPill'), 'Ready for editor')

  await fill('#photoTags', 'team, service visit, team')
  await fill('#photoNotes', 'Taken by the owner on a real job.')
  await waitForStore(
    (s) =>
      assetById(s, firstAssetId).tags.join('|') === 'team|service visit' &&
      assetById(s, firstAssetId).notes === 'Taken by the owner on a real job.',
    'tags and notes saved',
  )

  /* ---------- Optional composition and contact warning ---------- */
  await fill('#photoHeadline', 'Call (555) 555-0100')
  assert.equal(await text('#photoStatusPill'), 'Needs correction')
  assert.match(await text('#photoChecks'), /PHOTO-CONTACT-COMPOSITION/)
  await fill('#photoHeadline', 'What to expect')
  await fill('#photoAreaLabel', 'Sample City')
  assert.equal(await text('#photoStatusPill'), 'Needs review')
  assert.match(await text('#photoChecks'), /PHOTO-COMPOSITION-REVIEW/)
  assert.doesNotMatch(await text('#photoChecks'), /PHOTO-CONTACT-COMPOSITION/)
  await $('#photoFrame').check()
  await $('#photoShape').check()
  await $('#photoLogoInput').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: conceptPng,
  })
  await page.waitForFunction(() => /Logo added: logo.png/.test(document.body.innerText))
  state = await getStore()
  assert.match(visualFor(state, 'demo-0').composition.logoDataUrl, /^data:image\/png;base64,/)
  assert.equal(visualFor(state, 'demo-0').composition.logoName, 'logo.png')
  await click('[data-photo-action="remove-logo"]')
  assert.doesNotMatch(await text('.photo-logo-row'), /Logo added/)
  await $('#photoFrame').uncheck()
  await $('#photoShape').uncheck()
  await fill('#photoHeadline', '')
  await fill('#photoAreaLabel', '')
  assert.equal(await text('#photoStatusPill'), 'Ready for editor')

  /* ---------- Aspect, crop, format checks and verified export ---------- */
  await $('#photoAspect').selectOption('4:3')
  await page.waitForFunction(() =>
    /4:3 · 1200 x 900 export/.test(document.querySelector('#photoPreviewMeta')?.textContent || ''),
  )
  await setRange('#photoCropX', 30)
  await setRange('#photoCropY', 70)
  await setRange('#photoCropZoom', 150)
  assert.equal(await text('#photoCropXVal'), '30%')
  assert.equal(await text('#photoCropYVal'), '70%')
  assert.equal(await text('#photoCropZoomVal'), '1.50x')
  state = await waitForStore((s) => {
    const v = visualFor(s, 'demo-0')
    return v.aspect === '4:3' && v.crop.zoom === 1.5 && v.crop.x === 0.3 && v.crop.y === 0.7
  }, 'crop saved')
  assert.equal(visualFor(state, 'demo-0').exported, undefined)

  const jpgFile = await download('[data-photo-action="export"]')
  assert.equal(jpgFile.suggestedFilename(), finalJpg4x3)
  const jpgBytes = readFileSync(await jpgFile.path())
  assert.deepEqual([...jpgBytes.subarray(0, 3)], jpgMagic)
  const jpgInfo = await inspectImage(jpgBytes, 'image/jpeg')
  assert.equal(jpgInfo.width, 1200)
  assert.equal(jpgInfo.height, 900)
  assert(jpgInfo.bytes >= 10 * 1024 && jpgInfo.bytes <= 5 * 1024 * 1024)
  state = await waitForStore(
    (s) => visualFor(s, 'demo-0').exported?.fileName === finalJpg4x3,
    'jpg export recorded',
  )
  const exportedJpg = visualFor(state, 'demo-0').exported
  assert.equal(exportedJpg.fileName, finalJpg4x3)
  assert.equal(exportedJpg.mime, 'image/jpeg')
  assert.equal(exportedJpg.width, 1200)
  assert.equal(exportedJpg.height, 900)
  assert.equal(exportedJpg.bytes, jpgBytes.length)
  assert.match(exportedJpg.exportedAt, /^\d{4}-\d{2}-\d{2}T/)
  assert.match(await text('#photoExportInfo'), /Final file checked/)
  assert.match(await text('#photoExportInfo'), /what-to-expect-during-a-service-visit-1200x900\.jpg/)
  assert.match(await text('#photoExportInfo'), /1200 x 900/)

  function assertEquals(a, b) {
    assert.deepEqual(a, b)
  }

  await $('#photoFormat').selectOption('image/png')
  await page.waitForFunction(() =>
    /PNG · sharp edges/.test(document.querySelector('#photoFormat')?.textContent || ''),
  )
  state = await getStore()
  assert.equal(visualFor(state, 'demo-0').exported, undefined)
  assert.equal(visualFor(state, 'demo-0').status, 'draft')
  assert.equal(await $('#photoApproveBtn').isDisabled(), true)

  const pngFile = await download('[data-photo-action="export"]')
  assert.equal(pngFile.suggestedFilename(), finalPng4x3)
  const pngBytes = readFileSync(await pngFile.path())
  assert.deepEqual([...pngBytes.subarray(0, 8)], pngMagic)
  const pngInfo = await inspectImage(pngBytes, 'image/png')
  assert.equal(pngInfo.width, 1200)
  assert.equal(pngInfo.height, 900)
  assert(pngInfo.bytes >= 10 * 1024 && pngInfo.bytes <= 5 * 1024 * 1024)
  state = await waitForStore(
    (s) => visualFor(s, 'demo-0').exported?.fileName === finalPng4x3,
    'png export recorded',
  )
  assert.equal(visualFor(state, 'demo-0').exported.mime, 'image/png')
  assert.equal(visualFor(state, 'demo-0').exported.bytes, pngBytes.length)
  assert.equal(await $('#photoApproveBtn').isDisabled(), false)

  await click('#photoApproveBtn')
  state = await waitForStore(
    (s) => visualFor(s, 'demo-0').status === 'approved' && !!visualFor(s, 'demo-0').approvedAt,
    'photo approved',
  )
  assert.equal(await text('#photoKicker'), 'APPROVED PHOTO')
  assert.equal(await page.locator('[data-photo-action="reopen"]').count(), 1)
  assert.deepEqual(state.plans[state.currentPlanId].used, {}, 'approval never marks the post used')
  assert.match(await text('.photo-approve-hint'), /Approved with the checked export/)

  /* ---------- Reopen, crop invalidation and re-export ---------- */
  await click('[data-photo-action="reopen"]')
  state = await waitForStore((s) => visualFor(s, 'demo-0').status === 'draft', 'reopened')
  assert.equal(visualFor(state, 'demo-0').exported.fileName, finalPng4x3)
  await setRange('#photoCropZoom', 200)
  state = await waitForStore(
    (s) => visualFor(s, 'demo-0').crop.zoom === 2 && !visualFor(s, 'demo-0').exported,
    'crop cleared export',
  )
  assert.equal(visualFor(state, 'demo-0').status, 'draft')
  assert.equal(await $('#photoApproveBtn').isDisabled(), true)
  assert.equal(await text('#photoStatusPill'), 'Needs review')
  assert.match(await text('#photoChecks'), /PHOTO-RESOLUTION-LOW/)
  assert.match(await text('#photoExportInfo'), /No exported file checked yet/)

  const pngAgain = await download('[data-photo-action="export"]')
  assert.equal(pngAgain.suggestedFilename(), finalPng4x3)
  const pngAgainBytes = readFileSync(await pngAgain.path())
  assert.deepEqual([...pngAgainBytes.subarray(0, 8)], pngMagic)
  state = await waitForStore(
    (s) =>
      visualFor(s, 'demo-0').exported?.fileName === finalPng4x3 &&
      visualFor(s, 'demo-0').exported.bytes === pngAgainBytes.length,
    'second png export recorded',
  )
  await click('#photoApproveBtn')
  state = await waitForStore((s) => visualFor(s, 'demo-0').status === 'approved', 'photo approved again')

  /* ---------- Change photo keeps both originals in the library ---------- */
  await click('[data-photo-action="change"]')
  await page.locator('#photoFileInput').waitFor({ state: 'visible' })
  await $('#photoFileInput').setInputFiles({
    name: 'service-van.png',
    mimeType: 'image/png',
    buffer: photo2,
  })
  state = await waitForStore(
    (s) => s.photos.demo?.length === 2 && visualFor(s, 'demo-0').photoId !== firstAssetId,
    'second photo uploaded',
  )
  const secondAssetId = visualFor(state, 'demo-0').photoId
  assert.equal(
    assetById(state, firstAssetId).dataUrl,
    'data:image/png;base64,' + photo1.toString('base64'),
  )
  assert.equal(assetById(state, secondAssetId).name, 'service-van.png')
  assert.equal(visualFor(state, 'demo-0').exported, undefined)
  assert.equal(await text('#photoStatusPill'), 'Needs correction')
  assert.match(await text('#photoChecks'), /PHOTO-RIGHTS/)
  assert.equal(await $('#photoApproveBtn').isDisabled(), true)

  await click('[data-photo-action="change"]')
  await page.locator('[data-photo-pick="' + firstAssetId + '"]').waitFor({ state: 'visible' })
  await click('[data-photo-pick="' + firstAssetId + '"]')
  state = await waitForStore(
    (s) => visualFor(s, 'demo-0').photoId === firstAssetId,
    'first photo reselected',
  )
  assert.equal(visualFor(state, 'demo-0').crop.zoom, 1)
  assert.equal(visualFor(state, 'demo-0').exported, undefined)
  assert.equal(visualFor(state, 'demo-0').status, 'draft')
  assert.equal(assetById(state, firstAssetId).rightsConfirmed, true)
  assert.equal(assetById(state, firstAssetId).reviewed, true)
  assert.equal(await text('#photoStatusPill'), 'Needs review')
  assert.match(await text('#photoChecks'), /PHOTO-RESOLUTION-LOW/)
  assert.equal(await page.locator('[data-photo-action="export"]').isDisabled(), false)

  const pngFinal = await download('[data-photo-action="export"]')
  assert.equal(pngFinal.suggestedFilename(), finalPng4x3)
  const pngFinalBytes = readFileSync(await pngFinal.path())
  assert.deepEqual([...pngFinalBytes.subarray(0, 8)], pngMagic)
  state = await waitForStore(
    (s) =>
      visualFor(s, 'demo-0').exported?.bytes === pngFinalBytes.length &&
      visualFor(s, 'demo-0').photoId === firstAssetId,
    'final png export recorded',
  )
  await click('#photoApproveBtn')
  state = await waitForStore(
    (s) =>
      visualFor(s, 'demo-0').status === 'approved' && visualFor(s, 'demo-0').photoId === firstAssetId,
    'final photo approval',
  )
  assert.equal(visualFor(state, 'demo-0').exported.fileName, finalPng4x3)

  await click('#photoClose')
  await page.locator('#photoModal').waitFor({ state: 'hidden' })
  assert.match(await text('.photo-link'), /Photo approved/)
  assert.match(await $('.photo-link').getAttribute('class'), /is-approved/)

  /* ---------- Start view plan card photo entry ---------- */
  await click('[data-view="start"]')
  await page.locator('#startView').waitFor({ state: 'visible' })
  let cardsText = await text('#startPlans')
  assert.match(cardsText, /1 of 1 photo approved/)
  assert.match(cardsText, /2 photos in library/)
  assert.match(cardsText, /Photos · 1\/1/)
  await click('[data-photo-plan]')
  await page.locator('#photoModal.is-open').waitFor({ state: 'visible' })
  assert.equal(await text('#photoModalTitle'), 'What to expect during a service visit')
  assert.equal(await page.locator('#photoFileInput').count(), 1)
  assert.equal(await text('#photoKicker'), 'APPROVED PHOTO')
  await $('#photoBody').evaluate((el) => {
    el.scrollTop = 0
  })
  await page.waitForFunction(
    () => !document.querySelector('#toast')?.classList.contains('is-visible'),
    null,
    { timeout: 5000 },
  )
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'test-results/phase3-photo.png' })
  await click('#photoClose')
  await page.locator('#photoModal').waitFor({ state: 'hidden' })
  await click('[data-view="sheet"]')
  await page.locator('#sheetView').waitFor({ state: 'visible' })

  /* ---------- Approve a service fact so the caption editor can open ---------- */
  await click('#factsOpen')
  await page.locator('#factsModal.is-open').waitFor({ state: 'visible' })
  await click('[data-facts-action="seed"]')
  await page.locator('[data-facts-action="approve"]').first().waitFor()
  await page
    .locator('.fact-card', { hasText: 'Sample City' })
    .locator('[data-facts-action="approve"]')
    .click()
  if (!(await page.locator('#factAddForm').isVisible())) await click('.fact-add summary')
  await $('#factAddKind').selectOption('service')
  await fill('#factAddValue', 'AC tune-up')
  await fill('#factAddUrl', 'https://example.org/')
  await fill('#factAddExcerpt', 'Confirmed with the owner.')
  await click('#factAddBtn')
  await page.waitForFunction(
    () => /2 approved/.test(document.querySelector('#factsSummary')?.textContent || ''),
    null,
    { timeout: 6000 },
  )
  await click('#factsClose')
  await page.locator('#factsModal').waitFor({ state: 'hidden' })

  /* ---------- Approved caption post.json includes approved image ---------- */
  await click('.caption-link')
  await page.locator('#captionModal.is-open').waitFor({ state: 'visible' })
  await $('#captionBodyInput').waitFor()
  await click('#captionApproveBtn')
  await page.waitForFunction(
    () =>
      /Approve the caption/i.test(
        document.querySelector('#captionBodyInput')?.readOnly ? 'approved' : '',
      ) || !!document.querySelector('[data-caption-action="download-json"]'),
  )
  const jsonWithImage = await download('[data-caption-action="download-json"]')
  const postJsonWithImage = JSON.parse(readFileSync(await jsonWithImage.path(), 'utf8'))
  assert.equal(postJsonWithImage.image, finalPng4x3)
  assert.deepEqual(Object.keys(postJsonWithImage).sort(), [
    'caption',
    'cta',
    'ctaUrl',
    'image',
    'targetLabel',
    'targetPage',
    'title',
  ])
  await click('#captionClose')
  await page.locator('#captionModal').waitFor({ state: 'hidden' })

  /* ---------- History prefill uses approved exported image ---------- */
  await click('#historyOpen')
  await page.locator('#history').waitFor({ state: 'visible' })
  await click('#newBook')
  await click('#historyClose')
  await page.locator('#history').waitFor({ state: 'hidden' })
  await page.locator('.details-btn').first().click()
  await page.locator('#modal.is-open').waitFor({ state: 'visible' })
  assert.match(await text('.modal-caption-bar'), /Caption approved/)
  assert.match(await text('.modal-photo-bar'), /Photo approved/)
  assert.match(await text('.modal-photo-bar'), /what-to-expect-during-a-service-visit-1200x900\.png/)
  await click('#recordBrief')
  await page.locator('#history').waitFor({ state: 'visible' })
  await page.locator('#postForm').waitFor({ state: 'visible' })
  assert.equal(await $('#postForm [name="image"]').inputValue(), finalPng4x3)
  assert.equal(await $('#postForm [name="imageLink"]').inputValue(), '')
  await click('#cancelRecord')
  await click('#historyClose')
  await page.locator('#history').waitFor({ state: 'hidden' })

  /* ---------- Drawer entry and optional concept image (off by default) ---------- */
  await page.locator('.details-btn').nth(1).click()
  await page.locator('#modal.is-open').waitFor({ state: 'visible' })
  assert.match(await text('.modal-photo-bar'), /No photo yet/)
  assert.match(await text('.modal-photo-bar'), /Add photo/)
  await click('.modal-photo-bar [data-photo-open]')
  await page.locator('#photoModal.is-open').waitFor({ state: 'visible' })
  assert.equal(await text('#photoModalTitle'), 'Preparing for a home inspection')
  assert.equal(await page.locator('.photo-shot-item').count(), 4)
  assert.match(await text('#photoChecks'), /PHOTO-MISSING/)

  await page.evaluate((b64) => {
    window.__conceptRequests = []
    window.fetch = async (url, opts) => {
      window.__conceptRequests.push({
        url: String(url),
        method: opts && opts.method,
        auth: opts && opts.headers && opts.headers.Authorization,
        body: opts && opts.body,
      })
      return new Response(JSON.stringify({ data: [{ b64_json: b64 }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  }, conceptPng.toString('base64'))
  assert.equal(await page.locator('.photo-concept').getAttribute('open'), null)
  assert.equal(await page.evaluate(() => window.__conceptRequests.length), 0)
  await page.locator('.photo-concept summary').click()
  await fill('#conceptEndpoint', 'https://images.example.test/v1/images/generations')
  await fill('#conceptModel', 'fixture-image-model')
  await fill('#conceptKey', 'secret-tab-only-key')
  assert.equal(await localStorageHas('secret-tab-only-key'), false)

  const beforeDialogs = dialogs.length
  dialogAction = 'dismiss'
  await click('#conceptGenerateBtn')
  await waitUntil(async () => dialogs.length > beforeDialogs, 'concept confirm dialog')
  await page.waitForTimeout(120)
  assert.equal(await page.evaluate(() => window.__conceptRequests.length), 0)
  assert.equal((await getStore()).photos.demo.length, 2)
  assert.equal(dialogs.at(-1).message.includes('images.example.test'), true)
  assert.match(dialogs.at(-1).message, /visual brief/i)
  assert.match(dialogs.at(-1).message, /labeled synthetic and cannot pass strict mode/i)

  await click('#conceptGenerateBtn')
  await page.waitForFunction(
    () => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('gbp-local-v3-'))
      if (!key) return false
      const s = JSON.parse(localStorage.getItem(key))
      return s.photos && s.photos.demo && s.photos.demo.length === 3
    },
    null,
    { timeout: 6000 },
  )
  state = await waitForStore(
    (s) => !!s.plans[s.currentPlanId].visuals['demo-1']?.photoId,
    'concept visual saved',
  )
  const conceptAssetId = visualFor(state, 'demo-1').photoId
  const conceptAsset = assetById(state, conceptAssetId)
  assert.match(conceptAsset.name, /^Synthetic concept image 1$/)
  assert.equal(conceptAsset.source, 'concept')
  assert.equal(conceptAsset.origin, 'synthetic')
  assert.equal(conceptAsset.dataUrl, 'data:image/png;base64,' + conceptPng.toString('base64'))
  assert.match(conceptAsset.notes, /Illustrative concept only/)
  assert.equal(await localStorageHas('secret-tab-only-key'), false)
  const requests = await page.evaluate(() => window.__conceptRequests)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, 'https://images.example.test/v1/images/generations')
  assert.equal(requests[0].method, 'POST')
  assert.equal(requests[0].auth, 'Bearer secret-tab-only-key')
  const sent = JSON.parse(requests[0].body)
  assert.equal(sent.model, 'fixture-image-model')
  assert.equal(sent.n, 1)
  assert.equal(sent.size, '1024x1024')
  assert.equal(sent.response_format, 'b64_json')
  assert.match(sent.prompt, /text-free illustrative concept image/i)
  assert.match(sent.prompt, /No text, letters, numbers/)
  assert.doesNotMatch(requests[0].body, /data:image|workbook|secret-tab-only-key|caption/i)
  assert.equal(await localStorageHas('secret-tab-only-key'), false)

  await page.locator('.photo-synthetic-note').waitFor({ state: 'visible' })
  assert.match(await text('.photo-synthetic-note'), /not evidence of real staff/i)
  assert.equal(await page.locator('#photoOrigin').count(), 0)
  assert.match(await text('.photo-static-value'), /Synthetic concept/)
  await click('[data-photo-action="toggle-library"]')
  await page.locator('.photo-card.is-selected').waitFor({ state: 'visible' })
  assert.match(await text('.photo-card.is-selected'), /Synthetic concept/)
  assert.equal(await text('#photoStatusPill'), 'Needs correction')
  assert.match(await text('#photoChecks'), /PHOTO-STRICT-ORIGIN/)
  assert.match(await text('#photoChecks'), /PHOTO-SYNTHETIC-NOTICE/)
  assert.equal(await page.locator('[data-photo-action="export"]').isDisabled(), true)
  await $('#photoRights').check()
  await $('#photoReviewed').check()
  assert.equal(await text('#photoStatusPill'), 'Needs correction')
  assert.match(await text('#photoChecks'), /PHOTO-STRICT-ORIGIN/)
  assert.equal(await page.locator('[data-photo-action="export"]').isDisabled(), true)

  await $('#photoStrict').uncheck()
  await waitUntil(
    async () => /Needs review/.test(await text('#photoStatusPill')),
    'strict off review status',
  )
  assert.doesNotMatch(await text('#photoChecks'), /PHOTO-STRICT-ORIGIN/)
  assert.match(await text('#photoChecks'), /PHOTO-SYNTHETIC-NOTICE/)
  assert.equal(await page.locator('[data-photo-action="export"]').isDisabled(), false)

  const conceptFile = await download('[data-photo-action="export"]')
  assert.equal(conceptFile.suggestedFilename(), conceptJpg)
  const conceptBytes = readFileSync(await conceptFile.path())
  assert.deepEqual([...conceptBytes.subarray(0, 3)], jpgMagic)
  const conceptInfo = await inspectImage(conceptBytes, 'image/jpeg')
  assert.equal(conceptInfo.width, 1080)
  assert.equal(conceptInfo.height, 1080)
  state = await waitForStore(
    (s) =>
      visualFor(s, 'demo-1').exported?.fileName === conceptJpg &&
      visualFor(s, 'demo-1').strict === false,
    'concept export recorded',
  )
  assert.equal(await $('#photoApproveBtn').isDisabled(), false)
  const beforeApproveDialogs = dialogs.length
  await click('#photoApproveBtn')
  await waitUntil(async () => dialogs.length > beforeApproveDialogs, 'concept approve confirm')
  assert.match(dialogs.at(-1).message, /review note/i)
  state = await waitForStore((s) => visualFor(s, 'demo-1').status === 'approved', 'concept approved')
  assert.equal(visualFor(state, 'demo-1').exported.fileName, conceptJpg)
  assert.equal(assetById(state, conceptAssetId).origin, 'synthetic')
  assert.equal(await localStorageHas('secret-tab-only-key'), false)
  assert.equal(await text('#photoKicker'), 'APPROVED CONCEPT')
  assert.match(await text('.photo-approve-hint'), /never used for post\.json or Excel history prefill/i)

  await click('#photoClose')
  await page.locator('#photoModal').waitFor({ state: 'hidden' })
  assert.match(await page.locator('.photo-link').nth(1).innerText(), /Concept approved/)

  /* ---------- Concept image is excluded from post.json and history prefill ---------- */
  await page.locator('.caption-link').nth(1).click()
  await page.locator('#captionModal.is-open').waitFor({ state: 'visible' })
  await $('#captionBodyInput').waitFor()
  await click('#captionApproveBtn')
  await page.locator('[data-caption-action="download-json"]').waitFor({ state: 'visible' })
  const jsonNoImage = await download('[data-caption-action="download-json"]')
  const postJsonNoImage = JSON.parse(readFileSync(await jsonNoImage.path(), 'utf8'))
  assert.equal(Object.hasOwn(postJsonNoImage, 'image'), false)
  assert.deepEqual(Object.keys(postJsonNoImage).sort(), [
    'caption',
    'cta',
    'ctaUrl',
    'targetLabel',
    'targetPage',
    'title',
  ])
  await click('#captionClose')
  await page.locator('#captionModal').waitFor({ state: 'hidden' })

  await page.locator('.details-btn').nth(1).click()
  await page.locator('#modal.is-open').waitFor({ state: 'visible' })
  assert.match(await text('.modal-photo-bar'), /Concept approved/)
  assert.match(await text('.modal-photo-bar'), /not used for history prefill/)
  await click('#recordBrief')
  await page.locator('#history').waitFor({ state: 'visible' })
  await page.locator('#postForm').waitFor({ state: 'visible' })
  assert.equal(await $('#postForm [name="image"]').inputValue(), '')
  assert.equal(await $('#postForm [name="imageLink"]').inputValue(), '')
  await click('#cancelRecord')
  await click('#historyClose')
  await page.locator('#history').waitFor({ state: 'hidden' })

  /* ---------- Backup includes photos and visuals, restore round-trips ---------- */
  const backup = await download('#backup')
  const backupPath = await backup.path()
  const backupRaw = readFileSync(backupPath, 'utf8')
  const backupJson = JSON.parse(backupRaw)
  assert.equal(backupJson.workspace.photos.demo.length, 3)
  assert.equal(backupRaw.includes('secret-tab-only-key'), false)
  const backedPlan = backupJson.workspace.plans[backupJson.workspace.currentPlanId]
  assert.equal(backedPlan.visuals['demo-0'].status, 'approved')
  assert.equal(backedPlan.visuals['demo-0'].exported.fileName, finalPng4x3)
  assert.equal(backedPlan.visuals['demo-1'].status, 'approved')
  assert.equal(backedPlan.visuals['demo-1'].exported.fileName, conceptJpg)

  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.locator('#startView').waitFor({ state: 'visible' })
  assert.doesNotMatch(await text('#startPlans'), /photo approved/i)
  await $('#backupFile').setInputFiles(backupPath)
  await waitForStore(
    (s) =>
      s.photos?.demo?.length === 3 &&
      Object.keys(s.plans[s.currentPlanId].visuals || {}).length === 2 &&
      s.plans[s.currentPlanId].visuals['demo-0'].status === 'approved',
    'backup restored',
  )
  cardsText = await text('#startPlans')
  assert.match(cardsText, /2 of 2 photos approved/)
  assert.match(cardsText, /3 photos in library/)
  assert.match(cardsText, /Photos · 2\/2/)
  state = await getStore()
  assert.equal(
    assetById(state, firstAssetId).dataUrl,
    'data:image/png;base64,' + photo1.toString('base64'),
  )
  assert.equal(
    assetById(state, conceptAssetId).dataUrl,
    'data:image/png;base64,' + conceptPng.toString('base64'),
  )

  await click('[data-view="sheet"]')
  await page.locator('#sheetView').waitFor({ state: 'visible' })
  assert.match(await text('.photo-link'), /Photo approved/)
  assert.match(await page.locator('.photo-link').nth(1).innerText(), /Concept approved/)
  await click('.photo-link')
  await page.locator('#photoModal.is-open').waitFor({ state: 'visible' })
  assert.match(await text('#photoExportInfo'), /what-to-expect-during-a-service-visit-1200x900\.png/)
  assert.match(await text('#photoExportInfo'), /1200 x 900/)
  await page.locator('#photoPreviewCanvas').waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelector('#photoPreviewCanvas')?.width > 1)
  await click('#photoClose')
  await page.locator('#photoModal').waitFor({ state: 'hidden' })

  await page.locator('.photo-link').nth(1).click()
  await page.locator('#photoModal.is-open').waitFor({ state: 'visible' })
  assert.equal(await text('#photoKicker'), 'APPROVED CONCEPT')
  assert.equal(await $('#photoStrict').isChecked(), false)
  assert.match(await text('#photoExportInfo'), /preparing-for-a-home-inspection-1080x1080\.jpg/)
  await click('#photoClose')

  /* ---------- Mobile layout and rendered-text scan ---------- */
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.photo-link').nth(1).click()
  await page.locator('#photoModal.is-open').waitFor({ state: 'visible' })
  await page.waitForTimeout(350)
  const mobileBox = await page.locator('#photoDialog').boundingBox()
  assert(mobileBox && mobileBox.width <= 390 && mobileBox.x >= 0, 'mobile dialog fits the viewport')
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    true,
    'no horizontal overflow on mobile',
  )
  await page.evaluate(() => {
    document.querySelectorAll('#photoModal details').forEach((d) => {
      d.open = true
    })
  })
  await page.waitForTimeout(80)
  const modalText = await page.locator('#photoModal').innerText()
  assert.equal(modalText.includes('\u2014'), false, 'no em dash in photo copy')
  assert.equal(modalText.includes(';'), false, 'no semicolon in photo copy')
  await page.screenshot({ path: 'test-results/phase3-photo-mobile.png' })
  await click('#photoClose')
  await page.locator('#photoModal').waitFor({ state: 'hidden' })

  assert.deepEqual(errors, [])
  assert.deepEqual(network, [])
  console.log('Phase 3 browser checks OK, zero web requests')
} finally {
  await browser.close()
}
