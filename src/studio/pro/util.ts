// Shared small helpers for Studio Pro modules. Pure functions, no network access.

export function createId(prefix = 'id'): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
      return prefix + '_' + crypto.randomUUID()
  } catch {
    // Fall through to non-crypto identifier for restricted contexts.
  }
  return (
    prefix +
    '_' +
    Date.now().toString(36) +
    '_' +
    Math.random().toString(36).slice(2, 10) +
    Math.floor(Math.random() * 1e6).toString(36)
  )
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

export function tidyMultiline(value: unknown): string {
  return typeof value === 'string'
    ? value
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : ''
}

// Remove em dashes, en dashes and semicolons so copy matches interface and style rules.
// Regular ASCII hyphens (as in well-known or follow-up) are preserved.
export function cleanPunctuation(value: string): string {
  return tidyMultiline(value)
    .replace(/[ \t]*[\u2014\u2013]+[ \t]*/g, ', ')
    .replace(/;[ \t]*/g, ', ')
    .replace(/,[ \t]*([.!?])/g, '$1')
    .replace(/,[ \t]*,/g, ',')
    .replace(/[ \t]+([,.!?])/g, '$1')
    .replace(/,[ \t]*$/gm, '.')
    .replace(/[ \t]{2,}/g, ' ')
}

export function endSentence(value: string): string {
  const s = cleanText(value)
  if (!s) return ''
  return /[.!?]["'”’]?$/.test(s) ? s : s + '.'
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function wordCount(text: string): number {
  const matches = String(text || '').match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)
  return matches ? matches.length : 0
}

const STOPWORDS = new Set(
  (
    'a an and are as at be been but by can could did do does for from had has have how i if in into is it its may ' +
    'might more most my no not of on or our out over should so some than that the their them then there these they ' +
    'this those to up us use used using very was we were what when where which who why will with would you your yours ' +
    'about after all also any because before between both during each either enough few further here itself just less ' +
    'many much must neither nobody nor nothing often once only other otherwise others ours itself himself herself ' +
    'themselves through under until against among within without per via vs versus etc really quite rather well'
  ).split(/\s+/),
)

export function tokensOf(text: string): string[] {
  return (
    String(text || '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.map((w) => w.replace(/'(s)?$/, ''))
      .filter((w) => w.length > 2 && !STOPWORDS.has(w)) || []
  )
}

export function uniqueList(items: unknown[], max = Infinity): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of items) {
    const value = cleanText(raw).replace(/^[,#]+|[,]+$/g, '').trim()
    if (!value) continue
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value)
    if (out.length >= max) break
  }
  return out
}

export function normalizeUrl(url: string): string {
  return String(url || '')
    .trim()
    .replace(/[.,;:!?)\]]+$/, '')
    .replace(/\/+$/, '')
    .toLowerCase()
}

export function safeHttpUrl(url: string): string | undefined {
  const s = String(url || '').trim()
  if (!s) return undefined
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined
    if (u.username || u.password || !u.hostname.includes('.')) return undefined
    u.hash = ''
    return u.href
  } catch {
    return undefined
  }
}

export function sameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin.toLowerCase() === new URL(b).origin.toLowerCase()
  } catch {
    return false
  }
}

export function daysFromTodayIso(days: number, base: Date = new Date()): string {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + days))
  return d.toISOString().slice(0, 10)
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export function isIsoTime(s: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
}

// Deterministic FNV-1a fingerprint in hex, used to compare stable prompt prefixes locally.
export function fingerprint(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
