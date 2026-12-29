import { getModelSpec, modelLifecycle } from './pro/model-catalog'

const bases: Record<string, string> = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  openai: 'https://api.openai.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  deepseek: 'https://api.deepseek.com',
  // NVIDIA blocks browser requests, so these go through tools/nvidia-relay.mjs.
  nvidia: 'http://localhost:8787/v1',
}
const names: Record<string, string> = {
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  deepseek: 'DeepSeek',
  nvidia: 'NVIDIA',
  api: 'Custom provider',
  local: 'On this device',
}
export type ModelAccess = 'free' | 'paid' | 'free-tier' | 'unknown'
export interface ModelOption {
  id: string
  provider: string
  access: ModelAccess
  accessLabel: string
  note: string
}
export type FailureKind =
  | 'quota'
  | 'budget'
  | 'auth'
  | 'unavailable'
  | 'network'
  | 'server'
  | 'blocked'
  | 'invalid'
  | 'config'
  | 'other'
export class ModelError extends Error {
  kind: FailureKind
  fallback: boolean
  constructor(message: string, kind: FailureKind = 'other', fallback = true) {
    super(message)
    this.name = 'ModelError'
    this.kind = kind
    this.fallback = fallback
  }
}
export function fallbackAllowed(error: unknown) {
  if (error instanceof ModelError) return error.fallback
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError'))
    return false
  return true
}
export function providerLabel(provider: string) {
  return names[provider] || names.api
}
export function accessText(access: ModelAccess) {
  return access === 'free'
    ? 'Free'
    : access === 'paid'
      ? 'Paid'
      : access === 'free-tier'
        ? 'Free tier'
        : 'Check pricing'
}
export function providerBillingNote(provider: string) {
  if (provider === 'gemini')
    return 'Google Gemini may offer a free tier for eligible models with limits. Paid usage can apply beyond the limits.'
  if (provider === 'groq') return 'Groq may offer a free tier with rate limits. Paid usage can apply.'
  if (provider === 'openai') return 'OpenAI API usage is paid.'
  if (provider === 'deepseek') return 'DeepSeek API usage is paid.'
  if (provider === 'nvidia')
    return 'NVIDIA may offer free rate limited access. Start the NVIDIA relay on this computer first (see the user guide).'
  if (provider === 'openrouter')
    return 'Free and paid labels use OpenRouter pricing data when it is returned with the model list.'
  if (provider === 'local') return 'Runs on this device without a provider request.'
  return 'Check your custom provider for pricing.'
}
export function endpointFor(provider: string) {
  if (!Object.hasOwn(bases, provider) || provider === 'gemini') return ''
  return bases[provider] + '/chat/completions'
}
export function providerFor(endpoint: string) {
  return Object.keys(bases).find((p) => endpointFor(p) === endpoint) || 'api'
}
export const geminiText = (id: string) =>
  /^gemini-[a-z0-9._-]+$/i.test(id) &&
  !/image|tts|audio|live|embedding|robotics|computer-use|deep-research|native-audio/i.test(id)

function compatible(provider: string, id: string) {
  if (!id || /[\s?#]/.test(id)) return false
  if (provider === 'gemini') return geminiText(id)
  if (
    /(?:^|[-_/])(embed(?:ding)?|whisper|tts|moderation|transcribe|realtime|audio|image|rerank|guard|safeguard|speech|sora|dall-e|playai|orpheus|prompt-guard|search-preview|deep-research)(?:[-_/]|$)/i.test(
      id,
    )
  )
    return false
  return (
    provider !== 'openai' ||
    (/^(?:ft:)?(?:gpt-|o\d)/i.test(id) &&
      !/codex|gpt-oss|gpt-3\.5-turbo-instruct|gpt-5.*-pro|o[13]-pro/i.test(id))
  )
}
function numberFrom(value: unknown) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value)
    return Number.isFinite(n) ? n : undefined
  }
  return undefined
}
function accessFromPricing(pricing: unknown): ModelAccess | undefined {
  if (!pricing || typeof pricing !== 'object') return undefined
  const row = pricing as Record<string, unknown>
  const prompt = numberFrom(row.prompt)
  const completion = numberFrom(row.completion)
  if (prompt === undefined && completion === undefined) return undefined
  if ((prompt || 0) === 0 && (completion || 0) === 0) return 'free'
  return 'paid'
}
export function modelAccess(provider: string, id: string, pricing?: unknown): ModelAccess {
  if (provider === 'local') return 'free'
  if (provider === 'api') return 'unknown'
  if (provider === 'openai' || provider === 'deepseek') return 'paid'
  if (provider === 'groq' || provider === 'nvidia') return 'free-tier'
  if (provider === 'gemini') {
    const clean = id.replace(/^models\//, '')
    const spec = getModelSpec(clean)
    if (spec) return spec.freeTier ? 'free-tier' : 'paid'
    return /flash/i.test(clean) ? 'free-tier' : 'paid'
  }
  if (provider === 'openrouter') {
    const priced = accessFromPricing(pricing)
    if (priced) return priced
    return /:free$/i.test(id) ? 'free' : 'paid'
  }
  return 'unknown'
}
function accessNote(provider: string, access: ModelAccess, id: string) {
  if (provider === 'openrouter')
    return access === 'free'
      ? 'OpenRouter lists this model at no charge. Availability and pricing can change.'
      : 'OpenRouter lists a price for this model. Check your OpenRouter account for current pricing.'
  if (provider === 'gemini') {
    const spec = getModelSpec(id.replace(/^models\//, ''))
    const lifecycle = modelLifecycle(id)
    const prefix = spec?.freeTier
      ? 'The verified pricing page lists a free tier for this model (limits apply, content used to improve Google products). Paid tier content is not used to improve Google products.'
      : 'Google Gemini lists paid usage for this model on the verified pricing page. Check Google AI Studio for current pricing.'
    if (lifecycle.state === 'deprecated-routed')
      return prefix + ' ' + lifecycle.note + ' Canonical model: ' + lifecycle.canonicalId + '.'
    if (lifecycle.state === 'scheduled-shutdown')
      return prefix + ' ' + lifecycle.note
    return prefix
  }
  if (provider === 'groq')
    return 'Groq may include this model in its free tier with rate limits. Paid usage can apply.'
  if (provider === 'nvidia')
    return 'NVIDIA may include this model in free rate limited access. Check your NVIDIA account.'
  if (provider === 'openai') return 'OpenAI bills API usage for this model.'
  if (provider === 'deepseek') return 'DeepSeek bills API usage for this model.'
  if (provider === 'local') return 'Runs on this device without a provider request.'
  return 'Pricing depends on your custom provider.'
}
export function modelOption(provider: string, id: string, pricing?: unknown): ModelOption {
  const access = modelAccess(provider, id, pricing)
  return {
    id,
    provider,
    access,
    accessLabel: accessText(access),
    note: accessNote(provider, access, id),
  }
}
export async function listModelOptions(provider: string, key: string, signal: AbortSignal) {
  if (!Object.hasOwn(bases, provider) || !key) throw Error('Choose a provider and enter your API key.')
  const google = provider === 'gemini'
  const url = new URL(bases[provider] + '/models' + (provider === 'openrouter' ? '/user' : ''))
  if (google) url.searchParams.set('pageSize', '1000')
  const options = new Map<string, ModelOption>()
  const pages = new Set<string>()
  while (!pages.has(url.href)) {
    pages.add(url.href)
    const response = await fetch(url.href, {
      signal,
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      headers: google ? { 'x-goog-api-key': key } : { Authorization: 'Bearer ' + key },
    })
    if (!response.ok) {
      if ([400, 401, 403].includes(response.status))
        throw Error('Check the API key and its permission to list models for this provider.')
      if (response.status === 429)
        throw Error('The provider is busy or rate limited. Refresh the list later.')
      throw Error('The provider could not list models. Try refreshing in a moment.')
    }
    const data = await response.json()
    const rows = google ? data.models : data.data
    if (!Array.isArray(rows)) throw Error('No model list returned. Try refreshing.')
    for (const row of rows) {
      if (google && !row?.supportedGenerationMethods?.includes('generateContent')) continue
      const outputs = row?.architecture?.output_modalities
      if (Array.isArray(outputs) && !outputs.includes('text')) continue
      const id = google ? row?.name?.replace(/^models\//, '') : row?.id
      if (typeof id === 'string' && compatible(provider, id) && !options.has(id))
        options.set(id, modelOption(provider, id, row?.pricing))
    }
    if (!google || !data.nextPageToken) break
    url.searchParams.set('pageToken', data.nextPageToken)
  }
  if (!options.size)
    throw Error('No text models found for this key. Check model access or try another key.')
  return [...options.values()].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
}
export async function listModels(provider: string, key: string, signal: AbortSignal) {
  return (await listModelOptions(provider, key, signal)).map((model) => model.id)
}
export function detectProvider(apiKey: string) {
  const key = String(apiKey || '').trim()
  if (!key) return ''
  if (/^AIza[0-9A-Za-z_-]{20,}$/.test(key)) return 'gemini'
  if (/^sk-or-(?:v1-)?[A-Za-z0-9_-]{16,}$/.test(key)) return 'openrouter'
  if (/^gsk_[A-Za-z0-9]{20,}$/.test(key)) return 'groq'
  if (/^nvapi-[A-Za-z0-9_-]{20,}$/.test(key)) return 'nvidia'
  if (/^sk-[a-f0-9]{32}$/i.test(key)) return 'deepseek'
  if (/^sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}$/.test(key)) return 'openai'
  return ''
}
