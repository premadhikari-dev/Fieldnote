import type { Business } from '../source'
import type { VerifiedFact } from '../../evidence/facts'

export interface QualityFinding {
  ruleId: string
  area: string
  severity: 'error' | 'warning' | 'info'
  message: string
  fix: string
  source: string
  path?: string
}

export interface SimilarityPair {
  aId: string
  bId: string
  aLabel: string
  bLabel: string
  jaccard: number
  containment: number
  level: 'low' | 'moderate' | 'high'
}

export interface QualityMetrics {
  wordCount: number
  characterCount: number
  paragraphCount: number
  tagCount: number
  factFindingCount: number
  technicalFindingCount: number
  maxSiblingSimilarity: number
  coverageScore: number
  primaryInTitle: boolean
  primaryInIntro: boolean
}

export interface QualityReport {
  score: number
  gate: 'pass' | 'needs-review' | 'blocked'
  findings: QualityFinding[]
  metrics: QualityMetrics
  similarity: SimilarityPair[]
  checkedAt: string
  mode: 'local-rules' | 'local-plus-ai-review'
  note: string
}

export const METRIC_UNAVAILABLE = 'unavailable' as const
export type MetricValue = number | typeof METRIC_UNAVAILABLE

export type SearchIntent =
  | 'informational'
  | 'navigational'
  | 'commercial'
  | 'transactional'
  | 'local'
  | 'unclassified'

export interface KeywordMetrics {
  volume: MetricValue
  difficulty: MetricValue
  cpc: MetricValue
  currency: string
  source: string
  importedAt?: string
}

export interface KeywordItem {
  keyword: string
  intent: SearchIntent
  cluster: string
  metrics: KeywordMetrics
  hypothesis: string
}

export interface SeoBrief {
  id: string
  profileId: string
  createdAt: string
  updatedAt: string
  seedTopic: string
  goal: string
  primaryKeyword: string
  secondaryKeywords: string[]
  keywords: KeywordItem[]
  questions: string[]
  entities: string[]
  intent: SearchIntent
  contentAngle: string
  targetPageUrl: string
  canonicalUrl: string
  metricsSource: string
  source: 'offline-lexical' | 'ai-hypothesis' | 'import'
  notes: string
}

export type ApprovalStatus = 'draft' | 'in-review' | 'approved'
// Planning and manual posting markers are separate from editorial approval.
// Nothing in Studio publishes content automatically.
export type PlanningStatus = 'unplanned' | 'scheduled' | 'marked-posted'

export interface SlideItem {
  heading: string
  point: string
  notes?: string
}

export interface DeliverableMeta {
  searchDescription?: string
  subtitle?: string
  greeting?: string
  category?: string
  magazine?: string
  caption?: string
  linkUrl?: string
  ctaType?: string
  ctaUrl?: string
  startDate?: string
  endDate?: string
  startTime?: string
  endTime?: string
  couponCode?: string
  termsConditions?: string
  redeemOnlineUrl?: string
  canonicalMode?: 'canonical-import' | 'adaptation' | 'original'
  canonicalUrl?: string
  canonicalSteps?: string[]
  slides?: SlideItem[]
  availabilityNotice?: string
  tagsText?: string
  extra?: string
  [key: string]: unknown
}

export interface Deliverable {
  id: string
  platformIndex: number
  platform: string
  subtype: string
  label: string
  title: string
  body: string
  keyword: string
  secondaryKeywords: string[]
  angle: string
  canonicalUrl: string
  targetUrl: string
  tags: string[]
  meta: DeliverableMeta
  factIds: string[]
  hypothesisNotes: string[]
  editorialReview?: EditorialReview
  createdAt: string
  updatedAt: string
}

export interface EditorialReview {
  at: string
  model: string
  score: number
  summary: string
  findings: { severity: 'error' | 'warning' | 'info'; area?: string; message: string; fix: string }[]
}

export interface RevisionEntry {
  id: string
  at: string
  label: string
  snapshot: Deliverable
}

export interface StudioProject {
  id: string
  profileId: string
  title: string
  briefId: string
  briefSnapshot?: SeoBrief
  campaignId?: string
  /** Identifies one generation batch so similarity checks compare siblings from the same run. */
  batchId?: string
  formatIndex: number
  subtype: string
  deliverable: Deliverable
  approval: ApprovalStatus
  planning: PlanningStatus
  plannedDate?: string
  markedPostedAt?: string
  revisions: RevisionEntry[]
  quality?: QualityReport
  createdAt: string
  updatedAt: string
}

export interface Campaign {
  id: string
  profileId: string
  name: string
  goal: string
  briefId?: string
  projectIds: string[]
  createdAt: string
  updatedAt: string
}

export interface StudioSettings {
  routingMode: 'auto' | 'pinned'
  allowPaid: boolean
  tier: 'free' | 'paid'
  concurrency: number
  pacingMs: number
  timeoutSeconds: number
  maxRetries: number
  disableCacheWrites: boolean
  pinnedModel: string
  researchEnabled: boolean
  availableGeminiModels: string[]
  modelsFetchedAt: string
  activeClientId: string
}

export interface ClientWorkspace {
  profileId: string
  profile: Business
  industry: string
  isHotel: boolean
  phone: string
  facts: VerifiedFact[]
  briefs: SeoBrief[]
  projects: StudioProject[]
  campaigns: Campaign[]
  updatedAt: string
}

export interface StudioState {
  version: 1
  updatedAt: string
  settings: StudioSettings
  clients: Record<string, ClientWorkspace>
}

export interface Citation {
  title: string
  url: string
  retrievedAt: string
  docUpdatedAt?: string
  method: 'direct' | 'reader-proxy'
  note: string
}

export interface SubtypeSpec {
  id: string
  label: string
  description: string
}

export interface OfferMetaInput {
  offerText?: string
  eventDescription?: string
  [key: string]: unknown
}

export interface EngineContext {
  business: Business
  industry?: string
  isHotel?: boolean
  facts: VerifiedFact[]
  seo: SeoBrief
  subtype?: string
  targetUrl?: string
  metaOverrides?: DeliverableMeta & OfferMetaInput
  siblingAngles?: string[]
  angleSeed?: number
}

export interface OfflineEngineInput extends EngineContext {
  now?: string
  today?: string
}

export interface ValidationContext {
  business: Business
  isHotel?: boolean
  industry?: string
  verifiedUrls?: string[]
  today?: string
}

export interface PlatformEngineSpec {
  formatIndex: number
  id: string
  label: string
  subtypes: SubtypeSpec[]
  defaultSubtype: string
  targetLength: string
  softMaxChars?: number
  verifiedHardMaxChars?: number
  verifiedLimitsNote: string
  citations: Citation[]
  resolveSubtype(subtype?: string): string
  buildInstructions(ctx: EngineContext): string
  offlineDraft(input: OfflineEngineInput): Deliverable
  validateMeta(deliverable: Deliverable, ctx: ValidationContext): QualityFinding[]
}
