import { activeFacts, isFactActive, isFactExpired, todayIso, type FactKind, type VerifiedFact } from '../../evidence/facts'
import { download } from '../../adapters/download'
import { setCap, usage } from '../usage'
import type { Business, Topic } from '../source'
import { UI_COPY } from './ui-copy'
export { UI_COPY } from './ui-copy'
import { engineFor, PLATFORM_ENGINES } from './platform-engines'
import { CTA_TYPES } from './platform-offline'
import {
  approveFact,
  createFact,
  expireFact,
  FACT_KIND_LABELS,
  FACT_KINDS,
  rejectFact,
  removeFact,
  setFactExpiry,
  suggestProfileFacts,
} from './knowledge'
import { buildOfflineSeoBrief, parseKeywordImport } from './seo'
import {
  applySafeFixes,
  crossDeliverableSimilarity,
  validateDeliverable,
} from './quality'
import {
  listEditableSections,
  pushRevision,
  regenerateSectionOffline,
  replaceDeliverableBody,
  replaceSection,
  restoreRevision,
  rewriteConclusionOffline,
  rewriteIntroOffline,
  setApproval,
  setPlanning,
  updateDeliverable,
  type SectionLength,
  type SectionTone,
} from './editing'
import {
  buildGeminiStreamUrl,
  DEFAULT_GEMINI_POOL,
  generateSectionAi,
  generateStudioDrafts,
  isGeminiConnection,
  loadSavedConnections,
  refreshGeminiModelIds,
  runEditorialReviewOnline,
  runSeoHypothesisOnline,
  type ConnectionLike,
} from './transport'
import {
  CACHE_FLOOR_TOKENS,
  canonicalModelId,
  cachePlanningNote,
  estimateCostUsd,
  estimateTokensApprox,
  GEMINI_DOCS_RETRIEVED_AT,
  GEMINI_MODEL_SPECS,
  GEMINI_SOURCE_URLS,
  getModelSpec,
  modelLifecycle,
  routeModelForWorkload,
  stripModelPrefix,
  thinkingConfigFor,
} from './model-catalog'
import {
  buildFullFieldnoteBackupWithStudio,
  createBlankBusiness,
  emptyClientWorkspace,
  loadStudioState,
  mergeStudioStateAdditive,
  readStudioBackup,
  restoreFullFieldnoteBackup,
  saveStudioState,
  serializeStudioBackup,
  upsertClientIntoSavedSites,
} from './storage'
import {
  exportCalendarIcs,
  exportContentPlanCsv,
  exportDeckHtml,
  exportFilename,
  exportPlainHtml,
  exportProjectsJson,
  exportProjectsMarkdown,
} from './exporters'
import { cleanText, createId, daysFromTodayIso, escapeHtml, isIsoDate, nowIso, safeHttpUrl, wordCount } from './util'

export const esc = escapeHtml

type TabId = 'dashboard' | 'clients' | 'seo' | 'content' | 'campaigns' | 'quality' | 'settings'
type StudioSubview = 'brief' | 'research' | 'draft' | 'quality'

const TABS: { id: TabId; label: string }[] = [
  { id: 'dashboard', label: UI_COPY.tabs.dashboard },
  { id: 'clients', label: UI_COPY.tabs.clients },
  { id: 'seo', label: UI_COPY.tabs.seo },
  { id: 'content', label: UI_COPY.tabs.content },
  { id: 'campaigns', label: UI_COPY.tabs.campaigns },
  { id: 'quality', label: UI_COPY.tabs.quality },
  { id: 'settings', label: UI_COPY.tabs.settings },
]

// Session-only Gemini API key override. In-memory module variable ONLY: never written to localStorage or exports.
let sessionGeminiKey = ''

export function metricLabel(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : UI_COPY.metricUnavailableLabel
}

function fmtUsd(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return '$0.00 (free tier or zero tokens)'
  return '$' + (usd < 0.01 ? usd.toFixed(6) : usd.toFixed(4))
}

function fmtPct(n: number): string {
  return Math.round((Number(n) || 0) * 100) + '%'
}

function badge(text: string, cls = ''): string {
  return `<span class="pro-badge ${esc(cls)}">${esc(text)}</span>`
}

function statusBadge(status: string): string {
  const cls =
    status === 'approved' || status === 'pass'
      ? 'ok'
      : status === 'rejected' || status === 'blocked' || status === 'error'
        ? 'error'
        : status === 'pending' || status === 'needs-review'
          ? 'warning'
          : 'info'
  return badge(status, cls)
}

function optionsHtml(
  items: readonly { value: string | number; label: string }[],
  selected: string | number,
): string {
  return items
    .map(
      (it) =>
        `<option value="${esc(it.value)}"${String(it.value) === String(selected) ? ' selected' : ''}>${esc(it.label)}</option>`,
    )
    .join('')
}

function statusLabel(status: string): string {
  switch (status) {
    case 'in-review':
      return 'In review'
    case 'approved':
      return 'Approved'
    case 'scheduled':
      return 'Scheduled'
    case 'unplanned':
      return 'Unplanned'
    case 'marked-posted':
      return 'Marked posted manually'
    default:
      return status === 'draft' ? 'Draft' : status
  }
}

export function fallbackSeoBrief(profile: Business, seed = '', goal = ''): SeoBriefLocal {
  const cleanSeed = cleanText(seed) || cleanText(profile.topics?.[0]?.name) || cleanText(profile.name)
  const now = nowIso()
  return {
    id: 'local-' + createId('brief'),
    profileId: profile.site,
    createdAt: now,
    updatedAt: now,
    seedTopic: cleanSeed,
    goal: cleanText(goal),
    primaryKeyword: cleanSeed,
    secondaryKeywords: (profile.topics || []).slice(0, 4).map((t) => t.name).filter(Boolean),
    keywords: [],
    questions: [],
    entities: [],
    intent: 'informational',
    contentAngle: goal || cleanSeed,
    targetPageUrl: profile.site,
    canonicalUrl: profile.site,
    metricsSource: 'Offline brief, no keyword metrics provider connected.',
    source: 'offline-lexical',
    notes: 'Local brief generated for draft validation.',
  }
}

import type { Deliverable, SeoBrief, StudioProject } from './types'
type SeoBriefLocal = SeoBrief

const DEFAULT_FALLBACK_PREVIEW = [...DEFAULT_GEMINI_POOL]

export function renderCostEstimateText(
  model: string,
  tokens: { inputTokens?: number; outputTokens?: number; cachedTokens?: number },
  tier: 'free' | 'paid',
): string {
  const est = estimateCostUsd(model, tokens, { tier })
  const approxPrompt = 'x '.repeat(Math.max(0, tokens.inputTokens || 0))
  const cache = cachePlanningNote(model, approxPrompt, tier)
  return `${model} (${tier} tier): estimated cost ${fmtUsd(est.usd)}. ${est.note} Cache note: ${cache.note}`
}

export function projectSeoBrief(
  project: { briefSnapshot?: SeoBrief; deliverable?: { keyword?: string } },
  profile: Business,
): SeoBrief {
  return project.briefSnapshot || fallbackSeoBrief(profile, project.deliverable?.keyword || '')
}

export function createFictionalSampleWorkspace(): ReturnType<typeof emptyClientWorkspace> {
  const profile: Business = {
    name: UI_COPY.fictional.name,
    site: UI_COPY.fictional.site,
    area: UI_COPY.fictional.area,
    audience: UI_COPY.fictional.audience,
    notes: UI_COPY.fictional.notes,
    sample: UI_COPY.fictional.sample,
    topics: [
      { name: 'Beginner pottery wheel classes', url: 'https://moss.example/workshops', detail: 'Wheel throwing classes for first-time participants with clay and firing included.' },
      { name: 'Handbuilding clay bowls', url: 'https://moss.example/handbuilding', detail: 'Small group sessions shaping bowls by hand.' },
    ],
    process: 'Participants shape clay on the wheel, choose a glaze finish and leave pieces for kiln firing.',
    mistake: 'Picking up a freshly thrown bowl by the rim before it firms up.',
    difference: 'Small group sessions focused on first-time participants.',
    faq: 'What is included in a beginner session? Clay and firing are included.',
  }
  const ws = emptyClientWorkspace(profile, UI_COPY.fictional.industry)
  const defs: { kind: FactKind; label: string; value: string; url?: string }[] = [
    {
      kind: 'service',
      label: 'Beginner workshop inclusions',
      value: 'Moss Studio beginner pottery workshops include clay and firing in the session.',
      url: 'https://moss.example/workshops',
    },
    {
      kind: 'process',
      label: 'First session steps',
      value: 'During a first wheel throwing session at Moss Studio, participants shape clay on the wheel, choose a glaze finish and leave pieces for kiln firing.',
      url: 'https://moss.example/workshops',
    },
    {
      kind: 'page',
      label: 'Workshop dates and booking page',
      value: 'Moss Studio lists workshop dates and booking details on its workshops page.',
      url: 'https://moss.example/workshops',
    },
    {
      kind: 'service_area',
      label: 'Studio service area',
      value: 'Moss Studio welcomes beginners from Maplewood for small group pottery classes.',
    },
  ]
  ws.facts = defs.map((d) => {
    const f = createFact({ ...d, status: 'approved', source: 'manual' }, ws.profileId)
    f.notes = 'Fictional approved fact for Studio demonstration.'
    return f
  })
  const brief = buildOfflineSeoBrief(ws.profile, 'beginner pottery wheel classes', 'Help a first-time participant understand what happens in a pottery session.', ws.facts, {
    targetPageUrl: 'https://moss.example/workshops',
  })
  ws.briefs = [brief]
  return ws
}

function readClassicFormProfile(): Business | null {
  const byId = (id: string) => document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null
  const nameEl = byId('business')
  const siteEl = byId('site')
  if (!nameEl && !siteEl) return null
  const name = cleanText(nameEl?.value || '')
  let site = cleanText(siteEl?.value || '')
  if (site && !/^https?:\/\//i.test(site)) site = 'https://' + site.replace(/^\/+/, '')
  if (!safeHttpUrl(site)) return null
  const urlVal = cleanText(byId('url')?.value || '')
  const topics: Topic[] = []
  if (urlVal && safeHttpUrl(/^https?:\/\//i.test(urlVal) ? urlVal : 'https://' + urlVal)) {
    topics.push({ name: 'Main topic page', url: /^https?:\/\//i.test(urlVal) ? urlVal : 'https://' + urlVal, detail: '' })
  }
  const readVal = (id: string) => cleanText(byId(id)?.value || '')
  const p: Business = {
    name: name || site.replace(/^https?:\/\//, ''),
    site: site.replace(/\/+$/, ''),
    area: readVal('area'),
    audience: readVal('audience'),
    notes: readVal('notes'),
    topics,
  }
  for (const k of ['faq', 'process', 'mistake', 'difference', 'sample'] as const) {
    const v = readVal(k)
    if (v) p[k] = v
  }
  return p
}

export function mountStudioPro(
  dialogEl: HTMLDialogElement | null = document.getElementById('proStudio') as HTMLDialogElement | null,
): void {
  if (!dialogEl || dialogEl.dataset.studioMounted === '1') return
  const dialog: HTMLDialogElement = dialogEl
  dialog.dataset.studioMounted = '1'
  dialog.setAttribute('aria-labelledby', 'proStudioTitle')
  dialog.classList.add('studio-pro-dialog')

  let state = loadStudioState()
  let activeTab: TabId = 'dashboard'
  let studioSubview: StudioSubview = 'brief'
  let selectedProjectId = ''
  let qcProjectId = ''
  let factFilter = 'all'
  let selectedSeoBriefId = ''
  let selectedSectionIndex = 0
  let importedKeywords: ReturnType<typeof parseKeywordImport>['items'] = []
  let importReportText = ''
  let keywordImportDraft = ''
  let keywordImportFilename = 'keywords.csv'
  let statusText = ''
  let statusKind: 'info' | 'error' = 'info'
  let statusByPlatform = new Map<string, string>()
  let streamByPlatform = new Map<number, string>()
  let runStatsHtml = ''
  let busy = false
  let activeController: AbortController | null = null
  let selectedFormats = new Set<number>([0, 1, 2, 7])
  let subtypeChoices = new Map<number, string>(
    PLATFORM_ENGINES.map((e) => [e.formatIndex, e.defaultSubtype] as [number, string]),
  )

  const persist = () => saveStudioState(state)
  const getActiveClient = () => state.clients[state.settings.activeClientId] || null
  const setStatus = (msg: string, kind: 'info' | 'error' = 'info') => {
    statusText = msg
    statusKind = kind
    renderStatus()
  }

  function renderStatus(): void {
    const el = dialog.querySelector<HTMLElement>('#proStatus')
    if (!el) return
    el.textContent = statusText
    el.classList.toggle('error', statusKind === 'error')
  }

  function setBusy(next: boolean): void {
    busy = next
    dialog.querySelectorAll<HTMLButtonElement>('[data-busy-lock]').forEach((b) => {
      b.disabled = busy
    })
    dialog.querySelectorAll<HTMLButtonElement>('[data-action="cancel-run"]').forEach((b) => {
      b.disabled = !busy
    })
  }

  async function currentConnections(): Promise<ConnectionLike[]> {
    const saved = await loadSavedConnections()
    if (sessionGeminiKey.trim()) {
      const key = sessionGeminiKey.trim()
      const sessionConn: ConnectionLike = {
        method: 'gemini',
        model: 'gemini-3.8-flash',
        endpoint: '',
        apiKey: key,
        access: 'unknown',
      }
      return [sessionConn, ...saved.filter((c) => c.apiKey !== key)]
    }
    return saved
  }

  function renderShell(): void {
    dialog.innerHTML = `
      <div class="pro-bar">
        <div>
          <h2 id="proStudioTitle">${esc(UI_COPY.title)}</h2>
          <p class="pro-muted">${esc(UI_COPY.tagline)}</p>
        </div>
        <div class="pro-head-actions">
          <label for="proActiveClient">Active client
            <select id="proActiveClient" data-field="activeClient"></select>
          </label>
          <button type="button" data-action="new-client">${esc(UI_COPY.actions.newClient)}</button>
          <button type="button" id="proClose" data-action="close">${esc(UI_COPY.actions.close)}</button>
        </div>
      </div>
      <div class="pro-tabs" role="tablist" aria-label="Studio sections">
        ${TABS.map(
          (t) =>
            `<button type="button" role="tab" id="proTab-${t.id}" aria-controls="proPanel" aria-selected="${t.id === activeTab}" tabindex="${t.id === activeTab ? '0' : '-1'}" data-tab="${t.id}">${esc(t.label)}</button>`,
        ).join('')}
      </div>
      <div id="proStatus" class="pro-status" role="status" aria-live="polite"></div>
      <div id="proPanel" role="tabpanel" aria-labelledby="proTab-${activeTab}"></div>
    `
    renderClientSelect()
    renderStatus()
  }

  function renderClientSelect(): void {
    const sel = dialog.querySelector<HTMLSelectElement>('#proActiveClient')
    if (!sel) return
    const clients = Object.values(state.clients)
    if (!clients.length) {
      sel.innerHTML = `<option value="">No client yet (open Clients tab)</option>`
      return
    }
    sel.innerHTML = clients
      .map(
        (c) =>
          `<option value="${esc(c.profileId)}"${c.profileId === state.settings.activeClientId ? ' selected' : ''}>${esc(c.profile.name)} (${esc(c.profile.site)})</option>`,
      )
      .join('')
  }

  function syncTabAria(): void {
    dialog.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((b) => {
      const on = b.dataset.tab === activeTab
      b.setAttribute('aria-selected', String(on))
      b.tabIndex = on ? 0 : -1
    })
    const panel = dialog.querySelector<HTMLElement>('#proPanel')
    if (panel) panel.setAttribute('aria-labelledby', `proTab-${activeTab}`)
  }

  function setTab(tab: TabId, focusTab = false): void {
    activeTab = tab
    syncTabAria()
    renderPanel(true)
    if (focusTab) dialog.querySelector<HTMLElement>(`#proTab-${tab}`)?.focus()
  }

  function renderPanel(forceScroll = false): void {
    ensureDraftFormForClient(getActiveClient())
    renderClientSelect()
    syncTabAria()
    const panel = dialog.querySelector<HTMLElement>('#proPanel')
    if (!panel) return
    const active = document.activeElement as HTMLElement | null
    const activeId = active && dialog.contains(active) && active.id ? active.id : ''
    const activeKey = active && dialog.contains(active) ? active.getAttribute('data-focus-key') || '' : ''
    const panelTopBefore = panel.getBoundingClientRect().top
    const ws = getActiveClient()
    switch (activeTab) {
      case 'dashboard':
        panel.innerHTML = renderDashboard(ws)
        break
      case 'clients':
        panel.innerHTML = ws ? renderClients(ws) : renderNoClient()
        break
      case 'seo':
        panel.innerHTML = ws ? renderSeo(ws) : renderNoClient()
        break
      case 'content':
        panel.innerHTML = ws ? renderContent(ws) : renderNoClient()
        break
      case 'campaigns':
        panel.innerHTML = ws ? renderCampaigns(ws) : renderNoClient()
        break
      case 'quality':
        panel.innerHTML = ws ? renderQualityTab(ws) : renderNoClient()
        break
      case 'settings':
        panel.innerHTML = renderSettings()
        break
    }
    const sessionInput = panel.querySelector<HTMLInputElement>('#proSessionKey')
    if (sessionInput) {
      sessionInput.value = ''
      sessionInput.placeholder = sessionGeminiKey
        ? 'Session key active in memory (not shown here)'
        : 'Paste a Gemini API key for this tab session only'
    }
    if (activeId) {
      const next = dialog.querySelector<HTMLElement>(`#${CSS.escape(activeId)}`)
      next?.focus({ preventScroll: true })
    } else if (activeKey) {
      const next = panel.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(activeKey)}"]`)
      next?.focus({ preventScroll: true })
    }
    if (forceScroll && dialog.scrollTop > 0 && panelTopBefore !== panel.getBoundingClientRect().top) {
      // Keep modal scroll stable across tab updates only when switching tabs.
      dialog.scrollTop = 0
    }
  }

  function renderNoClient(): string {
    return `<div class="pro-card">
      <h3>No client workspace yet</h3>
      <p>Add a blank client, load the current Fieldnote form, or load the fictional sample client.</p>
      <div class="pro-actions">
        <button type="button" data-action="new-client">${esc(UI_COPY.actions.newClient)}</button>
        <button type="button" data-action="load-form">${esc(UI_COPY.actions.loadForm)}</button>
        <button type="button" data-action="load-sample">${esc(UI_COPY.actions.loadSample)}</button>
      </div>
    </div>`
  }

  function renderDashboard(ws: ReturnType<typeof getActiveClient>): string {
    const clients = Object.values(state.clients)
    const totalProjects = clients.reduce((n, c) => n + c.projects.length, 0)
    const totalApprovedProjects = clients.reduce(
      (n, c) => n + c.projects.filter((p) => p.approval === 'approved').length,
      0,
    )
    const totalScheduled = clients.reduce(
      (n, c) => n + c.projects.filter((p) => p.planning === 'scheduled').length,
      0,
    )
    const approvedFacts = ws ? activeFacts(ws.facts).length : 0
    const pendingFacts = ws ? ws.facts.filter((f) => f.status === 'pending').length : 0
    const recent = clients
      .flatMap((c) => c.projects.map((p) => ({ clientName: c.profile.name, p })))
      .sort((a, b) => b.p.updatedAt.localeCompare(a.p.updatedAt))
      .slice(0, 8)
    return `
      <div class="pro-callout">
        <strong>AI generation and manual publishing.</strong> ${esc(UI_COPY.notices.offlineReady)} ${esc(UI_COPY.notices.neverAutoPublish)}
      </div>
      <div class="pro-grid-3">
        <div class="pro-card">
          <h3>Client workspaces</h3>
          <p><strong style="font-size:28px">${clients.length}</strong></p>
          <p class="pro-muted">Active client: ${ws ? esc(ws.profile.name) : 'none selected'}</p>
          <div class="pro-actions">
            <button type="button" data-action="go-tab" data-target-tab="clients">Manage clients and facts</button>
          </div>
        </div>
        <div class="pro-card">
          <h3>Active client facts and drafts</h3>
          <p>${approvedFacts} approved active fact(s), ${pendingFacts} pending review.</p>
          <p class="pro-muted">${ws ? ws.projects.length : 0} project(s) in this workspace.</p>
          <div class="pro-actions">
            <button type="button" data-action="go-tab" data-target-tab="content">Open Content Studio</button>
          </div>
        </div>
        <div class="pro-card">
          <h3>All Studio projects</h3>
          <p>${totalProjects} total drafts, ${totalApprovedProjects} approved, ${totalScheduled} scheduled on a calendar date.</p>
          <p class="pro-muted">Approved for review does not publish anything.</p>
        </div>
      </div>
      <div class="pro-card">
        <h3>Get started</h3>
        <div class="pro-actions">
          <button type="button" class="primary" data-action="quick-sample">Generate fictional sample batch</button>
          <button type="button" data-action="load-sample">${esc(UI_COPY.actions.loadSample)}</button>
          <button type="button" data-action="load-form">${esc(UI_COPY.actions.loadForm)}</button>
          <button type="button" data-action="go-tab" data-target-tab="settings">AI routing and backups</button>
        </div>
        <p class="pro-muted">${esc(UI_COPY.notices.studioKeyNeverExported)} ${esc(UI_COPY.notices.metricsUnavailable)}</p>
      </div>
      <div class="pro-card">
        <h3>Recent Studio projects</h3>
        ${
          recent.length
            ? `<div class="pro-table-wrap"><table>
                <thead><tr><th>Client</th><th>Platform</th><th>Title</th><th>Approval</th><th>Planning</th><th>Quality</th><th>Open</th></tr></thead>
                <tbody>${recent
                  .map(
                    ({ clientName, p }) => `<tr>
                      <td>${esc(clientName)}</td>
                      <td>${esc(engineFor(p.deliverable.platformIndex).label)}</td>
                      <td>${esc(p.deliverable.title)}</td>
                      <td>${esc(statusLabel(p.approval))}</td>
                      <td>${esc(statusLabel(p.planning))}${p.plannedDate ? ' (' + esc(p.plannedDate) + ')' : ''}</td>
                      <td>${p.quality ? `${p.quality.score}/100 (${esc(p.quality.gate)})` : 'Not checked yet'}</td>
                      <td><button type="button" data-action="open-project" data-client-id="${esc(p.profileId)}" data-id="${esc(p.id)}">Open</button></td>
                    </tr>`,
                  )
                  .join('')}</tbody>
              </table></div>`
            : '<p class="pro-muted">No Studio projects yet. Build an offline batch to start.</p>'
        }
      </div>
    `
  }

  function renderClients(ws: NonNullable<ReturnType<typeof getActiveClient>>): string {
    const p = ws.profile
    const today = todayIso()
    const topicRows = Math.min(12, Math.max(p.topics.length, 3) + (p.topics.length < 12 ? 2 : 0))
    const topicHtml = Array.from({ length: topicRows }, (_, i) => {
      const t = p.topics[i] || { name: '', url: '', detail: '' }
      return `<div class="pro-grid-3 pro-card" style="margin-bottom:8px;padding:10px">
        <label for="proTopicName${i}">Topic ${i + 1} name<input id="proTopicName${i}" name="topicName${i}" value="${esc(t.name)}" /></label>
        <label for="proTopicUrl${i}">Topic ${i + 1} page URL<input id="proTopicUrl${i}" name="topicUrl${i}" value="${esc(t.url)}" /></label>
        <label for="proTopicDetail${i}">Topic ${i + 1} verified details (becomes pending fact)<input id="proTopicDetail${i}" name="topicDetail${i}" value="${esc(t.detail)}" /></label>
      </div>`
    }).join('')
    const factsFiltered = ws.facts.filter((f) => {
      const expired = isFactExpired(f, today)
      if (factFilter === 'all') return true
      if (factFilter === 'expired') return expired
      if (factFilter === 'approved') return f.status === 'approved' && !expired
      return f.status === factFilter && (f.status !== 'approved' || !expired)
    })
    const statusCounts = {
      approved: ws.facts.filter((f) => isFactActive(f, today)).length,
      pending: ws.facts.filter((f) => f.status === 'pending').length,
      rejected: ws.facts.filter((f) => f.status === 'rejected').length,
      expired: ws.facts.filter((f) => isFactExpired(f, today)).length,
    }
    return `
      <div class="pro-card">
        <h3>${esc(ws.profile.name)} <span class="pro-muted">(${esc(ws.profileId)})</span></h3>
        <p class="pro-muted">Workspace saved in <code>fieldnote.studio.v1</code>. Client website is the stable profile ID.</p>
        <form data-form="client-profile">
          <div class="pro-grid-3">
            <label for="proClientName">Business name<input id="proClientName" name="name" required value="${esc(p.name)}" /></label>
            <label for="proClientSite">Website (client key, read only)<input id="proClientSite" name="site" readonly value="${esc(p.site)}" /></label>
            <label for="proClientIndustry">Industry or category<input id="proClientIndustry" name="industry" value="${esc(ws.industry)}" placeholder="e.g. Craft workshops, Accounting, Lodging" /></label>
            <label for="proClientArea">Service area or location<input id="proClientArea" name="area" value="${esc(p.area)}" /></label>
            <label for="proClientAudience">Who you help (audience)<input id="proClientAudience" name="audience" value="${esc(p.audience)}" /></label>
            <label for="proClientPhone">Phone (reference only, keep out of GBP body)<input id="proClientPhone" name="phone" value="${esc(ws.phone)}" /></label>
          </div>
          <label class="pro-check" for="proClientIsHotel">
            <input type="checkbox" id="proClientIsHotel" name="isHotel"${ws.isHotel ? ' checked' : ''} />
            <span>This is a hotel or lodging business (Google Business Profile policy bans offer posts for hotels)</span>
          </label>
          <div class="pro-grid-2">
            <label for="proClientNotes">Business notes<textarea id="proClientNotes" name="notes" rows="3">${esc(p.notes)}</textarea></label>
            <label for="proClientProcess">How you do the work, step by step<textarea id="proClientProcess" name="process" rows="3">${esc(p.process || '')}</textarea></label>
            <label for="proClientFaq">A question customers ask, and your answer<textarea id="proClientFaq" name="faq" rows="3">${esc(p.faq || '')}</textarea></label>
            <label for="proClientMistake">Common mistake customers make before coming to you<textarea id="proClientMistake" name="mistake" rows="3">${esc(p.mistake || '')}</textarea></label>
            <label for="proClientDifference">What you do differently from others<textarea id="proClientDifference" name="difference" rows="3">${esc(p.difference || '')}</textarea></label>
            <label for="proClientSample">Tone sample (never a fact)<textarea id="proClientSample" name="sample" rows="3">${esc(p.sample || '')}</textarea></label>
          </div>
          <p class="pro-muted">${esc(UI_COPY.notices.sampleFieldNote)}</p>
          <h4>Topics and pages</h4>
          ${topicHtml}
          <div class="pro-actions">
            <button type="submit" class="primary">${esc(UI_COPY.actions.saveProfile)}</button>
          </div>
        </form>
        <div class="pro-actions" style="margin-top:12px">
          <button type="button" data-action="load-sample">${esc(UI_COPY.actions.loadSample)}</button>
          <button type="button" data-action="suggest-facts">${esc(UI_COPY.actions.suggestFacts)}</button>
          <button type="button" data-action="save-to-sites">${esc(UI_COPY.actions.saveToSites)}</button>
          <button type="button" data-action="load-form">Replace profile fields with current Fieldnote form values</button>
          <button type="button" data-action="delete-client">Remove this client from Studio</button>
        </div>
      </div>

      <div class="pro-card">
        <h3>Fact ledger</h3>
        <p>${esc(UI_COPY.notices.factLedger)}</p>
        <div class="pro-badges">
          ${badge(`${statusCounts.approved} approved active`, 'ok')}
          ${badge(`${statusCounts.pending} pending`, 'warning')}
          ${badge(`${statusCounts.rejected} rejected`, 'error')}
          ${badge(`${statusCounts.expired} expired`, 'info')}
        </div>
        <form data-form="add-fact">
          <label for="proFactValue">Exact verified statement (use exact numbers, prices and URLs only if verified)<textarea id="proFactValue" name="value" rows="2" required placeholder="Example: Moss Studio beginner workshops include clay and firing."></textarea></label>
          <div class="pro-grid-3">
            <label for="proFactKind">Fact category<select id="proFactKind" name="kind">${optionsHtml(
              FACT_KINDS.map((k) => ({ value: k, label: FACT_KIND_LABELS[k] })),
              'service',
            )}</select></label>
            <label for="proFactLabel">Short label (optional)<input id="proFactLabel" name="label" placeholder="e.g. Workshop inclusions" /></label>
            <label for="proFactUrl">Source or target URL (optional)<input id="proFactUrl" name="url" type="url" placeholder="https://moss.example/workshops" /></label>
            <label for="proFactExpiry">Expiry date (optional, expires after this date)<input id="proFactExpiry" name="expiresAt" type="date" /></label>
            <label class="pro-check" for="proFactApproveNow" style="align-self:end">
              <input type="checkbox" id="proFactApproveNow" name="approveNow" />
              <span>Approve immediately (otherwise added as pending)</span>
            </label>
          </div>
          <button type="submit" class="primary">${esc(UI_COPY.actions.addFact)}</button>
        </form>

        <div style="margin-top:14px" class="pro-actions">
          <label for="proFactFilter">Show facts<select id="proFactFilter" data-field="factFilter">${optionsHtml(
            [
              { value: 'all', label: 'All statuses' },
              { value: 'pending', label: 'Pending review' },
              { value: 'approved', label: 'Approved and not expired' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'expired', label: 'Expired' },
            ],
            factFilter,
          )}</select></label>
          <button type="button" data-action="approve-all-pending">Approve all pending facts (explicit click)</button>
        </div>

        <div id="proFactList" style="margin-top:12px">
          ${
            factsFiltered.length
              ? factsFiltered
                  .map((f) => {
                    const expired = isFactExpired(f, today)
                    const expBadge = expired
                      ? badge(`Expired on ${f.expiresAt}`, 'error')
                      : f.expiresAt === today
                        ? badge('Expires today (still active today)', 'warning')
                        : f.expiresAt
                          ? badge(`Valid through ${f.expiresAt}`, 'info')
                          : badge('No expiry date', '')
                    return `<article class="pro-fact">
                      <div class="pro-badges">
                        ${statusBadge(expired && f.status === 'approved' ? 'expired' : f.status)}
                        ${badge(FACT_KIND_LABELS[f.kind] || f.kind, '')}
                        ${expBadge}
                        ${badge('Source: ' + f.source, '')}
                      </div>
                      <p><strong>${esc(f.value)}</strong></p>
                      <p class="pro-muted">Label: ${esc(f.label || 'none')} | URL: ${esc(f.url || f.sourceUrl || 'none')} | Checked: ${esc(f.checkedAt)} | ID: ${esc(f.id)}</p>
                      <p class="pro-muted">Excerpt: ${esc(f.sourceExcerpt || f.value).slice(0, 240)}</p>
                      <div class="pro-fact-actions">
                        <label for="exp-${esc(f.id)}">Expiry date<input type="date" id="exp-${esc(f.id)}" value="${esc(f.expiresAt || '')}" /></label>
                        <button type="button" data-action="approve-fact" data-id="${esc(f.id)}" data-focus-key="approve-${esc(f.id)}">${esc(UI_COPY.actions.approveFact)}</button>
                        <button type="button" data-action="reject-fact" data-id="${esc(f.id)}" data-focus-key="reject-${esc(f.id)}">${esc(UI_COPY.actions.rejectFact)}</button>
                        <button type="button" data-action="expire-fact" data-id="${esc(f.id)}" data-focus-key="expire-${esc(f.id)}">${esc(UI_COPY.actions.expireFact)}</button>
                        <button type="button" data-action="set-expiry-fact" data-id="${esc(f.id)}" data-focus-key="expiry-${esc(f.id)}">${esc(UI_COPY.actions.setExpiry)}</button>
                        <button type="button" data-action="remove-fact" data-id="${esc(f.id)}" data-focus-key="remove-${esc(f.id)}">${esc(UI_COPY.actions.removeFact)}</button>
                      </div>
                    </article>`
                  })
                  .join('')
              : '<p class="pro-muted">No facts match this filter. Add a fact above or suggest pending facts from the profile.</p>'
          }
        </div>
      </div>
    `
  }

  function currentSeoBrief(ws: NonNullable<ReturnType<typeof getActiveClient>>): SeoBrief {
    return (
      ws.briefs.find((b) => b.id === selectedSeoBriefId) ||
      ws.briefs[0] ||
      fallbackSeoBrief(ws.profile)
    )
  }

  function renderSeo(ws: NonNullable<ReturnType<typeof getActiveClient>>): string {
    const brief = currentSeoBrief(ws)
    return `
      <div class="pro-card">
        <h3>SEO Research</h3>
        <p>${esc(UI_COPY.notices.metricsUnavailable)}</p>
        <p class="pro-muted">${esc(UI_COPY.notices.seoNoGuarantee)}</p>
        ${ws.briefs.length ? `<label for="proSeoBriefSelect">Saved brief for this client<select id="proSeoBriefSelect" data-field="seoBriefSelect">${optionsHtml(
          ws.briefs.map((b) => ({ value: b.id, label: `${b.seedTopic} (${b.source}, ${b.createdAt.slice(0, 10)})` })),
          brief.id,
        )}</select></label>` : ''}
        <div class="pro-grid-3">
          <label for="proSeoSeed">Seed topic<input id="proSeoSeed" value="${esc(brief.seedTopic)}" /></label>
          <label for="proSeoGoal">Business or reader goal<input id="proSeoGoal" value="${esc(brief.goal)}" /></label>
          <label for="proSeoTarget">Target page URL (must share origin with ${esc(ws.profile.site)})<input id="proSeoTarget" type="url" value="${esc(brief.targetPageUrl)}" /></label>
        </div>
        <div class="pro-actions" style="margin-top:10px">
          <button type="button" class="primary" data-action="build-seo-offline" data-busy-lock>${esc(UI_COPY.actions.buildSeoOffline)}</button>
          <button type="button" data-action="seo-online" data-busy-lock>${esc(UI_COPY.actions.seoOnline)}</button>
        </div>
      </div>

      <div class="pro-card">
        <h3>Keyword import (CSV, TSV or JSON from your SEO tool)</h3>
        <p class="pro-muted">Accepted columns include keyword or query, volume or search volume, difficulty or kd, and cpc. Non-numeric or missing metrics become Unavailable. Your imported values are always preserved, even when an AI hypothesis runs.</p>
        <label for="proKeywordImport">Paste keyword rows<textarea id="proKeywordImport" rows="5" placeholder="keyword,volume,difficulty,cpc&#10;pottery wheel class,,,">${esc(keywordImportDraft)}</textarea></label>
        <div class="pro-actions">
          <label for="proKeywordFile">Choose keyword file (.csv, .tsv, .json, .txt)<input type="file" id="proKeywordFile" accept=".csv,.tsv,.json,.txt" data-field="keywordFile" /></label>
        </div>
        <div class="pro-actions">
          <button type="button" data-action="import-keywords">Parse keyword import</button>
          <button type="button" data-action="clear-imported-keywords">Clear imported keywords for next brief</button>
          ${badge(`${importedKeywords.length} imported keyword(s) ready for next brief`, importedKeywords.length ? 'ok' : '')}
        </div>
        ${importReportText ? `<div class="pro-status">${esc(importReportText)}</div>` : ''}
      </div>

      <div class="pro-card">
        <h3>Brief: ${esc(brief.seedTopic)}</h3>
        <div class="pro-badges">
          ${badge('Source: ' + brief.source, brief.source === 'ai-hypothesis' ? 'warning' : 'ok')}
          ${badge('Intent: ' + brief.intent, '')}
          ${badge('Primary: ' + (brief.primaryKeyword || 'none'), 'info')}
        </div>
        <p><strong>Goal:</strong> ${esc(brief.goal || 'Not set')}</p>
        <p><strong>Target URL:</strong> ${esc(brief.targetPageUrl || 'none')} | <strong>Canonical:</strong> ${esc(brief.canonicalUrl || 'none')}</p>
        <p><strong>Content angle:</strong> ${esc(brief.contentAngle || 'Not set')}</p>
        <p><strong>Secondary keywords:</strong> ${esc(brief.secondaryKeywords.join(', ') || 'none')}</p>
        <p><strong>Reader questions:</strong></p>
        <ul>${brief.questions.length ? brief.questions.map((q) => `<li>${esc(q)}</li>`).join('') : '<li>None suggested yet</li>'}</ul>
        <p><strong>Entities and subtopics:</strong> ${esc(brief.entities.join(', ') || 'none')}</p>
        <p class="pro-muted">Metrics source: ${esc(brief.metricsSource)}</p>
        <p class="pro-muted">${esc(brief.notes)}</p>
        <h4>Keywords (${brief.keywords.length})</h4>
        <div class="pro-table-wrap"><table>
          <thead><tr><th>Keyword</th><th>Intent</th><th>Cluster</th><th>Volume</th><th>Difficulty</th><th>CPC</th><th>Provenance / hypothesis</th></tr></thead>
          <tbody>${brief.keywords
            .map(
              (k) => `<tr>
                <td>${esc(k.keyword)}</td>
                <td>${esc(k.intent)}</td>
                <td>${esc(k.cluster)}</td>
                <td class="pro-metric-volume">${esc(metricLabel(k.metrics.volume))}</td>
                <td class="pro-metric-difficulty">${esc(metricLabel(k.metrics.difficulty))}</td>
                <td class="pro-metric-cpc">${esc(metricLabel(k.metrics.cpc))}</td>
                <td>${esc(k.hypothesis)}<br /><small class="pro-muted">${esc(k.metrics.source)}</small></td>
              </tr>`,
            )
            .join('')}</tbody>
        </table></div>
        <div class="pro-actions">
          <button type="button" class="primary" data-action="use-brief-for-content" data-id="${esc(brief.id)}">Use this brief in Content Studio</button>
        </div>
      </div>
    `
  }

  function buildMetaOverridesFromForm() {
    const out: Record<string, unknown> = {}
    const put = (k: string, v: string | undefined) => {
      const c = cleanText(v || '')
      if (c) out[k] = c
    }
    if (cleanText(draftForm.ctaType)) out.ctaType = cleanText(draftForm.ctaType)
    put('ctaUrl', draftForm.ctaType === 'CALL' ? '' : draftForm.ctaUrl)
    put('startDate', draftForm.startDate)
    put('endDate', draftForm.endDate)
    put('startTime', draftForm.startTime)
    put('endTime', draftForm.endTime)
    put('couponCode', draftForm.couponCode)
    put('termsConditions', draftForm.termsConditions)
    put('offerText', draftForm.offerText)
    put('eventDescription', draftForm.eventDescription)
    return out
  }

  function renderRunProgressBlock(): string {
    const entries = [...statusByPlatform.entries()]
    const streams = [...streamByPlatform.entries()]
    return `<div id="proRunProgressWrap" class="pro-card" style="margin-top:12px">
      <h4>Run progress</h4>
      ${
        entries.length
          ? `<ul id="proRunProgress">${entries
              .map(([k, v]) => {
                const label = k === 'general' ? 'Studio' : engineFor(Number(k)).label
                return `<li data-progress-key="${esc(k)}"><strong>${esc(label)}:</strong> ${esc(v)}</li>`
              })
              .join('')}</ul>`
          : '<p id="proRunProgressEmpty" class="pro-muted">Progress updates appear here when you start a draft run.</p>'
      }
      <div id="proStreamGrid">
        ${
          streams.length
            ? streams
                .map(
                  ([idx, text]) => `<div style="margin-top:8px">
                    <strong class="pro-muted">${esc(engineFor(Number(idx)).label)} stream preview</strong>
                    <pre class="pro-stream" data-stream-platform="${idx}">${esc(text.slice(-8000))}</pre>
                  </div>`,
                )
                .join('')
            : '<p class="pro-muted">Live streaming text appears here during online runs. Offline drafts are built locally and instantly.</p>'
        }
      </div>
      <div id="proRunStats">${runStatsHtml}</div>
    </div>`
  }

  function renderContent(ws: NonNullable<ReturnType<typeof getActiveClient>>): string {
    const subNav = `<div class="pro-subtabs" role="group" aria-label="Content Studio workflow steps">
      ${(['brief', 'research', 'draft', 'quality'] as StudioSubview[])
        .map(
          (s) =>
            `<button type="button" aria-pressed="${studioSubview === s}" data-action="content-subview" data-subview="${s}">${esc(UI_COPY.subviews[s])}</button>`,
        )
        .join('')}
    </div>`
    if (studioSubview === 'brief') return subNav + renderContentBrief(ws)
    if (studioSubview === 'research') return subNav + renderContentResearch(ws)
    if (studioSubview === 'draft') return subNav + renderContentDraft(ws)
    return subNav + renderQualityForProject(ws, effectiveQcProject(ws))
  }

  function renderContentBrief(ws: NonNullable<ReturnType<typeof getActiveClient>>): string {
    const active = activeFacts(ws.facts)
    return `
      <div class="pro-grid-2">
        <div class="pro-card">
          <h3>1. Topic and brief</h3>
          <label for="proDraftBriefId">Saved SEO brief
            <select id="proDraftBriefId" data-draft-field="briefId">
              <option value=""${draftForm.briefId ? '' : ' selected'}>Build fresh brief from fields</option>
              ${optionsHtml(
                ws.briefs.map((b) => ({ value: b.id, label: `${b.seedTopic} (${b.source})` })),
                draftForm.briefId,
              )}
            </select>
          </label>
          <label for="proDraftSeed">Seed topic<input id="proDraftSeed" data-draft-field="seedTopic" value="${esc(draftForm.seedTopic)}" placeholder="${esc(ws.profile.topics[0]?.name || ws.profile.name)}" /></label>
          <label for="proDraftGoal">Goal for this batch<textarea id="proDraftGoal" data-draft-field="goal" rows="2">${esc(draftForm.goal)}</textarea></label>
          <label for="proDraftTarget">Target URL on your site<input id="proDraftTarget" data-draft-field="targetUrl" value="${esc(draftForm.targetUrl)}" placeholder="${esc(ws.profile.site)}" /></label>
          <label for="proDraftInstructions">Extra owner instructions (style and focus only, never unverified claims)<textarea id="proDraftInstructions" data-draft-field="instructions" rows="3">${esc(draftForm.instructions)}</textarea></label>
          <label for="proDraftCampaign">Add new projects to campaign
            <select id="proDraftCampaign" data-draft-field="campaignId">
              <option value="">No campaign</option>
              ${optionsHtml(ws.campaigns.map((c) => ({ value: c.id, label: c.name })), draftForm.campaignId)}
            </select>
          </label>
          <p class="pro-muted">Approved active facts available to prompts: ${active.length}. ${active.length ? '' : 'Approve facts in the Clients tab for grounded business claims.'}</p>
        </div>

        <div class="pro-card">
          <h3>2. Platforms and subtypes (0 to 10, numeric order preserved)</h3>
          <div class="pro-actions" style="margin-bottom:10px">
            <button type="button" data-action="select-all-platforms">${esc(UI_COPY.actions.selectAllPlatforms)}</button>
            <button type="button" data-action="clear-platforms">${esc(UI_COPY.actions.clearPlatforms)}</button>
          </div>
          <div class="pro-platform-list">
            ${PLATFORM_ENGINES.map((e) => {
              const idx = e.formatIndex
              const checked = selectedFormats.has(idx)
              const st = subtypeChoices.get(idx) || e.defaultSubtype
              return `<div class="pro-platform-row">
                <label class="pro-check" for="proPlat${idx}">
                  <input type="checkbox" id="proPlat${idx}" data-platform-toggle="${idx}"${checked ? ' checked' : ''} />
                  <span>${idx}. ${esc(e.label)}</span>
                </label>
                <label for="proSub${idx}" style="font-size:12px">Subtype
                  <select id="proSub${idx}" data-subtype-select="${idx}">${optionsHtml(
                    e.subtypes.map((s) => ({ value: s.id, label: s.label })),
                    st,
                  )}</select>
                </label>
              </div>`
            }).join('')}
          </div>
        </div>
      </div>

      <details class="pro-details">
        <summary>Optional offer, event and CTA fields (only enter details you have verified)</summary>
        <p class="pro-muted">Only approved facts and verified owner entries are used. Offer posts on Google Business Profile are blocked for hotel businesses and never generated. Never enter prices or discounts you cannot honor.</p>
        <div class="pro-grid-3">
          <label for="proMetaCtaType">GBP button type<select id="proMetaCtaType" data-draft-field="ctaType">${optionsHtml(
            CTA_TYPES.map((c) => ({ value: c, label: c })),
            draftForm.ctaType,
          )}</select></label>
          <label for="proMetaCtaUrl">Button link URL (leave blank for CALL)<input id="proMetaCtaUrl" data-draft-field="ctaUrl" value="${esc(draftForm.ctaUrl)}" /></label>
          <label for="proMetaCoupon">Coupon code (only if real)<input id="proMetaCoupon" data-draft-field="couponCode" value="${esc(draftForm.couponCode)}" /></label>
          <label for="proMetaStartDate">Event or offer start date<input type="date" id="proMetaStartDate" data-draft-field="startDate" value="${esc(draftForm.startDate)}" /></label>
          <label for="proMetaEndDate">Event or offer end date<input type="date" id="proMetaEndDate" data-draft-field="endDate" value="${esc(draftForm.endDate)}" /></label>
          <label for="proMetaStartTime">Start time (24h, e.g. 10:00)<input id="proMetaStartTime" data-draft-field="startTime" value="${esc(draftForm.startTime)}" placeholder="10:00" /></label>
          <label for="proMetaEndTime">End time (24h)<input id="proMetaEndTime" data-draft-field="endTime" value="${esc(draftForm.endTime)}" placeholder="12:00" /></label>
          <label for="proMetaOfferText">Verified offer summary<textarea id="proMetaOfferText" data-draft-field="offerText" rows="2">${esc(draftForm.offerText)}</textarea></label>
          <label for="proMetaEventDesc">Verified event details<textarea id="proMetaEventDesc" data-draft-field="eventDescription" rows="2">${esc(draftForm.eventDescription)}</textarea></label>
          <label class="pro-grid-full" for="proMetaTerms">Terms and conditions<textarea id="proMetaTerms" data-draft-field="termsConditions" rows="2">${esc(draftForm.termsConditions)}</textarea></label>
        </div>
      </details>

      <div class="pro-card">
        <h3>3. Generate</h3>
        <label class="pro-check" for="proOnlineResearch">
          <input type="checkbox" id="proOnlineResearch" data-field="onlineResearch"${state.settings.researchEnabled ? ' checked' : ''} />
          <span>Online runs only: also run an online keyword and intent hypothesis before drafting (extra model request)</span>
        </label>
        <div class="pro-actions" style="margin-top:12px">
          <button type="button" class="primary" data-action="generate-content" data-busy-lock>${esc(UI_COPY.actions.generate)}</button>
          <button type="button" data-action="cancel-run"${busy ? '' : ' disabled'}>${esc(UI_COPY.actions.cancelRun)}</button>
          <button type="button" data-action="go-tab" data-target-tab="quality">Quality Control tab</button>
        </div>
        <p class="pro-muted">${esc(UI_COPY.notices.neverAutoPublish)}</p>
        ${renderRunProgressBlock()}
      </div>

      <div class="pro-card">
        <h3>Projects in this workspace (${ws.projects.length})</h3>
        ${renderProjectQuickList(ws)}
        ${renderExportButtons(ws, 'all')}
      </div>
    `
  }

  function renderProjectQuickList(ws: NonNullable<ReturnType<typeof getActiveClient>>): string {
    if (!ws.projects.length) return '<p class="pro-muted">No projects yet. Choose platforms above and click Generate content.</p>'
    return `<div class="pro-table-wrap"><table>
      <thead><tr><th>Platform</th><th>Title</th><th>Approval</th><th>Planning</th><th>Quality</th><th>Actions</th></tr></thead>
      <tbody>${ws.projects
        .map(
          (p) => `<tr>
            <td>${esc(engineFor(p.formatIndex).label)}<br /><small class="pro-muted">${esc(p.subtype)}</small></td>
            <td>${esc(p.deliverable.title)}</td>
            <td>${esc(statusLabel(p.approval))}</td>
            <td>${esc(statusLabel(p.planning))}${p.plannedDate ? ' ' + esc(p.plannedDate) : ''}</td>
            <td>${p.quality ? `${p.quality.score}/100 (${esc(p.quality.gate)})` : 'Not checked'}</td>
            <td><div class="pro-actions">
              <button type="button" data-action="open-project-draft" data-id="${esc(p.id)}">Edit</button>
              <button type="button" data-action="open-project-qc" data-id="${esc(p.id)}">Quality</button>
            </div></td>
          </tr>`,
        )
        .join('')}</tbody>
    </table></div>`
  }

  function renderContentResearch(ws: NonNullable<ReturnType<typeof getActiveClient>>): string {
    const proj =
      ws.projects.find((p) => p.id === selectedProjectId) || ws.projects[0] || null
    const brief = currentSeoBrief(ws)
    const active = activeFacts(ws.facts)
    const promptFacts = active.map((f) => ({ id: f.id, kind: f.kind, value: f.value, url: f.url || f.sourceUrl || '', expiresAt: f.expiresAt || null }))
    return `
      <div class="pro-card">
        <h3>Research and grounding snapshot</h3>
        <p>${esc(UI_COPY.notices.factLedger)}</p>
        <p class="pro-muted">Active brief: <strong>${esc(brief.seedTopic)}</strong> (${esc(brief.source)}) | Primary keyword: ${esc(brief.primaryKeyword || 'none')} | Target: ${esc(brief.targetPageUrl || 'none')}</p>
        <div class="pro-grid-2">
          <div>
            <h4>Approved active facts entering prompts (${promptFacts.length})</h4>
            ${promptFacts.length ? `<ol>${promptFacts.map((f) => `<li>${esc(f.value)} <small class="pro-muted">[${esc(f.kind)}${f.expiresAt ? ', expires ' + esc(f.expiresAt) : ''}]</small></li>`).join('')}</ol>` : '<p class="pro-muted">No approved active facts yet. Generated drafts can use only verified profile and fact details.</p>'}
          </div>
          <div>
            <h4>Keyword metrics provenance</h4>
            <p>${esc(UI_COPY.notices.metricsUnavailable)}</p>
            <p class="pro-muted">${esc(brief.metricsSource)}</p>
            <h4>Prompt layering order (every online draft)</h4>
            <ol>
              <li>System instructions (role, truthfulness, safety and output schema)</li>
              <li>Verified business context built exclusively from active approved facts</li>
              <li>SEO context (keyword hypothesis, intent, questions, entities and target URL)</li>
              <li>Platform-specific instructions for the exact engine and subtype</li>
              <li>Your brief, goal, instructions and sibling angle list</li>
            </ol>
          </div>
        </div>
      </div>
      ${
        proj
          ? `<div class="pro-card">
              <h3>Selected draft provenance: ${esc(proj.deliverable.title)}</h3>
              <label for="proResearchProject">Inspect project<select id="proResearchProject" data-field="qcProject">${optionsHtml(
                ws.projects.map((p) => ({ value: p.id, label: `${engineFor(p.formatIndex).label}: ${p.deliverable.title}` })),
                proj.id,
              )}</select></label>
              <p><strong>Angle:</strong> ${esc(proj.deliverable.angle || 'Channel-specific angle')}</p>
              <p><strong>Cited fact IDs:</strong> ${esc(proj.deliverable.factIds.join(', ') || 'None explicitly cited by ID')}</p>
              <h4>Hypothesis and provenance notes</h4>
              <ul>${proj.deliverable.hypothesisNotes.length ? proj.deliverable.hypothesisNotes.map((n) => `<li>${esc(n)}</li>`).join('') : '<li>No hypothesis notes recorded.</li>'}</ul>
            </div>`
          : '<div class="pro-card"><p class="pro-muted">Generate a draft batch first to inspect per-draft research and hypothesis notes.</p></div>'
      }
    `
  }

  function selectedContentProject(ws: NonNullable<ReturnType<typeof getActiveClient>>) {
    return ws.projects.find((p) => p.id === selectedProjectId) || ws.projects[0] || null
  }

  function renderContentDraft(ws: NonNullable<ReturnType<typeof getActiveClient>>): string {
    const proj = selectedContentProject(ws)
    const left = `<div class="pro-card">
      <h3>Projects (${ws.projects.length})</h3>
      <div class="pro-actions" style="margin-bottom:10px">
        <button type="button" data-action="go-content-subview" data-subview="brief">New batch</button>
      </div>
      ${
        ws.projects.length
          ? ws.projects
              .map(
                (p) => `<button type="button" class="pro-project-btn" aria-current="${proj?.id === p.id}" data-action="select-project" data-id="${esc(p.id)}">
                  <strong>${esc(engineFor(p.formatIndex).label)}</strong> <span class="pro-muted">(${esc(p.subtype)})</span><br />
                  ${esc(p.deliverable.title).slice(0, 90)}<br />
                  <small class="pro-muted">${esc(statusLabel(p.approval))} | ${esc(statusLabel(p.planning))}${p.quality ? ' | QC ' + p.quality.score : ''}</small>
                </button>`,
              )
              .join('')
          : '<p class="pro-muted">No projects yet.</p>'
      }
      ${ws.projects.length ? renderExportButtons(ws, 'all') : ''}
    </div>`
    return `<div class="pro-two-col">${left}<div>${proj ? renderProjectEditor(ws, proj) : '<div class="pro-card"><p>Select or generate a project to edit it.</p></div>'}</div></div>`
  }

  function renderExportButtons(
    ws: NonNullable<ReturnType<typeof getActiveClient>>,
    scope: 'all' | string,
  ): string {
    const isAll = scope === 'all'
    const attr = isAll ? '' : ` data-id="${esc(scope)}"`
    return `<div class="pro-actions" style="margin-top:10px">
      <button type="button" data-action="export-md"${attr}>${esc(isAll ? UI_COPY.actions.exportMarkdown : 'Export this draft (Markdown)')}</button>
      <button type="button" data-action="export-json"${attr}>${isAll ? esc(UI_COPY.actions.exportJson) : 'Export this draft (JSON)'}</button>
      ${isAll ? `<button type="button" data-action="export-csv">${esc(UI_COPY.actions.exportCsv)}</button>` : ''}
      ${isAll ? `<button type="button" data-action="export-ics">${esc(UI_COPY.actions.exportIcs)}</button>` : ''}
    </div><p class="pro-muted" style="margin:4px 0 0">${ws.projects.length} project(s) in workspace scope.</p>`
  }

  function renderProjectEditor(
    ws: NonNullable<ReturnType<typeof getActiveClient>>,
    proj: NonNullable<ReturnType<typeof selectedContentProject>>,
  ): string {
    const d = proj.deliverable
    const meta = d.meta || {}
    const sections = listEditableSections(d.body)
    if (selectedSectionIndex >= sections.length) selectedSectionIndex = Math.max(0, sections.length - 1)
    const isDeck = d.platformIndex === 2 || d.platformIndex === 9 || (Array.isArray(meta.slides) && meta.slides.length > 0)
    const slides = Array.isArray(meta.slides) ? meta.slides : []
    const showSlideEditor = isDeck || d.platformIndex === 2
    const ctaOptions = [{ value: '', label: 'No button (or platform default)' }, ...CTA_TYPES.map((c) => ({ value: c, label: c }))]
    const revOptions = [...proj.revisions]
      .reverse()
      .map((r) => ({ value: r.id, label: `${r.at.slice(0, 16).replace('T', ' ')} | ${r.label}` }))

    return `
      <div class="pro-card" id="proEditorCard">
        <div class="pro-badges">
          ${badge(`${d.platformIndex}. ${engineFor(d.platformIndex).label}`, 'info')}
          ${badge('Subtype: ' + d.subtype, '')}
          ${badge(statusLabel(proj.approval), proj.approval === 'approved' ? 'ok' : '')}
          ${proj.quality ? badge(`QC ${proj.quality.score}/100 ${proj.quality.gate}`, proj.quality.gate) : badge('QC not run', 'warning')}
          <span class="pro-muted">${wordCount(d.body)} words, ${d.body.length} characters</span>
        </div>
        <form data-form="edit-draft" data-id="${esc(proj.id)}">
          <div class="pro-grid-2">
            <label for="proD_title">Title<input id="proD_title" name="title" value="${esc(d.title)}" /></label>
            <label for="proD_keyword">Primary keyword<input id="proD_keyword" name="keyword" value="${esc(d.keyword)}" /></label>
            <label for="proD_secondaryKeywords">Secondary keywords (comma separated)<input id="proD_secondaryKeywords" name="secondaryKeywords" value="${esc(d.secondaryKeywords.join(', '))}" /></label>
            <label for="proD_tags">Tags or labels (comma separated)<input id="proD_tags" name="tags" value="${esc(d.tags.join(', '))}" /></label>
            <label for="proD_targetUrl">Target link URL<input id="proD_targetUrl" name="targetUrl" value="${esc(d.targetUrl)}" /></label>
            <label for="proD_canonicalUrl">Canonical URL (Medium import / canonical)<input id="proD_canonicalUrl" name="canonicalUrl" value="${esc(d.canonicalUrl)}" /></label>
            <label class="pro-grid-full" for="proD_angle">Editorial angle<input id="proD_angle" name="angle" value="${esc(d.angle)}" /></label>
          </div>

          <h4>Body copy</h4>
          <label for="proD_body">Body text<textarea id="proD_body" name="body" rows="14">${esc(d.body)}</textarea></label>

          <details class="pro-details">
            <summary>Platform fields and metadata</summary>
            <div class="pro-grid-2">
              <label for="proD_searchDescription">Search description / meta description<textarea id="proD_searchDescription" name="searchDescription" rows="2">${esc(meta.searchDescription || '')}</textarea></label>
              <label for="proD_subtitle">Subtitle<textarea id="proD_subtitle" name="subtitle" rows="2">${esc(meta.subtitle || '')}</textarea></label>
              <label for="proD_caption">Caption (Flipboard / image caption)<input id="proD_caption" name="caption" value="${esc(meta.caption || '')}" /></label>
              <label for="proD_magazine">Flipboard magazine name<input id="proD_magazine" name="magazine" value="${esc(meta.magazine || '')}" /></label>
              <label for="proD_linkUrl">Link URL (Diigo / Flipboard / bookmark)<input id="proD_linkUrl" name="linkUrl" value="${esc(meta.linkUrl || '')}" /></label>
              <label for="proD_greeting">Community greeting<input id="proD_greeting" name="greeting" value="${esc(meta.greeting || '')}" /></label>
              <label for="proD_category">Category<input id="proD_category" name="category" value="${esc(meta.category || '')}" /></label>
              <label for="proD_ctaType">CTA button type<select id="proD_ctaType" name="ctaType">${optionsHtml(ctaOptions, meta.ctaType || '')}</select></label>
              <label for="proD_ctaUrl">CTA link URL<input id="proD_ctaUrl" name="ctaUrl" value="${esc(meta.ctaUrl || '')}" /></label>
              <label for="proD_startDate">Start date<input type="date" id="proD_startDate" name="startDate" value="${esc(meta.startDate || '')}" /></label>
              <label for="proD_endDate">End date<input type="date" id="proD_endDate" name="endDate" value="${esc(meta.endDate || '')}" /></label>
              <label for="proD_startTime">Start time<input id="proD_startTime" name="startTime" value="${esc(meta.startTime || '')}" placeholder="10:00" /></label>
              <label for="proD_endTime">End time<input id="proD_endTime" name="endTime" value="${esc(meta.endTime || '')}" placeholder="12:00" /></label>
              <label for="proD_couponCode">Coupon code<input id="proD_couponCode" name="couponCode" value="${esc(meta.couponCode || '')}" /></label>
              <label for="proD_redeemOnlineUrl">Redeem online URL<input id="proD_redeemOnlineUrl" name="redeemOnlineUrl" value="${esc(meta.redeemOnlineUrl || '')}" /></label>
              <label class="pro-grid-full" for="proD_termsConditions">Terms and conditions<textarea id="proD_termsConditions" name="termsConditions" rows="2">${esc(meta.termsConditions || '')}</textarea></label>
            </div>
            ${
              meta.availabilityNotice
                ? `<div class="pro-callout warn"><strong>Platform availability notice:</strong> ${esc(meta.availabilityNotice)}</div>`
                : ''
            }
          </details>

          ${
            showSlideEditor
              ? `<h4>Slides (build in your slide tool and upload manually, or print HTML to PDF)</h4>
                <div id="proSlidesList">
                  ${slides
                    .map(
                      (s, i) => `<div class="pro-card" style="padding:10px;margin-bottom:8px">
                        <div class="pro-grid-2">
                          <label for="proSlideH${i}">Slide ${i + 1} heading<input id="proSlideH${i}" name="slideHeading${i}" value="${esc(s.heading)}" /></label>
                          <label for="proSlideP${i}">Slide ${i + 1} main point<textarea id="proSlideP${i}" name="slidePoint${i}" rows="2">${esc(s.point)}</textarea></label>
                          <label class="pro-grid-full" for="proSlideN${i}">Slide ${i + 1} speaker note<input id="proSlideN${i}" name="slideNotes${i}" value="${esc(s.notes || '')}" /></label>
                        </div>
                      </div>`,
                    )
                    .join('')}
                </div>
                <div class="pro-actions" style="margin-bottom:12px">
                  <button type="button" data-action="slide-add" data-id="${esc(proj.id)}">${esc(UI_COPY.actions.addSlide)}</button>
                  <button type="button" data-action="slide-remove" data-id="${esc(proj.id)}"${slides.length ? '' : ' disabled'}>${esc(UI_COPY.actions.removeSlide)}</button>
                  <button type="button" data-action="export-deck" data-id="${esc(proj.id)}">${esc(UI_COPY.actions.exportDeckHtml)}</button>
                </div>`
              : ''
          }

          <div class="pro-actions">
            <button type="submit" class="primary">${esc(UI_COPY.actions.saveDraft)}</button>
            <button type="button" data-action="export-single-html" data-id="${esc(proj.id)}">${esc(UI_COPY.actions.exportHtml)}</button>
            <button type="button" data-action="export-single-deck" data-id="${esc(proj.id)}">${esc(UI_COPY.actions.exportDeckHtml)}</button>
            <button type="button" data-action="open-project-qc" data-id="${esc(proj.id)}">Open Quality Control</button>
          </div>
        </form>

        <div class="pro-actions" style="margin-top:8px">
          <button type="button" data-action="export-md" data-id="${esc(proj.id)}">Markdown</button>
          <button type="button" data-action="export-json" data-id="${esc(proj.id)}">JSON</button>
        </div>
      </div>

      <div class="pro-card">
        <h3>Section regeneration and AI rewrite</h3>
        <p class="pro-muted">Edits replace only the selected section. Your current text is saved to revision history first. Local rewrite uses no network. AI rewrite sends the selected section and approved facts to your configured model.</p>
        <div class="pro-grid-3">
          <label for="proSectionSelect">Section<select id="proSectionSelect">${optionsHtml(
            sections.map((s) => ({ value: s.index, label: `${s.index + 1}. ${s.label}` })),
            selectedSectionIndex,
          )}</select></label>
          <label for="proSectionTone">Tone<select id="proSectionTone">${optionsHtml(
            [
              { value: 'warm', label: 'Warm' },
              { value: 'direct', label: 'Direct' },
              { value: 'expert', label: 'Expert' },
              { value: 'conversational', label: 'Conversational' },
            ],
            'warm',
          )}</select></label>
          <label for="proSectionLength">Length<select id="proSectionLength">${optionsHtml(
            [
              { value: 'shorter', label: 'Shorter' },
              { value: 'standard', label: 'Standard' },
              { value: 'longer', label: 'Longer' },
            ],
            'standard',
          )}</select></label>
          <label class="pro-grid-full" for="proSectionInstruction">Editor instruction (for AI rewrite)<input id="proSectionInstruction" placeholder="e.g. Make the first sentence clearer and mention what a beginner can expect." /></label>
        </div>
        <div class="pro-actions" style="margin-top:10px">
          <button type="button" data-action="section-offline" data-id="${esc(proj.id)}">${esc(UI_COPY.actions.sectionOffline)}</button>
          <button type="button" data-action="intro-offline" data-id="${esc(proj.id)}">${esc(UI_COPY.actions.introOffline)}</button>
          <button type="button" data-action="conclusion-offline" data-id="${esc(proj.id)}">${esc(UI_COPY.actions.conclusionOffline)}</button>
          <button type="button" class="primary" data-action="section-ai" data-id="${esc(proj.id)}" data-busy-lock>${esc(UI_COPY.actions.sectionAi)}</button>
          <button type="button" data-action="cancel-run"${busy ? '' : ' disabled'}>${esc(UI_COPY.actions.cancelRun)}</button>
        </div>
      </div>

      <div class="pro-card">
        <h3>Revision history (${proj.revisions.length})</h3>
        <div class="pro-actions">
          <label for="proRevisionSelect" style="flex:1 1 260px">Saved revision<select id="proRevisionSelect">${optionsHtml(
            revOptions.length ? revOptions : [{ value: '', label: 'No saved revisions yet' }],
            '',
          )}</select></label>
          <button type="button" data-action="restore-revision" data-id="${esc(proj.id)}"${revOptions.length ? '' : ' disabled'}>${esc(UI_COPY.actions.restoreRevision)}</button>
        </div>
        <p class="pro-muted">Restoring a revision also saves your current draft as a new revision first.</p>
      </div>

      <div class="pro-card">
        <h3>Approval and planning (independent controls)</h3>
        <p class="pro-muted">${esc(UI_COPY.notices.neverAutoPublish)}</p>
        <div class="pro-grid-3">
          <label for="proProjectApproval">Approval status
            <select id="proProjectApproval" data-field="projectApproval" data-id="${esc(proj.id)}">${optionsHtml(
              [
                { value: 'draft', label: 'Draft' },
                { value: 'in-review', label: 'In review' },
                { value: 'approved', label: 'Approved' },
              ],
              proj.approval,
            )}</select>
          </label>
          <label for="proPlannedDate">Planned date<input type="date" id="proPlannedDate" value="${esc(proj.plannedDate || '')}" /></label>
          <label for="proProjectPlanning">Calendar planning
            <select id="proProjectPlanning" data-field="projectPlanning" data-id="${esc(proj.id)}">${optionsHtml(
              [
                { value: 'unplanned', label: 'Unplanned' },
                { value: 'scheduled', label: 'Scheduled' },
                { value: 'marked-posted', label: 'Marked posted manually' },
              ],
              proj.planning,
            )}</select>
          </label>
        </div>
        <div class="pro-actions" style="margin-top:10px">
          <button type="button" data-action="mark-posted" data-id="${esc(proj.id)}">${esc(UI_COPY.actions.markPosted)}</button>
          <button type="button" data-action="save-planned-date" data-id="${esc(proj.id)}">Save planned date only</button>
          <button type="button" data-action="export-ics" data-id="${esc(proj.id)}">${esc(UI_COPY.actions.exportIcs)}</button>
        </div>
        ${proj.markedPostedAt ? `<p class="pro-muted">Marked posted manually at ${esc(proj.markedPostedAt)}. This is a local note only, not a verified platform post.</p>` : ''}
      </div>
    `
  }

  function effectiveQcProject(ws: NonNullable<ReturnType<typeof getActiveClient>>) {
    const id = qcProjectId || selectedProjectId
    return ws.projects.find((p) => p.id === id) || ws.projects[0] || null
  }

  function siblingDeliverables(
    ws: NonNullable<ReturnType<typeof getActiveClient>>,
    proj: {
      id: string
      briefId?: string
      batchId?: string
      formatIndex?: number
      createdAt?: string
    },
  ): Deliverable[] {
    const others = ws.projects.filter((p) => p.id !== proj.id)
    if (proj.batchId) {
      return others.filter((p) => p.batchId === proj.batchId).map((p) => p.deliverable)
    }
    // Legacy projects without a batch ID: compare only same-brief drafts created together,
    // never older runs of the same platform from an earlier session.
    if (!proj.briefId) return []
    const createdMs = proj.createdAt ? Date.parse(proj.createdAt) : NaN
    const pool = others
      .filter((p) => {
        if (p.batchId || p.briefId !== proj.briefId) return false
        if (p.formatIndex === proj.formatIndex) return false
        if (!Number.isNaN(createdMs) && p.createdAt) {
          const otherMs = Date.parse(p.createdAt)
          if (!Number.isNaN(otherMs) && Math.abs(otherMs - createdMs) > 15 * 60 * 1000) return false
        }
        return true
      })
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    const seenFormats = new Set<number>()
    const deduped: StudioProject[] = []
    for (const p of pool) {
      if (seenFormats.has(p.formatIndex)) continue
      seenFormats.add(p.formatIndex)
      deduped.push(p)
    }
    return deduped.map((p) => p.deliverable)
  }

  function computeLocalReport(
    ws: NonNullable<ReturnType<typeof getActiveClient>>,
    proj: {
      id: string
      deliverable: Deliverable
      briefSnapshot?: SeoBrief
      briefId?: string
      batchId?: string
      formatIndex?: number
      createdAt?: string
    },
  ) {
    return validateDeliverable(proj.deliverable, {
      business: ws.profile,
      seo: proj.briefSnapshot || fallbackSeoBrief(ws.profile, proj.deliverable.keyword),
      facts: ws.facts,
      industry: ws.industry,
      isHotel: ws.isHotel,
      siblings: siblingDeliverables(ws, proj),
    })
  }

  function renderFindingsGroup(
    title: string,
    severity: 'error' | 'warning' | 'info',
    items: { ruleId: string; area: string; message: string; fix: string; source: string; path?: string }[],
  ): string {
    return `<div class="pro-card" style="padding:12px">
      <h4>${esc(title)} ${badge(String(items.length), severity === 'error' ? 'error' : severity === 'warning' ? 'warning' : 'info')}</h4>
      ${
        items.length
          ? `<ul>${items
              .map(
                (f) => `<li>
                  <strong>[${esc(f.ruleId)}] ${esc(f.area)}:</strong> ${esc(f.message)}
                  ${f.path ? `<br /><small class="pro-muted">Location: ${esc(f.path)}</small>` : ''}
                  ${f.fix ? `<br /><span class="pro-muted">Suggested fix: ${esc(f.fix)}</span>` : ''}
                  <br /><small class="pro-muted">Source: ${esc(f.source)}</small>
                </li>`,
              )
              .join('')}</ul>`
          : `<p class="pro-muted">None found.</p>`
      }
    </div>`
  }

  function renderQualityForProject(
    ws: NonNullable<ReturnType<typeof getActiveClient>>,
    proj: ReturnType<typeof effectiveQcProject>,
  ): string {
    if (!proj)
      return `<div class="pro-card"><h3>Quality Control</h3><p>No projects yet. Generate an offline batch in Content Studio first.</p><button type="button" data-action="go-tab" data-target-tab="content">Open Content Studio</button></div>`
    const d = proj.deliverable
    const report = proj.quality || computeLocalReport(ws, proj)
    const allDels = ws.projects.map((p) => p.deliverable)
    const allPairs = crossDeliverableSimilarity(allDels)
    const pairMap = new Map<string, number>()
    for (const pair of allPairs) {
      pairMap.set(pair.aId + '|' + pair.bId, pair.containment)
      pairMap.set(pair.bId + '|' + pair.aId, pair.containment)
    }
    const ids = allDels.map((x) => x.id)
    const labelFor = (id: string) => {
      const p = ws.projects.find((x) => x.deliverable.id === id)
      return p ? `${engineFor(p.formatIndex).label}: ${p.deliverable.title.slice(0, 32)}` : id
    }
    const review = d.editorialReview
    const m = report.metrics
    const isDeck = d.platformIndex === 2 || d.platformIndex === 9 || (Array.isArray(d.meta.slides) && d.meta.slides.length > 0)

    return `
      <div class="pro-card">
        <div class="pro-badges">
          ${badge('Score ' + report.score + '/100', report.gate)}
          ${badge('Gate: ' + report.gate, report.gate)}
          ${badge(report.mode === 'local-plus-ai-review' ? 'Local rules + AI review' : 'Local rules only', 'info')}
          ${review ? badge('AI review score: ' + review.score + '/100', review.score >= 80 ? 'ok' : 'warning') : badge('AI review not run', '')}
        </div>
        <label for="proQcProjectSelect">Project to inspect
          <select id="proQcProjectSelect" data-field="qcProject">${optionsHtml(
            ws.projects.map((p) => ({
              value: p.id,
              label: `${engineFor(p.formatIndex).label} (${p.subtype}): ${p.deliverable.title}`,
            })),
            proj.id,
          )}</select>
        </label>
        <p style="margin-top:10px"><strong>${esc(d.title)}</strong></p>
        <p class="pro-muted">${esc(report.note)}</p>
        <p class="pro-muted">Local checks run at ${esc(report.checkedAt)}. Mode: ${report.mode === 'local-plus-ai-review' ? 'local plus saved AI review marker' : 'local rules'}. Approval status: ${esc(statusLabel(proj.approval))} (quality checks never change approval automatically).</p>
        <div class="pro-grid-3">
          <div class="pro-card" style="margin:0;padding:10px"><strong>Words / Characters</strong><br />${m.wordCount} / ${m.characterCount}</div>
          <div class="pro-card" style="padding:10px;margin:0"><strong>Keyword coverage</strong><br />${fmtPct(m.coverageScore)} (title: ${m.primaryInTitle ? 'yes' : 'no'}, intro: ${m.primaryInIntro ? 'yes' : 'no'})</div>
          <div class="pro-card" style="padding:10px;margin:0"><strong>Max sibling overlap</strong><br />${fmtPct(m.maxSiblingSimilarity)}</div>
        </div>
        <div class="pro-actions" style="margin-top:14px">
          <button type="button" data-action="qc-rerun" data-id="${esc(proj.id)}" data-busy-lock>${esc(UI_COPY.actions.qcRerun)}</button>
          <button type="button" data-action="qc-fix" data-id="${esc(proj.id)}" data-busy-lock>${esc(UI_COPY.actions.qcFix)}</button>
          <button type="button" class="primary" data-action="qc-ai" data-id="${esc(proj.id)}" data-busy-lock>${esc(UI_COPY.actions.qcAi)}</button>
          <button type="button" data-action="cancel-run"${busy ? '' : ' disabled'}>${esc(UI_COPY.actions.cancelRun)}</button>
          <button type="button" data-action="open-project-draft" data-id="${esc(proj.id)}">Edit draft</button>
          <button type="button" data-action="export-md" data-id="${esc(proj.id)}">Export Markdown</button>
          <button type="button" data-action="export-single-html" data-id="${esc(proj.id)}">Export clean HTML</button>
          ${isDeck ? `<button type="button" data-action="export-single-deck" data-id="${esc(proj.id)}">Export print-ready deck HTML</button>` : ''}
        </div>
      </div>

      <div class="pro-grid-3">
        ${renderFindingsGroup('Errors (must fix before manual posting)', 'error', report.findings.filter((f) => f.severity === 'error'))}
        ${renderFindingsGroup('Warnings (review carefully)', 'warning', report.findings.filter((f) => f.severity === 'warning'))}
        ${renderFindingsGroup('Info and soft hints', 'info', report.findings.filter((f) => f.severity === 'info'))}
      </div>

      <div class="pro-card">
        <h3>AI editorial review (separate, advisory)</h3>
        <p class="pro-muted">${esc(UI_COPY.notices.aiReviewAdvisory)}</p>
        ${
          review
            ? `<div class="pro-badges">${badge('Model: ' + review.model, 'info')}${badge('Score: ' + review.score + '/100', review.score >= 80 ? 'ok' : 'warning')}${badge(review.at, '')}</div>
              <p><strong>Summary:</strong> ${esc(review.summary)}</p>
              ${
                review.findings.length
                  ? `<ul>${review.findings
                      .map(
                        (f) =>
                          `<li>${statusBadge(f.severity)} <strong>${esc(f.area || 'Editorial')}</strong>: ${esc(f.message)}${f.fix ? ` <span class="pro-muted">Fix: ${esc(f.fix)}</span>` : ''}</li>`,
                      )
                      .join('')}</ul>`
                  : '<p class="pro-muted">AI review returned no specific findings.</p>'
              }`
            : '<p class="pro-muted">No AI editorial review saved on this draft. Click Run AI editorial review above to request one explicitly.</p>'
        }
      </div>

      <div class="pro-card">
        <h3>Cross-deliverable similarity matrix (${allDels.length} drafts)</h3>
        <p class="pro-muted">Cell values show 5-word phrase containment (how much of one draft's phrasing appears in another). Diagonal is 100%. High overlap is flagged in local checks.</p>
        ${
          allDels.length > 1
            ? `<div class="pro-table-wrap"><table>
                <thead><tr><th>Draft</th>${allDels.map((x) => `<th title="${esc(labelFor(x.id))}">${esc(engineFor(x.platformIndex).label.slice(0, 10))} #${ids.indexOf(x.id) + 1}</th>`).join('')}</tr></thead>
                <tbody>${allDels
                  .map(
                    (row) => `<tr>
                      <th title="${esc(labelFor(row.id))}">${esc(engineFor(row.platformIndex).label)}: ${esc(row.title.slice(0, 26))}</th>
                      ${allDels
                        .map((col) => {
                          const v = row.id === col.id ? 1 : pairMap.get(row.id + '|' + col.id) || 0
                          return `<td style="${v >= 0.6 ? 'background:#fde8e7;font-weight:700' : v >= 0.35 ? 'background:#fff4dc' : ''}">${fmtPct(v)}</td>`
                        })
                        .join('')}
                    </tr>`,
                  )
                  .join('')}</tbody>
              </table></div>
              <h4>Pairwise details</h4>
              <div class="pro-table-wrap"><table>
                <thead><tr><th>Draft A</th><th>Draft B</th><th>Jaccard</th><th>Containment</th><th>Level</th></tr></thead>
                <tbody>${allPairs
                  .map(
                    (p) => `<tr><td>${esc(p.aLabel)}</td><td>${esc(p.bLabel)}</td><td>${fmtPct(p.jaccard)}</td><td>${fmtPct(p.containment)}</td><td>${badge(p.level, p.level === 'high' ? 'error' : p.level === 'moderate' ? 'warning' : 'ok')}</td></tr>`,
                  )
                  .join('')}</tbody>
              </table></div>`
            : '<p class="pro-muted">Generate at least two platform drafts to compare similarity.</p>'
        }
      </div>
    `
  }

  function renderQualityTab(ws: NonNullable<ReturnType<typeof getActiveClient>>): string {
    return renderQualityForProject(ws, effectiveQcProject(ws))
  }

  function renderCampaigns(ws: NonNullable<ReturnType<typeof getActiveClient>>): string {
    const projectsById = new Map(ws.projects.map((p) => [p.id, p]))
    const dated = ws.projects
      .filter((p) => p.plannedDate || p.planning !== 'unplanned')
      .sort((a, b) => (a.plannedDate || '9999-12-31').localeCompare(b.plannedDate || '9999-12-31'))
    return `
      <div class="pro-card">
        <h3>Campaigns</h3>
        <p class="pro-muted">Campaigns group drafts for one theme or goal. Assigning a draft to a campaign never changes its approval or planned date.</p>
        <form data-form="create-campaign">
          <div class="pro-grid-2">
            <label for="proNewCampaignName">Campaign name<input id="proNewCampaignName" name="name" required placeholder="e.g. Spring beginner series" /></label>
            <label for="proNewCampaignGoal">Campaign goal<input id="proNewCampaignGoal" name="goal" placeholder="What should a reader understand or do?" /></label>
          </div>
          <button type="submit" class="primary">${esc(UI_COPY.actions.createCampaign)}</button>
        </form>
      </div>

      ${
        ws.campaigns.length
          ? ws.campaigns
              .map((c) => {
                const count = ws.projects.filter(
                  (p) => p.campaignId === c.id || c.projectIds.includes(p.id),
                ).length
                return `<div class="pro-card">
                <form data-form="campaign-edit" data-id="${esc(c.id)}">
                  <div class="pro-grid-2">
                    <label for="proCampName${esc(c.id)}">Campaign name<input id="proCampName${esc(c.id)}" name="name" value="${esc(c.name)}" required /></label>
                    <label for="proCampGoal${esc(c.id)}">Campaign goal<input id="proCampGoal${esc(c.id)}" name="goal" value="${esc(c.goal)}" /></label>
                  </div>
                  <h4>Assigned projects (${count})</h4>
                  ${
                    ws.projects.length
                      ? ws.projects
                          .map((p) => {
                            const checked = p.campaignId === c.id || c.projectIds.includes(p.id)
                            return `<label class="pro-check" for="proCampP_${esc(c.id)}_${esc(p.id)}">
                              <input type="checkbox" id="proCampP_${esc(c.id)}_${esc(p.id)}" name="projectIds" value="${esc(p.id)}"${checked ? ' checked' : ''} />
                              <span>${esc(engineFor(p.formatIndex).label)}: ${esc(p.deliverable.title)} (${esc(statusLabel(p.approval))})</span>
                            </label>`
                          })
                          .join('')
                      : '<p class="pro-muted">No projects in this workspace yet.</p>'
                  }
                  <div class="pro-actions" style="margin-top:10px">
                    <button type="submit" class="primary">${esc(UI_COPY.actions.saveCampaign)}</button>
                    <button type="button" data-action="delete-campaign" data-id="${esc(c.id)}">${esc(UI_COPY.actions.deleteCampaign)}</button>
                    <button type="button" data-action="export-campaign-md" data-id="${esc(c.id)}">Export campaign Markdown</button>
                  </div>
                </form>
              </div>`
              })
              .join('')
          : '<div class="pro-card"><p class="pro-muted">No campaigns yet. Create one above.</p></div>'
      }

      <div class="pro-card">
        <h3>Content calendar (sorted by planned date)</h3>
        <div class="pro-actions" style="margin-bottom:10px">
          <button type="button" class="primary" data-action="export-ics">${esc(UI_COPY.actions.exportIcs)}</button>
          <button type="button" data-action="export-csv">${esc(UI_COPY.actions.exportCsv)}</button>
        </div>
        <p class="pro-muted">.ics files create private all-day reminders in your calendar app. They never post to any platform.</p>
        ${
          dated.length
            ? `<div class="pro-table-wrap"><table>
                <thead><tr><th>Planned date</th><th>Campaign</th><th>Platform</th><th>Title</th><th>Planning</th><th>Approval</th><th>Open</th></tr></thead>
                <tbody>${dated
                  .map((p) => {
                    const camp = ws.campaigns.find((c) => c.id === p.campaignId || c.projectIds.includes(p.id))
                    return `<tr>
                      <td>${esc(p.plannedDate || 'No date set')}</td>
                      <td>${esc(camp?.name || 'None')}</td>
                      <td>${esc(engineFor(p.formatIndex).label)}</td>
                      <td>${esc(p.deliverable.title)}</td>
                      <td>${esc(statusLabel(p.planning))}</td>
                      <td>${esc(statusLabel(p.approval))}</td>
                      <td><button type="button" data-action="open-project-draft" data-id="${esc(p.id)}">Open</button></td>
                    </tr>`
                  })
                  .join('')}</tbody>
              </table></div>`
            : '<p class="pro-muted">No dated or scheduled projects yet. Set a planned date in a draft editor.</p>'
        }
      </div>
    `
    void projectsById
  }

  function renderSettings(): string {
    const s = state.settings
    const modelPool = [
      ...new Set([
        ...s.availableGeminiModels,
        ...GEMINI_MODEL_SPECS.map((m) => m.id),
        ...(s.pinnedModel ? [s.pinnedModel] : []),
      ]),
    ]
    const defaultCapModel = s.pinnedModel || 'gemini-3.8-flash'
    const currentUsage = (() => {
      try {
        return usage(defaultCapModel, '')
      } catch {
        return null
      }
    })()
    const routePreview = routeModelForWorkload('draft', {
      available: s.availableGeminiModels.length ? s.availableGeminiModels : DEFAULT_FALLBACK_PREVIEW,
      preferredModel: s.pinnedModel || undefined,
      routingMode: s.routingMode,
      allowPaid: s.allowPaid,
      tier: s.tier,
    })
    const life = modelLifecycle(s.pinnedModel || routePreview.model)
    const cacheNote = cachePlanningNote(
      s.pinnedModel || routePreview.model,
      'Fieldnote Studio system instruction prefix. '.repeat(40),
      s.tier,
    )
    return `
      <div class="pro-card">
        <h3>Model routing and generation settings</h3>
        <p class="pro-muted">Docs verified on ${esc(GEMINI_DOCS_RETRIEVED_AT)}. Default pool models are labeled unverified until you refresh the live model list for your key.</p>
        <form data-form="settings-form">
          <div class="pro-grid-3">
            <label for="proRoutingMode">Routing mode<select id="proRoutingMode" name="routingMode">${optionsHtml(
              [
                { value: 'auto', label: 'Automatic by workload and capabilities' },
                { value: 'pinned', label: 'Pinned model (with quota/server fallback)' },
              ],
              s.routingMode,
            )}</select></label>
            <label for="proPinnedModel">Pinned Gemini model (used when pinned, or as preferred)<select id="proPinnedModel" name="pinnedModel">${optionsHtml(
              modelPool.map((m) => ({ value: m, label: `${m} (${modelLifecycle(m).label})` })),
              s.pinnedModel || 'gemini-3.8-flash',
            )}</select></label>
            <label for="proTier">Your Google AI Studio billing tier<select id="proTier" name="tier">${optionsHtml(
              [
                { value: 'free', label: 'Free tier' },
                { value: 'paid', label: 'Paid tier (billing enabled)' },
              ],
              s.tier,
            )}</select></label>
            <label for="proConcurrency">Parallel jobs (1 to 4)<input type="number" id="proConcurrency" name="concurrency" min="1" max="4" step="1" value="${esc(s.concurrency)}" /></label>
            <label for="proPacingMs">User pacing between requests per model (ms, not Google RPM)<input type="number" id="proPacingMs" name="pacingMs" min="0" max="60000" step="100" value="${esc(s.pacingMs)}" /></label>
            <label for="proTimeoutSeconds">Per-attempt timeout (seconds)<input type="number" id="proTimeoutSeconds" name="timeoutSeconds" min="10" max="600" step="5" value="${esc(s.timeoutSeconds)}" /></label>
            <label for="proMaxRetries">Retries per model on transient failure (0 to 5)<input type="number" id="proMaxRetries" name="maxRetries" min="0" max="5" step="1" value="${esc(s.maxRetries)}" /></label>
            <label for="proResearchEnabled" class="pro-check" style="align-self:end">
              <input type="checkbox" id="proResearchEnabled" name="researchEnabled"${s.researchEnabled ? ' checked' : ''} />
              <span>Enable online SEO hypothesis in online runs</span>
            </label>
          </div>
          <label class="pro-check" for="proAllowPaid">
            <input type="checkbox" id="proAllowPaid" name="allowPaid"${s.allowPaid ? ' checked' : ''} />
            <span>Allow models without a free tier in automatic routing (may incur paid billing)</span>
          </label>
          <label class="pro-check" for="proDisableCacheWrites">
            <input type="checkbox" id="proDisableCacheWrites" name="disableCacheWrites"${s.disableCacheWrites ? ' checked' : ''} />
            <span>Disable explicit context cache creation (implicit caching may still apply on supported models)</span>
          </label>
          <button type="submit" class="primary">Save Studio AI settings</button>
        </form>
        <div class="pro-callout">
          <strong>Current auto-route preview for drafting:</strong> ${esc(routePreview.model)}. ${esc(routePreview.reason)}<br />
          <strong>Lifecycle of selected model:</strong> ${esc(life.label)} (${esc(life.canonicalId)}). ${esc(life.note)}
        </div>
        <p class="pro-muted">${esc(s.tier === 'free' ? UI_COPY.notices.freeTierDataUse : UI_COPY.notices.paidDataUse)}</p>
        <p class="pro-muted">${esc(cacheNote.note)}</p>
      </div>

      <div class="pro-card">
        <h3>Daily request budget cap (browser local counter)</h3>
        <p class="pro-muted">Fieldnote tracks counted requests per model and endpoint locally. Reaching a cap blocks further requests on that model until the next UTC day or until you change the cap. This is your own local budget guard, separate from Google's quota limits.</p>
        <div class="pro-grid-3">
          <label for="proCapModel">Model ID for cap<input id="proCapModel" value="${esc(defaultCapModel)}" /></label>
          <label for="proCapEndpoint">Endpoint key (blank for Gemini default)<input id="proCapEndpoint" value="" placeholder="Optional custom endpoint" /></label>
          <label for="proCapValue">Daily request cap (0 clears cap)<input type="number" id="proCapValue" min="0" max="100000" step="1" value="${esc(currentUsage?.cap || '')}" placeholder="e.g. 50" /></label>
        </div>
        <div class="pro-actions">
          <button type="button" data-action="set-daily-cap">${esc(UI_COPY.actions.setCap)}</button>
          <span class="pro-muted" id="proCapStatus">${currentUsage ? `Today on ${esc(defaultCapModel)}: ${currentUsage.requests} request(s), ${currentUsage.tokens} reported token(s), cap ${currentUsage.cap || 'none'}.` : ''}</span>
        </div>
      </div>

      <div class="pro-card">
        <h3>Cost estimate and context caching note</h3>
        <div class="pro-grid-3">
          <label for="proCostModel">Model<select id="proCostModel">${optionsHtml(
            modelPool.map((m) => ({ value: m, label: m })),
            s.pinnedModel || 'gemini-3.8-flash',
          )}</select></label>
          <label for="proCostInput">Estimated input tokens<input type="number" id="proCostInput" min="0" step="100" value="6000" /></label>
          <label for="proCostOutput">Estimated output tokens<input type="number" id="proCostOutput" min="0" step="100" value="1200" /></label>
          <label for="proCostCached">Estimated cached input tokens<input type="number" id="proCostCached" min="0" step="100" value="0" /></label>
        </div>
        <div class="pro-actions" style="margin-top:8px">
          <button type="button" data-action="estimate-cost">${esc(UI_COPY.actions.estimateCost)}</button>
        </div>
        <div id="proCostResult" class="pro-status">${esc(renderCostEstimateText(
          s.pinnedModel || 'gemini-3.8-flash',
          { inputTokens: 6000, outputTokens: 1200, cachedTokens: 0 },
          s.tier,
        ))}</div>
      </div>

      <div class="pro-card">
        <h3>Gemini model catalog (verified ${esc(GEMINI_DOCS_RETRIEVED_AT)})</h3>
        <p class="pro-muted">Sources:
          <a href="${esc(GEMINI_SOURCE_URLS.pricing)}" target="_blank" rel="noopener noreferrer">Pricing</a>,
          <a href="${esc(GEMINI_SOURCE_URLS.thinking)}" target="_blank" rel="noopener noreferrer">Thinking</a>,
          <a href="${esc(GEMINI_SOURCE_URLS.caching)}" target="_blank" rel="noopener noreferrer">Context caching</a>,
          <a href="${esc(GEMINI_SOURCE_URLS.deprecations)}" target="_blank" rel="noopener noreferrer">Deprecations and shutdowns</a>.
          All links are reference only and never fetched automatically.</p>
        <p class="pro-muted">General implicit cache reference floor: ${CACHE_FLOOR_TOKENS.toLocaleString()} tokens (per-model documented floors are shown below).</p>
        <div class="pro-table-wrap"><table>
          <thead><tr><th>Model</th><th>Pricing per 1M in / out (paid)</th><th>Free tier</th><th>Thinking config</th><th>Caching</th><th>Lifecycle and shutdown</th></tr></thead>
          <tbody>${GEMINI_MODEL_SPECS.map((m) => {
            const lc = modelLifecycle(m.id)
            const draftThink = thinkingConfigFor(m.id, 'draft')
            const capThink = thinkingConfigFor(m.id, 'caption')
            return `<tr>
              <td><strong>${esc(m.id)}</strong><br /><small class="pro-muted">${esc(m.label)}</small></td>
              <td>$${m.inputUsdPerMillion} / $${m.outputUsdPerMillion}${m.futurePricing ? `<br /><small class="pro-muted">From ${esc(m.futurePricing.fromDate)}: $${m.futurePricing.inputUsdPerMillion} / $${m.futurePricing.outputUsdPerMillion}</small>` : ''}</td>
              <td>${m.freeTier ? 'Available (data used to improve products: Yes per Google)' : 'No free tier listed'}</td>
              <td>${m.thinkingParam === 'budget' ? 'thinkingBudget' : 'thinkingLevel'}: ${esc(JSON.stringify(draftThink || {}))} for draft, ${esc(JSON.stringify(capThink || {}))} for short captions${m.thinkingLevels.length ? `<br /><small class="pro-muted">Levels: ${esc(m.thinkingLevels.join(', '))}</small>` : ''}</td>
              <td>${esc(m.contextCaching)}${m.implicitCacheFloorTokens ? `<br /><small class="pro-muted">Implicit floor ${m.implicitCacheFloorTokens.toLocaleString()} tokens</small>` : ''}</td>
              <td>${badge(lc.label, lc.state === 'current' ? 'ok' : lc.state === 'scheduled-shutdown' ? 'warning' : 'error')}<br /><small class="pro-muted">${m.shutdownDate ? 'Earliest shutdown: ' + esc(m.shutdownDate) + '. ' : ''}${esc(m.replacement ? 'Recommended replacement: ' + m.replacement + '. ' : '')}${esc(m.notes)}</small></td>
            </tr>`
          }).join('')}</tbody>
        </table></div>
      </div>

      <div class="pro-card">
        <h3>Live Gemini model list (explicit click only)</h3>
        ${
          s.modelsFetchedAt
            ? `<p>${badge('Fetched for this key: ' + s.modelsFetchedAt, 'ok')} ${s.availableGeminiModels.length} model(s) listed.</p>
              <p class="pro-muted">${esc(s.availableGeminiModels.join(', ') || 'No Gemini generateContent models returned.')}</p>`
            : `<p>${badge('Unverified fallback pool', 'warning')} ${esc(UI_COPY.notices.modelsUnverified)}</p>`
        }
        <p class="pro-muted">${esc(UI_COPY.notices.modelRefreshExplicit)}</p>
        <div class="pro-actions">
          <button type="button" data-action="refresh-models" data-busy-lock>${esc(UI_COPY.actions.refreshModels)}</button>
          <button type="button" data-action="open-ai-settings">${esc(UI_COPY.actions.openAiSettings)}</button>
        </div>
      </div>

      <div class="pro-card">
        <h3>API keys and browser security</h3>
        <div class="pro-callout warn"><strong>Security notice.</strong> ${esc(UI_COPY.notices.keyBrowserWarning)}</div>
        <p><strong>Session-only key status:</strong> ${sessionGeminiKey ? badge('Active in page memory', 'ok') : badge('No session key set', '')}</p>
        <p class="pro-muted">${esc(UI_COPY.notices.sessionKeyNote)}</p>
        <form data-form="session-key-form">
          <label for="proSessionKey">Gemini API key (session memory only)<input type="password" id="proSessionKey" autocomplete="off" spellcheck="false" /></label>
          <div class="pro-actions">
            <button type="submit" class="primary">${esc(UI_COPY.actions.applySessionKey)}</button>
            <button type="button" data-action="clear-session-key">${esc(UI_COPY.actions.clearSessionKey)}</button>
          </div>
        </form>
        <details class="pro-details">
          <summary>${esc(UI_COPY.notices.relayTitle)}</summary>
          <p>${esc(UI_COPY.notices.relayBody)}</p>
          <p class="pro-muted">Default Gemini stream endpoint pattern used by Studio: ${esc(buildGeminiStreamUrl('gemini-3.8-flash'))} (key is sent in the x-goog-api-key header, never in the URL query).</p>
        </details>
      </div>

      <div class="pro-card">
        <h3>Backups and restore (never include API keys)</h3>
        <p class="pro-muted">${esc(UI_COPY.notices.studioKeyNeverExported)} Studio state is also mirrored into each saved site's <code>studio</code> array in <code>fieldnote.sites.v1</code> when you save to Fieldnote saved sites, so classic full backups carry Studio drafts and ledgers too.</p>
        <div class="pro-actions">
          <button type="button" data-action="backup-studio">${esc(UI_COPY.actions.backupStudio)}</button>
          <button type="button" data-action="backup-full">${esc(UI_COPY.actions.backupFull)}</button>
          <button type="button" data-action="reload-page">${esc(UI_COPY.actions.reloadPage)}</button>
        </div>
        <div class="pro-grid-2" style="margin-top:12px">
          <label for="proStudioRestoreFile">Restore Studio backup file (additive merge, existing items win)
            <input type="file" id="proStudioRestoreFile" accept=".json,application/json" data-field="studioBackupFile" />
          </label>
          <label for="proFullRestoreFile">Restore full Fieldnote backup file (additive merge into saved sites and Studio)
            <input type="file" id="proFullRestoreFile" accept=".json,application/json" data-field="fullBackupFile" />
          </label>
        </div>
        <p class="pro-muted">${esc(UI_COPY.notices.saveSitesReload)}</p>
      </div>
    `
  }

  const draftForm = {
    briefId: '',
    seedTopic: '',
    goal: '',
    targetUrl: '',
    instructions: '',
    ctaType: 'LEARN_MORE',
    ctaUrl: '',
    startDate: '',
    endDate: '',
    startTime: '',
    endTime: '',
    offerText: '',
    eventDescription: '',
    couponCode: '',
    termsConditions: '',
    campaignId: '',
  }
  let onlineResearchFlag = state.settings.researchEnabled
  let lastDraftFormClientId = ''

  function resetDraftFormForClient(ws: NonNullable<ReturnType<typeof getActiveClient>> | null): void {
    lastDraftFormClientId = ws ? ws.profileId : ''
    draftForm.briefId = ws?.briefs[0]?.id || ''
    draftForm.seedTopic = ws
      ? ws.briefs[0]?.seedTopic || ws.profile.topics[0]?.name || ws.profile.name
      : ''
    draftForm.goal = ws?.briefs[0]?.goal || ''
    draftForm.targetUrl = ws?.briefs[0]?.targetPageUrl || ws?.profile.site || ''
    draftForm.instructions = ''
    draftForm.ctaType = 'LEARN_MORE'
    draftForm.ctaUrl = ''
    draftForm.startDate = ''
    draftForm.endDate = ''
    draftForm.startTime = ''
    draftForm.endTime = ''
    draftForm.offerText = ''
    draftForm.eventDescription = ''
    draftForm.couponCode = ''
    draftForm.termsConditions = ''
    draftForm.campaignId = ''
  }

  function ensureDraftFormForClient(ws: NonNullable<ReturnType<typeof getActiveClient>> | null): void {
    const currentId = ws ? ws.profileId : ''
    if (lastDraftFormClientId !== currentId) resetDraftFormForClient(ws)
  }

  function fillDraftFormFromBrief(ws: NonNullable<ReturnType<typeof getActiveClient>>, briefId: string): void {
    const b = ws.briefs.find((x) => x.id === briefId)
    draftForm.briefId = b ? b.id : ''
    draftForm.seedTopic = b ? b.seedTopic : draftForm.seedTopic || ws.profile.topics[0]?.name || ws.profile.name
    draftForm.goal = b ? b.goal : draftForm.goal || ''
    draftForm.targetUrl = b ? b.targetPageUrl : draftForm.targetUrl || ws.profile.site
    lastDraftFormClientId = ws.profileId
  }

  function selectClient(clientId: string): void {
    if (clientId && !state.clients[clientId]) return
    state.settings.activeClientId = clientId
    selectedProjectId = ''
    qcProjectId = ''
    selectedSeoBriefId = ''
    selectedSectionIndex = 0
    importedKeywords = []
    importReportText = ''
    streamByPlatform = new Map()
    statusByPlatform = new Map()
    runStatsHtml = ''
    resetDraftFormForClient(getActiveClient())
    persist()
    renderPanel(false)
  }

  function ensureSampleClient(): NonNullable<ReturnType<typeof getActiveClient>> {
    const existing = state.clients[UI_COPY.fictional.site]
    if (existing) {
      if (state.settings.activeClientId !== existing.profileId) resetDraftFormForClient(existing)
      state.settings.activeClientId = existing.profileId
      return existing
    }
    const ws = createFictionalSampleWorkspace()
    state.clients[ws.profileId] = ws
    state.settings.activeClientId = ws.profileId
    resetDraftFormForClient(ws)
    persist()
    return ws
  }

  function findProjectInWs(
    ws: NonNullable<ReturnType<typeof getActiveClient>> | null,
    id: string,
  ): StudioProject | null {
    if (!ws) return null
    return ws.projects.find((p) => p.id === id) || null
  }

  function replaceProjectInWs(
    ws: NonNullable<ReturnType<typeof getActiveClient>>,
    nextProj: StudioProject,
  ): void {
    ws.projects = ws.projects.map((p) => (p.id === nextProj.id ? nextProj : p))
    ws.updatedAt = nowIso()
    persist()
  }

  function openStudio(): void {
    state = loadStudioState()
    onlineResearchFlag = state.settings.researchEnabled
    lastDraftFormClientId = ''
    resetDraftFormForClient(getActiveClient())
    renderShell()
    renderPanel(true)
    if (!dialog.open) dialog.showModal()
  }

  function closeStudio(): void {
    activeController?.abort()
    activeController = null
    if (dialog.open) dialog.close()
    else document.getElementById('studioPro')?.focus()
  }

  dialog.addEventListener('close', () => {
    activeController?.abort()
    activeController = null
    busy = false
    document.getElementById('studioPro')?.focus()
  })

  dialog.addEventListener('cancel', () => {
    activeController?.abort()
    activeController = null
  })

  function renderProgressListDom(): void {
    const wrap = dialog.querySelector('#proRunProgressWrap')
    if (!wrap) return
    const ul = wrap.querySelector('#proRunProgress')
    const empty = wrap.querySelector('#proRunProgressEmpty')
    const entries = [...statusByPlatform.entries()]
    if (ul) {
      ul.innerHTML = entries
        .map(([k, v]) => {
          const label = k === 'general' ? 'Studio' : engineFor(Number(k)).label
          return `<li data-progress-key="${esc(k)}"><strong>${esc(label)}:</strong> ${esc(v)}</li>`
        })
        .join('')
    } else if (empty && entries.length) {
      const list = document.createElement('ul')
      list.id = 'proRunProgress'
      list.innerHTML = entries
        .map(
          ([k, v]) =>
            `<li data-progress-key="${esc(k)}"><strong>${esc(k === 'general' ? 'Studio' : engineFor(Number(k)).label)}:</strong> ${esc(v)}</li>`,
        )
        .join('')
      empty.replaceWith(list)
    }
  }

  function updateStreamDom(platformIndex: number, partialText: string): void {
    const grid = dialog.querySelector('#proStreamGrid')
    if (!grid) return
    let pre = grid.querySelector<HTMLPreElement>(`pre[data-stream-platform="${platformIndex}"]`)
    if (!pre) {
      const holder = document.createElement('div')
      holder.style.marginTop = '8px'
      const label = document.createElement('strong')
      label.className = 'pro-muted'
      label.textContent = engineFor(platformIndex).label + ' stream preview'
      pre = document.createElement('pre')
      pre.className = 'pro-stream'
      pre.setAttribute('data-stream-platform', String(platformIndex))
      holder.append(label, pre)
      grid.append(holder)
    }
    pre.textContent = partialText.slice(-8000)
  }

  async function runGeneration(mode: 'auto' = 'auto'): Promise<void> {
    const ws = getActiveClient()
    if (!ws) {
      setStatus('Choose or create a client workspace before generating.', 'error')
      activeTab = 'clients'
      renderPanel(false)
      return
    }
    if (busy) return
    if (!selectedFormats.size) {
      setStatus('Select at least one platform before generating.', 'error')
      studioSubview = 'brief'
      renderPanel(false)
      return
    }
    const formatsList = [...selectedFormats].sort((a, b) => a - b)
    const brief = draftForm.briefId ? ws.briefs.find((b) => b.id === draftForm.briefId) : undefined
    const seedTopic =
      cleanText(draftForm.seedTopic) ||
      brief?.seedTopic ||
      cleanText(ws.profile.topics[0]?.name) ||
      ws.profile.name
    const goal = cleanText(draftForm.goal) || brief?.goal || ''
    const targetUrl = cleanText(draftForm.targetUrl) || brief?.targetPageUrl || ws.profile.site
    const metaOverrides = buildMetaOverridesFromForm()
    const perPlatform = formatsList.map((formatIndex) => ({
      formatIndex,
      subtype: subtypeChoices.get(formatIndex) || engineFor(formatIndex).defaultSubtype,
    }))
    const profileId = ws.profileId
    const campaignId = draftForm.campaignId
    const runDraftFormClientId = lastDraftFormClientId

    statusByPlatform = new Map()
    streamByPlatform = new Map()
    runStatsHtml = ''
    const controller = new AbortController()
    activeController = controller
    setBusy(true)
    setStatus(
      `Generating ${perPlatform.length} draft(s) with your configured AI. If AI cannot run, drafts are filled locally on this device.`,
    )
    renderPanel(false)

    try {
      const connections = await currentConnections()
      const res = await generateStudioDrafts({
        business: ws.profile,
        industry: ws.industry,
        isHotel: ws.isHotel,
        facts: ws.facts,
        ...(brief ? { seo: brief } : {}),
        seedTopic,
        goal,
        targetUrl,
        userInstructions: cleanText(draftForm.instructions),
        metaOverrides,
        perPlatform,
        mode,
        onlineResearch: onlineResearchFlag,
        importedKeywordHints: importedKeywords.map((k) => k.keyword),
        settings: state.settings,
        ...(connections ? { connections } : {}),
        signal: controller.signal,
        onChunk: (platformIndex, partialText) => {
          streamByPlatform.set(platformIndex, partialText)
          updateStreamDom(platformIndex, partialText)
        },
        onStatus: (ev) => {
          const key = ev.platformIndex !== undefined ? String(ev.platformIndex) : 'general'
          const modelPart = ev.model ? ` (${ev.model})` : ''
          const msgPart = ev.message ? `: ${ev.message}` : ''
          statusByPlatform.set(key, `${ev.status}${modelPart}${msgPart}`)
          renderProgressListDom()
        },
      })

      const wsNow = state.clients[profileId]
      if (!wsNow) throw Error('The active client was removed during generation.')

      const nextBriefs = wsNow.briefs.some((b) => b.id === res.brief.id)
        ? wsNow.briefs.map((b) => (b.id === res.brief.id ? res.brief : b))
        : [res.brief, ...wsNow.briefs]

      const newProjects: StudioProject[] = res.projects.map((p) => {
        const siblings = res.deliverables.filter((s) => s.id !== p.deliverable.id)
        const qc =
          res.qualityReports[p.deliverable.id] ||
          validateDeliverable(p.deliverable, {
            business: wsNow.profile,
            seo: res.brief,
            facts: wsNow.facts,
            industry: wsNow.industry,
            isHotel: wsNow.isHotel,
            siblings,
          })
        return {
          ...p,
          campaignId: campaignId || p.campaignId,
          quality: qc,
        }
      })

      wsNow.briefs = nextBriefs
      wsNow.projects = [...newProjects, ...wsNow.projects]
      if (campaignId) {
        wsNow.campaigns = wsNow.campaigns.map((c) =>
          c.id === campaignId
            ? {
                ...c,
                projectIds: [...new Set([...c.projectIds, ...newProjects.map((p) => p.id)])],
                updatedAt: nowIso(),
              }
            : c,
        )
      }
      wsNow.updatedAt = nowIso()
      selectedSeoBriefId = res.brief.id
      selectedProjectId = newProjects[0]?.id || ''
      qcProjectId = selectedProjectId
      if (lastDraftFormClientId === runDraftFormClientId && state.settings.activeClientId === profileId) {
        draftForm.briefId = res.brief.id
      }
      if (campaignId && !wsNow.campaigns.some((c) => c.id === campaignId)) draftForm.campaignId = ''

      const ttftValues = Object.entries(res.stats.ttftMsByPlatform).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number',
      )
      const avgTtft = ttftValues.length
        ? Math.round(ttftValues.reduce((n, [, v]) => n + v, 0) / ttftValues.length)
        : null
      const modelList = [...new Set(Object.values(res.stats.modelsByPlatform).filter(Boolean))]
      const fallbackNote = res.fallbacks.length
        ? `<div class="pro-callout warn"><strong>${res.fallbacks.length} fallback(s) used:</strong><ul>${res.fallbacks
            .map((f) => `<li>${esc(f.label)}: ${esc(f.reason)}</li>`)
            .join('')}</ul></div>`
        : ''
      runStatsHtml = `<div class="pro-callout" style="margin-top:12px">
        <strong>Last run (${esc(res.stats.mode)}):</strong> ${newProjects.length} draft(s) in ${res.stats.durationMs} ms,
        ${res.stats.totalAttempts} model attempt(s), estimated cost ${esc(fmtUsd(res.stats.totalCostUsd))},
        ${avgTtft !== null ? 'average time to first token ' + avgTtft + ' ms (simulated or provider stream)' : 'no streamed tokens (offline or non-stream)'}.
        ${modelList.length ? ' Models: ' + esc(modelList.join(', ')) + '.' : ''}
        <br /><span class="pro-muted">${esc(res.routingNote)} ${esc(res.researchNote)}</span>
      </div>${fallbackNote}`

      persist()
      studioSubview = 'draft'
      setStatus(
        `Generated ${newProjects.length} draft(s) (${res.stats.mode}). Every draft starts as Draft / Unplanned. Nothing was published.`,
      )
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err), 'error')
    } finally {
      activeController = null
      setBusy(false)
      renderPanel(false)
    }
  }

  function collectMetaFromForm(fd: FormData, currentMeta: Deliverable['meta']): Deliverable['meta'] {
    const str = (k: string) => String(fd.get(k) || '').trim()
    return {
      ...currentMeta,
      searchDescription: str('searchDescription'),
      subtitle: str('subtitle'),
      caption: str('caption'),
      magazine: str('magazine'),
      linkUrl: str('linkUrl'),
      greeting: str('greeting'),
      category: str('category'),
      ctaType: str('ctaType'),
      ctaUrl: str('ctaUrl'),
      startDate: str('startDate'),
      endDate: str('endDate'),
      startTime: str('startTime'),
      endTime: str('endTime'),
      couponCode: str('couponCode'),
      redeemOnlineUrl: str('redeemOnlineUrl'),
      termsConditions: str('termsConditions'),
    }
  }

  function readSlidesFromDom(): { heading: string; point: string; notes?: string }[] {
    const out: { heading: string; point: string; notes?: string }[] = []
    const headingInputs = Array.from(dialog.querySelectorAll<HTMLInputElement>('input[id^="proSlideH"]'))
    for (const h of headingInputs) {
      const match = /^proSlideH(\d+)$/.exec(h.id)
      if (!match) continue
      const i = Number(match[1])
      const pointEl = dialog.querySelector<HTMLTextAreaElement>(`#proSlideP${i}`)
      const notesEl = dialog.querySelector<HTMLInputElement>(`#proSlideN${i}`)
      const heading = cleanText(h.value)
      const point = cleanText(pointEl?.value || '')
      const notes = cleanText(notesEl?.value || '')
      if (heading || point) out.push({ heading, point, ...(notes ? { notes } : {}) })
    }
    return out
  }

  function saveDraftFromForm(
    ws: NonNullable<ReturnType<typeof getActiveClient>>,
    proj: StudioProject,
    form: HTMLFormElement,
    label = 'Manual draft edit',
  ): StudioProject {
    const fd = new FormData(form)
    const str = (k: string) => String(fd.get(k) || '').trim()
    const splitList = (v: string) =>
      v
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
    const currentSlides = Array.isArray(proj.deliverable.meta.slides)
      ? readSlidesFromDom()
      : undefined
    const hasSlideInputs = !!dialog.querySelector('#proSlidesList')
    const metaPatch = collectMetaFromForm(fd, proj.deliverable.meta)
    if (hasSlideInputs && currentSlides) metaPatch.slides = currentSlides
    let next = updateDeliverable(
      proj,
      {
        title: str('title') || proj.deliverable.title,
        keyword: str('keyword'),
        secondaryKeywords: splitList(str('secondaryKeywords')),
        tags: splitList(str('tags')),
        targetUrl: str('targetUrl'),
        canonicalUrl: str('canonicalUrl'),
        angle: str('angle'),
        body: String(fd.get('body') ?? proj.deliverable.body),
        meta: metaPatch,
      },
      { revisionLabel: label },
    )
    next = { ...next, title: next.deliverable.title }
    replaceProjectInWs(ws, next)
    return next
  }

  function runLocalQcForProject(
    ws: NonNullable<ReturnType<typeof getActiveClient>>,
    proj: StudioProject,
    messagePrefix: string,
  ): void {
    const report = computeLocalReport(ws, proj)
    ws.projects = ws.projects.map((p) =>
      p.id === proj.id ? { ...p, quality: report, updatedAt: nowIso() } : p,
    )
    ws.updatedAt = nowIso()
    persist()
    setStatus(
      `${messagePrefix} Local score ${report.score}/100 (${report.gate}), ${report.findings.filter((f) => f.severity === 'error').length} error(s), ${report.findings.filter((f) => f.severity === 'warning').length} warning(s).`,
      report.gate === 'blocked' ? 'error' : 'info',
    )
    renderPanel(false)
  }

  async function handleClick(e: MouseEvent): Promise<void> {
    const target = e.target as HTMLElement | null
    if (!target) return
    const tabBtn = target.closest<HTMLButtonElement>('[role="tab"][data-tab]')
    if (tabBtn && tabBtn.dataset.tab) {
      setTab(tabBtn.dataset.tab as TabId)
      return
    }
    const btn = target.closest<HTMLElement>('[data-action]')
    if (!btn) return
    const action = btn.getAttribute('data-action') || ''
    const id = btn.getAttribute('data-id') || ''
    const ws = getActiveClient()

    if (action === 'close') {
      closeStudio()
      return
    }
    if (action === 'go-tab') {
      const t = btn.getAttribute('data-target-tab') as TabId
      if (TABS.some((x) => x.id === t)) setTab(t)
      return
    }
    if (action === 'new-client') {
      if (busy) return
      let n = Object.keys(state.clients).length + 1
      let site = `https://client-${n}.example`
      while (state.clients[site]) {
        n++
        site = `https://client-${n}.example`
      }
      const profile = createBlankBusiness('New client', site)
      const wsNew = emptyClientWorkspace(profile, '')
      state.clients[wsNew.profileId] = wsNew
      state.settings.activeClientId = wsNew.profileId
      persist()
      activeTab = 'clients'
      renderPanel(false)
      dialog.querySelector<HTMLInputElement>('#proClientName')?.focus()
      setStatus('Blank client workspace created. Fill in the profile, save, then add or suggest facts for review.')
      return
    }
    if (action === 'load-form') {
      const profile = readClassicFormProfile()
      if (!profile) {
        setStatus(
          'Could not read a valid website address from the classic Fieldnote form. Enter a website in the Website field above and try again.',
          'error',
        )
        return
      }
      const existing = state.clients[profile.site]
      if (existing) {
        existing.profile = profile
        existing.updatedAt = nowIso()
        state.settings.activeClientId = existing.profileId
      } else {
        const created = emptyClientWorkspace(profile, '')
        state.clients[created.profileId] = created
        state.settings.activeClientId = created.profileId
      }
      persist()
      activeTab = 'clients'
      renderPanel(false)
      setStatus(
        'Loaded profile fields from the classic Fieldnote form into Studio. Review and save, then suggest or add facts explicitly. Tone sample was not turned into a fact.',
      )
      return
    }
    if (action === 'load-sample') {
      const existed = !!state.clients[UI_COPY.fictional.site]
      const sample = ensureSampleClient()
      activeTab = 'clients'
      renderPanel(false)
      setStatus(
        existed
          ? `${sample.profile.name} fictional workspace selected (existing edits kept).`
          : `${sample.profile.name} fictional workspace loaded with sample approved facts and an offline SEO brief.`,
      )
      return
    }
    if (action === 'quick-sample') {
      if (busy) return
      const sample = ensureSampleClient()
      selectedFormats = new Set([0, 1, 2, 3, 7])
      const b = sample.briefs[0]
      draftForm.briefId = b ? b.id : ''
      draftForm.seedTopic = b ? b.seedTopic : 'beginner pottery wheel classes'
      draftForm.goal = b ? b.goal : 'Help a first-time participant understand a pottery session.'
      draftForm.targetUrl = b ? b.targetPageUrl : 'https://moss.example/workshops'
      activeTab = 'content'
      studioSubview = 'brief'
      await runGeneration('auto')
      return
    }

    if (!ws) {
      if (action !== 'reload-page') setStatus('Select or create an active client first.', 'error')
    }

    switch (action) {
      case 'delete-client': {
        if (!ws || busy) return
        delete state.clients[ws.profileId]
        state.settings.activeClientId = Object.keys(state.clients)[0] || ''
        persist()
        renderPanel(false)
        setStatus(
          'Client removed from Studio storage only. Any copy already saved in classic Fieldnote saved sites is unchanged.',
        )
        return
      }
      case 'suggest-facts': {
        if (!ws) return
        // Persist unsaved profile form fields before suggesting so suggestions reflect what you see.
        const form = dialog.querySelector<HTMLFormElement>('form[data-form="client-profile"]')
        if (form) applyClientProfileForm(ws, form, false)
        const before = ws.facts.length
        const suggested = suggestProfileFacts(ws.profile, ws.facts)
        ws.facts = [...ws.facts, ...suggested]
        ws.updatedAt = nowIso()
        persist()
        renderPanel(false)
        setStatus(
          `Added ${ws.facts.length - before} pending fact suggestion(s) from profile fields (none from tone sample). Review and approve each fact before it enters prompts.`,
        )
        return
      }
      case 'approve-fact': {
        if (!ws) return
        const exp = dialog.querySelector<HTMLInputElement>(`#exp-${CSS.escape(id)}`)?.value || ''
        if (exp && !isIsoDate(exp)) {
          setStatus('Enter a valid expiry date (YYYY-MM-DD) or clear the date field.', 'error')
          return
        }
        ws.facts = approveFact(ws.facts, id, exp ? { expiresAt: exp } : {})
        if (exp) ws.facts = setFactExpiry(ws.facts, id, exp)
        ws.updatedAt = nowIso()
        persist()
        renderPanel(false)
        setStatus('Fact approved. It now enters prompts and validation until its expiry date (if any).')
        return
      }
      case 'approve-all-pending': {
        if (!ws) return
        const pendingIds = ws.facts.filter((f) => f.status === 'pending').map((f) => f.id)
        for (const pid of pendingIds) ws.facts = approveFact(ws.facts, pid)
        ws.updatedAt = nowIso()
        persist()
        renderPanel(false)
        setStatus(`Approved ${pendingIds.length} pending fact(s) by your explicit click.`)
        return
      }
      case 'reject-fact': {
        if (!ws) return
        ws.facts = rejectFact(ws.facts, id)
        ws.updatedAt = nowIso()
        persist()
        renderPanel(false)
        setStatus('Fact marked rejected and excluded from all prompts.')
        return
      }
      case 'expire-fact': {
        if (!ws) return
        ws.facts = expireFact(ws.facts, id)
        ws.updatedAt = nowIso()
        persist()
        renderPanel(false)
        setStatus('Fact expired immediately (expiry set to yesterday) and excluded from prompts. History kept.')
        return
      }
      case 'set-expiry-fact': {
        if (!ws) return
        const exp = dialog.querySelector<HTMLInputElement>(`#exp-${CSS.escape(id)}`)?.value || ''
        if (exp && !isIsoDate(exp)) {
          setStatus('Enter a valid date in YYYY-MM-DD format.', 'error')
          return
        }
        ws.facts = setFactExpiry(ws.facts, id, exp)
        ws.updatedAt = nowIso()
        persist()
        renderPanel(false)
        setStatus(exp ? `Fact expiry set to ${exp}.` : 'Fact expiry cleared (no expiry date).')
        return
      }
      case 'remove-fact': {
        if (!ws) return
        ws.facts = removeFact(ws.facts, id)
        ws.updatedAt = nowIso()
        persist()
        renderPanel(false)
        setStatus('Fact removed from the ledger.')
        return
      }
      case 'save-to-sites': {
        if (!ws) return
        const form = dialog.querySelector<HTMLFormElement>('form[data-form="client-profile"]')
        if (form) applyClientProfileForm(ws, form, true)
        persist()
        const res = upsertClientIntoSavedSites(ws)
        setStatus(res.message, res.ok ? 'info' : 'error')
        return
      }
      case 'build-seo-offline': {
        if (!ws) return
        const seed = cleanText(dialog.querySelector<HTMLInputElement>('#proSeoSeed')?.value || '')
        const goal = cleanText(dialog.querySelector<HTMLInputElement>('#proSeoGoal')?.value || '')
        const target = cleanText(dialog.querySelector<HTMLInputElement>('#proSeoTarget')?.value || '')
        const brief = buildOfflineSeoBrief(ws.profile, seed, goal, ws.facts, {
          imported: importedKeywords,
          ...(target ? { targetPageUrl: target } : {}),
        })
        ws.briefs = [brief, ...ws.briefs.filter((b) => b.id !== brief.id)]
        selectedSeoBriefId = brief.id
        fillDraftFormFromBrief(ws, brief.id)
        ws.updatedAt = nowIso()
        persist()
        renderPanel(false)
        setStatus(
          `Offline SEO brief built with ${brief.keywords.length} keyword row(s). Non-imported volume, difficulty and CPC are Unavailable. Target URL: ${brief.targetPageUrl}`,
        )
        return
      }
      case 'seo-online': {
        if (!ws || busy) return
        const seed = cleanText(dialog.querySelector<HTMLInputElement>('#proSeoSeed')?.value || '') || ws.profile.name
        const goal = cleanText(dialog.querySelector<HTMLInputElement>('#proSeoGoal')?.value || '')
        const target = cleanText(dialog.querySelector<HTMLInputElement>('#proSeoTarget')?.value || '')
        const baseBrief = buildOfflineSeoBrief(ws.profile, seed, goal, ws.facts, {
          imported: importedKeywords,
          ...(target ? { targetPageUrl: target } : {}),
        })
        const controller = new AbortController()
        activeController = controller
        setBusy(true)
        setStatus('Running online SEO keyword and intent hypothesis. This makes an online model request.')
        try {
          const connections = await currentConnections()
          const res = await runSeoHypothesisOnline({
            business: ws.profile,
            industry: ws.industry,
            facts: ws.facts,
            brief: baseBrief,
            importedKeywords: importedKeywords.map((k) => k.keyword),
            settings: state.settings,
            connections,
            signal: controller.signal,
          })
          ws.briefs = [res.brief, ...ws.briefs.filter((b) => b.id !== res.brief.id)]
          selectedSeoBriefId = res.brief.id
          fillDraftFormFromBrief(ws, res.brief.id)
          persist()
          setStatus(
            `Online SEO hypothesis complete (${res.model}, estimated cost ${fmtUsd(res.costUsd)}). Imported metrics preserved. Non-imported volume, difficulty and CPC remain Unavailable.`,
          )
        } catch (err) {
          setStatus(err instanceof Error ? err.message : String(err), 'error')
        } finally {
          activeController = null
          setBusy(false)
          renderPanel(false)
        }
        return
      }
      case 'import-keywords': {
        const ta = dialog.querySelector<HTMLTextAreaElement>('#proKeywordImport')
        keywordImportDraft = ta?.value || keywordImportDraft
        applyKeywordImportText(keywordImportDraft, keywordImportFilename)
        renderPanel(false)
        return
      }
      case 'clear-imported-keywords': {
        importedKeywords = []
        importReportText = 'Cleared imported keywords for the next brief.'
        renderPanel(false)
        return
      }
      case 'use-brief-for-content': {
        fillDraftFormFromBrief(ws, id)
        activeTab = 'content'
        studioSubview = 'brief'
        renderPanel(false)
        setStatus('SEO brief selected in Content Studio. Choose platforms and generate when ready.')
        return
      }
      case 'content-subview':
      case 'go-content-subview': {
        const sv = btn.getAttribute('data-subview') as StudioSubview
        if (['brief', 'research', 'draft', 'quality'].includes(sv)) {
          studioSubview = sv
          renderPanel(false)
        }
        return
      }
      case 'select-all-platforms': {
        selectedFormats = new Set(PLATFORM_ENGINES.map((e) => e.formatIndex))
        renderPanel(false)
        return
      }
      case 'clear-platforms': {
        selectedFormats = new Set()
        renderPanel(false)
        return
      }
      case 'generate-content':
        await runGeneration('auto')
        return
      case 'cancel-run': {
        activeController?.abort()
        setStatus('Cancellation requested. Active streams abort and no further retries start.')
        return
      }
      case 'select-project': {
        selectedProjectId = id
        studioSubview = 'draft'
        renderPanel(false)
        return
      }
      case 'open-project': {
        const clientId = btn.getAttribute('data-client-id') || ''
        if (clientId && state.clients[clientId]) state.settings.activeClientId = clientId
        selectedProjectId = id
        qcProjectId = id
        persist()
        activeTab = 'content'
        studioSubview = 'draft'
        renderPanel(false)
        return
      }
      case 'open-project-draft': {
        selectedProjectId = id
        qcProjectId = id
        activeTab = 'content'
        studioSubview = 'draft'
        renderPanel(false)
        return
      }
      case 'open-project-qc': {
        qcProjectId = id
        selectedProjectId = id
        activeTab = 'quality'
        renderPanel(false)
        return
      }
      case 'slide-add':
      case 'slide-remove': {
        if (!ws) return
        const proj = findProjectInWs(ws, id)
        if (!proj) return
        const form = dialog.querySelector<HTMLFormElement>('form[data-form="edit-draft"]')
        let base = form ? saveDraftFromForm(ws, proj, form, 'Draft edit before slide change') : proj
        const slides = Array.isArray(base.deliverable.meta.slides) ? [...base.deliverable.meta.slides] : []
        if (action === 'slide-add') {
          slides.push({
            heading: 'New slide heading',
            point: 'Write one clear point grounded in approved facts.',
          })
          base = updateDeliverable(base, { meta: { ...base.deliverable.meta, slides } }, { revisionLabel: 'Slide added' })
        } else {
          slides.pop()
          base = updateDeliverable(base, { meta: { ...base.deliverable.meta, slides } }, { revisionLabel: 'Slide removed' })
        }
        replaceProjectInWs(ws, { ...base, title: base.deliverable.title })
        renderPanel(false)
        return
      }
      case 'section-offline':
      case 'intro-offline':
      case 'conclusion-offline': {
        if (!ws) return
        const proj = findProjectInWs(ws, id)
        if (!proj) return
        const currentBody = dialog.querySelector<HTMLTextAreaElement>('#proD_body')?.value ?? proj.deliverable.body
        const tone = (dialog.querySelector<HTMLSelectElement>('#proSectionTone')?.value || 'warm') as SectionTone
        const length = (dialog.querySelector<HTMLSelectElement>('#proSectionLength')?.value || 'standard') as SectionLength
        let nextBody = currentBody
        let label = 'Offline section rewrite'
        if (action === 'section-offline') {
          const sel = Number(dialog.querySelector<HTMLSelectElement>('#proSectionSelect')?.value ?? selectedSectionIndex)
          selectedSectionIndex = Number.isInteger(sel) && sel >= 0 ? sel : 0
          nextBody = regenerateSectionOffline(currentBody, selectedSectionIndex, {
            tone,
            length,
            topic: proj.deliverable.keyword,
            businessName: ws.profile.name,
          })
          label = `Offline rewrite of section ${selectedSectionIndex + 1}`
        } else if (action === 'intro-offline') {
          nextBody = rewriteIntroOffline(currentBody, { tone, length, topic: proj.deliverable.keyword, businessName: ws.profile.name })
          selectedSectionIndex = 0
          label = 'Offline intro rewrite'
        } else {
          nextBody = rewriteConclusionOffline(currentBody, { tone, length, topic: proj.deliverable.keyword, businessName: ws.profile.name })
          label = 'Offline conclusion rewrite'
        }
        const nextProj = replaceDeliverableBody(proj, nextBody, label)
        replaceProjectInWs(ws, nextProj)
        renderPanel(false)
        setStatus(`${label} applied offline with zero network requests. Saved previous version to revision history. Local QC re-runs on demand.`)
        return
      }
      case 'section-ai': {
        if (!ws || busy) return
        const proj = findProjectInWs(ws, id)
        if (!proj) return
        const currentBody = dialog.querySelector<HTMLTextAreaElement>('#proD_body')?.value ?? proj.deliverable.body
        const draftForPrompt: Deliverable = { ...proj.deliverable, body: currentBody }
        const sections = listEditableSections(currentBody)
        const sel = Number(dialog.querySelector<HTMLSelectElement>('#proSectionSelect')?.value ?? selectedSectionIndex)
        const sectionIndex = Number.isInteger(sel) && sel >= 0 && sel < sections.length ? sel : 0
        selectedSectionIndex = sectionIndex
        const tone = (dialog.querySelector<HTMLSelectElement>('#proSectionTone')?.value || 'warm') as SectionTone
        const length = (dialog.querySelector<HTMLSelectElement>('#proSectionLength')?.value || 'standard') as SectionLength
        const instruction = cleanText(dialog.querySelector<HTMLInputElement>('#proSectionInstruction')?.value || '')
        const controller = new AbortController()
        activeController = controller
        setBusy(true)
        setStatus(`Rewriting section ${sectionIndex + 1} online. This makes an online AI request.`)
        try {
          const connections = await currentConnections()
          const res = await generateSectionAi({
            deliverable: draftForPrompt,
            sectionIndex,
            instruction,
            tone,
            length,
            facts: ws.facts,
            settings: state.settings,
            connections,
            signal: controller.signal,
          })
          const nextBody = replaceSection(currentBody, sectionIndex, res.text)
          const nextProj = replaceDeliverableBody(proj, nextBody, `AI section rewrite (${res.model})`)
          replaceProjectInWs(ws, nextProj)
          setStatus(`Section ${sectionIndex + 1} rewritten by ${res.model} (estimated cost ${fmtUsd(res.costUsd)}). Previous draft saved to revision history. Run local QC to verify.`)
        } catch (err) {
          setStatus(err instanceof Error ? err.message : String(err), 'error')
        } finally {
          activeController = null
          setBusy(false)
          renderPanel(false)
        }
        return
      }
      case 'restore-revision': {
        if (!ws) return
        const proj = findProjectInWs(ws, id)
        const revId = dialog.querySelector<HTMLSelectElement>('#proRevisionSelect')?.value || ''
        if (!proj || !revId) {
          setStatus('Choose a saved revision to restore.', 'error')
          return
        }
        try {
          const next = restoreRevision(proj, revId)
          replaceProjectInWs(ws, next)
          renderPanel(false)
          setStatus('Revision restored. Previous draft saved as a revision. Run local QC before posting.')
        } catch (err) {
          setStatus(err instanceof Error ? err.message : String(err), 'error')
        }
        return
      }
      case 'mark-posted': {
        if (!ws) return
        const proj = findProjectInWs(ws, id)
        if (!proj) return
        const plannedDate = dialog.querySelector<HTMLInputElement>('#proPlannedDate')?.value || proj.plannedDate
        const next = setPlanning(proj, 'marked-posted', plannedDate || undefined)
        replaceProjectInWs(ws, next)
        renderPanel(false)
        setStatus(
          `Marked as posted manually in your local planner only. Approval status is still "${statusLabel(next.approval)}" and no platform was contacted.`,
        )
        return
      }
      case 'save-planned-date': {
        if (!ws) return
        const proj = findProjectInWs(ws, id)
        if (!proj) return
        const plannedDate = dialog.querySelector<HTMLInputElement>('#proPlannedDate')?.value || ''
        if (plannedDate && !isIsoDate(plannedDate)) {
          setStatus('Enter a valid planned date in YYYY-MM-DD format.', 'error')
          return
        }
        let next: StudioProject = { ...proj, plannedDate: plannedDate || undefined, updatedAt: nowIso() }
        if (next.planning === 'unplanned' && plannedDate) next = setPlanning(next, 'scheduled', plannedDate)
        replaceProjectInWs(ws, next)
        renderPanel(false)
        setStatus('Planned date saved. Approval status unchanged.')
        return
      }
      case 'qc-rerun': {
        if (!ws) return
        const proj = findProjectInWs(ws, id)
        if (!proj) return
        runLocalQcForProject(ws, proj, 'Re-ran local checks.')
        return
      }
      case 'qc-fix': {
        if (!ws) return
        const proj = findProjectInWs(ws, id)
        if (!proj) return
        const fixed = applySafeFixes(proj.deliverable)
        let next = updateDeliverable(proj, fixed.deliverable, {
          revisionLabel: 'Before safe text cleanup',
        })
        const report = computeLocalReport(ws, next)
        next = { ...next, quality: report, updatedAt: nowIso() }
        replaceProjectInWs(ws, next)
        renderPanel(false)
        setStatus(
          fixed.changes.length
            ? `Applied safe cleanup: ${fixed.changes.join(' | ')}. Local score ${report.score}/100 (${report.gate}). Previous draft saved to revisions.`
            : 'No safe punctuation, formatting or tag fixes were needed. Local checks re-run.',
        )
        return
      }
      case 'qc-ai': {
        if (!ws || busy) return
        const proj = findProjectInWs(ws, id)
        if (!proj) return
        const controller = new AbortController()
        activeController = controller
        setBusy(true)
        setStatus('Running AI editorial review online. This makes an online model request and is advisory only.')
        try {
          const connections = await currentConnections()
          const res = await runEditorialReviewOnline({
            deliverable: proj.deliverable,
            brief: proj.briefSnapshot,
            facts: ws.facts,
            business: ws.profile,
            settings: state.settings,
            connections,
            signal: controller.signal,
          })
          const wsNow = state.clients[ws.profileId]
          if (wsNow) {
            wsNow.projects = wsNow.projects.map((p) =>
              p.id === proj.id
                ? {
                    ...p,
                    deliverable: { ...p.deliverable, editorialReview: res.review, updatedAt: nowIso() },
                    quality: res.report,
                    updatedAt: nowIso(),
                  }
                : p,
            )
            persist()
          }
          setStatus(
            `AI editorial review complete (${res.review.model}): advisory score ${res.review.score}/100. Local score ${res.report.score}/100 (${res.report.gate}). Approval status unchanged.`,
          )
        } catch (err) {
          setStatus(err instanceof Error ? err.message : String(err), 'error')
        } finally {
          activeController = null
          setBusy(false)
          renderPanel(false)
        }
        return
      }
      case 'delete-campaign': {
        if (!ws) return
        ws.campaigns = ws.campaigns.filter((c) => c.id !== id)
        ws.projects = ws.projects.map((p) =>
          p.campaignId === id ? { ...p, campaignId: undefined, updatedAt: nowIso() } : p,
        )
        persist()
        renderPanel(false)
        setStatus('Campaign deleted. Projects and their approval/planning status were kept.')
        return
      }
      case 'export-md':
      case 'export-json':
      case 'export-csv':
      case 'export-ics':
      case 'export-single-html':
      case 'export-single-deck':
      case 'export-deck':
      case 'export-campaign-md': {
        if (!ws) return
        handleExport(ws, action, id)
        return
      }
      case 'open-ai-settings': {
        closeStudio()
        document.getElementById('session')?.click()
        return
      }
      case 'clear-session-key': {
        sessionGeminiKey = ''
        renderPanel(false)
        setStatus('Session Gemini key cleared from page memory.')
        return
      }
      case 'refresh-models': {
        if (busy) return
        const controller = new AbortController()
        activeController = controller
        setBusy(true)
        setStatus('Fetching Gemini model list from Google. This makes one model-list HTTPS request and generates no content.')
        try {
          let key = sessionGeminiKey.trim()
          if (!key) {
            const conns = await currentConnections()
            const gem = conns.find((c) => isGeminiConnection(c) && c.apiKey)
            key = gem?.apiKey || ''
          }
          if (!key) throw Error('No Gemini API key found. Enter a session key below or open AI settings to save one.')
          const ids = (await refreshGeminiModelIds(key, controller.signal))
            .map((m) => stripModelPrefix(m))
            .filter((m) => /^gemini-/i.test(m))
          state.settings.availableGeminiModels = [...new Set(ids)]
          state.settings.modelsFetchedAt = nowIso()
          persist()
          setStatus(`Fetched ${state.settings.availableGeminiModels.length} Gemini model ID(s) for your key. Routing will use this list.`)
        } catch (err) {
          setStatus(err instanceof Error ? err.message : String(err), 'error')
        } finally {
          activeController = null
          setBusy(false)
          renderPanel(false)
        }
        return
      }
      case 'set-daily-cap': {
        const model = cleanText(dialog.querySelector<HTMLInputElement>('#proCapModel')?.value || '')
        const endpoint = cleanText(dialog.querySelector<HTMLInputElement>('#proCapEndpoint')?.value || '')
        const capRaw = Number(dialog.querySelector<HTMLInputElement>('#proCapValue')?.value || '0')
        if (!model) {
          setStatus('Enter a model ID for the daily cap.', 'error')
          return
        }
        try {
          setCap(model, endpoint, Number.isFinite(capRaw) ? capRaw : 0)
          const u = usage(model, endpoint)
          const statusEl = dialog.querySelector('#proCapStatus')
          if (statusEl)
            statusEl.textContent = `Today on ${model}: ${u.requests} request(s), ${u.tokens} reported token(s), cap ${u.cap || 'none'}.`
          setStatus(`Daily cap for ${model} ${capRaw > 0 ? 'set to ' + capRaw + ' requests' : 'cleared'}.`)
        } catch {
          setStatus('Could not save the daily request budget in this browser.', 'error')
        }
        return
      }
      case 'estimate-cost': {
        const model = dialog.querySelector<HTMLSelectElement>('#proCostModel')?.value || 'gemini-3.8-flash'
        const num = (sel: string) =>
          Math.max(0, Number(dialog.querySelector<HTMLInputElement>(sel)?.value || '0') || 0)
        const out = dialog.querySelector('#proCostResult')
        if (out)
          out.textContent = renderCostEstimateText(
            model,
            {
              inputTokens: num('#proCostInput'),
              outputTokens: num('#proCostOutput'),
              cachedTokens: num('#proCostCached'),
            },
            state.settings.tier,
          )
        return
      }
      case 'backup-studio': {
        download(
          serializeStudioBackup(state),
          exportFilename('studio-backup', 'json'),
          'application/json;charset=utf-8',
        )
        setStatus('Studio JSON backup downloaded. API keys are never included.')
        return
      }
      case 'backup-full': {
        download(
          buildFullFieldnoteBackupWithStudio(state),
          exportFilename('full-backup', 'json'),
          'application/json;charset=utf-8',
        )
        setStatus(
          'Full Fieldnote backup downloaded (classic saved sites plus embedded Studio projects and ledgers). API keys are never included.',
        )
        return
      }
      case 'reload-page': {
        window.location.reload()
        return
      }
      default:
        return
    }
  }

  function applyClientProfileForm(
    ws: NonNullable<ReturnType<typeof getActiveClient>>,
    form: HTMLFormElement,
    rerender: boolean,
  ): void {
    const fd = new FormData(form)
    const str = (k: string) => String(fd.get(k) || '').trim()
    const topics: Topic[] = []
    for (let i = 0; i < 30; i++) {
      const name = cleanText(String(fd.get('topicName' + i) || ''))
      const url = cleanText(String(fd.get('topicUrl' + i) || ''))
      const detail = cleanText(String(fd.get('topicDetail' + i) || ''))
      if (name || url) topics.push({ name: name || url, url, detail })
    }
    ws.profile = {
      name: str('name') || ws.profile.name,
      site: ws.profile.site,
      area: str('area'),
      audience: str('audience'),
      notes: str('notes'),
      topics,
      faq: str('faq'),
      process: str('process'),
      mistake: str('mistake'),
      difference: str('difference'),
      sample: str('sample'),
    }
    ws.industry = str('industry')
    ws.isHotel = fd.get('isHotel') === 'on'
    ws.phone = str('phone')
    ws.updatedAt = nowIso()
    persist()
    if (rerender) renderPanel(false)
  }

  function applyKeywordImportText(text: string, filename: string): void {
    const res = parseKeywordImport(text, filename)
    importedKeywords = res.items
    importReportText = [
      res.metricsSummary,
      `Format detected: ${res.format.toUpperCase()}, skipped rows: ${res.skipped}, source label: ${res.sourceLabel}.`,
      ...res.warnings.map((w) => 'Note: ' + w),
    ]
      .filter(Boolean)
      .join('\n')
  }

  function handleExport(
    ws: NonNullable<ReturnType<typeof getActiveClient>>,
    action: string,
    id: string,
  ): void {
    const scopeProjects = id
      ? ws.projects.filter((p) => p.id === id || (action === 'export-ics' && p.id === id))
      : ws.projects
    const single = id ? ws.projects.find((p) => p.id === id) : undefined
    if (action === 'export-md') {
      download(exportProjectsMarkdown(scopeProjects), exportFilename(ws.profile.name + '-markdown', 'md'), 'text/markdown;charset=utf-8')
      setStatus(`Markdown bundle exported for ${scopeProjects.length} project(s). Publishing remains manual.`)
      return
    }
    if (action === 'export-campaign-md') {
      const camp = ws.campaigns.find((c) => c.id === id)
      if (!camp) return
      const list = ws.projects.filter((p) => p.campaignId === id || camp.projectIds.includes(p.id))
      download(exportProjectsMarkdown(list), exportFilename(camp.name, 'md'), 'text/markdown;charset=utf-8')
      setStatus(`Campaign Markdown exported for ${list.length} project(s).`)
      return
    }
    if (action === 'export-json') {
      download(
        exportProjectsJson(scopeProjects, {
          businessName: ws.profile.name,
          briefs: ws.briefs,
          campaigns: ws.campaigns,
        }),
        exportFilename(ws.profile.name + '-json', 'json'),
        'application/json;charset=utf-8',
      )
      setStatus(`JSON exported for ${scopeProjects.length} project(s).`)
      return
    }
    if (action === 'export-csv') {
      download(exportContentPlanCsv(ws.projects, ws.campaigns), exportFilename(ws.profile.name + '-plan', 'csv'), 'text/csv;charset=utf-8')
      setStatus(`CSV content plan exported for ${ws.projects.length} project(s).`)
      return
    }
    if (action === 'export-ics') {
      const { ics, eventCount } = exportCalendarIcs(scopeProjects)
      download(ics, exportFilename(ws.profile.name + '-calendar', 'ics'), 'text/calendar;charset=utf-8')
      setStatus(`.ics reminder file downloaded with ${eventCount} event(s). Events are tentative calendar reminders only, never platform posts.`)
      return
    }
    if (!single) return
    if (action === 'export-single-html') {
      download(exportPlainHtml(single.deliverable), exportFilename(single.deliverable.platform + '-' + single.deliverable.subtype, 'html'), 'text/html;charset=utf-8')
      setStatus('Clean HTML file downloaded for manual paste or upload.')
      return
    }
    if (action === 'export-single-deck' || action === 'export-deck') {
      download(exportDeckHtml(single.deliverable), exportFilename(single.deliverable.platform + '-slides', 'html'), 'text/html;charset=utf-8')
      setStatus('Print-ready slide HTML downloaded. Open it in your browser and press Ctrl+P then choose Save as PDF to create a PDF offline.')
    }
  }

  function handleChange(e: Event): void {
    const el = e.target as HTMLElement | null
    if (!el) return
    const field = el.getAttribute('data-field')
    if (field === 'activeClient' && el instanceof HTMLSelectElement) {
      selectClient(el.value)
      return
    }
    if (field === 'factFilter' && el instanceof HTMLSelectElement) {
      factFilter = el.value
      renderPanel(false)
      return
    }
    if (field === 'seoBriefSelect' && el instanceof HTMLSelectElement) {
      selectedSeoBriefId = el.value
      renderPanel(false)
      return
    }
    if (field === 'qcProject' && el instanceof HTMLSelectElement) {
      qcProjectId = el.value
      selectedProjectId = el.value
      renderPanel(false)
      return
    }
    if (field === 'projectApproval' && el instanceof HTMLSelectElement && wsOk()) {
      const ws = getActiveClient()!
      const proj = findProjectInWs(ws, el.getAttribute('data-id') || '')
      if (proj) {
        replaceProjectInWs(ws, setApproval(proj, el.value as StudioProject['approval']))
        renderPanel(false)
        setStatus(`Approval set to "${statusLabel(el.value)}". Planning status and dates unchanged.`)
      }
      return
    }
    if (field === 'projectPlanning' && el instanceof HTMLSelectElement && wsOk()) {
      const ws = getActiveClient()!
      const proj = findProjectInWs(ws, el.getAttribute('data-id') || '')
      if (proj) {
        const dateVal = dialog.querySelector<HTMLInputElement>('#proPlannedDate')?.value || proj.plannedDate
        replaceProjectInWs(ws, setPlanning(proj, el.value as StudioProject['planning'], dateVal || undefined))
        renderPanel(false)
        setStatus(`Planning set to "${statusLabel(el.value)}". Approval status unchanged.`)
      }
      return
    }
    if (field === 'onlineResearch' && el instanceof HTMLInputElement) {
      onlineResearchFlag = el.checked
      state.settings.researchEnabled = el.checked
      persist()
      return
    }
    if (field === 'keywordFile' && el instanceof HTMLInputElement) {
      const file = el.files?.[0]
      if (!file) return
      const fname = file.name || 'keywords.csv'
      file
        .text()
        .then((text) => {
          keywordImportDraft = text
          keywordImportFilename = fname
          applyKeywordImportText(text, fname)
          renderPanel(false)
          setStatus(`Parsed keyword file "${fname}": ${importedKeywords.length} keyword row(s) ready.`)
        })
        .catch(() => setStatus('Could not read that keyword file.', 'error'))
      return
    }
    if (field === 'studioBackupFile' && el instanceof HTMLInputElement) {
      const file = el.files?.[0]
      if (!file) return
      file
        .text()
        .then((raw) => {
          const incoming = readStudioBackup(raw)
          state = mergeStudioStateAdditive(state, incoming)
          persist()
          renderPanel(false)
          setStatus('Studio backup merged additively. Existing items and current settings were kept. API keys are not part of backups.')
        })
        .catch((err) => setStatus(err instanceof Error ? err.message : 'Could not restore Studio backup.', 'error'))
      return
    }
    if (field === 'fullBackupFile' && el instanceof HTMLInputElement) {
      const file = el.files?.[0]
      if (!file) return
      file
        .text()
        .then((raw) => {
          const res = restoreFullFieldnoteBackup(raw, state)
          state = res.studio
          renderPanel(false)
          setStatus(res.message + ' ' + UI_COPY.notices.saveSitesReload)
        })
        .catch((err) => setStatus(err instanceof Error ? err.message : 'Could not restore full backup.', 'error'))
      return
    }

    const draftField = el.getAttribute('data-draft-field')
    if (draftField && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) {
      if (draftField === 'briefId') {
        const ws = getActiveClient()
        if (ws) fillDraftFormFromBrief(ws, el.value)
        renderPanel(false)
      } else {
        draftForm[draftField as keyof typeof draftForm] = el.value
      }
      return
    }

    if (el instanceof HTMLInputElement && el.hasAttribute('data-platform-toggle')) {
      const idx = Number(el.getAttribute('data-platform-toggle'))
      if (Number.isInteger(idx)) {
        if (el.checked) selectedFormats.add(idx)
        else selectedFormats.delete(idx)
      }
      return
    }
    if (el instanceof HTMLSelectElement && el.hasAttribute('data-subtype-select')) {
      const idx = Number(el.getAttribute('data-subtype-select'))
      if (Number.isInteger(idx)) subtypeChoices.set(idx, el.value)
      return
    }
    if (el instanceof HTMLSelectElement && el.id === 'proSectionSelect') {
      selectedSectionIndex = Number(el.value) || 0
    }
  }

  function wsOk(): boolean {
    return !!getActiveClient()
  }

  function handleInput(e: Event): void {
    const el = e.target as HTMLElement | null
    if (!el) return
    if (el.id === 'proKeywordImport' && el instanceof HTMLTextAreaElement) {
      keywordImportDraft = el.value
      return
    }
    const draftField = el.getAttribute('data-draft-field')
    if (draftField && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
      draftForm[draftField as keyof typeof draftForm] = el.value
    }
  }

  function handleSubmit(e: SubmitEvent): void {
    const form = (e.target as HTMLElement | null)?.closest('form')
    if (!form || !dialog.contains(form)) return
    e.preventDefault()
    const kind = form.getAttribute('data-form') || ''
    const ws = getActiveClient()

    if (kind === 'session-key-form') {
      const val = dialog.querySelector<HTMLInputElement>('#proSessionKey')?.value || ''
      const trimmed = val.trim()
      if (!trimmed) {
        setStatus('Paste a Gemini API key first, or click Clear session key.', 'error')
        return
      }
      sessionGeminiKey = trimmed
      renderPanel(false)
      setStatus('Session key stored in page memory only. Online runs in this tab session will try it first.')
      return
    }

    if (!ws) {
      setStatus('Choose or create a client workspace first.', 'error')
      return
    }

    if (kind === 'client-profile') {
      applyClientProfileForm(ws, form, false)
      renderPanel(false)
      dialog.querySelector<HTMLButtonElement>('form[data-form="client-profile"] button[type="submit"]')?.focus()
      setStatus('Client profile saved in Studio. Tone sample was saved for style only and never added to the fact ledger.')
      return
    }

    if (kind === 'add-fact') {
      const fd = new FormData(form)
      const value = cleanText(fd.get('value'))
      const kindVal = cleanText(fd.get('kind')) as FactKind
      const label = cleanText(fd.get('label'))
      const url = cleanText(fd.get('url'))
      const expiresAt = cleanText(fd.get('expiresAt'))
      const approveNow = fd.get('approveNow') === 'on'
      if (!value) {
        setStatus('Enter an exact verified statement for the fact.', 'error')
        return
      }
      if (expiresAt && !isIsoDate(expiresAt)) {
        setStatus('Expiry date must use YYYY-MM-DD format.', 'error')
        return
      }
      if (url && !safeHttpUrl(url)) {
        setStatus('Fact URL must start with http:// or https://', 'error')
        return
      }
      let f = createFact(
        {
          value,
          kind: FACT_KINDS.includes(kindVal) ? kindVal : 'service',
          ...(label ? { label } : {}),
          ...(url ? { url } : {}),
          ...(expiresAt ? { expiresAt } : {}),
          status: approveNow ? 'approved' : 'pending',
          source: 'manual',
        },
        ws.profileId,
      )
      if (url) f = { ...f, sourceUrl: url }
      ws.facts = [...ws.facts, f]
      ws.updatedAt = nowIso()
      persist()
      renderPanel(false)
      dialog.querySelector<HTMLTextAreaElement>('#proFactValue')?.focus()
      setStatus(approveNow ? 'Fact added and approved. It now enters prompts.' : 'Fact added as pending. Approve it before it enters prompts.')
      return
    }

    if (kind === 'edit-draft') {
      const proj = findProjectInWs(ws, form.getAttribute('data-id') || '')
      if (!proj) return
      saveDraftFromForm(ws, proj, form)
      selectedProjectId = proj.id
      renderPanel(false)
      setStatus('Draft changes saved and previous version stored in revision history. Local QC and AI review were reset for re-checking.')
      return
    }

    if (kind === 'create-campaign') {
      const fd = new FormData(form)
      const name = cleanText(fd.get('name'))
      const goal = cleanText(fd.get('goal'))
      if (!name) {
        setStatus('Enter a campaign name.', 'error')
        return
      }
      const now = nowIso()
      ws.campaigns = [
        ...ws.campaigns,
        { id: createId('camp'), profileId: ws.profileId, name, goal, projectIds: [], createdAt: now, updatedAt: now },
      ]
      persist()
      renderPanel(false)
      setStatus(`Campaign "${name}" created.`)
      return
    }

    if (kind === 'campaign-edit') {
      const cid = form.getAttribute('data-id') || ''
      const camp = ws.campaigns.find((c) => c.id === cid)
      if (!camp) return
      const fd = new FormData(form)
      const name = cleanText(fd.get('name')) || camp.name
      const goal = cleanText(fd.get('goal'))
      const selectedIds = fd.getAll('projectIds').map((v) => String(v))
      const prevSet = new Set([
        ...camp.projectIds,
        ...ws.projects.filter((p) => p.campaignId === cid).map((p) => p.id),
      ])
      const nextSet = new Set(selectedIds)
      ws.campaigns = ws.campaigns.map((c) =>
        c.id === cid ? { ...c, name, goal, projectIds: selectedIds, updatedAt: nowIso() } : c,
      )
      ws.projects = ws.projects.map((p) => {
        if (nextSet.has(p.id)) return p.campaignId === cid ? p : { ...p, campaignId: cid, updatedAt: nowIso() }
        if (prevSet.has(p.id) && p.campaignId === cid)
          return { ...p, campaignId: undefined, updatedAt: nowIso() }
        return p
      })
      persist()
      renderPanel(false)
      setStatus(`Campaign "${name}" saved with ${selectedIds.length} assigned project(s). Approval and dates unchanged.`)
    }
  }

  function handleKeydown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null
    if (!target || target.getAttribute('role') !== 'tab') return
    const idx = TABS.findIndex((t) => t.id === target.getAttribute('data-tab'))
    if (idx < 0) return
    let next = -1
    if (e.key === 'ArrowRight') next = (idx + 1) % TABS.length
    else if (e.key === 'ArrowLeft') next = (idx - 1 + TABS.length) % TABS.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = TABS.length - 1
    if (next >= 0) {
      e.preventDefault()
      setTab(TABS[next].id, true)
    }
  }

  dialog.addEventListener('click', (e) => {
    void handleClick(e as MouseEvent)
  })
  dialog.addEventListener('change', handleChange)
  dialog.addEventListener('input', handleInput)
  dialog.addEventListener('submit', handleSubmit)
  dialog.addEventListener('keydown', handleKeydown)

  document.getElementById('studioPro')?.addEventListener('click', openStudio)
  dialog.addEventListener('dblclick', (e) => {
    // Backdrop click convenience: only close when clicking directly on the dialog backdrop area.
    if (e.target === dialog) {
      const rect = dialog.getBoundingClientRect()
      const me = e as MouseEvent
      const outside =
        me.clientX < rect.left ||
        me.clientX > rect.right ||
        me.clientY < rect.top ||
        me.clientY > rect.bottom
      if (outside) closeStudio()
    }
  })
}

