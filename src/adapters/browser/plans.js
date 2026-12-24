import catalog from '@catalog'
const { INITIAL_PLAN_META, STARTER_POSTS } = catalog
const STORAGE_KEY = 'gbp-local-v3-' + INITIAL_PLAN_META.id
const clonePost = (p) => structuredClone(p)
const $ = (selector) => document.querySelector(selector)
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
  }
  return plan
}
function normalizePlan(plan) {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.posts)) return null
  if (!plan.used || typeof plan.used !== 'object' || Array.isArray(plan.used)) plan.used = {}
  plan.posts = plan.posts.map(clonePost)
  return plan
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
          return { currentPlanId: current, plans: plans, profiles: profiles }
        }
      }
    }
  } catch (e) {}
  const starter = makeStarterPlan()
  const fresh = { currentPlanId: starter.id, plans: {}, profiles: {} }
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
    if (note) note.textContent = 'Back up plans to keep changes'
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
