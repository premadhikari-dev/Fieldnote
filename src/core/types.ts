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
}
export interface Store {
  profiles: Record<string, Profile>
  plans: Record<string, Plan>
  currentPlanId: string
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
