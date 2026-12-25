const STOP = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'your',
  'you',
  'our',
  'are',
  'was',
  'were',
  'have',
  'has',
  'had',
  'will',
  'can',
  'all',
  'about',
  'into',
  'over',
  'more',
  'most',
  'when',
  'what',
  'where',
  'which',
  'who',
  'how',
  'why',
  'not',
  'but',
  'its',
  'it',
  'is',
  'to',
  'of',
  'in',
  'on',
  'at',
  'by',
  'or',
  'an',
  'as',
  'be',
  'we',
  'us',
  'a',
])

export function words(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

export function tokens(text: string): string[] {
  return words(text).filter((w) => w.length > 2 && !STOP.has(w))
}

export function overlapScore(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0
  const set = new Set(b)
  let score = 0
  for (const w of new Set(a)) {
    if (set.has(w)) score += 1
  }
  return score
}

export function normalizeForCompare(text: string): string {
  return words(text).join(' ')
}

export function paragraphs(text: string): string[] {
  return String(text || '')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

export function sentenceList(text: string): string[] {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function openingKey(text: string, count: number = 4): string {
  const first = sentenceList(paragraphs(text).join(' '))[0] || ''
  return words(first).slice(0, count).join(' ')
}

export function sanitizeSentenceTitle(
  text: string,
  fallback: string = 'A local update from our team',
): string {
  let out = String(text || '')
    .replace(/[\u2014\u2013:;\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!out) out = fallback
  out = out.charAt(0).toUpperCase() + out.slice(1)
  if (out.length > 110) {
    const cut = out.slice(0, 107)
    const lastSpace = cut.lastIndexOf(' ')
    out = (lastSpace > 50 ? cut.slice(0, lastSpace) : cut).replace(/[,.\s]+$/, '')
  }
  return out
}

export function stripKnownCities(text: string, cities: string[]): string {
  let out = String(text || '')
  const names = new Set<string>()
  for (const city of cities) {
    const clean = String(city || '').trim()
    if (!clean) continue
    names.add(clean)
    for (const part of clean.split(',')) {
      const p = part.trim()
      if (p.length >= 4) names.add(p)
    }
  }
  const ordered = [...names].sort((a, b) => b.length - a.length)
  for (const name of ordered) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp('\\b' + escaped + '\\b', 'gi'), ' ')
  }
  return normalizeForCompare(out)
}

export function dayDiff(fromIso: string, toIso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIso) || !/^\d{4}-\d{2}-\d{2}$/.test(toIso)) return null
  const a = Date.parse(fromIso + 'T00:00:00Z')
  const b = Date.parse(toIso + 'T00:00:00Z')
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  return Math.round((b - a) / 86400000)
}
