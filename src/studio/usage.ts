import { ModelError } from './providers'
type Totals = { requests: number; tokens: number; reported: number; limited: boolean }
const memory = new Map<string, Totals>()
const day = () => new Date().toLocaleDateString('sv-SE')
export function bucket(model: string, endpoint = '') {
  return 'fieldnote.usage.' + JSON.stringify([endpoint ? new URL(endpoint).host : 'Google', model])
}
export function usage(model: string, endpoint = '') {
  const id = bucket(model, endpoint)
  const key = id + '.' + day()
  let cap = 0
  let totals = memory.get(key) || { requests: 0, tokens: 0, reported: 0, limited: false }
  try {
    cap = Number(localStorage.getItem(id + '.cap')) || 0
    const raw = localStorage.getItem(id)
    if (raw) {
      const saved = JSON.parse(raw)
      if (saved.date === day() && saved.requests >= totals.requests) totals = saved
    }
  } catch {}
  return { ...totals, cap }
}
export function setCap(model: string, endpoint: string, cap: number) {
  localStorage.setItem(bucket(model, endpoint) + '.cap', String(cap))
}
function save(model: string, endpoint: string, totals: Totals) {
  const id = bucket(model, endpoint)
  memory.set(id + '.' + day(), totals)
  try {
    localStorage.setItem(id, JSON.stringify({ ...totals, date: day() }))
  } catch {}
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('fieldnote-usage'))
}
// Overloaded providers often recover within seconds. Each retry counts as a request.
const retryDelays = [1500, 4000]
export async function measuredFetch(model: string, endpoint: string, url: string, options: RequestInit) {
  let res = await countedFetch(model, endpoint, url, options)
  for (const delay of retryDelays) {
    if (![500, 502, 503, 504].includes(res.status)) break
    const { requests, cap } = usage(model, endpoint)
    if (cap && requests >= cap) break
    await new Promise((done) => setTimeout(done, delay))
    options.signal?.throwIfAborted()
    res = await countedFetch(model, endpoint, url, options)
  }
  return res
}
async function countedFetch(
  model: string,
  endpoint: string,
  url: string,
  options: RequestInit,
  readBodyTokens = true,
) {
  const totals = usage(model, endpoint)
  if (totals.cap && totals.requests >= totals.cap)
    throw new ModelError(
      'Your daily request budget has been reached. Switch to another saved model or adjust it in AI usage.',
      'budget',
    )
  totals.requests++
  save(model, endpoint, totals)
  const res = await fetch(url, options)
  if (res.ok || res.status === 429 || res.status === 402) {
    let count: unknown
    if (res.ok && readBodyTokens) {
      try {
        const json = await res.clone().json()
        count = json?.usageMetadata?.totalTokenCount ?? json?.usage?.total_tokens
      } catch {}
    }
    const next = usage(model, endpoint)
    next.limited = res.status === 429 || res.status === 402
    if (typeof count === 'number' && Number.isFinite(count) && count >= 0) {
      next.tokens += count
      next.reported++
    }
    save(model, endpoint, next)
  }
  return res
}
// Single counted request with no hidden retries. Queue-managed callers handle their own backoff.
export function countedFetchOnce(
  model: string,
  endpoint: string,
  url: string,
  options: RequestInit,
  readBodyTokens = true,
) {
  return countedFetch(model, endpoint, url, options, readBodyTokens)
}
export function recordTokens(
  model: string,
  endpoint: string,
  usageMetadata: { totalTokenCount?: number; promptTokenCount?: number; candidatesTokenCount?: number } | undefined,
) {
  const total = usageMetadata?.totalTokenCount
  if (typeof total !== 'number' || !Number.isFinite(total) || total < 0) return
  const next = usage(model, endpoint)
  next.tokens += total
  next.reported++
  save(model, endpoint, next)
}
