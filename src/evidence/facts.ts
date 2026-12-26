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
export function todayIso(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return y + '-' + m + '-' + d
}

export function isFactExpired(fact: VerifiedFact, today: string = todayIso()): boolean {
  return !!fact.expiresAt && fact.expiresAt < today
}

export function isFactActive(fact: VerifiedFact, today: string = todayIso()): boolean {
  return fact.status === 'approved' && !isFactExpired(fact, today)
}

export function activeFacts(
  facts: VerifiedFact[] | undefined,
  today: string = todayIso(),
): VerifiedFact[] {
  return (facts || []).filter((f) => isFactActive(f, today))
}
