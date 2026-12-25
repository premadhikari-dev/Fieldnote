import type { Store, Plan, PhotoAsset, PhotoMime, VisualPlan } from '../../core/types'
import { external, isoDay } from '../../core/history/matching'
const obj = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x)
function check(ok: unknown, message = 'Unrecognized or damaged plan backup.'): asserts ok {
  if (!ok) throw Error(message)
}
const safeId = (id: string) => typeof id === 'string' && /^[\w-]+$/.test(id) && !(id in Object.prototype)
const PHOTO_MIMES: PhotoMime[] = ['image/jpeg', 'image/png']
const PHOTO_ASPECTS = ['1:1', '4:3', '4:5']
const PHOTO_ORIGINS = ['original', 'stock', 'synthetic']
const PHOTO_SOURCES = ['upload', 'concept']
const DATA_URL_LIMIT = 7_200_000
const LOGO_URL_LIMIT = 1_400_000
const safeDataUrl = (value: unknown, max: number) =>
  typeof value === 'string' &&
  value.length <= max &&
  /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
function checkPhotoAsset(a: PhotoAsset, pid: string) {
  const item = a as any
  check(
    obj(item) &&
      safeId(item.id) &&
      item.profileId === pid &&
      typeof item.name === 'string' &&
      item.name.trim().length > 0 &&
      item.name.length <= 200 &&
      PHOTO_MIMES.includes(item.mime) &&
      safeDataUrl(item.dataUrl, DATA_URL_LIMIT) &&
      item.dataUrl.startsWith('data:' + item.mime + ';base64,') &&
      Number.isInteger(item.width) &&
      item.width > 0 &&
      item.width <= 30000 &&
      Number.isInteger(item.height) &&
      item.height > 0 &&
      item.height <= 30000 &&
      Number.isInteger(item.bytes) &&
      item.bytes >= 0 &&
      Number.isInteger(item.originalBytes) &&
      item.originalBytes >= 0 &&
      Number.isInteger(item.originalWidth) &&
      item.originalWidth > 0 &&
      Number.isInteger(item.originalHeight) &&
      item.originalHeight > 0 &&
      typeof item.optimized === 'boolean' &&
      Array.isArray(item.tags) &&
      item.tags.length <= 12 &&
      item.tags.every((t: unknown) => typeof t === 'string' && t.length <= 60) &&
      PHOTO_ORIGINS.includes(item.origin) &&
      PHOTO_SOURCES.includes(item.source) &&
      typeof item.rightsConfirmed === 'boolean' &&
      typeof item.reviewed === 'boolean' &&
      typeof item.people === 'boolean' &&
      typeof item.sensitiveDetails === 'boolean' &&
      typeof item.contactInfo === 'boolean' &&
      typeof item.overlay === 'boolean' &&
      typeof item.heavilyAltered === 'boolean' &&
      (item.notes === undefined || (typeof item.notes === 'string' && item.notes.length <= 1000)) &&
      typeof item.createdAt === 'string' &&
      typeof item.updatedAt === 'string',
    'Invalid photo entry in plan backup.',
  )
  check(
    item.source !== 'concept' || item.origin === 'synthetic',
    'Concept images must be labeled synthetic in plan backup.',
  )
  check(
    item.origin !== 'synthetic' || item.source === 'concept',
    'Synthetic images must use the concept source in plan backup.',
  )
}
function checkVisual(plan: Plan, postId: string, raw: VisualPlan) {
  const post = plan.posts.find((p) => p.id === postId)
  check(!!post, 'Visual does not match a post in its plan.')
  const v = raw as any
  check(
    obj(v) &&
      v.postId === postId &&
      safeId(v.profileId) &&
      v.profileId === post!.profileId &&
      safeId(v.photoId) &&
      PHOTO_ASPECTS.includes(v.aspect) &&
      PHOTO_MIMES.includes(v.format) &&
      obj(v.crop) &&
      Number.isFinite(v.crop.x) &&
      v.crop.x >= 0 &&
      v.crop.x <= 1 &&
      Number.isFinite(v.crop.y) &&
      v.crop.y >= 0 &&
      v.crop.y <= 1 &&
      Number.isFinite(v.crop.zoom) &&
      v.crop.zoom >= 1 &&
      v.crop.zoom <= 4 &&
      typeof v.strict === 'boolean' &&
      ['draft', 'approved'].includes(v.status) &&
      (v.approvedAt === undefined || typeof v.approvedAt === 'string') &&
      typeof v.createdAt === 'string' &&
      typeof v.updatedAt === 'string',
    'Invalid visual entry in plan backup.',
  )
  if (v.composition !== undefined) {
    const c = v.composition
    check(
      obj(c) &&
        typeof c.frame === 'boolean' &&
        typeof c.shape === 'boolean' &&
        typeof c.headline === 'string' &&
        c.headline.length <= 90 &&
        typeof c.areaLabel === 'string' &&
        c.areaLabel.length <= 70 &&
        (c.logoDataUrl === undefined ||
          (safeDataUrl(c.logoDataUrl, LOGO_URL_LIMIT) &&
            (c.logoName === undefined || (typeof c.logoName === 'string' && c.logoName.length <= 160)))),
      'Invalid visual composition in plan backup.',
    )
  }
  if (v.exported !== undefined) {
    const e = v.exported
    check(
      obj(e) &&
        typeof e.fileName === 'string' &&
        /^[A-Za-z0-9._-]{1,180}$/.test(e.fileName) &&
        PHOTO_MIMES.includes(e.mime) &&
        Number.isInteger(e.width) &&
        e.width > 0 &&
        e.width <= 5000 &&
        Number.isInteger(e.height) &&
        e.height > 0 &&
        e.height <= 5000 &&
        Number.isInteger(e.bytes) &&
        e.bytes > 0 &&
        typeof e.exportedAt === 'string',
      'Invalid visual export in plan backup.',
    )
  }
}
function checkVisuals(plan: Plan) {
  if (plan.visuals === undefined) plan.visuals = {}
  check(obj(plan.visuals), 'Invalid visuals in plan backup.')
  for (const [postId, visual] of Object.entries(plan.visuals as Record<string, VisualPlan>)) {
    check(safeId(postId), 'Invalid visual entry in plan backup.')
    checkVisual(plan, postId, visual)
  }
}
function marks(used: Plan['used'], plan: Plan) {
  check(obj(used))
  for (const [id, date] of Object.entries(used)) {
    check(
      plan.posts.some((p) => p.id === id) &&
        typeof date === 'string' &&
        Number.isFinite(Date.parse(date)),
      'Unknown post or invalid timestamp in used marks.',
    )
  }
}
export function previewBackup(text: string, current: Store, starter: Plan, builtins: string[]) {
  const data = JSON.parse(text, (k, v) => {
    check(!['__proto__', 'prototype', 'constructor'].includes(k))
    if (v && /^(url|targetUrl|ctaUrl|analysisUrl)$/i.test(k))
      check(typeof v === 'string' && external(v), 'Invalid web link in plan backup.')
    return v
  })
  check(obj(data))
  const incoming: Store =
    data.workspace ??
    (data.legacy ? { currentPlanId: starter.id, plans: { [starter.id]: starter }, profiles: {} } : data)
  incoming.profiles ??= {}
  if (incoming.facts !== undefined) check(obj(incoming.facts), 'Unrecognized facts in plan backup.')
  incoming.facts ??= {}
  if (incoming.photos !== undefined) check(obj(incoming.photos), 'Unrecognized photos in plan backup.')
  incoming.photos ??= {}
  check(
    obj(incoming.plans) &&
      obj(incoming.profiles) &&
      safeId(incoming.currentPlanId) &&
      incoming.plans[incoming.currentPlanId],
  )
  if (data.legacy && !data.workspace) {
    const plan = incoming.plans[starter.id] ?? starter
    marks(data.legacy, plan)
    plan.used = { ...data.legacy }
  }
  const next = structuredClone(current)
  if (!obj(next.facts)) next.facts = {}
  if (!obj(next.photos)) next.photos = {}
  const nextPhotos = next.photos as Record<string, PhotoAsset[]>
  let count = 0,
    profiles = 0,
    addedMarks = 0,
    factsAdded = 0,
    draftsAdded = 0,
    photosAdded = 0,
    visualsAdded = 0
  const conflicts: string[] = []
  for (const [id, p] of Object.entries(incoming.profiles)) {
    check(
      safeId(id) &&
        !builtins.includes(id) &&
        obj(p) &&
        typeof p.name === 'string' &&
        p.name.trim() &&
        obj(p.analysis),
    )
    for (const color of [p.color, p.soft, p.ring])
      check(typeof color === 'string' && /^(#[a-f\d]{3,8}|rgba?\([\d.,\s]+\))$/i.test(color))
    if (next.profiles[id]) {
      if (JSON.stringify(next.profiles[id]) !== JSON.stringify(p)) conflicts.push('profile ' + id)
    } else {
      next.profiles[id] = p
      profiles++
    }
  }
  const factKinds = [
    'service',
    'service_area',
    'phone',
    'hours',
    'page',
    'credential',
    'process',
    'differentiator',
    'seasonal',
    'offer',
  ]
  const factStatuses = ['pending', 'approved', 'rejected']
  const factSources = ['site', 'manual', 'profile']
  for (const [pid, list] of Object.entries(incoming.facts || {})) {
    check(safeId(pid) && Array.isArray(list), 'Invalid facts in plan backup.')
    check(
      builtins.includes(pid) || Object.hasOwn(next.profiles, pid),
      'This backup requires a matching planner edition.',
    )
    for (const f of list) {
      check(
        obj(f) &&
          safeId(f.id) &&
          f.profileId === pid &&
          factKinds.includes(f.kind) &&
          factStatuses.includes(f.status) &&
          factSources.includes(f.source) &&
          typeof f.value === 'string' &&
          f.value.trim().length > 0 &&
          f.value.length <= 500 &&
          typeof f.sourceExcerpt === 'string' &&
          f.sourceExcerpt.length <= 2000 &&
          typeof f.sourceUrl === 'string' &&
          (f.sourceUrl === '' || external(f.sourceUrl)) &&
          (f.url === undefined || (typeof f.url === 'string' && external(f.url))) &&
          isoDay(f.checkedAt) &&
          (f.expiresAt === undefined || f.expiresAt === '' || isoDay(f.expiresAt)) &&
          typeof f.createdAt === 'string' &&
          typeof f.updatedAt === 'string',
        'Invalid fact entry in plan backup.',
      )
      const bucket = next.facts![pid] || (next.facts![pid] = [])
      const prior = bucket.find((x) => x.id === f.id)
      if (prior) {
        if (JSON.stringify(prior) !== JSON.stringify(f)) conflicts.push('fact ' + f.id)
      } else {
        bucket.push(f as any)
        factsAdded++
      }
    }
  }
  function checkDrafts(plan: Plan) {
    if (plan.drafts === undefined) plan.drafts = {}
    check(obj(plan.drafts), 'Invalid drafts in plan backup.')
    for (const [postId, d] of Object.entries(plan.drafts)) {
      check(
        plan.posts.some((p) => p.id === postId),
        'Draft does not match a post in its plan.',
      )
      const draft = d as any
      check(
        obj(draft) &&
          draft.postId === postId &&
          safeId(draft.profileId) &&
          typeof draft.title === 'string' &&
          typeof draft.body === 'string' &&
          typeof draft.targetLabel === 'string' &&
          typeof draft.visualBrief === 'string' &&
          ['draft', 'approved'].includes(draft.status) &&
          ['template', 'ai'].includes(draft.generatedBy) &&
          ['Call now', 'Learn more', 'Book', 'Sign up'].includes(draft.cta) &&
          typeof draft.targetUrl === 'string' &&
          external(draft.targetUrl) &&
          (draft.ctaUrl === null || (typeof draft.ctaUrl === 'string' && external(draft.ctaUrl))) &&
          Array.isArray(draft.factIds) &&
          draft.factIds.every((x: unknown) => typeof x === 'string') &&
          Array.isArray(draft.missingFacts) &&
          draft.missingFacts.every((x: unknown) => typeof x === 'string') &&
          Array.isArray(draft.revisions) &&
          typeof draft.createdAt === 'string' &&
          typeof draft.updatedAt === 'string' &&
          (draft.variants === undefined ||
            (obj(draft.variants) &&
              Number.isFinite(draft.variants.opening) &&
              Number.isFinite(draft.variants.angle) &&
              typeof draft.variants.shorten === 'boolean')),
        'Invalid draft entry in plan backup.',
      )
      for (const rev of draft.revisions) {
        check(
          obj(rev) &&
            typeof rev.id === 'string' &&
            typeof rev.at === 'string' &&
            typeof rev.action === 'string' &&
            typeof rev.title === 'string' &&
            typeof rev.body === 'string' &&
            ['template', 'ai'].includes(rev.generatedBy) &&
            Array.isArray(rev.factIds) &&
            Array.isArray(rev.missingFacts),
          'Invalid draft revision in plan backup.',
        )
      }
    }
  }
  for (const [pid, list] of Object.entries(incoming.photos || {})) {
    check(safeId(pid) && Array.isArray(list), 'Invalid photos in plan backup.')
    check(
      builtins.includes(pid) || Object.hasOwn(next.profiles, pid),
      'This backup requires a matching planner edition.',
    )
    const bucket = nextPhotos[pid] || (nextPhotos[pid] = [])
    const seen = new Set<string>()
    for (const raw of list as PhotoAsset[]) {
      checkPhotoAsset(raw, pid)
      check(!seen.has(raw.id), 'Duplicate photo id in plan backup.')
      seen.add(raw.id)
      const prior = bucket.find((x) => x.id === raw.id)
      if (prior) {
        if (JSON.stringify(prior) !== JSON.stringify(raw)) conflicts.push('photo ' + raw.id)
      } else {
        bucket.push(raw)
        photosAdded++
      }
    }
  }
  for (const [id, plan] of Object.entries(incoming.plans)) {
    check(
      safeId(id) &&
        id === plan.id &&
        Array.isArray(plan.posts) &&
        plan.posts.length > 0 &&
        isoDay(plan.startDate) &&
        isoDay(plan.endDate) &&
        typeof plan.label === 'string',
    )
    check(/^\d{4}-(0[1-9]|1[0-2])$/.test(plan.monthKey) && typeof plan.shortLabel === 'string')
    check(new Set(plan.posts.map((p) => p.id)).size === plan.posts.length)
    for (const p of plan.posts) {
      check(
        safeId(p.id) &&
          safeId(p.profileId) &&
          isoDay(p.date) &&
          typeof p.title === 'string' &&
          Array.isArray(p.secondary) &&
          typeof p.keyword === 'string',
      )
      check(
        builtins.includes(p.profileId) || Object.hasOwn(next.profiles, p.profileId),
        'This backup requires a matching planner edition.',
      )
      check(
        [
          p.title,
          p.focus,
          p.trust,
          p.angle,
          p.visual,
          p.intent,
          p.variation,
          p.recurrence,
          p.targetLabel,
          ...p.secondary,
        ].every((v) => typeof v === 'string'),
      )
      check(
        ['Call now', 'Learn more', 'Book', 'Sign up'].includes(p.cta) &&
          typeof p.targetUrl === 'string' &&
          external(p.targetUrl),
      )
    }
    marks(plan.used, plan)
    checkDrafts(plan)
    checkVisuals(plan)
    for (const visual of Object.values(plan.visuals || {})) {
      const assets = nextPhotos[visual.profileId] || []
      check(
        assets.some((a) => a.id === visual.photoId),
        'Visual references a missing photo in plan backup.',
      )
    }
    const prior = next.plans[id]
    if (!prior) {
      next.plans[id] = plan
      draftsAdded += Object.keys(plan.drafts || {}).length
      visualsAdded += Object.keys(plan.visuals || {}).length
      count++
      continue
    }
    if (JSON.stringify(prior.posts) !== JSON.stringify(plan.posts)) {
      if (
        id === starter.id &&
        JSON.stringify(prior.posts) === JSON.stringify(starter.posts) &&
        !Object.keys(prior.used).length
      ) {
        next.plans[id] = plan
        draftsAdded += Object.keys(plan.drafts || {}).length
        visualsAdded += Object.keys(plan.visuals || {}).length
        count++
      } else conflicts.push('plan ' + id)
      continue
    }
    for (const [post, at] of Object.entries(plan.used)) {
      if (prior.used[post] && prior.used[post] !== at) conflicts.push('used mark ' + post)
      else if (!prior.used[post]) {
        prior.used[post] = at
        addedMarks++
      }
    }
    if (plan.drafts) {
      if (!obj(prior.drafts)) prior.drafts = {}
      const priorDrafts = prior.drafts as Record<string, any>
      for (const [postId, draft] of Object.entries(plan.drafts)) {
        if (priorDrafts[postId]) {
          if (JSON.stringify(priorDrafts[postId]) !== JSON.stringify(draft))
            conflicts.push('draft ' + postId)
        } else {
          priorDrafts[postId] = draft
          draftsAdded++
        }
      }
    }
    if (plan.visuals) {
      if (!obj(prior.visuals)) prior.visuals = {}
      const priorVisuals = prior.visuals as Record<string, any>
      for (const [postId, visual] of Object.entries(plan.visuals)) {
        if (priorVisuals[postId]) {
          if (JSON.stringify(priorVisuals[postId]) !== JSON.stringify(visual))
            conflicts.push('visual ' + postId)
        } else {
          priorVisuals[postId] = visual
          visualsAdded++
        }
      }
    }
  }
  next.currentPlanId = incoming.currentPlanId
  const total = Object.values(incoming.plans).reduce((sum, p) => sum + Object.keys(p.used).length, 0)
  const preview =
    Object.keys(incoming.plans).length +
    ' plans, ' +
    Object.keys(incoming.profiles).length +
    ' custom profiles, ' +
    total +
    ' used marks.\n' +
    count +
    ' new or restored plans, ' +
    profiles +
    ' new profiles and ' +
    addedMarks +
    ' marks merged into existing plans. ' +
    factsAdded +
    ' facts, ' +
    draftsAdded +
    ' caption drafts and ' +
    photosAdded +
    ' photos with ' +
    visualsAdded +
    ' visuals added.'
  return { next, preview, conflicts }
}
