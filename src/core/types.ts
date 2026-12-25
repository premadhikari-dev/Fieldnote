export interface Profile {
  name: string
  tableName: string
  short: string
  location: string
  badge: string
  site: string
  phone: string
  color: string
  soft: string
  ring: string
  chipMeta: string
  city?: string
  source?: string
  industry?: string
  industryLabel?: string
  analysis?: Record<string, unknown>
}
export interface Blueprint {
  key: string
  title: string
  intent: string
  variation: string
  recurrence: string
  keyword: string
  secondary: string[]
  focus: string
  trust: string
  angle: string
  visual: string
  targetLabel: string
  targetUrl: string
  cta: string
  ctaUrl: string | null
}
export interface Brief extends Omit<Blueprint, 'key'> {
  id: string
  date: string
  day: string
  week: number
  profileId: string
  tag: string
  key?: string
  blueprintKey?: string | null
  carriedOver?: boolean
  carriedFromPlanId?: string
  carriedFromLabel?: string
  carriedFromDate?: string
}
export type FactKind =
  | 'service'
  | 'service_area'
  | 'phone'
  | 'hours'
  | 'page'
  | 'credential'
  | 'process'
  | 'differentiator'
  | 'seasonal'
  | 'offer'
export type FactStatus = 'pending' | 'approved' | 'rejected'
export interface VerifiedFact {
  id: string
  profileId: string
  kind: FactKind
  value: string
  label?: string
  url?: string
  sourceExcerpt: string
  sourceUrl: string
  checkedAt: string
  expiresAt?: string
  status: FactStatus
  source: 'site' | 'manual' | 'profile'
  notes?: string
  createdAt: string
  updatedAt: string
}
export interface DraftRevision {
  id: string
  at: string
  action: string
  title: string
  body: string
  factIds: string[]
  missingFacts: string[]
  generatedBy: 'template' | 'ai'
}
export interface DraftVariants {
  opening: number
  angle: number
  shorten: boolean
}
export interface CaptionDraft {
  postId: string
  profileId: string
  title: string
  body: string
  cta: string
  ctaUrl: string | null
  targetLabel: string
  targetUrl: string
  factIds: string[]
  visualBrief: string
  missingFacts: string[]
  status: 'draft' | 'approved'
  generatedBy: 'template' | 'ai'
  revisions: DraftRevision[]
  variants?: DraftVariants
  createdAt: string
  updatedAt: string
  approvedAt?: string
}
export interface Plan {
  id: string
  label: string
  monthKey: string
  startDate: string
  endDate: string
  season: string
  posts: Brief[]
  used: Record<string, string>
  siteLabel?: string
  source: string
  renewVersion?: number
  updatedAt?: string
  createdAt: string
  shortLabel: string
  drafts?: Record<string, CaptionDraft>
  visuals?: Record<string, VisualPlan>
}
export type PhotoOrigin = 'original' | 'stock' | 'synthetic'
export type PhotoMime = 'image/jpeg' | 'image/png'
export type PhotoSource = 'upload' | 'concept'
export type PhotoAspect = '1:1' | '4:3' | '4:5'
export interface PhotoAsset {
  id: string
  profileId: string
  name: string
  dataUrl: string
  mime: PhotoMime
  width: number
  height: number
  bytes: number
  originalBytes: number
  originalWidth: number
  originalHeight: number
  optimized: boolean
  tags: string[]
  origin: PhotoOrigin
  rightsConfirmed: boolean
  reviewed: boolean
  people: boolean
  sensitiveDetails: boolean
  contactInfo: boolean
  overlay: boolean
  heavilyAltered: boolean
  source: PhotoSource
  notes?: string
  createdAt: string
  updatedAt: string
}
export interface VisualCrop {
  x: number
  y: number
  zoom: number
}
export interface VisualComposition {
  frame: boolean
  shape: boolean
  headline: string
  areaLabel: string
  logoDataUrl?: string
  logoName?: string
}
export interface VisualExport {
  fileName: string
  mime: PhotoMime
  width: number
  height: number
  bytes: number
  exportedAt: string
}
export interface VisualPlan {
  postId: string
  profileId: string
  photoId: string
  aspect: PhotoAspect
  format: PhotoMime
  crop: VisualCrop
  composition?: VisualComposition
  strict: boolean
  status: 'draft' | 'approved'
  approvedAt?: string
  exported?: VisualExport
  createdAt: string
  updatedAt: string
}
export interface Store {
  profiles: Record<string, Profile>
  plans: Record<string, Plan>
  currentPlanId: string
  facts?: Record<string, VerifiedFact[]>
  photos?: Record<string, PhotoAsset[]>
}
export interface Library {
  generic: Blueprint[]
  seasonal: Record<string, Blueprint[]>
}
export type WorkbookLayout = 'compact' | 'keyword' | 'legacy'
export interface HistoryRow {
  date: string
  title: string
  caption: string
  keyword: string
  target: string
  image: string
  coordinates: string
  link: string
  status: string
  source?: number
  targets?: Partial<Record<'target' | 'image' | 'link', string>>
}
export interface ImportIssue {
  address: string
  message: string
}
