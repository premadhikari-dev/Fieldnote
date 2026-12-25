import catalog from '@catalog'
const { INITIAL_PLAN_META, STARTER_POSTS } = catalog
const STORAGE_KEY = 'gbp-local-v3-' + INITIAL_PLAN_META.id
const clonePost = (p) => structuredClone(p)
const $ = (selector) => document.querySelector(selector)
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const safeKey = (x) => typeof x === 'string' && /^[\w-]+$/.test(x) && !(x in Object.prototype)
const MIMES = ['image/jpeg', 'image/png']
const ORIGINS = ['original', 'stock', 'synthetic']
const SOURCES = ['upload', 'concept']
const ASPECTS = ['1:1', '4:3', '4:5']
const MAX_DATA_URL = 7200000
const MAX_LOGO_URL = 1400000
function isDataUrl(value, maxLength) {
  return (
    typeof value === 'string' &&
    value.length <= (maxLength || MAX_DATA_URL) &&
    /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
}
function normalizeCrop(crop) {
  const c = isObj(crop) ? crop : {}
  const num = (v, min, max) => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min
  }
  return { x: num(c.x, 0, 1), y: num(c.y, 0, 1), zoom: num(c.zoom, 1, 4) }
}
function normalizeComposition(comp) {
  if (!isObj(comp)) return undefined
  const out = {
    frame: !!comp.frame,
    shape: !!comp.shape,
    headline: typeof comp.headline === 'string' ? comp.headline.trim().slice(0, 90) : '',
    areaLabel: typeof comp.areaLabel === 'string' ? comp.areaLabel.trim().slice(0, 70) : '',
  }
  if (isDataUrl(comp.logoDataUrl, MAX_LOGO_URL)) {
    out.logoDataUrl = comp.logoDataUrl
    out.logoName = typeof comp.logoName === 'string' ? comp.logoName.slice(0, 160) : ''
  }
  return out
}
function normalizeExport(exp) {
  if (!isObj(exp)) return undefined
  if (
    typeof exp.fileName !== 'string' ||
    !/^[A-Za-z0-9._-]{1,180}$/.test(exp.fileName) ||
    !MIMES.includes(exp.mime) ||
    !Number.isFinite(exp.width) ||
    exp.width <= 0 ||
    !Number.isFinite(exp.height) ||
    exp.height <= 0 ||
    !Number.isFinite(exp.bytes) ||
    exp.bytes <= 0 ||
    typeof exp.exportedAt !== 'string'
  )
    return undefined
  return {
    fileName: exp.fileName,
    mime: exp.mime,
    width: Math.round(exp.width),
    height: Math.round(exp.height),
    bytes: Math.round(exp.bytes),
    exportedAt: exp.exportedAt,
  }
}
function normalizeVisual(raw, postId) {
  if (!isObj(raw)) return null
  const pid = raw.profileId
  const photoId = raw.photoId
  if (!safeKey(postId) || raw.postId !== postId || !safeKey(pid) || !safeKey(photoId)) return null
  if (!ASPECTS.includes(raw.aspect) || !MIMES.includes(raw.format)) return null
  const status = raw.status === 'approved' ? 'approved' : 'draft'
  const now = new Date().toISOString()
  const out = {
    postId,
    profileId: pid,
    photoId,
    aspect: raw.aspect,
    format: raw.format,
    crop: normalizeCrop(raw.crop),
    strict: raw.strict !== false,
    status,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  }
  const comp = normalizeComposition(raw.composition)
  if (comp) out.composition = comp
  if (status === 'approved' && typeof raw.approvedAt === 'string') out.approvedAt = raw.approvedAt
  const exp = normalizeExport(raw.exported)
  if (exp) out.exported = exp
  return out
}
function normalizeVisuals(visuals) {
  const out = {}
  if (!isObj(visuals)) return out
  Object.keys(visuals).forEach(function (postId) {
    const v = normalizeVisual(visuals[postId], postId)
    if (v) out[postId] = v
  })
  return out
}
function normalizePhotoAsset(raw, pid) {
  if (!isObj(raw) || !safeKey(raw.id) || raw.profileId !== pid) return null
  if (!MIMES.includes(raw.mime) || !isDataUrl(raw.dataUrl)) return null
  const prefix = 'data:' + raw.mime + ';base64,'
  if (!raw.dataUrl.startsWith(prefix)) return null
  const width = Math.round(Number(raw.width))
  const height = Math.round(Number(raw.height))
  if (!Number.isFinite(width) || width < 1 || !Number.isFinite(height) || height < 1) return null
  if (width > 30000 || height > 30000) return null
  let origin = ORIGINS.includes(raw.origin) ? raw.origin : 'original'
  let source = SOURCES.includes(raw.source) ? raw.source : 'upload'
  if (source === 'concept') origin = 'synthetic'
  if (origin === 'synthetic' && source !== 'concept') return null
  const now = new Date().toISOString()
  const originalWidth = Math.round(Number(raw.originalWidth) || width)
  const originalHeight = Math.round(Number(raw.originalHeight) || height)
  const bytes = Math.max(0, Math.round(Number(raw.bytes) || 0))
  const originalBytes = Math.max(0, Math.round(Number(raw.originalBytes) || bytes))
  const tags = Array.isArray(raw.tags)
    ? raw.tags
        .filter((t) => typeof t === 'string' && t.trim())
        .map((t) => t.trim().slice(0, 60))
        .slice(0, 12)
    : []
  const out = {
    id: raw.id,
    profileId: pid,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 200) : 'photo',
    dataUrl: raw.dataUrl,
    mime: raw.mime,
    width,
    height,
    bytes,
    originalBytes,
    originalWidth: originalWidth > 0 ? originalWidth : width,
    originalHeight: originalHeight > 0 ? originalHeight : height,
    optimized: !!raw.optimized,
    tags,
    origin,
    rightsConfirmed: !!raw.rightsConfirmed,
    reviewed: !!raw.reviewed,
    people: !!raw.people,
    sensitiveDetails: !!raw.sensitiveDetails,
    contactInfo: !!raw.contactInfo,
    overlay: !!raw.overlay,
    heavilyAltered: !!raw.heavilyAltered,
    source,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  }
  if (typeof raw.notes === 'string') out.notes = raw.notes.slice(0, 1000)
  return out
}
function normalizePhotos(photos) {
  const out = {}
  if (!isObj(photos)) return out
  Object.keys(photos).forEach(function (pid) {
    const list = photos[pid]
    if (!safeKey(pid) || !Array.isArray(list)) return
    const seen = new Set()
    const clean = []
    list.forEach(function (raw) {
      const asset = normalizePhotoAsset(raw, pid)
      if (!asset || seen.has(asset.id)) return
      seen.add(asset.id)
      clean.push(asset)
    })
    out[pid] = clean
  })
  return out
}
let storageOk = true
try {
  localStorage.getItem(STORAGE_KEY)
} catch (e) {
  storageOk = false
}

function makeStarterPlan() {
  const plan = {
    id: INITIAL_PLAN_META.id,
    monthKey: INITIAL_PLAN_META.monthKey,
    label: INITIAL_PLAN_META.label,
    shortLabel: INITIAL_PLAN_META.shortLabel,
    startDate: INITIAL_PLAN_META.startDate,
    endDate: INITIAL_PLAN_META.endDate,
    season: INITIAL_PLAN_META.season,
    source: 'starter',
    createdAt: INITIAL_PLAN_META.createdAt,
    posts: STARTER_POSTS.map(clonePost),
    used: {},
    drafts: {},
    visuals: {},
  }
  return plan
}
function normalizePlan(plan) {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.posts)) return null
  if (!plan.used || typeof plan.used !== 'object' || Array.isArray(plan.used)) plan.used = {}
  if (!plan.drafts || typeof plan.drafts !== 'object' || Array.isArray(plan.drafts)) plan.drafts = {}
  if (plan.visuals !== undefined) plan.visuals = normalizeVisuals(plan.visuals)
  plan.posts = plan.posts.map(clonePost)
  return plan
}
function normalizeFacts(facts) {
  const out = {}
  if (!facts || typeof facts !== 'object' || Array.isArray(facts)) return out
  Object.keys(facts).forEach(function (pid) {
    const list = facts[pid]
    if (!Array.isArray(list)) return
    out[pid] = list.filter(function (f) {
      return f && typeof f === 'object' && typeof f.id === 'string' && typeof f.value === 'string'
    })
  })
  return out
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (
        parsed &&
        parsed.plans &&
        typeof parsed.plans === 'object' &&
        parsed.currentPlanId &&
        parsed.plans[parsed.currentPlanId]
      ) {
        const plans = {}
        Object.keys(parsed.plans).forEach(function (id) {
          const p = normalizePlan(parsed.plans[id])
          if (p) plans[id] = p
        })
        if (!plans[INITIAL_PLAN_META.id]) plans[INITIAL_PLAN_META.id] = makeStarterPlan()
        if (Object.keys(plans).length) {
          const current = plans[parsed.currentPlanId] ? parsed.currentPlanId : Object.keys(plans)[0]
          const profiles =
            parsed.profiles && typeof parsed.profiles === 'object' && !Array.isArray(parsed.profiles)
              ? parsed.profiles
              : {}
          return {
            currentPlanId: current,
            plans: plans,
            profiles: profiles,
            facts: normalizeFacts(parsed.facts),
            photos: normalizePhotos(parsed.photos),
          }
        }
      }
    }
  } catch (e) {}
  const starter = makeStarterPlan()
  const fresh = { currentPlanId: starter.id, plans: {}, profiles: {}, facts: {}, photos: {} }
  fresh.plans[starter.id] = starter
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh))
  } catch (e) {
    storageOk = false
  }
  return fresh
}

function saveStore() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch (e) {
    storageOk = false
    const note = $('#autosaveText')
    if (note) note.textContent = 'Storage full. Back up plans to keep changes'
    const planSaved = $('#planSavedText')
    if (planSaved) planSaved.textContent = 'Storage unavailable in this browser'
  }
}

/** @type {import('../../core/types').Store} */
let store = loadStore()

function currentPlan() {
  return store.plans[store.currentPlanId]
}

function isUsed(id) {
  const plan = currentPlan()
  return !!(plan && plan.used && Object.prototype.hasOwnProperty.call(plan.used, id))
}

function countUsed(posts) {
  const plan = currentPlan()
  if (!plan) return 0
  return (posts || plan.posts).reduce(function (acc, p) {
    return acc + (plan.used[p.id] ? 1 : 0)
  }, 0)
}

export { store, storageOk, saveStore, currentPlan, isUsed, countUsed, makeStarterPlan }
