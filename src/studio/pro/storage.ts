import { z } from 'zod'
import { todayIso, type FactKind, type VerifiedFact } from '../../evidence/facts'
import type { Business, Topic } from '../source'
import { mergeSites, readBackup, writeBackup, type Site } from '../backup'
import {
  migrateLegacyFacts,
  mergeFactsById,
  normalizeFact,
} from './knowledge'
import { engineFor } from './platform-engines'
import type {
  ApprovalStatus,
  Campaign,
  ClientWorkspace,
  Deliverable,
  PlanningStatus,
  RevisionEntry,
  StudioProject,
  StudioSettings,
  StudioState,
} from './types'
import { cleanText, createId, isIsoDate, nowIso } from './util'

export const STUDIO_STORAGE_KEY = 'fieldnote.studio.v1'
export const SITES_STORAGE_KEY = 'fieldnote.sites.v1'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage || null
  } catch {
    return null
  }
}

export function defaultStudioSettings(): StudioSettings {
  return {
    routingMode: 'auto',
    allowPaid: false,
    tier: 'free',
    concurrency: 2,
    pacingMs: 1500,
    timeoutSeconds: 90,
    maxRetries: 2,
    disableCacheWrites: false,
    pinnedModel: '',
    researchEnabled: false,
    availableGeminiModels: [],
    modelsFetchedAt: '',
    activeClientId: '',
  }
}

export const studioSettingsSchema = z
  .object({
    routingMode: z.enum(['auto', 'pinned']).catch('auto'),
    allowPaid: z.boolean().catch(false),
    tier: z.enum(['free', 'paid']).catch('free'),
    concurrency: z.number().int().min(1).max(4).catch(2),
    pacingMs: z.number().min(0).max(60000).catch(1500),
    timeoutSeconds: z.number().min(5).max(600).catch(90),
    maxRetries: z.number().int().min(0).max(5).catch(2),
    disableCacheWrites: z.boolean().catch(false),
    pinnedModel: z.string().catch(''),
    researchEnabled: z.boolean().catch(false),
    availableGeminiModels: z.array(z.string()).catch([]),
    modelsFetchedAt: z.string().catch(''),
    activeClientId: z.string().catch(''),
  })
  .passthrough()

const studioStateSchema = z
  .object({
    version: z.literal(1),
    updatedAt: z.string().catch(''),
    settings: studioSettingsSchema,
    clients: z.record(z.string(), z.unknown()).catch({}),
  })
  .passthrough()

export function cleanBusinessProfile(raw: unknown, fallbackSite = ''): Business {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const str = (k: string) => cleanText(r[k])
  const topics: Topic[] = Array.isArray(r.topics)
    ? r.topics
        .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object')
        .map((t) => ({
          name: cleanText(t.name),
          url: cleanText(t.url),
          detail: cleanText(t.detail),
        }))
        .filter((t) => t.name || t.url || t.detail)
    : []
  const out: Business = {
    name: str('name') || (fallbackSite ? fallbackSite.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : 'Untitled client'),
    site: str('site') || fallbackSite,
    area: str('area'),
    audience: str('audience'),
    notes: str('notes'),
    topics,
  }
  for (const k of ['faq', 'process', 'mistake', 'difference', 'sample'] as const) {
    if (typeof r[k] === 'string' && r[k].trim()) out[k] = r[k].trim()
  }
  return out
}

export function createBlankBusiness(name = 'New client', site = 'https://new-client.example'): Business {
  return {
    name,
    site,
    area: '',
    audience: '',
    notes: '',
    topics: [],
  }
}

export function emptyClientWorkspace(profile: Business, industry = ''): ClientWorkspace {
  const clean = cleanBusinessProfile(profile)
  return {
    profileId: clean.site,
    profile: clean,
    industry,
    isHotel: false,
    phone: '',
    facts: [],
    briefs: [],
    projects: [],
    campaigns: [],
    updatedAt: nowIso(),
  }
}

const VALID_APPROVAL = new Set<ApprovalStatus>(['draft', 'in-review', 'approved'])
const VALID_PLANNING = new Set<PlanningStatus>(['unplanned', 'scheduled', 'marked-posted'])

function sanitizeDeliverable(raw: unknown): Deliverable | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const platformIndex = Number(r.platformIndex)
  if (!Number.isInteger(platformIndex) || platformIndex < 0 || platformIndex > 10) return null
  const title = cleanText(r.title)
  const body = typeof r.body === 'string' ? r.body : ''
  if (!title || !body.trim()) return null
  const engine = engineFor(platformIndex)
  const now = nowIso()
  const meta = r.meta && typeof r.meta === 'object' && !Array.isArray(r.meta) ? (r.meta as Deliverable['meta']) : {}
  const metaClean: Deliverable['meta'] = { ...meta }
  if (Array.isArray(r.meta && (r.meta as Record<string, unknown>).slides)) {
    metaClean.slides = ((r.meta as Record<string, unknown>).slides as unknown[])
      .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
      .map((s) => ({
        heading: cleanText(s.heading),
        point: cleanText(s.point),
        ...(cleanText(s.notes) ? { notes: cleanText(s.notes) } : {}),
      }))
      .filter((s) => s.heading || s.point)
  }
  const editorialReview =
    r.editorialReview &&
    typeof r.editorialReview === 'object' &&
    typeof (r.editorialReview as Record<string, unknown>).score === 'number'
      ? (r.editorialReview as Deliverable['editorialReview'])
      : undefined
  return {
    id: cleanText(r.id) || createId('del'),
    platformIndex,
    platform: cleanText(r.platform) || engine.label.split(' - ')[0],
    subtype: engine.resolveSubtype(cleanText(r.subtype)),
    label: cleanText(r.label) || engine.label,
    title,
    body,
    keyword: cleanText(r.keyword),
    secondaryKeywords: Array.isArray(r.secondaryKeywords) ? r.secondaryKeywords.map(cleanText).filter(Boolean) : [],
    angle: cleanText(r.angle),
    canonicalUrl: cleanText(r.canonicalUrl),
    targetUrl: cleanText(r.targetUrl),
    tags: Array.isArray(r.tags) ? r.tags.map(cleanText).filter(Boolean) : [],
    meta: metaClean,
    factIds: Array.isArray(r.factIds) ? r.factIds.map(cleanText).filter(Boolean) : [],
    hypothesisNotes: Array.isArray(r.hypothesisNotes) ? r.hypothesisNotes.map(cleanText).filter(Boolean) : [],
    ...(editorialReview ? { editorialReview } : {}),
    createdAt: cleanText(r.createdAt) || now,
    updatedAt: cleanText(r.updatedAt) || now,
  }
}

export function sanitizeStudioProject(raw: unknown): StudioProject | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const deliverable = sanitizeDeliverable(r.deliverable)
  if (!deliverable) return null
  const approval = VALID_APPROVAL.has(r.approval as ApprovalStatus) ? (r.approval as ApprovalStatus) : 'draft'
  const planning = VALID_PLANNING.has(r.planning as PlanningStatus) ? (r.planning as PlanningStatus) : 'unplanned'
  const now = nowIso()
  const revisions: RevisionEntry[] = Array.isArray(r.revisions)
    ? r.revisions
        .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
        .map((x) => {
          const snap = sanitizeDeliverable(x.snapshot)
          return snap
            ? {
                id: cleanText(x.id) || createId('rev'),
                at: cleanText(x.at) || now,
                label: cleanText(x.label) || 'Saved version',
                snapshot: snap,
              }
            : null
        })
        .filter((x): x is RevisionEntry => !!x)
        .slice(-20)
    : []
  const plannedDate = cleanText(r.plannedDate)
  const markedPostedAt = cleanText(r.markedPostedAt)
  return {
    id: cleanText(r.id) || createId('proj'),
    profileId: cleanText(r.profileId) || deliverable.platform,
    title: cleanText(r.title) || deliverable.title,
    briefId: cleanText(r.briefId),
    ...(r.briefSnapshot && typeof r.briefSnapshot === 'object' ? { briefSnapshot: r.briefSnapshot as StudioProject['briefSnapshot'] } : {}),
    ...(cleanText(r.campaignId) ? { campaignId: cleanText(r.campaignId) } : {}),
    formatIndex: deliverable.platformIndex,
    subtype: deliverable.subtype,
    deliverable,
    approval,
    planning,
    ...(plannedDate && isIsoDate(plannedDate) ? { plannedDate } : {}),
    ...(markedPostedAt ? { markedPostedAt } : {}),
    revisions,
    ...(r.quality && typeof r.quality === 'object' ? { quality: r.quality as StudioProject['quality'] } : {}),
    createdAt: cleanText(r.createdAt) || now,
    updatedAt: cleanText(r.updatedAt) || now,
  }
}

function sanitizeCampaign(raw: unknown, profileId: string): Campaign | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = cleanText(r.id)
  if (!id) return null
  const now = nowIso()
  return {
    id,
    profileId: cleanText(r.profileId) || profileId,
    name: cleanText(r.name) || 'Untitled campaign',
    goal: cleanText(r.goal),
    ...(cleanText(r.briefId) ? { briefId: cleanText(r.briefId) } : {}),
    projectIds: Array.isArray(r.projectIds) ? r.projectIds.map(cleanText).filter(Boolean) : [],
    createdAt: cleanText(r.createdAt) || now,
    updatedAt: cleanText(r.updatedAt) || now,
  }
}

function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const out = [...current]
  const seen = new Set(current.map((x) => x.id))
  for (const item of incoming) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
  }
  return out
}

export function sanitizeClientWorkspace(raw: unknown, profileIdHint = ''): ClientWorkspace | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const profileId = cleanText(r.profileId) || cleanText((r.profile as Record<string, unknown> | undefined)?.site) || profileIdHint
  if (!profileId) return null
  const profile = cleanBusinessProfile(r.profile, profileId)
  profile.site = profile.site || profileId
  const now = nowIso()
  const facts: VerifiedFact[] = Array.isArray(r.facts)
    ? (r.facts.map((f) => normalizeFact(f, profileId)).filter((f): f is VerifiedFact => !!f) as VerifiedFact[])
    : []
  const briefs = Array.isArray(r.briefs)
    ? r.briefs.filter((b): b is ClientWorkspace['briefs'][number] => !!b && typeof b === 'object' && typeof (b as { id?: unknown }).id === 'string')
    : []
  const projects = Array.isArray(r.projects)
    ? r.projects.map(sanitizeStudioProject).filter((p): p is StudioProject => !!p).map((p) => ({ ...p, profileId }))
    : []
  const campaigns = Array.isArray(r.campaigns)
    ? r.campaigns.map((c) => sanitizeCampaign(c, profileId)).filter((c): c is Campaign => !!c)
    : []
  return {
    profileId,
    profile,
    industry: cleanText(r.industry),
    isHotel: r.isHotel === true,
    phone: cleanText(r.phone),
    facts: mergeFactsById([], facts),
    briefs: mergeById([], briefs),
    projects: mergeById([], projects),
    campaigns: mergeById([], campaigns),
    updatedAt: cleanText(r.updatedAt) || now,
  }
}

export function parseStudioState(input: unknown): StudioState {
  const parsed = studioStateSchema.parse(input)
  const clients: Record<string, ClientWorkspace> = {}
  for (const [key, value] of Object.entries(parsed.clients || {})) {
    const c = sanitizeClientWorkspace(value, key)
    if (c) clients[c.profileId] = c
  }
  return {
    version: 1,
    updatedAt: parsed.updatedAt || nowIso(),
    settings: studioSettingsSchema.parse(parsed.settings) as StudioSettings,
    clients,
  }
}

// Items stored inside a saved site's optional `studio` array. mergeSites() merges these by id additively.
export function studioItemsForSite(workspace: ClientWorkspace): ({ id: string } & Record<string, unknown>)[] {
  const ledgerId = 'studio-ledger:' + workspace.profileId
  const ledger = {
    id: ledgerId,
    type: 'studio-ledger',
    profileId: workspace.profileId,
    industry: workspace.industry,
    isHotel: workspace.isHotel,
    phone: workspace.phone,
    facts: workspace.facts,
    briefs: workspace.briefs,
    campaigns: workspace.campaigns,
  }
  const projects = workspace.projects.map((p) => ({ ...p, itemType: 'studio-project' }))
  return [...projects, ledger]
}

function workspaceFromSiteExtras(base: ClientWorkspace, site: Record<string, unknown>): ClientWorkspace {
  const out: ClientWorkspace = structuredClone(base)
  const legacyFactsRaw = (Array.isArray((site.profile as Record<string, unknown>)?.facts) ? (site.profile as Record<string, unknown>)?.facts : null) ?? site.facts
  if (legacyFactsRaw) {
    out.facts = mergeFactsById(out.facts, migrateLegacyFacts(legacyFactsRaw, out.profileId))
  }
  const studioArr = Array.isArray(site.studio) ? site.studio : []
  for (const item of studioArr) {
    if (!item || typeof item !== 'object') continue
    const it = item as Record<string, unknown>
    if (it.type === 'studio-ledger') {
      if (typeof it.industry === 'string' && it.industry && !out.industry) out.industry = it.industry
      if (it.isHotel === true) out.isHotel = true
      if (typeof it.phone === 'string' && it.phone && !out.phone) out.phone = it.phone
      if (Array.isArray(it.facts)) {
        const fs = it.facts.map((f) => normalizeFact(f, out.profileId)).filter((f): f is VerifiedFact => !!f)
        out.facts = mergeFactsById(out.facts, fs)
      }
      if (Array.isArray(it.briefs)) {
        out.briefs = mergeById(out.briefs, it.briefs.filter((b): b is ClientWorkspace['briefs'][number] => !!b && typeof (b as { id?: unknown }).id === 'string'))
      }
      if (Array.isArray(it.campaigns)) {
        out.campaigns = mergeById(out.campaigns, it.campaigns.map((c) => sanitizeCampaign(c, out.profileId)).filter((c): c is Campaign => !!c))
      }
    } else {
      const p = sanitizeStudioProject(it)
      if (p) {
        p.profileId = out.profileId
        out.projects = mergeById(out.projects, [p])
      }
    }
  }
  return out
}

export type SiteRecord = Site & {
  profile: Business
  goal: string
} & Record<string, unknown>

export function readSavedSitesFromStorage(storage: Pick<Storage, 'getItem'> | null = defaultStorage()): SiteRecord[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(SITES_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (s): s is SiteRecord => !!s && typeof s === 'object' && typeof (s as SiteRecord).profile?.site === 'string',
    )
  } catch {
    return []
  }
}

export function seedStateFromSites(settings: StudioSettings = defaultStudioSettings(), sites = readSavedSitesFromStorage()): StudioState {
  const clients: Record<string, ClientWorkspace> = {}
  for (const s of sites) {
    const profile = cleanBusinessProfile(s.profile)
    if (!profile.site) continue
    const base = emptyClientWorkspace(profile)
    const withExtras = workspaceFromSiteExtras(base, s as unknown as Record<string, unknown>)
    clients[profile.site] = withExtras
  }
  const firstId = Object.keys(clients)[0] || ''
  settings.activeClientId = settings.activeClientId && clients[settings.activeClientId] ? settings.activeClientId : firstId
  return {
    version: 1,
    updatedAt: nowIso(),
    settings,
    clients,
  }
}

export function loadStudioState(storage: StorageLike | null = defaultStorage()): StudioState {
  let state: StudioState | null = null
  if (storage) {
    try {
      const raw = storage.getItem(STUDIO_STORAGE_KEY)
      if (raw) state = parseStudioState(JSON.parse(raw))
    } catch {
      state = null
    }
  }
  if (!state) return seedStateFromSites(defaultStudioSettings(), readSavedSitesFromStorage(storage))

  // Pull in newly saved classic sites without overwriting Studio clients already edited here.
  const sites = readSavedSitesFromStorage(storage)
  for (const s of sites) {
    const pid = cleanText(s.profile?.site)
    if (!pid) continue
    if (!state.clients[pid]) {
      const base = emptyClientWorkspace(cleanBusinessProfile(s.profile, pid))
      state.clients[pid] = workspaceFromSiteExtras(base, s as unknown as Record<string, unknown>)
    }
  }
  if (!state.settings.activeClientId || !state.clients[state.settings.activeClientId]) {
    state.settings.activeClientId = Object.keys(state.clients)[0] || ''
  }
  return state
}

export function saveStudioState(
  state: StudioState,
  storage: StorageLike | null = defaultStorage(),
): { ok: boolean; message: string } {
  if (!storage) return { ok: false, message: 'Browser localStorage is not available. Export a Studio JSON backup instead.' }
  try {
    state.updatedAt = nowIso()
    storage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(state))
    return { ok: true, message: 'Studio data saved in this browser.' }
  } catch {
    return {
      ok: false,
      message: 'Browser storage is full or blocked. Your latest changes could not be saved automatically. Use Download Studio backup to keep a copy.',
    }
  }
}

// Strip credential-like fields recursively as defense in depth before writing any export file.
export function stripSecretFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSecretFields)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (/^(apiKey|apiSecret|secret|password|authorization|accessToken|refreshToken)$/i.test(k)) continue
      out[k] = stripSecretFields(v)
    }
    return out
  }
  return value
}

export function serializeStudioBackup(state: StudioState): string {
  return JSON.stringify(
    stripSecretFields({
      fieldnoteStudio: 1,
      exportedAt: nowIso(),
      note: 'Studio backup. Contains client profiles, fact ledgers, SEO briefs, drafts, campaigns and non-secret settings. Never contains API keys.',
      state,
    }),
    null,
    2,
  )
}

export function readStudioBackup(raw: string): StudioState {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('This Studio backup file is not valid JSON. Nothing was changed.')
  }
  const candidate = (parsed as { state?: unknown })?.state ?? parsed
  try {
    return parseStudioState(candidate)
  } catch {
    throw new Error('This file is not a valid Fieldnote Studio backup or it is damaged. Nothing was changed.')
  }
}

// Additive merge: incoming items only fill gaps by id. Current settings and current items always win.
export function mergeStudioStateAdditive(current: StudioState, incoming: StudioState): StudioState {
  const clients: Record<string, ClientWorkspace> = {}
  for (const [pid, c] of Object.entries(current.clients)) clients[pid] = structuredClone(c)
  for (const [pid, inc] of Object.entries(incoming.clients)) {
    const existing = clients[pid]
    if (!existing) {
      clients[pid] = structuredClone(inc)
      continue
    }
    const facts = mergeFactsById(existing.facts, inc.facts)
    const briefs = mergeById(existing.briefs, inc.briefs)
    const projects = mergeById(existing.projects, inc.projects)
    const campaigns = mergeById(existing.campaigns, inc.campaigns)
    clients[pid] = {
      ...existing,
      facts,
      briefs,
      projects,
      campaigns,
      updatedAt: nowIso(),
    }
  }
  const activeClientId = clients[current.settings.activeClientId]
    ? current.settings.activeClientId
    : Object.keys(clients)[0] || ''
  return {
    version: 1,
    updatedAt: nowIso(),
    settings: { ...current.settings, activeClientId },
    clients,
  }
}

// Save a Studio client into Fieldnote's native saved-sites list (fieldnote.sites.v1), preserving work and goal.
export function upsertClientIntoSavedSites(
  workspace: ClientWorkspace,
  storage: StorageLike | null = defaultStorage(),
  options: { updateProfile?: boolean; goal?: string } = {},
): { ok: boolean; message: string } {
  if (!storage) return { ok: false, message: 'Browser localStorage is not available.' }
  try {
    const current = readSavedSitesFromStorage(storage)
    const at = current.findIndex((s) => s.profile.site === workspace.profileId)
    const incomingSite: SiteRecord = {
      profile: workspace.profile,
      goal: options.goal || workspace.briefs[0]?.goal || '',
      studio: studioItemsForSite(workspace),
    }
    let next: SiteRecord[]
    if (at < 0) {
      next = mergeSites(current, [incomingSite])
    } else {
      const mergedPair = mergeSites([current[at]], [incomingSite])
      const existing = mergedPair[0] as unknown as SiteRecord
      const updated: SiteRecord = {
        ...existing,
        profile: options.updateProfile === false ? current[at].profile : workspace.profile,
        goal: options.goal ?? current[at].goal,
        studio: existing.studio || [],
      }
      next = [...current.slice(0, at), updated, ...current.slice(at + 1)]
    }
    storage.setItem(SITES_STORAGE_KEY, JSON.stringify(next))
    return {
      ok: true,
      message:
        at < 0
          ? 'Saved to Fieldnote saved sites and Studio. The classic home list refreshes when you reload the page.'
          : 'Updated this client in Fieldnote saved sites and Studio (existing drafts and goal kept). The classic home list refreshes when you reload the page.',
    }
  } catch {
    return { ok: false, message: 'Could not write to fieldnote.sites.v1 in this browser. Use Download Studio backup instead.' }
  }
}

export function buildFullFieldnoteBackupWithStudio(
  state: StudioState,
  storage: StorageLike | null = defaultStorage(),
): string {
  let sites = readSavedSitesFromStorage(storage)
  for (const ws of Object.values(state.clients)) {
    const at = sites.findIndex((s) => s.profile.site === ws.profileId)
    if (at < 0) {
      sites = mergeSites(sites, [
        {
          profile: ws.profile,
          goal: ws.briefs[0]?.goal || '',
          studio: studioItemsForSite(ws),
        } as SiteRecord,
      ])
    } else {
      const merged = mergeSites([sites[at]], [
        {
          ...sites[at],
          profile: sites[at].profile,
          goal: sites[at].goal,
          studio: studioItemsForSite(ws),
        },
      ])
      sites = sites.map((s, i) => (i === at ? merged[0] : s))
    }
  }
  return writeBackup(sites)
}

// Full Fieldnote backup restore into the browser: merges sites additively AND merges embedded Studio arrays into Studio state.
export function restoreFullFieldnoteBackup(
  raw: string,
  currentStudio: StudioState,
  storage: StorageLike | null = defaultStorage(),
): { sites: SiteRecord[]; studio: StudioState; message: string } {
  const found = readBackup(raw) as unknown as SiteRecord[]
  const currentSites = readSavedSitesFromStorage(storage)
  const mergedSites = mergeSites(currentSites, found)
  if (storage) storage.setItem(SITES_STORAGE_KEY, JSON.stringify(mergedSites))

  // Build incoming Studio state from the backup's sites (including their embedded studio arrays).
  const incomingStudio = seedStateFromSites(
    defaultStudioSettings(),
    found.map((s) => ({ ...s, profile: cleanBusinessProfile(s.profile) })),
  )
  const nextStudio = mergeStudioStateAdditive(currentStudio, incomingStudio)
  saveStudioState(nextStudio, storage)
  return {
    sites: mergedSites,
    studio: nextStudio,
    message: `Backup merged without removing anything. ${mergedSites.length} saved site(s) now in Fieldnote, and Studio data merged by ID.`,
  }
}

export { todayIso, type FactKind }
