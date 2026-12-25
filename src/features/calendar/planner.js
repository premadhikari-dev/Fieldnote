import { profileSetup } from '../profiles/setup'
import { renderDetails } from '../post-details/drawer'
import { createCaptions } from '../captions/controller'
import { createPhotos } from '../photos/controller'
import catalog from '@catalog'
import { createPlanner } from '../../core/planner/engine'
import {
  MONTH_NAMES,
  parseLocalDate,
  monthKeyOf,
  parseMonthKey,
  defaultNextMonthKey,
  monthNameOf,
  buildSlots,
  seasonForMonth,
} from '../../core/planner/dates'
import {
  store,
  storageOk,
  currentPlan,
  saveStore,
  countUsed,
  isUsed,
} from '../../adapters/browser/plans'
import { buildSiteLibrary } from '../profiles/library'
import { exportCsv as downloadCsv } from '../../adapters/csv/export'
import { download } from '../../adapters/browser/download'
const { CLIENTS, LIBRARY } = catalog
const engine = createPlanner(LIBRARY, getProfile, buildSiteLibrary)
const {
  planProfileIds,
  sortPlanPosts,
  unusedGenericPosts,
  previewNewCounts,
  previewRenewCounts,
  generateNewPlan,
  targetPlanId,
  libraryForProfile,
} = engine
const renewCurrentPlan = () => engine.renewCurrentPlan(currentPlan())
const exportCsv = () => downloadCsv({ currentPlan, filteredPosts, getProfile, toast })
let photos = null
export const hooks = { match: () => '', refresh: () => {}, record: () => {}, sessions: () => [] }
const CTA_META = {
  'Call now': { cls: 'call', icon: 'phone' },
  Book: { cls: 'book', icon: 'calendar' },
  'Learn more': { cls: 'learn', icon: 'arrow' },
  'Sign up': { cls: 'signup', icon: 'userplus' },
}

function getProfile(id) {
  if (store && store.profiles && store.profiles[id]) return store.profiles[id]
  if (CLIENTS[id]) return CLIENTS[id]
  return {
    name: id,
    tableName: id,
    short: id,
    badge: '',
    location: '',
    chipMeta: '',
    color: '#0f766e',
    soft: '#f0fdfa',
    ring: 'rgba(15,118,110,.18)',
    phone: '',
    site: '',
  }
}

const VARIATION_ORDER = [
  'Generic',
  'Tips',
  'Service Highlight',
  'Sale',
  'Discount',
  'Deal',
  'Seasonal',
  'Local Spotlight',
  'Event',
  'Case Study',
]
const INTENT_ORDER = ['Transactional', 'Commercial', 'Informational', 'Local', 'Event']
const RING_R = 50
const RING_C = 2 * Math.PI * RING_R

/* ============================================================
   ICONS
   ============================================================ */
const ICONS = {
  calendar:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  phone:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.1 9.9a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  arrow:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  userplus:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>',
  copy: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  link: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  check:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  external:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>',
  reset:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  close:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  grid: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  pin: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  info: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
  search:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>',
}

function icon(name, size) {
  size = size || 14
  const raw = ICONS[name] || ''
  return raw.replace('<svg ', '<svg width="' + size + '" height="' + size + '" ')
}

/* ============================================================
   HELPERS
   ============================================================ */
const $ = function (sel, root) {
  return (root || document).querySelector(sel)
}
const $$ = function (sel, root) {
  return Array.prototype.slice.call((root || document).querySelectorAll(sel))
}

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  })
}

function fmtDateLong(dateStr) {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(parseLocalDate(dateStr))
}

function fmtMonthDay(dateStr) {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(
    parseLocalDate(dateStr),
  )
}

function fmtWeekday(dateStr) {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(parseLocalDate(dateStr))
}

function fmtWeekdayLong(dateStr) {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(parseLocalDate(dateStr))
}

function fmtHeroDate(dateStr) {
  const d = parseLocalDate(dateStr)
  return fmtWeekday(dateStr) + ' ' + fmtMonthDay(dateStr) + ', ' + d.getFullYear()
}

function fmtRangeShort(startStr, endStr) {
  return (
    fmtWeekday(startStr) +
    ' ' +
    fmtMonthDay(startStr) +
    ' to ' +
    fmtWeekday(endStr) +
    ' ' +
    fmtMonthDay(endStr) +
    ', ' +
    parseLocalDate(endStr).getFullYear()
  )
}

function fmtUsedAt(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d)
}

function fmtUsedShort(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(d)
}

function currentYear() {
  return new Date().getFullYear()
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''
}

function prettyUrl(url) {
  try {
    const u = new URL(url)
    return u.hostname.replace(/^www\./, '') + (u.pathname === '/' ? '' : u.pathname.replace(/\/$/, ''))
  } catch (e) {
    return url
  }
}

function destLabel(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    if (/housecallpro\.com$/i.test(host)) return 'Housecall Pro'
    return host
  } catch (e) {
    return String(url).slice(0, 38)
  }
}

function clampText(text, max) {
  if (text.length <= max) return text
  return text.slice(0, max - 1).replace(/\s+$/, '') + '…'
}

function planPostById(id) {
  const plan = currentPlan()
  if (!plan) return null
  for (let i = 0; i < plan.posts.length; i++) {
    if (plan.posts[i].id === id) return plan.posts[i]
  }
  return null
}
/* ============================================================
   STATE AND FILTERS
   ============================================================ */
const state = {
  client: 'all',
  week: 'all',
  day: 'all',
  status: 'all',
  intent: 'all',
  variation: 'all',
  q: '',
}

let modalId = null
let lastFocus = null
let genState = null
let genLastFocus = null
let toastTimer = null
let activeView = 'start'

function hasActiveFilters() {
  return (
    state.client !== 'all' ||
    state.week !== 'all' ||
    state.day !== 'all' ||
    state.status !== 'all' ||
    state.intent !== 'all' ||
    state.variation !== 'all' ||
    state.q.trim() !== ''
  )
}

function filteredPosts() {
  const plan = currentPlan()
  const q = state.q.trim().toLowerCase()
  const weekNum = state.week === 'all' ? null : Number(state.week)
  return sortPlanPosts(plan.posts).filter(function (p) {
    if (state.client !== 'all' && p.profileId !== state.client) return false
    if (weekNum !== null && p.week !== weekNum) return false
    if (state.day !== 'all' && p.day !== state.day) return false
    if (state.intent !== 'all' && p.intent !== state.intent) return false
    if (state.variation !== 'all' && p.variation !== state.variation) return false
    const used = !!plan.used[p.id]
    if (state.status === 'unused' && used) return false
    if (state.status === 'used' && !used) return false
    if (state.status === 'unused-generic' && (used || p.recurrence !== 'Generic')) return false
    if (q) {
      const c = getProfile(p.profileId)
      const hay = [
        p.title,
        p.keyword,
        (p.secondary || []).join(' '),
        p.focus,
        p.trust,
        p.angle,
        p.visual,
        p.targetLabel,
        p.variation,
        p.intent,
        p.recurrence,
        p.tag,
        p.cta,
        c.name,
        c.badge,
        c.location,
        p.carriedFromLabel || '',
      ]
        .join(' ')
        .toLowerCase()
      if (hay.indexOf(q) === -1) return false
    }
    return true
  })
}

function resetFilterState() {
  state.client = 'all'
  state.week = 'all'
  state.day = 'all'
  state.status = 'all'
  state.intent = 'all'
  state.variation = 'all'
  state.q = ''
  const search = $('#searchInput')
  if (search) search.value = ''
  const day = $('#dayFilter')
  if (day) day.value = 'all'
  const status = $('#statusFilter')
  if (status) status.value = 'all'
  const intent = $('#intentFilter')
  if (intent) intent.value = 'all'
}

function clearFilters() {
  resetFilterState()
  render({ resetScroll: true })
  const search = $('#searchInput')
  if (search) search.focus()
}

/* ============================================================
   RENDER: HERO, PLAN BAR, CHIPS, FILTERS
   ============================================================ */
function initRing() {
  const fill = $('#ringFill')
  if (!fill) return
  fill.style.strokeDasharray = String(RING_C)
  fill.style.strokeDashoffset = String(RING_C)
}

function renderHero() {
  const plan = currentPlan()
  const total = plan.posts.length
  const used = countUsed(plan.posts)
  const remaining = total - used
  const pct = total ? used / total : 0
  const fill = $('#ringFill')
  if (fill) {
    fill.style.strokeDasharray = String(RING_C)
    fill.style.strokeDashoffset = String(RING_C * (1 - pct))
  }
  const num = $('#ringNum')
  if (num) num.textContent = String(used)
  const den = $('#ringDen')
  if (den) den.textContent = '/ ' + total
  const a11y = $('#ringA11y')
  if (a11y) a11y.textContent = used + ' of ' + total + ' posts used'
  const usedText = $('#heroUsedText')
  if (usedText) usedText.textContent = used + ' of ' + total + ' used'
  const rem = $('#heroRemaining')
  if (rem) rem.textContent = remaining === 0 ? 'All posts published' : remaining + ' left to publish'
  const auto = $('#autosaveText')
  if (auto) auto.textContent = storageOk ? 'Saved in this browser' : 'Export CSV to keep records'
  const range = $('#heroDateRange')
  if (range) range.textContent = fmtHeroDate(plan.startDate) + ' to ' + fmtHeroDate(plan.endDate)
  const postCount = $('#heroPostCount')
  if (postCount) postCount.textContent = total + ' GMB updates'
  const profileCount = planProfileIds(plan).length
  const profileChip = $('#heroProfileChip')
  if (profileChip) profileChip.textContent = profileCount + ' profile' + (profileCount === 1 ? '' : 's')
  const mix = $('#heroMixChip')
  if (mix) {
    const generic = plan.posts.filter(function (p) {
      return p.recurrence === 'Generic'
    }).length
    const seasonal = total - generic
    mix.textContent = generic + ' generic · ' + seasonal + ' seasonal'
  }
  const navCount = $('#navSheetCount')
  if (navCount) navCount.textContent = used + '/' + total
  const startCount = $('#startSheetCount')
  if (startCount) startCount.textContent = total + ' post' + (total === 1 ? '' : 's')
}

function usedCountForPlan(plan) {
  return plan.posts.reduce(function (acc, p) {
    return acc + (plan.used && plan.used[p.id] ? 1 : 0)
  }, 0)
}

function planSourceInfo(plan, profileCount) {
  if (plan.source === 'starter') {
    return profileCount > 1
      ? { label: 'Starter plan', cls: 'source-starter', title: 'Starter posting sheet' }
      : { label: 'Example plan', cls: 'source-starter', title: 'Example posting sheet' }
  }
  if (plan.source === 'manual')
    return { label: 'Manual profile', cls: 'source-manual', title: plan.siteLabel || plan.label }
  if (plan.source === 'site')
    return { label: 'Website plan', cls: 'source-site', title: plan.siteLabel || plan.label }
  return {
    label: 'Monthly plan',
    cls: 'source-monthly',
    title: plan.siteLabel || plan.label,
  }
}

function sortedSavedPlans() {
  const plans = Object.keys(store.plans).map(function (id) {
    return store.plans[id]
  })
  plans.sort(function (a, b) {
    const aStarter = a.source === 'starter' ? 1 : 0
    const bStarter = b.source === 'starter' ? 1 : 0
    if (aStarter !== bStarter) return aStarter - bStarter
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1
    if (a.startDate !== b.startDate) return a.startDate < b.startDate ? 1 : -1
    return a.id < b.id ? -1 : 1
  })
  return plans
}

function renderStartPlans() {
  const wrap = $('#startPlans')
  if (!wrap) return
  const plans = sortedSavedPlans()
  const countEl = $('#startPlanCount')
  if (countEl) countEl.textContent = plans.length + ' plan' + (plans.length === 1 ? '' : 's')
  if (!plans.length) {
    wrap.innerHTML =
      '<div class="plan-cards-empty">No saved plans yet. Enter a website above or add a profile manually to create your first month.</div>'
    return
  }
  wrap.innerHTML = plans
    .map(function (plan) {
      const pids = planProfileIds(plan)
      const total = plan.posts.length
      const used = usedCountForPlan(plan)
      const current = plan.id === store.currentPlanId
      const source = planSourceInfo(plan, pids.length)
      const pct = total ? (used / total) * 100 : 0
      const starter = plan.source === 'starter'
      const meta = starter
        ? fmtRangeShort(plan.startDate, plan.endDate)
        : plan.label + ' · ' + fmtMonthDay(plan.startDate) + ' to ' + fmtMonthDay(plan.endDate)
      const summary = captions ? captions.planSummary(plan) : null
      const photoSummary = photos ? photos.planSummary(plan) : null
      let facts = total + ' posts · ' + pids.length + ' profile' + (pids.length === 1 ? '' : 's')
      if (summary) {
        facts += ' · ' + summary.facts.approved + ' fact' + (summary.facts.approved === 1 ? '' : 's')
        if (summary.drafts.total)
          facts +=
            ' · ' +
            summary.drafts.approved +
            ' of ' +
            summary.drafts.total +
            ' caption' +
            (summary.drafts.total === 1 ? '' : 's') +
            ' approved'
      }
      if (photoSummary) {
        facts +=
          ' · ' +
          (photoSummary.total
            ? photoSummary.approved +
              ' of ' +
              photoSummary.total +
              ' photo' +
              (photoSummary.total === 1 ? '' : 's') +
              ' approved'
            : 'No photos planned')
        facts +=
          ' · ' + photoSummary.assets + ' photo' + (photoSummary.assets === 1 ? '' : 's') + ' in library'
      }
      const stateHtml = current
        ? '<span class="plan-card-state">' + icon('check', 13) + 'Current plan</span>'
        : '<span class="plan-card-state">Saved in this browser</span>'
      return (
        '<article class="plan-card' +
        (current ? ' is-current' : '') +
        '" data-plan-card="' +
        esc(plan.id) +
        '">' +
        '<div class="plan-card-top"><span class="source-pill ' +
        source.cls +
        '">' +
        esc(source.label) +
        '</span><span class="plan-card-used">' +
        used +
        ' of ' +
        total +
        ' used</span></div>' +
        '<h3 class="plan-card-title">' +
        esc(source.title) +
        '</h3>' +
        '<p class="plan-card-meta">' +
        esc(meta) +
        '</p>' +
        '<p class="plan-card-facts">' +
        esc(facts) +
        '</p>' +
        '<div class="plan-card-progress" role="presentation"><span style="width:' +
        pct.toFixed(1) +
        '%"></span></div>' +
        '<div class="plan-card-foot">' +
        stateHtml +
        '<div class="plan-card-actions">' +
        '<button type="button" class="btn btn-sm" data-facts-plan="' +
        esc(plan.id) +
        '">Facts' +
        (summary && summary.facts.pending ? ' · ' + summary.facts.pending : '') +
        '</button>' +
        '<button type="button" class="btn btn-sm" data-photo-plan="' +
        esc(plan.id) +
        '">Photos' +
        (photoSummary && photoSummary.total
          ? ' · ' + photoSummary.approved + '/' + photoSummary.total
          : '') +
        '</button>' +
        '<button type="button" class="btn btn-sm plan-card-open" data-open-plan="' +
        esc(plan.id) +
        '">Open posting sheet ' +
        icon('arrow', 13) +
        '</button></div></div>' +
        '</article>'
      )
    })
    .join('')
}

function planOptionLabel(plan) {
  if (plan.source === 'starter') return plan.label + ' (starter)'
  let label = plan.label + ' (' + fmtMonthDay(plan.startDate) + ' to ' + fmtMonthDay(plan.endDate) + ')'
  if (plan.siteLabel) label += ' · ' + plan.siteLabel
  return label
}

function renderPlanSelect() {
  const sel = $('#planSelect')
  if (!sel) return
  const plans = Object.keys(store.plans).map(function (id) {
    return store.plans[id]
  })
  plans.sort(function (a, b) {
    if (a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1
    return a.id < b.id ? -1 : 1
  })
  sel.innerHTML = plans
    .map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc(planOptionLabel(p)) + '</option>'
    })
    .join('')
  sel.value = store.currentPlanId
  const saved = $('#planSavedText')
  if (saved)
    saved.textContent = storageOk ? 'Plans saved locally' : 'Storage unavailable in this browser'
}

function renderChips() {
  const plan = currentPlan()
  const pids = planProfileIds(plan)
  const allUsed = countUsed(plan.posts)
  const chips = [
    {
      id: 'all',
      short: pids.length === 1 ? 'All posts' : 'All profiles',
      meta:
        pids.length + ' profile' + (pids.length === 1 ? '' : 's') + ' · ' + plan.posts.length + ' posts',
      color: '#0b1f33',
      soft: '#eef3f8',
      ring: 'rgba(11,31,51,.12)',
      total: plan.posts.length,
      used: allUsed,
    },
  ]
  pids.forEach(function (id) {
    const c = getProfile(id)
    const list = plan.posts.filter(function (p) {
      return p.profileId === id
    })
    chips.push({
      id: id,
      short: c.short,
      meta: c.chipMeta,
      color: c.color,
      soft: c.soft,
      ring: c.ring,
      total: list.length,
      used: countUsed(list),
    })
  })
  $('#chips').innerHTML = chips
    .map(function (ch) {
      const active = state.client === ch.id
      const pct = ch.total ? (ch.used / ch.total) * 100 : 0
      const style =
        '--chip-color:' + ch.color + ';--chip-soft:' + ch.soft + ';--chip-ring:' + ch.ring + ';'
      return (
        '' +
        '<button type="button" class="client-chip' +
        (active ? ' is-active' : '') +
        '" style="' +
        style +
        '" data-client="' +
        esc(ch.id) +
        '" aria-pressed="' +
        (active ? 'true' : 'false') +
        '">' +
        '<span class="chip-top">' +
        '<span class="chip-name">' +
        (ch.id === 'all' ? '' : '<span class="chip-dot" style="background:' + ch.color + '"></span>') +
        esc(ch.short) +
        '</span>' +
        '<span class="chip-count">' +
        ch.used +
        '/' +
        ch.total +
        '</span>' +
        '</span>' +
        '<span class="chip-meta">' +
        esc(ch.meta) +
        '</span>' +
        '<span class="chip-bar"><span style="width:' +
        pct.toFixed(1) +
        '%;background:' +
        ch.color +
        '"></span></span>' +
        '</button>'
      )
    })
    .join('')
}

function weekDateLabelFor(posts, week) {
  const dates = []
  posts.forEach(function (p) {
    if (p.week === week && dates.indexOf(p.date) === -1) dates.push(p.date)
  })
  dates.sort()
  if (dates.length < 2) return dates.map(fmtMonthDay).join('')
  const first = parseLocalDate(dates[0])
  const second = parseLocalDate(dates[dates.length - 1])
  if (first.getMonth() === second.getMonth() && first.getFullYear() === second.getFullYear()) {
    return fmtMonthDay(dates[0]).split(' ')[0] + ' ' + first.getDate() + ' & ' + second.getDate()
  }
  return fmtMonthDay(dates[0]) + ' & ' + fmtMonthDay(dates[dates.length - 1])
}

function renderWeekOptions() {
  const sel = $('#weekFilter')
  if (!sel) return
  const posts = currentPlan().posts
  const weeks = []
  posts.forEach(function (p) {
    if (weeks.indexOf(p.week) === -1) weeks.push(p.week)
  })
  weeks.sort(function (a, b) {
    return a - b
  })
  let html = '<option value="all">All weeks</option>'
  weeks.forEach(function (w) {
    html +=
      '<option value="' +
      w +
      '">Week ' +
      w +
      ' &middot; ' +
      esc(weekDateLabelFor(posts, w)) +
      '</option>'
  })
  sel.innerHTML = html
  if (state.week !== 'all' && weeks.indexOf(Number(state.week)) === -1) state.week = 'all'
  sel.value = state.week
}

function renderVariationOptions() {
  const sel = $('#variationFilter')
  if (!sel) return
  const posts = currentPlan().posts
  const found = []
  posts.forEach(function (p) {
    if (found.indexOf(p.variation) === -1) found.push(p.variation)
  })
  const ordered = VARIATION_ORDER.filter(function (v) {
    return found.indexOf(v) !== -1
  })
  found.forEach(function (v) {
    if (ordered.indexOf(v) === -1) ordered.push(v)
  })
  let html = '<option value="all">All variations</option>'
  ordered.forEach(function (v) {
    html += '<option value="' + esc(v) + '">' + esc(v) + '</option>'
  })
  sel.innerHTML = html
  if (state.variation !== 'all' && ordered.indexOf(state.variation) === -1) state.variation = 'all'
  sel.value = state.variation
}

function renderResult(visible) {
  const plan = currentPlan()
  const result = $('#resultCount')
  if (result)
    result.innerHTML =
      'Showing <strong>' + visible.length + '</strong> of ' + plan.posts.length + ' posts'
  const wrap = $('#rolloverWrap')
  if (wrap) {
    const rollover = unusedGenericPosts(plan).length
    if (rollover > 0) {
      wrap.innerHTML =
        '<span class="rollover-hint">' +
        rollover +
        ' unused generic post' +
        (rollover === 1 ? '' : 's') +
        ' can roll into next month</span> <button type="button" class="link-btn" id="rolloverLink">Generate next month</button>'
    } else {
      wrap.innerHTML = ''
    }
  }
  const clearBtn = $('#clearFilters')
  if (clearBtn) clearBtn.hidden = !hasActiveFilters()
}

/* ============================================================
   RENDER: TABLE
   ============================================================ */
function weekRow(week, count, used) {
  const num = Number(week)
  return (
    '' +
    '<tr class="group-week" data-week="' +
    num +
    '">' +
    '<td colspan="7">' +
    '<div class="group-inner">' +
    '<span class="week-label">Week ' +
    num +
    '</span>' +
    '<span class="week-range">' +
    esc(weekDateLabelFor(currentPlan().posts, num)) +
    '</span>' +
    '<span class="week-count">' +
    count +
    ' post' +
    (count === 1 ? '' : 's') +
    ' · ' +
    used +
    ' of ' +
    count +
    ' used</span>' +
    '</div>' +
    '</td>' +
    '</tr>'
  )
}

function dateRow(date, week, count, used) {
  return (
    '' +
    '<tr class="group-date" data-date="' +
    esc(date) +
    '">' +
    '<td colspan="7">' +
    '<div class="group-inner">' +
    '<span class="day-pill">' +
    esc(fmtWeekdayLong(date)) +
    '</span>' +
    '<span class="date-label">' +
    esc(fmtDateLong(date)) +
    '</span>' +
    '<span class="date-week">Week ' +
    week +
    '</span>' +
    '<span class="date-count">' +
    count +
    ' post' +
    (count === 1 ? '' : 's') +
    ' · ' +
    used +
    ' of ' +
    count +
    ' used</span>' +
    '</div>' +
    '</td>' +
    '</tr>'
  )
}

function clientCell(r) {
  const c = getProfile(r.profileId)
  return (
    '' +
    '<td class="cell-client">' +
    '<div class="client-line"><span class="client-dot"></span><span class="client-name">' +
    esc(c.tableName) +
    '</span></div>' +
    (c.badge ? '<span class="profile-badge">' + esc(c.badge) + '</span>' : '') +
    '<span class="client-loc">' +
    esc(c.location) +
    '</span>' +
    '</td>'
  )
}

function pillRow(r) {
  const carried = r.carriedOver
    ? '<span class="pill pill-carried" title="Carried over from ' +
      esc(r.carriedFromLabel || 'an earlier plan') +
      '">Carried over</span>'
    : ''
  const recClass = r.recurrence === 'Generic' ? 'rec-generic' : 'rec-seasonal'
  return (
    '' +
    '<div class="pill-row">' +
    '<span class="pill pill-variation">' +
    esc(r.variation) +
    '</span>' +
    '<span class="pill pill-intent intent-' +
    esc(String(r.intent).toLowerCase()) +
    '">' +
    esc(r.intent) +
    '</span>' +
    '<span class="pill pill-rec ' +
    recClass +
    '" title="' +
    (r.recurrence === 'Generic'
      ? 'Generic posts can roll into another month when unused.'
      : 'Seasonal posts stay with their season.') +
    '">' +
    esc(r.recurrence) +
    '</span>' +
    carried +
    '</div>'
  )
}

function targetCell(r) {
  const micro = r.cta === 'Call now' ? 'Reference page' : r.ctaUrl !== r.targetUrl ? 'Content page' : ''
  return (
    '' +
    '<td class="cell-target">' +
    '<div class="target-wrap">' +
    '<a class="page-link" href="' +
    esc(r.targetUrl) +
    '" target="_blank" rel="noopener noreferrer" title="' +
    esc(r.targetUrl) +
    '">' +
    '<span class="page-label">' +
    icon('external', 12) +
    '<span>' +
    esc(r.targetLabel) +
    '</span></span>' +
    '<span class="page-host">' +
    esc(prettyUrl(r.targetUrl)) +
    '</span>' +
    '</a>' +
    '<div class="target-actions">' +
    (micro ? '<span class="micro-tag">' + micro + '</span>' : '') +
    '<button type="button" class="copy-url-btn" data-copy-url="' +
    esc(r.id) +
    '" title="Copy target page URL" aria-label="Copy target page URL for ' +
    esc(r.title) +
    '">' +
    icon('copy', 11) +
    'Copy URL</button>' +
    '</div>' +
    '</div>' +
    '</td>'
  )
}

function ctaCell(r) {
  const c = getProfile(r.profileId)
  const meta = CTA_META[r.cta] || { cls: 'learn', icon: 'arrow' }
  let dest = ''
  if (r.cta === 'Call now') {
    dest =
      '<span class="cta-dest is-phone" title="Dials the verified phone on this profile">' +
      icon('phone', 11) +
      '<span class="dest-text">Dials profile phone<br><strong>' +
      esc(c.phone) +
      '</strong></span></span>'
  } else {
    dest =
      '<a class="cta-dest" href="' +
      esc(r.ctaUrl) +
      '" target="_blank" rel="noopener noreferrer" title="' +
      esc(r.ctaUrl) +
      '">' +
      icon('external', 11) +
      '<span class="dest-text">' +
      esc(destLabel(r.ctaUrl)) +
      '</span></a>'
  }
  return (
    '' +
    '<td class="cell-cta">' +
    '<span class="cta-badge cta-' +
    meta.cls +
    '">' +
    icon(meta.icon, 13) +
    esc(r.cta) +
    '</span>' +
    dest +
    '</td>'
  )
}

function contextCell(r) {
  const secs = (r.secondary || [])
    .map(function (s) {
      return '<span class="kw-chip">' + esc(s) + '</span>'
    })
    .join('')
  return (
    '' +
    '<td class="cell-ctx">' +
    '<div class="ctx-row"><span class="ctx-k">Focus</span><div class="ctx-v ctx-focus">' +
    esc(r.focus) +
    '</div></div>' +
    '<div class="ctx-row"><span class="ctx-k" title="Local trust signal">Local trust</span><div class="ctx-v">' +
    esc(r.trust) +
    '</div></div>' +
    '<div class="ctx-row"><span class="ctx-k" title="Secondary keywords">Secondary</span><div class="ctx-v"><div class="kw-chips">' +
    secs +
    '</div></div></div>' +
    '<div class="ctx-row"><span class="ctx-k" title="Post angle and context">Angle</span><div class="ctx-v ctx-angle">' +
    esc(r.angle) +
    '</div></div>' +
    '</td>'
  )
}

function postRow(r) {
  const c = getProfile(r.profileId)
  const used = isUsed(r.id)
  const usedAt = used ? currentPlan().used[r.id] : ''
  const captionDraft = currentPlan().drafts ? currentPlan().drafts[r.id] : null
  const photoSummary = photos ? photos.summaryFor(r.id, currentPlan().id) : null
  const style = '--row-accent:' + c.color + ';--row-soft:' + c.soft + ';'
  return (
    '' +
    '<tr class="post-row' +
    (used ? ' is-used' : '') +
    '" data-id="' +
    esc(r.id) +
    '" style="' +
    style +
    '">' +
    '<td class="cell-used">' +
    '<label class="used-toggle" title="' +
    (used ? 'Mark as not used' : 'Mark as used') +
    '">' +
    '<input type="checkbox" class="used-check" data-id="' +
    esc(r.id) +
    '"' +
    (used ? ' checked' : '') +
    ' aria-label="Mark ' +
    esc(r.title) +
    ' as ' +
    (used ? 'not used' : 'used') +
    '">' +
    '<span class="used-label">' +
    (used ? 'Used' : 'Not used') +
    '</span>' +
    (used && usedAt ? '<span class="used-date">' + esc(fmtUsedShort(usedAt)) + '</span>' : '') +
    '</label>' +
    '</td>' +
    clientCell(r) +
    '<td class="cell-title">' +
    pillRow(r) +
    hooks.match(r) +
    '<div class="post-title">' +
    esc(r.title) +
    '</div>' +
    '<div class="row-detail-links">' +
    '<button type="button" class="details-btn" data-details="' +
    esc(r.id) +
    '">Full context + visual &rarr;</button>' +
    '<button type="button" class="caption-link' +
    (captionDraft ? (captionDraft.status === 'approved' ? ' is-approved' : ' is-draft') : '') +
    '" data-caption-open="' +
    esc(r.id) +
    '">' +
    (captionDraft
      ? captionDraft.status === 'approved'
        ? 'Caption approved'
        : 'Caption draft'
      : 'Write caption') +
    ' &rarr;</button>' +
    (photoSummary
      ? '<button type="button" class="photo-link' +
        (photoSummary.tone || '') +
        '" data-photo-open="' +
        esc(r.id) +
        '"' +
        (photoSummary.hasPhoto ? ' data-photo-mode="change"' : '') +
        '>' +
        esc(photoSummary.hasPhoto ? photoSummary.label : 'Add photo') +
        ' &rarr;</button>'
      : '') +
    '</div>' +
    '</td>' +
    '<td class="cell-keyword">' +
    '<span class="kw-primary">' +
    esc(r.keyword) +
    '</span>' +
    '<div class="kw-secondary">' +
    (r.secondary || [])
      .map(function (s) {
        return '<span>' + esc(s) + '</span>'
      })
      .join('') +
    '</div>' +
    '</td>' +
    targetCell(r) +
    ctaCell(r) +
    contextCell(r) +
    '</tr>'
  )
}

function renderTable(visible) {
  const tbody = $('#sheetBody')
  if (!visible.length) {
    tbody.innerHTML =
      '' +
      '<tr><td colspan="7">' +
      '<div class="empty">' +
      icon('search', 36) +
      '<h3>No posts match these filters</h3>' +
      '<p>Try a different profile, week, intent, variation, or status, or clear the filters to see the full month again.</p>' +
      '</div>' +
      '</td></tr>'
    return
  }
  let html = ''
  let currentWeek = null
  let currentDate = null
  visible.forEach(function (r) {
    if (r.week !== currentWeek) {
      currentWeek = r.week
      currentDate = null
      const weekPosts = visible.filter(function (x) {
        return x.week === r.week
      })
      html += weekRow(r.week, weekPosts.length, countUsed(weekPosts))
    }
    if (r.date !== currentDate) {
      currentDate = r.date
      const dayPosts = visible.filter(function (x) {
        return x.date === r.date
      })
      html += dateRow(r.date, r.week, dayPosts.length, countUsed(dayPosts))
    }
    html += postRow(r)
  })
  tbody.innerHTML = html
}

function render(opts) {
  opts = opts || {}
  const wrap = $('#sheetWrap')
  const prevScroll = wrap ? wrap.scrollTop : 0
  renderHero()
  renderStartPlans()
  if (captions) captions.refreshIndicators()
  if (photos) photos.refreshIndicators()
  renderPlanSelect()
  renderChips()
  renderWeekOptions()
  renderVariationOptions()
  const visible = filteredPosts()
  renderTable(visible)
  renderResult(visible)
  hooks.refresh()
  if (wrap) wrap.scrollTop = opts.resetScroll ? 0 : prevScroll
  if (opts.focusCheckbox) {
    const cb = document.querySelector('.used-check[data-id="' + opts.focusCheckbox + '"]')
    if (cb) cb.focus({ preventScroll: true })
  }
}

/* ============================================================
   VIEW NAVIGATION
   ============================================================ */
function setView(view, opts) {
  opts = opts || {}
  activeView = view === 'sheet' ? 'sheet' : 'start'
  const start = $('#startView')
  const sheet = $('#sheetView')
  if (start) start.hidden = activeView !== 'start'
  if (sheet) sheet.hidden = activeView !== 'sheet'
  $$('.app-tab').forEach(function (tab) {
    const on = tab.getAttribute('data-view') === activeView
    tab.classList.toggle('is-active', on)
    if (on) tab.setAttribute('aria-current', 'page')
    else tab.removeAttribute('aria-current')
  })
  if (activeView === 'start') renderStartPlans()
  if (opts.scrollTop) window.scrollTo(0, 0)
  if (opts.focusStart) {
    const input = $('#startSiteInput')
    if (input) input.focus({ preventScroll: true })
  }
}

function goToView(view) {
  const next = view === 'sheet' ? 'sheet' : 'start'
  if (next === activeView) return
  setView(next, { scrollTop: true })
  if (next === 'sheet') render()
}

function openPlanFromStart(id) {
  const plan = store.plans[id]
  if (!plan) return
  const changed = id !== store.currentPlanId
  if (changed) {
    store.currentPlanId = id
    saveStore()
  }
  resetFilterState()
  setView('sheet', { scrollTop: true })
  render({ resetScroll: true })
  if (changed) toast('Opened ' + (plan.siteLabel || plan.label) + '.')
}

function afterSitePlanCreated() {
  resetFilterState()
  setView('sheet', { scrollTop: true })
  render({ resetScroll: true })
}

/* ============================================================
   USED STATE
   ============================================================ */
function setUsed(id, used, opts) {
  opts = opts || {}
  const plan = currentPlan()
  if (used) plan.used[id] = new Date().toISOString()
  else delete plan.used[id]
  saveStore()
  render({ focusCheckbox: opts.focusCheckbox ? id : null })
  if (modalId === id) {
    renderModal()
    if (opts.focusModalToggle) {
      const btn = $('#modalToggleBtn')
      if (btn) btn.focus({ preventScroll: true })
    }
  }
}

/* ============================================================
   POST DETAILS DRAWER
   ============================================================ */
function renderModal() {
  const plan = currentPlan()
  renderDetails({
    modalId,
    planPostById,
    getProfile,
    CTA_META,
    esc,
    icon,
    fmtMonthDay,
    fmtDateLong,
    fmtUsedAt,
    destLabel,
    $,
    draft: modalId && plan.drafts ? plan.drafts[modalId] : null,
    photo: modalId && photos ? photos.summaryFor(modalId, plan.id) : null,
  })
}
function openModal(id) {
  modalId = id
  lastFocus = document.activeElement
  renderModal()
  const modal = $('#modal')
  modal.classList.add('is-open')
  modal.setAttribute('aria-hidden', 'false')
  syncBodyLock()
  window.setTimeout(function () {
    const closeBtn = $('#modalClose')
    if (closeBtn) closeBtn.focus()
  }, 60)
}

function closeModal() {
  const modal = $('#modal')
  if (!modal) return
  modal.classList.remove('is-open')
  modal.setAttribute('aria-hidden', 'true')
  modalId = null
  syncBodyLock()
  if (lastFocus && typeof lastFocus.focus === 'function' && document.contains(lastFocus)) {
    lastFocus.focus({ preventScroll: true })
  }
  lastFocus = null
}

function trapFocus(e, root) {
  if (e.key !== 'Tab') return
  const focusables = $$('button, a[href], input, select, textarea', root).filter(function (el) {
    return !el.disabled && el.offsetParent !== null
  })
  if (!focusables.length) return
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}

function syncBodyLock() {
  document.body.classList.toggle(
    'modal-open',
    !!(
      modalId ||
      genState ||
      setup.isOpen() ||
      (captions && captions.isOpen()) ||
      (photos && photos.isOpen())
    ),
  )
}

/* ============================================================
   TOAST AND CLIPBOARD
   ============================================================ */
function toast(message) {
  const el = $('#toast')
  const txt = $('#toastText')
  if (!el || !txt) return
  txt.textContent = message
  el.classList.add('is-visible')
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(function () {
    el.classList.remove('is-visible')
  }, 2800)
}

function legacyCopy(text) {
  let ok = false
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '-1000px'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    ta.setSelectionRange(0, text.length)
    ok = document.execCommand('copy')
    document.body.removeChild(ta)
  } catch (e) {
    ok = false
  }
  return ok
}

async function copyText(text, successMessage) {
  let ok = false
  const onFile = window.location.protocol === 'file:'
  if (onFile || !navigator.clipboard) {
    ok = legacyCopy(text)
    if (!ok && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text)
        ok = true
      } catch (e) {
        ok = false
      }
    }
  } else {
    try {
      await navigator.clipboard.writeText(text)
      ok = true
    } catch (e) {
      ok = legacyCopy(text)
    }
  }
  toast(ok ? successMessage : 'Copy blocked by this browser. Open Full context and copy the URL there.')
}

function genYearRange(includeYear) {
  const y = currentYear()
  let min = Math.min(2025, y - 1, includeYear)
  let max = Math.max(2032, y + 4, includeYear)
  const years = []
  for (let i = min; i <= max; i++) years.push(i)
  return years
}

function openGenerator(mode) {
  const plan = currentPlan()
  genLastFocus = document.activeElement
  if (mode === 'new') {
    const nk = defaultNextMonthKey(plan)
    const parsed = parseMonthKey(nk)
    genState = {
      mode: 'new',
      month: parsed.month,
      year: parsed.year,
      carrySelected: new Set(
        unusedGenericPosts(plan).map(function (p) {
          return p.id
        }),
      ),
    }
  } else {
    genState = { mode: 'renew' }
  }
  renderGenerator()
  const gm = $('#genModal')
  gm.classList.add('is-open')
  gm.setAttribute('aria-hidden', 'false')
  syncBodyLock()
  window.setTimeout(function () {
    const focusEl = $('#genBody select') || $('#genBody input') || $('#genBody button') || $('#genClose')
    if (focusEl) focusEl.focus()
  }, 80)
}

function closeGenerator() {
  const gm = $('#genModal')
  if (!gm) return
  gm.classList.remove('is-open')
  gm.setAttribute('aria-hidden', 'true')
  genState = null
  syncBodyLock()
  if (genLastFocus && typeof genLastFocus.focus === 'function' && document.contains(genLastFocus)) {
    genLastFocus.focus({ preventScroll: true })
  }
  genLastFocus = null
}

function renderGenerator() {
  if (!genState) return
  const plan = currentPlan()
  const kicker = $('#genKicker')
  const title = $('#genTitle')
  const body = $('#genBody')
  if (!body) return

  if (genState.mode === 'new') {
    kicker.textContent = 'Monthly renewal'
    title.textContent = 'Generate a new month'
    const candidates = unusedGenericPosts(plan)
    const years = genYearRange(genState.year)
    const monthOpts = MONTH_NAMES.map(function (m, i) {
      return (
        '<option value="' +
        (i + 1) +
        '"' +
        (genState.month === i + 1 ? ' selected' : '') +
        '>' +
        m +
        '</option>'
      )
    }).join('')
    const yearOpts = years
      .map(function (y) {
        return (
          '<option value="' + y + '"' + (genState.year === y ? ' selected' : '') + '>' + y + '</option>'
        )
      })
      .join('')

    const newPids = planProfileIds(plan)
    const newProfileCount = newPids.length
    const newPostCount = newProfileCount * 8
    let carryHtml = ''
    if (candidates.length) {
      const groups = newPids
        .map(function (pid) {
          return {
            pid: pid,
            list: candidates.filter(function (p) {
              return p.profileId === pid
            }),
          }
        })
        .filter(function (g) {
          return g.list.length
        })
      carryHtml =
        '' +
        '<div class="gen-carry-head">' +
        '<h3 class="gen-carry-title">' +
        icon('reset', 14) +
        'Unused generic posts from ' +
        esc(plan.label) +
        '</h3>' +
        '<div class="gen-carry-actions">' +
        '<label class="gen-check-all"><input type="checkbox" id="genSelectAll" checked> Select all</label>' +
        '<button type="button" class="link-btn" data-gen-action="clear">Clear</button>' +
        '</div>' +
        '</div>' +
        '<div class="gen-carry-list">' +
        groups
          .map(function (g) {
            const c = getProfile(g.pid)
            return (
              '' +
              '<div class="gen-carry-group">' +
              '<div class="gen-carry-group-title"><span class="chip-dot" style="background:' +
              c.color +
              '"></span><span>' +
              esc(c.tableName) +
              (c.badge ? ' · ' + esc(c.badge) : '') +
              '</span><span>' +
              g.list.length +
              ' unused generic</span></div>' +
              g.list
                .map(function (p) {
                  return (
                    '' +
                    '<label class="gen-carry-item">' +
                    '<input type="checkbox" class="carry-check" data-carry-id="' +
                    esc(p.id) +
                    '" checked>' +
                    '<span class="gen-carry-text">' +
                    '<span class="gen-carry-name">' +
                    esc(p.title) +
                    '</span>' +
                    '<span class="gen-carry-meta">' +
                    '<span class="pill pill-variation">' +
                    esc(p.variation) +
                    '</span>' +
                    '<span class="pill pill-intent intent-' +
                    esc(String(p.intent).toLowerCase()) +
                    '">' +
                    esc(p.intent) +
                    '</span>' +
                    '<span>' +
                    esc((p.day === 'Mon' ? 'Mon' : 'Thu') + ', ' + fmtMonthDay(p.date)) +
                    '</span>' +
                    '</span>' +
                    '</span>' +
                    '</label>'
                  )
                })
                .join('') +
              '</div>'
            )
          })
          .join('') +
        '</div>'
    } else {
      carryHtml =
        '<div class="gen-empty">No unused generic posts in ' +
        esc(plan.label) +
        '. The new month will be filled with fresh generic and seasonal posts for the profiles in this plan.</div>'
    }

    body.innerHTML =
      '' +
      '<p class="gen-intro">Build a fresh 4-week plan with ' +
      newPostCount +
      ' posts for ' +
      newProfileCount +
      ' profile' +
      (newProfileCount === 1 ? '' : 's') +
      '. Every profile gets 8 posts, one for each Monday and Thursday slot. The generator balances transactional, commercial, informational, local, and event intents, then mixes generic and seasonal variations for the month you choose.</p>' +
      '<div class="gen-panel">' +
      '<div class="gen-row">' +
      '<label for="genMonthSelect">Month</label>' +
      '<div class="select-wrap"><select id="genMonthSelect">' +
      monthOpts +
      '</select></div>' +
      '<label for="genYearSelect">Year</label>' +
      '<div class="select-wrap"><select id="genYearSelect">' +
      yearOpts +
      '</select></div>' +
      '</div>' +
      '<div class="gen-month-preview" id="genMonthPreview"></div>' +
      '<div class="gen-warn" id="genExistingWarn" hidden></div>' +
      '</div>' +
      '<div class="gen-panel">' +
      '<h3 class="gen-carry-title" style="margin-bottom:8px">' +
      icon('info', 14) +
      'Carryover suggestions</h3>' +
      '<p class="gen-note" style="margin-top:0;margin-bottom:10px">These posts were not marked Used and are generic, so they can run again in another month. Uncheck any you do not want to carry over. Seasonal posts stay with their season.</p>' +
      carryHtml +
      '</div>' +
      '<div class="gen-summary" id="genSummary"></div>' +
      '<p class="gen-note">Carryovers keep their title and context. Seasonal posts use the target month in their wording. Used marks start fresh for the new plan, and every existing saved plan stays available in the plan switcher.</p>' +
      '<div class="gen-foot">' +
      '<span class="gen-foot-note">New plan saves in this browser.</span>' +
      '<button type="button" class="btn" data-gen-action="cancel">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="genSubmitBtn"></button>' +
      '</div>'
    updateGenMonthPreview()
  } else {
    kicker.textContent = 'Current plan'
    title.textContent = 'Renew unused posts'
    const counts = previewRenewCounts(plan)
    body.innerHTML =
      '' +
      '<p class="gen-intro">Refresh every post that is not marked Used in <strong>' +
      esc(plan.label) +
      '</strong>. Posts marked Used stay exactly where they are, with their dates, titles, and used marks. Unused slots get new seasonal and generic materials for the same dates and profiles.</p>' +
      '<div class="gen-summary">' +
      '<div class="gen-stat"><strong>' +
      counts.kept +
      '</strong><span>used posts stay</span></div>' +
      '<div class="gen-stat"><strong>' +
      counts.refreshed +
      '</strong><span>unused posts refreshed</span></div>' +
      '<div class="gen-stat"><strong>' +
      counts.seasonal +
      '</strong><span>seasonal posts</span></div>' +
      '<div class="gen-stat"><strong>' +
      counts.generic +
      '</strong><span>new generic posts</span></div>' +
      '</div>' +
      '<div class="gen-panel" style="margin-top:12px">' +
      '<h3 class="gen-carry-title" style="margin-bottom:7px">' +
      icon('info', 14) +
      'What changes</h3>' +
      '<p class="gen-note" style="margin:0">' +
      (counts.refreshed
        ? 'Unused posts are replaced with fresh posts from the content library, with a mix of intents and variations. Used posts are never changed. Carryover suggestions are for the next month.'
        : 'Every post in this plan is marked Used, so there is nothing to renew. Switch to another month or generate a new month instead.') +
      '</p>' +
      '</div>' +
      '<div class="gen-foot">' +
      '<span class="gen-foot-note">' +
      (counts.refreshed ? 'This keeps all used posts and their marks.' : 'No unused posts to refresh.') +
      '</span>' +
      '<button type="button" class="btn" data-gen-action="cancel">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="genSubmitBtn"' +
      (counts.refreshed ? '' : ' disabled') +
      '>Renew unused posts</button>' +
      '</div>'
  }
}

function updateGenMonthPreview() {
  if (!genState || genState.mode !== 'new') return
  const mSel = $('#genMonthSelect')
  const ySel = $('#genYearSelect')
  if (!mSel || !ySel) return
  genState.month = Number(mSel.value)
  genState.year = Number(ySel.value)
  const baseMonthKey = monthKeyOf(genState.year, genState.month)
  const key = targetPlanId(baseMonthKey, planProfileIds(currentPlan()))
  const slots = buildSlots(genState.year, genState.month)
  const season = seasonForMonth(genState.month)
  const preview = $('#genMonthPreview')
  if (preview) {
    preview.innerHTML =
      icon('calendar', 14) +
      '<span>4 weeks: ' +
      esc(fmtRangeShort(slots[0].date, slots[7].date)) +
      ' &middot; Season: ' +
      esc(capitalize(season)) +
      '</span>'
  }
  const warn = $('#genExistingWarn')
  const existing = store.plans[key]
  if (warn) {
    if (existing) {
      warn.hidden = false
      warn.className = 'gen-warn' + (key === store.currentPlanId ? ' is-current' : '')
      warn.innerHTML =
        icon('info', 14) +
        '<span>' +
        (key === store.currentPlanId
          ? 'This is the plan you are viewing. Generating will replace it and clear its used marks.'
          : 'A saved plan already exists for ' +
            esc(existing.label) +
            '. Generating will replace it and clear its used marks.') +
        '</span>'
    } else {
      warn.hidden = true
      warn.className = 'gen-warn'
      warn.innerHTML = ''
    }
  }
  updateGenSummary()
}

function updateGenSummary() {
  if (!genState || genState.mode !== 'new') return
  const boxes = $$('#genBody [data-carry-id]')
  const selected = new Set()
  boxes.forEach(function (el) {
    if (el.checked) selected.add(el.getAttribute('data-carry-id'))
  })
  genState.carrySelected = selected
  const counts = previewNewCounts(selected, currentPlan())
  const sum = $('#genSummary')
  if (sum) {
    sum.innerHTML =
      '' +
      '<div class="gen-stat"><strong>' +
      counts.total +
      '</strong><span>posts total</span></div>' +
      '<div class="gen-stat"><strong>' +
      counts.carry +
      '</strong><span>carryovers</span></div>' +
      '<div class="gen-stat"><strong>' +
      counts.seasonal +
      '</strong><span>seasonal posts</span></div>' +
      '<div class="gen-stat"><strong>' +
      counts.generic +
      '</strong><span>new generic posts</span></div>'
  }
  const master = $('#genSelectAll')
  if (master) {
    master.checked = boxes.length > 0 && selected.size === boxes.length
    master.indeterminate = selected.size > 0 && selected.size < boxes.length
  }
  const btn = $('#genSubmitBtn')
  if (btn) {
    const key = targetPlanId(monthKeyOf(genState.year, genState.month), planProfileIds(currentPlan()))
    const existing = store.plans[key]
    const label = monthNameOf(genState.month) + ' ' + genState.year
    btn.textContent = existing ? 'Replace ' + label + ' plan' : 'Generate ' + label + ' plan'
  }
}

function handleGeneratorSubmit() {
  if (!genState) return
  if (genState.mode === 'renew') {
    const result = renewCurrentPlan()
    if (!result.refreshed) return
    saveStore()
    closeGenerator()
    resetFilterState()
    render({ resetScroll: true })
    toast(
      'Refreshed ' +
        result.refreshed +
        ' unused post' +
        (result.refreshed === 1 ? '' : 's') +
        '. ' +
        result.kept +
        ' used post' +
        (result.kept === 1 ? '' : 's') +
        ' stayed in place.',
    )
    return
  }
  const planKey = monthKeyOf(genState.year, genState.month)
  const targetLabel = monthNameOf(genState.month) + ' ' + genState.year
  const targetKey = targetPlanId(planKey, planProfileIds(currentPlan()))
  if (store.plans[targetKey]) {
    const ok = window.confirm(
      'A saved plan already exists for ' +
        targetLabel +
        '. Replacing it will clear its used marks. Continue?',
    )
    if (!ok) return
  }
  const source = currentPlan()
  const plan = generateNewPlan(planKey, genState.carrySelected, source)
  store.plans[plan.id] = plan
  store.currentPlanId = plan.id
  saveStore()
  closeGenerator()
  resetFilterState()
  render({ resetScroll: true })
  const carried = plan.posts.filter(function (p) {
    return p.carriedOver
  }).length
  const fresh = plan.posts.length - carried
  toast(
    plan.label +
      ' plan created with ' +
      carried +
      ' carryover' +
      (carried === 1 ? '' : 's') +
      ' and ' +
      fresh +
      ' fresh post' +
      (fresh === 1 ? '' : 's') +
      '.',
  )
}

/* ============================================================
   SITE ANALYZER AND SITE PLAN GENERATOR
   ============================================================ */
const setup = profileSetup({
  $,
  $$,
  icon,
  esc,
  prettyUrl,
  fmtRangeShort,
  genYearRange,
  syncBodyLock,
  trapFocus,
  toast,
  generateNewPlan,
  targetPlanId,
  afterPlanCreated: afterSitePlanCreated,
})

const captions = createCaptions({
  $,
  $$,
  esc,
  icon,
  toast,
  copyText,
  download,
  store,
  saveStore,
  currentPlan,
  getProfile,
  libraryForProfile: engine.libraryForProfile,
  CTA_META,
  destLabel,
  prettyUrl,
  fmtDateLong,
  hooks,
  onChange: function () {
    render()
  },
  closeDrawer: closeModal,
  syncBodyLock,
  trapFocus,
  selected: function () {
    return state.client
  },
})

photos = createPhotos({
  $,
  esc,
  icon,
  toast,
  store,
  saveStore,
  currentPlan,
  getProfile,
  onChange: function () {
    render()
  },
  closeDrawer: closeModal,
  syncBodyLock,
  trapFocus,
  selected: function () {
    return state.client
  },
})

function resetProgress() {
  const plan = currentPlan()
  const usedCount = countUsed(plan.posts)
  if (usedCount === 0) {
    toast('No used marks to reset in this plan.')
    return
  }
  const ok = window.confirm(
    'Reset all ' +
      usedCount +
      ' used mark' +
      (usedCount === 1 ? '' : 's') +
      ' in ' +
      plan.label +
      '? All posts and plans stay saved.',
  )
  if (!ok) return
  plan.used = {}
  saveStore()
  render()
  toast('Used marks cleared for ' + plan.label + '.')
}

function switchPlan(id) {
  if (!store.plans[id] || id === store.currentPlanId) return
  store.currentPlanId = id
  saveStore()
  resetFilterState()
  render({ resetScroll: true })
  toast('Switched to ' + currentPlan().label + '.')
}

/* ============================================================
   EVENT BINDINGS
   ============================================================ */
function bindEvents() {
  $$('.app-tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      goToView(tab.getAttribute('data-view'))
    })
  })
  $$('[data-goto-view]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      goToView(btn.getAttribute('data-goto-view'))
    })
  })

  const startForm = $('#startSiteForm')
  const startInput = $('#startSiteInput')
  const startError = $('#startSiteError')
  if (startForm && startInput) {
    startInput.addEventListener('input', function () {
      if (!startError) return
      startError.hidden = true
      startError.textContent = ''
    })
    startForm.addEventListener('submit', function (e) {
      e.preventDefault()
      const raw = startInput.value.trim()
      if (!raw) {
        if (startError) {
          startError.textContent = 'Enter a business website address to start.'
          startError.hidden = false
        }
        startInput.focus()
        return
      }
      const result = setup.openFromStart(raw)
      if (startError) {
        if (result && result.ok) {
          startError.hidden = true
          startError.textContent = ''
        } else {
          startError.textContent =
            (result && result.error) || 'Enter a full website address, such as example.com.'
          startError.hidden = false
        }
      }
      if (!result || !result.ok) startInput.focus()
    })
  }

  const startPlans = $('#startPlans')
  if (startPlans) {
    startPlans.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-open-plan]')
      if (!btn) return
      openPlanFromStart(btn.getAttribute('data-open-plan'))
    })
  }

  $('#planSelect').addEventListener('change', function (e) {
    switchPlan(e.target.value)
  })
  $('#generateBtn').addEventListener('click', function () {
    openGenerator('new')
  })
  $('#renewBtn').addEventListener('click', function () {
    openGenerator('renew')
  })

  $('#chips').addEventListener('click', function (e) {
    const btn = e.target.closest('[data-client]')
    if (!btn) return
    state.client = btn.getAttribute('data-client')
    render({ resetScroll: true })
  })

  $('#searchInput').addEventListener('input', function (e) {
    state.q = e.target.value
    render({ resetScroll: true })
  })
  $('#weekFilter').addEventListener('change', function (e) {
    state.week = e.target.value
    render({ resetScroll: true })
  })
  $('#dayFilter').addEventListener('change', function (e) {
    state.day = e.target.value
    render({ resetScroll: true })
  })
  $('#intentFilter').addEventListener('change', function (e) {
    state.intent = e.target.value
    render({ resetScroll: true })
  })
  $('#variationFilter').addEventListener('change', function (e) {
    state.variation = e.target.value
    render({ resetScroll: true })
  })
  $('#statusFilter').addEventListener('change', function (e) {
    state.status = e.target.value
    render({ resetScroll: true })
  })

  $('#clearFilters').addEventListener('click', clearFilters)
  $('#exportBtn').addEventListener('click', exportCsv)
  $('#resetBtn').addEventListener('click', resetProgress)

  $('.result-line').addEventListener('click', function (e) {
    if (e.target.closest('#rolloverLink')) openGenerator('new')
  })

  $('#sheetBody').addEventListener('change', function (e) {
    const cb = e.target.closest('.used-check')
    if (!cb) return
    setUsed(cb.getAttribute('data-id'), cb.checked, { focusCheckbox: true })
  })

  $('#sheetBody').addEventListener('click', function (e) {
    const copyUrlBtn = e.target.closest('[data-copy-url]')
    if (copyUrlBtn) {
      const r = planPostById(copyUrlBtn.getAttribute('data-copy-url'))
      if (r) copyText(r.targetUrl, 'Target page URL copied.')
      return
    }
    const detailsBtn = e.target.closest('[data-details]')
    if (detailsBtn) openModal(detailsBtn.getAttribute('data-details'))
  })

  $('#modalContent').addEventListener('click', function (e) {
    const urlBtn = e.target.closest('[data-modal-copy-url]')
    if (urlBtn) {
      const r = planPostById(urlBtn.getAttribute('data-modal-copy-url'))
      if (r) copyText(r.targetUrl, 'Target page URL copied.')
      return
    }
    const titleBtn = e.target.closest('[data-modal-copy-title]')
    if (titleBtn) {
      const r = planPostById(titleBtn.getAttribute('data-modal-copy-title'))
      if (r) copyText(r.title, 'Post title copied.')
      return
    }
    const toggleBtn = e.target.closest('[data-modal-toggle]')
    if (toggleBtn) {
      const id = toggleBtn.getAttribute('data-modal-toggle')
      setUsed(id, !isUsed(id), { focusModalToggle: true })
    }
  })

  $('#modalClose').addEventListener('click', closeModal)
  $('#modalBackdrop').addEventListener('click', closeModal)
  $('#modal').addEventListener('keydown', function (e) {
    trapFocus(e, $('#modal'))
  })

  $('#genClose').addEventListener('click', closeGenerator)
  $('#genBackdrop').addEventListener('click', closeGenerator)
  $('#genDialog').addEventListener('keydown', function (e) {
    trapFocus(e, $('#genDialog'))
  })

  $('#genBody').addEventListener('change', function (e) {
    if (!genState) return
    if (e.target.id === 'genMonthSelect' || e.target.id === 'genYearSelect') {
      updateGenMonthPreview()
      return
    }
    if (e.target.id === 'genSelectAll') {
      const checked = e.target.checked
      $$('#genBody [data-carry-id]').forEach(function (el) {
        el.checked = checked
      })
      updateGenSummary()
      return
    }
    if (e.target.matches('[data-carry-id]')) {
      updateGenSummary()
    }
  })

  $('#genBody').addEventListener('click', function (e) {
    if (!genState) return
    if (e.target.closest('[data-gen-action="cancel"]')) {
      closeGenerator()
      return
    }
    if (e.target.closest('[data-gen-action="clear"]')) {
      $$('#genBody [data-carry-id]').forEach(function (el) {
        el.checked = false
      })
      updateGenSummary()
      return
    }
    if (e.target.closest('#genSubmitBtn')) handleGeneratorSubmit()
  })

  setup.bindSiteEvents()

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return
    if (setup.isOpen()) setup.closeSiteModal()
    else if (genState) closeGenerator()
    else if (modalId) closeModal()
  })
}

/* ============================================================
   INIT
   ============================================================ */
function init() {
  initRing()
  bindEvents()
  setView('start')
  render()
}

export function startPlanner() {
  init()
  $('#modalContent').addEventListener('click', (e) => {
    if (e.target.closest('#recordBrief')) {
      const brief = planPostById(modalId)
      closeModal()
      hooks.record(brief)
    }
  })
}
export const calendar = {
  getProfile,
  render,
  toast,
  manualProfile: setup.manualProfile,
  selected: () => state.client,
  profiles: () => ({ ...CLIENTS, ...store.profiles }),
  reset: () => {
    resetFilterState()
    render()
  },
}
