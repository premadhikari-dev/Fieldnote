import { activeFacts, todayIso, type VerifiedFact } from '../../evidence/facts'
import type { Business } from '../source'
import { countedFetchOnce, recordTokens } from '../usage'
import { ModelError, fallbackAllowed, listModelOptions, type FailureKind } from '../providers'
import { engineFor } from './platform-engines'
import { MEDIUM_CANONICAL_STEPS } from './platform-offline'
import {
  canonicalModelId,
  estimateCostUsd,
  getModelSpec,
  routeModelForWorkload,
  type WorkloadKind,
} from './model-catalog'
import { buildLayeredPrompt, buildSeoHypothesisPrompt } from './prompts'
import { DELIVERABLE_BATCH_JSON_SCHEMA } from './schemas'
import {
  extractJsonCandidates,
  parseDeliverables,
  parseEditorialReview,
  sanitizeJsonFragment,
  type ExpectedSlot,
} from './repair'
import { buildOfflineSeoBrief, mergeSeoHypothesis } from './seo'
import { validateDeliverable, editorialReviewPrompt } from './quality'
import { sectionEditPrompt, type SectionLength, type SectionTone } from './editing'
import type {
  Deliverable,
  DeliverableMeta,
  EditorialReview,
  OfferMetaInput,
  QualityReport,
  SeoBrief,
  StudioProject,
  StudioSettings,
} from './types'
import { createId, nowIso, safeHttpUrl, uniqueList } from './util'

// Default unverified pool used ONLY when the user has not refreshed their Gemini model list yet.
// Labels and availability must be confirmed via an explicit Refresh model list click.
export const DEFAULT_GEMINI_POOL = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
] as const

export interface UsageMetadata {
  promptTokenCount?: number
  candidatesTokenCount?: number
  totalTokenCount?: number
  cachedContentTokenCount?: number
  thoughtsTokenCount?: number
}

export interface SseParseResult {
  text: string
  ttftMs: number | null
  totalMs: number
  usageMetadata?: UsageMetadata
  finishReason?: string
  chunkCount: number
}

// Structural interface compatible with Connection in ../connections without importing DOM-touching code at module load.
export interface ConnectionLike {
  method: string
  model: string
  endpoint: string
  apiKey: string
  remember?: boolean
  access?: 'free' | 'paid' | 'free-tier' | 'unknown'
}

type ModelErrorWithMeta = ModelError & {
  retryAfterMs?: number
  timedOut?: boolean
}

function attachMeta(err: ModelError, meta: { retryAfterMs?: number; timedOut?: boolean }): ModelError {
  const e = err as ModelErrorWithMeta
  if (meta.retryAfterMs !== undefined && Number.isFinite(meta.retryAfterMs))
    e.retryAfterMs = Math.max(0, meta.retryAfterMs)
  if (meta.timedOut) e.timedOut = true
  return e
}

function cancelledError(): ModelError {
  return new ModelError('Cancelled.', 'network', false)
}

export function parseJsonLoose(text: string): unknown | null {
  for (const candidate of extractJsonCandidates(String(text || ''))) {
    try {
      return JSON.parse(candidate)
    } catch {
      try {
        return JSON.parse(sanitizeJsonFragment(candidate).text)
      } catch {
        // Try next candidate.
      }
    }
  }
  return null
}

function isUserCancellation(err: unknown, externalSignal?: AbortSignal): boolean {
  if (externalSignal?.aborted) return true
  if (err instanceof ModelError) {
    if ((err as ModelErrorWithMeta).timedOut) return false
    if (err.kind === 'network' && err.fallback === false && err.message === 'Cancelled.') return true
  }
  if (err instanceof Error && err.name === 'AbortError' && externalSignal?.aborted) return true
  return false
}

export function retryAfterMsFromHeaders(
  retryAfter: string | null | undefined,
  bodyText = '',
  nowMs: number = Date.now(),
): number | undefined {
  if (retryAfter && retryAfter.trim()) {
    const secs = Number(retryAfter.trim())
    if (Number.isFinite(secs) && secs >= 0) return Math.round(secs * 1000)
    const dateMs = Date.parse(retryAfter)
    if (!Number.isNaN(dateMs)) return Math.max(0, dateMs - nowMs)
  }
  if (bodyText) {
    try {
      const json = JSON.parse(bodyText)
      const details = json?.error?.details
      if (Array.isArray(details)) {
        for (const d of details) {
          const delay = d?.retryDelay
          if (typeof delay === 'string') {
            const m = delay.match(/^([\d.]+)s$/)
            if (m) return Math.round(Number(m[1]) * 1000)
          }
        }
      }
    } catch {
      // Ignore non-JSON error bodies.
    }
  }
  return undefined
}

function modelErrorFromHttp(status: number, bodyText: string, retryAfter: string | null, providerLabel: string): ModelError {
  let msg = ''
  try {
    const json = JSON.parse(bodyText)
    msg = String(json?.error?.message || '')
  } catch {
    msg = bodyText.slice(0, 300)
  }
  const suffix = msg ? ' ' + msg.slice(0, 220) : ''
  if (status === 401 || status === 403)
    return new ModelError(
      `${providerLabel} declined the API key or project access (HTTP ${status}). Check your key and permissions.${suffix}`,
      'auth',
      false,
    )
  if (status === 400) {
    if (/api key|key|credential|permission|unauthenticated/i.test(msg) && /invalid|not valid|denied|expired|permission/i.test(msg))
      return new ModelError(`${providerLabel} rejected the API key (HTTP 400).${suffix}`, 'auth', false)
    return new ModelError(`${providerLabel} could not process this request (HTTP 400).${suffix}`, 'invalid', true)
  }
  if (status === 429 || status === 402) {
    const retryAfterMs = retryAfterMsFromHeaders(retryAfter, bodyText)
    const err = new ModelError(
      status === 402
        ? `${providerLabel} account is out of credits or billing quota (HTTP 402).`
        : `${providerLabel} reached a rate or quota limit (HTTP 429).`,
      'quota',
      true,
    )
    return attachMeta(err, { retryAfterMs })
  }
  if (status === 404)
    return new ModelError(`${providerLabel} model was not found for this key (HTTP 404).${suffix}`, 'unavailable', true)
  if (status >= 500)
    return attachMeta(
      new ModelError(`${providerLabel} server error (HTTP ${status}). Try again shortly.`, 'server', true),
      { retryAfterMs: retryAfterMsFromHeaders(retryAfter, bodyText) },
    )
  return new ModelError(`${providerLabel} returned HTTP ${status}.${suffix}`, 'invalid', true)
}

function wrapFetchError(err: unknown, signal: AbortSignal, timedOut: boolean, timeoutSeconds: number): ModelError {
  if (err instanceof ModelError && err.kind === 'blocked') return err
  if (err instanceof ModelError && err.kind === 'budget') return err
  if (timedOut) {
    const e = new ModelError(`Request timed out after ${timeoutSeconds} seconds.`, 'network', true)
    return attachMeta(e, { timedOut: true })
  }
  if (signal.aborted) return cancelledError()
  if (err instanceof ModelError) return err
  if (err instanceof Error && err.name === 'AbortError') return cancelledError()
  if (err instanceof TypeError)
    return new ModelError('Network request failed. Check your internet connection, CORS policy or provider endpoint.', 'network', true)
  return new ModelError(err instanceof Error ? err.message : 'Request failed.', 'other', true)
}

// Parse a Gemini streamGenerateContent?alt=sse ReadableStream.
// Skips thought parts, joins multi-line data fields, ignores comments and [DONE], records TTFT on first non-thought text.
export async function parseSseStream(
  stream: ReadableStream<Uint8Array>,
  onChunk?: (partialText: string, delta: string) => void,
  options: { now?: () => number; signal?: AbortSignal } = {},
): Promise<SseParseResult> {
  const now = options.now || (() => Date.now())
  const start = now()
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let dataLines: string[] = []
  let text = ''
  let ttftMs: number | null = null
  let chunkCount = 0
  let usageMetadata: UsageMetadata | undefined
  let finishReason: string | undefined

  const emitPayload = (payload: string) => {
    const trimmed = payload.trim()
    if (!trimmed || trimmed === '[DONE]') return
    let json: Record<string, unknown>
    try {
      json = JSON.parse(trimmed) as Record<string, unknown>
    } catch {
      throw new ModelError('Gemini stream returned malformed JSON inside an SSE data event.', 'invalid', true)
    }
    chunkCount++
    const errObj = json.error as { code?: number; message?: string } | undefined
    if (errObj) {
      throw modelErrorFromHttp(Number(errObj.code || 500), JSON.stringify({ error: errObj }), null, 'Gemini')
    }
    const pf = json.promptFeedback as { blockReason?: string } | undefined
    if (pf?.blockReason)
      throw new ModelError(`Gemini blocked this prompt (${pf.blockReason}).`, 'blocked', false)
    if (json.usageMetadata && typeof json.usageMetadata === 'object') {
      usageMetadata = { ...usageMetadata, ...(json.usageMetadata as UsageMetadata) }
    }
    const candidates = Array.isArray(json.candidates) ? json.candidates : []
    const cand = (candidates[0] || {}) as Record<string, unknown>
    if (typeof cand.finishReason === 'string') finishReason = cand.finishReason
    if (finishReason && ['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'SPII', 'BLOCKLIST'].includes(finishReason))
      throw new ModelError(`Gemini stopped generation for ${finishReason}.`, 'blocked', false)
    const content = (cand.content || {}) as Record<string, unknown>
    const parts = Array.isArray(content.parts) ? content.parts : []
    let delta = ''
    for (const rawPart of parts) {
      if (!rawPart || typeof rawPart !== 'object') continue
      const part = rawPart as { thought?: unknown; text?: unknown }
      if (part.thought === true) continue
      if (typeof part.text === 'string') delta += part.text
    }
    if (delta) {
      if (ttftMs === null) ttftMs = now() - start
      text += delta
      onChunk?.(text, delta)
    }
  }

  const processLine = (rawLine: string) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    if (line === '') {
      if (dataLines.length) {
        const payload = dataLines.join('\n')
        dataLines = []
        emitPayload(payload)
      }
      return
    }
    if (line.startsWith(':')) return
    if (line.startsWith('data:')) {
      const value = line.slice(5)
      dataLines.push(value.startsWith(' ') ? value.slice(1) : value)
    }
  }

  try {
    for (;;) {
      if (options.signal?.aborted) throw cancelledError()
      const { done, value } = await reader.read()
      if (done) break
      if (value) buffer += decoder.decode(value, { stream: true })
      let nl = buffer.indexOf('\n')
      while (nl >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        processLine(line)
        nl = buffer.indexOf('\n')
      }
    }
    buffer += decoder.decode()
    if (buffer.length) {
      processLine(buffer)
      buffer = ''
    }
    if (dataLines.length) {
      const payload = dataLines.join('\n')
      dataLines = []
      emitPayload(payload)
    }
  } catch (err) {
    throw wrapFetchError(err, options.signal || new AbortController().signal, false, 0)
  } finally {
    try {
      reader.releaseLock()
    } catch {
      // Stream already released or errored.
    }
  }

  const totalMs = now() - start
  if (options.signal?.aborted) throw cancelledError()
  if (finishReason === 'MAX_TOKENS')
    throw new ModelError('Gemini stopped at MAX_TOKENS before completing the JSON output. Shorten the brief or retry.', 'invalid', true)
  if (!text.trim())
    throw new ModelError('Gemini returned an empty response with no text content.', 'invalid', true)
  return { text, ttftMs, totalMs, usageMetadata, finishReason, chunkCount }
}

export interface SingleModelCallParams {
  connection: ConnectionLike
  modelOverride?: string
  systemInstruction: string
  userText: string
  schema?: Record<string, unknown>
  workload?: WorkloadKind
  disableCacheWrites?: boolean
  maxOutputTokens?: number
  tier?: 'free' | 'paid'
  signal?: AbortSignal
  timeoutSeconds?: number
  onChunk?: (partialText: string, delta: string) => void
  now?: () => number
}

export interface ModelCallResult {
  text: string
  model: string
  ttftMs?: number
  totalMs: number
  usageMetadata?: UsageMetadata
  costUsd?: number
  costNote?: string
}

// Non-streaming Gemini endpoint helper (also exported for tests or non-streaming callers).
export function buildGeminiStreamUrl(model: string) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
}

export async function callGeminiStream(
  params: Omit<SingleModelCallParams, 'connection'> & { apiKey: string; timeoutSeconds?: number },
): Promise<ModelCallResult> {
  const now = params.now || (() => Date.now())
  const start = now()
  const workload = params.workload || 'draft'
  const { buildGenerateRequest } = await import('./model-catalog')
  const built = buildGenerateRequest({
    model: params.modelOverride || 'gemini-3.8-flash',
    systemInstruction: params.systemInstruction,
    userText: params.userText,
    schema: params.schema,
    workload,
    maxOutputTokens: params.maxOutputTokens,
    disableCacheWrites: params.disableCacheWrites,
  })
  if (!params.apiKey) throw new ModelError('Enter your Gemini API key to generate online.', 'auth', false)

  const controller = new AbortController()
  let timedOut = false
  const timeoutSeconds = Math.max(1, params.timeoutSeconds || 120)
  const external = params.signal
  const onExternalAbort = () => controller.abort()
  if (external) {
    if (external.aborted) controller.abort()
    else external.addEventListener('abort', onExternalAbort, { once: true })
  }
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutSeconds * 1000)

  const url = buildGeminiStreamUrl(built.model)
  try {
    const res = await countedFetchOnce(
      built.model,
      '',
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': params.apiKey },
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal,
        body: JSON.stringify(built.body),
      },
      false,
    )
    if (!res.ok) {
      const bodyText = await res.text().catch(() => '')
      throw modelErrorFromHttp(res.status, bodyText, res.headers.get('retry-after'), 'Gemini')
    }
    let stream: ReadableStream<Uint8Array> | null = res.body
    if (!stream) {
      const fallbackText = await res.text()
      stream = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new TextEncoder().encode(fallbackText))
          c.close()
        },
      })
    }
    const result = await parseSseStream(stream, params.onChunk, { now, signal: controller.signal })
    recordTokens(built.model, '', result.usageMetadata)
    const cost = estimateCostUsd(
      built.model,
      {
        inputTokens: result.usageMetadata?.promptTokenCount,
        outputTokens: result.usageMetadata?.candidatesTokenCount,
        cachedTokens: result.usageMetadata?.cachedContentTokenCount,
      },
      { tier: params.tier || 'paid' },
    )
    return {
      text: result.text,
      model: built.model,
      ttftMs: result.ttftMs ?? undefined,
      totalMs: now() - start,
      usageMetadata: result.usageMetadata,
      costUsd: cost.usd,
      costNote: cost.note,
    }
  } catch (err) {
    if (timedOut) throw wrapFetchError(err, controller.signal, true, timeoutSeconds)
    if (external?.aborted) throw new ModelError('Request cancelled.', 'network', true)
    if (err instanceof ModelError) throw err
    if (controller.signal.aborted) throw wrapFetchError(err, controller.signal, true, timeoutSeconds)
    throw wrapFetchError(err, controller.signal, false, timeoutSeconds)
  } finally {
    clearTimeout(timer)
    external?.removeEventListener('abort', onExternalAbort)
  }
}

export async function callChatCompletions(
  params: SingleModelCallParams,
): Promise<ModelCallResult> {
  const now = params.now || (() => Date.now())
  const start = now()
  const c = params.connection
  if (!c.endpoint || !c.apiKey || !c.model)
    throw new ModelError('Configure the endpoint, model and API key for this provider in AI settings.', 'config', false)
  let url: URL
  try {
    url = new URL(c.endpoint)
  } catch {
    throw new ModelError('Provider endpoint is not a valid URL.', 'config', false)
  }
  if (url.username || url.password || url.search || url.hash)
    throw new ModelError('Use a provider endpoint without credentials, parameters or fragments.', 'config', false)

  const controller = new AbortController()
  let timedOut = false
  const timeoutSeconds = Math.max(1, params.timeoutSeconds || 120)
  const external = params.signal
  const onExternalAbort = () => controller.abort()
  if (external) {
    if (external.aborted) controller.abort()
    else external.addEventListener('abort', onExternalAbort, { once: true })
  }
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutSeconds * 1000)

  try {
    const res = await countedFetchOnce(
      c.model,
      c.endpoint,
      url.href,
      {
        method: 'POST',
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.apiKey },
        body: JSON.stringify({
          model: c.model,
          response_format: { type: 'json_object' },
          ...(params.maxOutputTokens ? { max_tokens: params.maxOutputTokens } : {}),
          messages: [
            { role: 'system', content: params.systemInstruction },
            { role: 'user', content: params.userText },
          ],
        }),
      },
      true,
    )
    if (!res.ok) {
      const bodyText = await res.text().catch(() => '')
      throw modelErrorFromHttp(res.status, bodyText, res.headers.get('retry-after'), 'The AI provider')
    }
    const json = (await res.json()) as Record<string, unknown>
    const choices = Array.isArray(json.choices) ? json.choices : []
    const first = (choices[0] || {}) as Record<string, unknown>
    const message = (first.message || {}) as Record<string, unknown>
    const text = typeof message.content === 'string' ? message.content : ''
    if (!text)
      throw new ModelError('The AI provider returned no message content.', 'invalid', true)
    params.onChunk?.(text, text)
    const usageRaw = (json.usage || {}) as Record<string, number | undefined>
    const u: UsageMetadata | undefined =
      typeof usageRaw.total_tokens === 'number'
        ? {
            promptTokenCount: usageRaw.prompt_tokens,
            candidatesTokenCount: usageRaw.completion_tokens,
            totalTokenCount: usageRaw.total_tokens,
          }
        : undefined
    return {
      text,
      model: c.model,
      totalMs: now() - start,
      usageMetadata: u,
      costUsd: 0,
      costNote: 'Pricing for non-Gemini providers is set by your provider. Check their billing dashboard.',
    }
  } catch (err) {
    if (timedOut) throw wrapFetchError(err, controller.signal, true, timeoutSeconds)
    if (external?.aborted) throw new ModelError('Request cancelled.', 'network', true)
    if (err instanceof ModelError) throw err
    if (controller.signal.aborted) throw wrapFetchError(err, controller.signal, true, timeoutSeconds)
    throw wrapFetchError(err, controller.signal, false, timeoutSeconds)
  } finally {
    clearTimeout(timer)
    external?.removeEventListener('abort', onExternalAbort)
  }
}

type BrowserModelSession = {
  prompt: (
    input: string,
    options: { signal: AbortSignal; responseConstraint?: object },
  ) => Promise<unknown>
  destroy: () => void
}
type BrowserLanguageModel = {
  availability: () => Promise<string>
  create: (options: { signal: AbortSignal }) => Promise<BrowserModelSession>
}

export async function callLocalBrowserModel(
  params: SingleModelCallParams,
): Promise<ModelCallResult> {
  const now = params.now || (() => Date.now())
  const start = now()
  const lm = (globalThis as typeof globalThis & { LanguageModel?: BrowserLanguageModel }).LanguageModel
  if (!lm || (await lm.availability().catch(() => 'unavailable')) !== 'available')
    throw new ModelError('No installed on-device browser model is available.', 'unavailable', true)
  const controller = new AbortController()
  const external = params.signal
  const onAbort = () => controller.abort()
  if (external) {
    if (external.aborted) controller.abort()
    else external.addEventListener('abort', onAbort, { once: true })
  }
  const timeoutSeconds = Math.max(1, params.timeoutSeconds || 180)
  const timer = setTimeout(() => controller.abort(), timeoutSeconds * 1000)
  try {
    const session = await lm.create({ signal: controller.signal })
    try {
      const promptText =
        params.systemInstruction + '\n\n' + params.userText +
        (params.schema ? '\n\nReturn JSON matching this JSON Schema: ' + JSON.stringify(params.schema) : '')
      const raw = await session.prompt(promptText, {
        signal: controller.signal,
        ...(params.schema ? { responseConstraint: params.schema } : {}),
      })
      const text = typeof raw === 'string' ? raw : JSON.stringify(raw)
      params.onChunk?.(text, text)
      return { text, model: 'local-browser-model', totalMs: now() - start, costUsd: 0 }
    } finally {
      session.destroy()
    }
  } catch (err) {
    if (external?.aborted) throw new ModelError('Request cancelled.', 'network', true)
    if (err instanceof ModelError) throw err
    if (controller.signal.aborted) throw wrapFetchError(err, controller.signal, true, timeoutSeconds)
    throw wrapFetchError(err, controller.signal, false, timeoutSeconds)
  } finally {
    clearTimeout(timer)
    external?.removeEventListener('abort', onAbort)
  }
}

export async function runSingleModelRequest(params: SingleModelCallParams): Promise<ModelCallResult> {
  const c = params.connection
  if (c.method === 'local') return callLocalBrowserModel(params)
  if (c.method === 'api') return callChatCompletions(params)
  return callGeminiStream({
    ...params,
    modelOverride: params.modelOverride || c.method || c.model,
    apiKey: c.apiKey,
  })
}

// Lazy connection loader so importing transport.ts in Node tests never evaluates DOM queries in connections.ts.
export async function loadSavedConnections(): Promise<ConnectionLike[]> {
  const mod = await import('../connections')
  return mod.availableConnections()
}

export async function refreshGeminiModelIds(apiKey: string, signal: AbortSignal): Promise<string[]> {
  if (!apiKey.trim()) throw Error('Open AI settings and add a Gemini API key before refreshing the model list.')
  const options = await listModelOptions('gemini', apiKey.trim(), signal)
  return options.map((o) => o.id)
}

// Bounded queue with per-model pacing, per-attempt timeout, backoff with Retry-After and restricted model fallback.
export interface QueueCandidate {
  model: string
  endpoint?: string
  label?: string
}

export interface QueueJobValue<T> {
  value: T
  ttftMs?: number
  totalMs?: number
  usageMetadata?: UsageMetadata
  costUsd?: number
}

export interface QueueStatusEvent {
  id: string
  status: 'queued' | 'running' | 'retrying' | 'fallback' | 'done' | 'failed'
  attempt: number
  model: string
  message?: string
}

export interface QueueJob<T> {
  id: string
  candidates?: (QueueCandidate | string)[]
  timeoutSeconds?: number
  maxRetries?: number
  pacingMs?: number
  run: (ctx: {
    candidate: QueueCandidate
    model: string
    signal: AbortSignal
    attempt: number
    candidateIndex: number
  }) => Promise<QueueJobValue<T>>
  onStatus?: (event: QueueStatusEvent) => void
}

export interface QueueJobError {
  message: string
  kind?: FailureKind
  fallback?: boolean
  timedOut?: boolean
}

export interface QueueJobResult<T> {
  id: string
  ok: boolean
  value?: T
  error?: QueueJobError
  attempts: number
  model: string
  fallbackUsed: boolean
  ttftMs?: number
  totalMs?: number
  usageMetadata?: UsageMetadata
  costUsd?: number
}

export interface QueueOptions {
  concurrency?: number
  pacingMs?: number
  timeoutSeconds?: number
  maxRetries?: number
  signal?: AbortSignal
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  random?: () => number
  onStatus?: (event: QueueStatusEvent) => void
}

const RETRY_KINDS = new Set<FailureKind>(['quota', 'server', 'network', 'unavailable'])
const FALLBACK_KINDS = new Set<FailureKind>(['quota', 'unavailable', 'server'])

function errorInfo(err: unknown): QueueJobError {
  if (err instanceof ModelError) {
    const e = err as ModelErrorWithMeta
    return { message: err.message, kind: err.kind, fallback: err.fallback, timedOut: e.timedOut }
  }
  return { message: err instanceof Error ? err.message : String(err || 'Unknown error') }
}

async function sleepInterruptible(
  ms: number,
  signal: AbortSignal | undefined,
  sleep: (ms: number) => Promise<void>,
): Promise<void> {
  if (ms <= 0) {
    if (signal?.aborted) throw cancelledError()
    return
  }
  if (!signal) {
    await sleep(ms)
    return
  }
  if (signal.aborted) throw cancelledError()
  let onAbort!: () => void
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = () => reject(cancelledError())
    signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    await Promise.race([sleep(ms).catch(() => undefined) as Promise<unknown>, abortPromise])
    if (signal.aborted) throw cancelledError()
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}

export async function runWithQueue<T>(
  jobs: QueueJob<T>[],
  options: QueueOptions = {},
): Promise<QueueJobResult<T>[]> {
  const concurrency = Math.max(1, Math.min(4, Math.floor(options.concurrency ?? 2) || 2))
  const defaultPacing = Math.max(0, options.pacingMs ?? 1500)
  const defaultTimeoutSeconds = Math.max(1, options.timeoutSeconds ?? 120)
  const defaultMaxRetries = Math.max(0, options.maxRetries ?? 2)
  const sleep = options.sleep || ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const now = options.now || (() => Date.now())
  const random = options.random || Math.random
  const external = options.signal

  const locks = new Map<string, Promise<void>>()
  const lastStart = new Map<string, number>()

  const acquirePacingSlot = async (key: string, pacingMs: number) => {
    const prev = locks.get(key) || Promise.resolve()
    let release!: () => void
    const gate = new Promise<void>((r) => {
      release = r
    })
    locks.set(
      key,
      prev.then(() => gate),
    )
    await prev
    try {
      const last = lastStart.get(key)
      if (last !== undefined && pacingMs > 0) {
        const wait = Math.max(0, pacingMs - (now() - last))
        if (wait > 0) await sleepInterruptible(wait, external, sleep)
      }
      if (external?.aborted) throw cancelledError()
      lastStart.set(key, now())
    } finally {
      release()
    }
  }

  const runOneJob = async (job: QueueJob<T>): Promise<QueueJobResult<T>> => {
    const rawCandidates: QueueCandidate[] = job.candidates?.length
      ? job.candidates.map((c) => (typeof c === 'string' ? { model: c } : c))
      : [{ model: '' }]
    const maxRetries = job.maxRetries ?? defaultMaxRetries
    const timeoutSeconds = Math.max(1, job.timeoutSeconds ?? defaultTimeoutSeconds)
    const pacingMs = job.pacingMs ?? defaultPacing
    const emit = (status: QueueStatusEvent['status'], attempt: number, model: string, message?: string) => {
      const ev: QueueStatusEvent = { id: job.id, status, attempt, model, message }
      job.onStatus?.(ev)
      options.onStatus?.(ev)
    }

    let candIndex = 0
    let totalAttempts = 0
    let lastError: unknown = new ModelError('Job did not run.', 'other')
    emit('queued', 0, rawCandidates[0].model)

    while (candIndex < rawCandidates.length) {
      if (external?.aborted) {
        lastError = cancelledError()
        break
      }
      const candidate = rawCandidates[candIndex]
      const paceKey = (candidate.endpoint || '') + '|' + candidate.model
      let attemptOnModel = 0
      let advanceCandidate = false

      while (attemptOnModel <= maxRetries) {
        if (external?.aborted) {
          lastError = cancelledError()
          emit('failed', totalAttempts, candidate.model, 'Cancelled.')
          return {
            id: job.id,
            ok: false,
            error: errorInfo(lastError),
            attempts: totalAttempts,
            model: candidate.model,
            fallbackUsed: candIndex > 0,
          }
        }
        try {
          await acquirePacingSlot(paceKey, pacingMs)
        } catch (err) {
          lastError = err
          emit('failed', totalAttempts, candidate.model, errorInfo(err).message)
          return {
            id: job.id,
            ok: false,
            error: errorInfo(err),
            attempts: totalAttempts,
            model: candidate.model,
            fallbackUsed: candIndex > 0,
          }
        }

        const attemptController = new AbortController()
        let timedOut = false
        const onExternalAbort = () => attemptController.abort()
        if (external) {
          if (external.aborted) attemptController.abort()
          else external.addEventListener('abort', onExternalAbort, { once: true })
        }
        const timer = setTimeout(() => {
          timedOut = true
          attemptController.abort()
        }, timeoutSeconds * 1000)

        totalAttempts++
        attemptOnModel++
        emit('running', totalAttempts, candidate.model)

        try {
          const out = await job.run({
            candidate,
            model: candidate.model,
            signal: attemptController.signal,
            attempt: attemptOnModel,
            candidateIndex: candIndex,
          })
          emit('done', totalAttempts, candidate.model)
          return {
            id: job.id,
            ok: true,
            value: out.value,
            attempts: totalAttempts,
            model: candidate.model,
            fallbackUsed: candIndex > 0,
            ttftMs: out.ttftMs,
            totalMs: out.totalMs,
            usageMetadata: out.usageMetadata,
            costUsd: out.costUsd,
          }
        } catch (err) {
          lastError = err
          // Queue-level timeout always takes precedence over inner abort wrappers.
          if (timedOut && !external?.aborted) {
            lastError = attachMeta(
              new ModelError(`Request timed out after ${timeoutSeconds} seconds.`, 'network', true),
              { timedOut: true },
            )
          } else if (external?.aborted || isUserCancellation(err, external)) {
            lastError = cancelledError()
            break
          }
          const effectiveErr = lastError
          const kind: FailureKind | undefined =
            effectiveErr instanceof ModelError ? effectiveErr.kind : undefined
          const retryAfterMs = (effectiveErr as ModelErrorWithMeta)?.retryAfterMs
          if (kind && RETRY_KINDS.has(kind) && attemptOnModel <= maxRetries) {
            const expBase = Math.min(1000 * Math.pow(2, attemptOnModel - 1), 15000)
            const jittered = Math.round(expBase * (0.5 + random() * 0.5))
            const delayMs =
              typeof retryAfterMs === 'number' && retryAfterMs >= 0
                ? Math.min(retryAfterMs, 60000)
                : Math.min(jittered, 20000)
            emit('retrying', totalAttempts, candidate.model, errorInfo(effectiveErr).message)
            try {
              await sleepInterruptible(delayMs, external, sleep)
            } catch (sleepErr) {
              lastError = sleepErr
              break
            }
            continue
          }

          const canFallBack =
            !!kind &&
            FALLBACK_KINDS.has(kind) &&
            fallbackAllowed(effectiveErr) &&
            candIndex < rawCandidates.length - 1 &&
            !external?.aborted
          if (canFallBack) {
            candIndex++
            emit('fallback', totalAttempts, rawCandidates[candIndex].model, errorInfo(effectiveErr).message)
            advanceCandidate = true
          }
          break
        } finally {
          clearTimeout(timer)
          external?.removeEventListener('abort', onExternalAbort)
        }
      }

      if (external?.aborted || !advanceCandidate) break
    }

    emit('failed', totalAttempts, rawCandidates[Math.min(candIndex, rawCandidates.length - 1)].model, errorInfo(lastError).message)
    return {
      id: job.id,
      ok: false,
      error: errorInfo(lastError),
      attempts: totalAttempts,
      model: rawCandidates[Math.min(candIndex, rawCandidates.length - 1)].model,
      fallbackUsed: candIndex > 0,
    }
  }

  const results: (QueueJobResult<T> | undefined)[] = new Array(jobs.length)
  let nextIndex = 0
  const worker = async () => {
    for (;;) {
      if (external?.aborted) return
      const i = nextIndex++
      if (i >= jobs.length) return
      results[i] = await runOneJob(jobs[i])
    }
  }
  const workerCount = Math.min(concurrency, Math.max(1, jobs.length))
  await Promise.all(Array.from({ length: workerCount }, () => worker()))

  return jobs.map((job, i) => {
    const existing = results[i]
    if (existing) return existing
    return {
      id: job.id,
      ok: false,
      error: errorInfo(external?.aborted ? cancelledError() : new ModelError('Job did not start.', 'other')),
      attempts: 0,
      model: job.candidates?.[0]
        ? typeof job.candidates[0] === 'string'
          ? job.candidates[0]
          : job.candidates[0].model
        : '',
      fallbackUsed: false,
    }
  })
}

interface ResolvedCandidate {
  connection: ConnectionLike
  modelOverride?: string
  modelLabel: string
  endpointForPacing: string
}

export function isGeminiConnection(c: ConnectionLike): boolean {
  return c.method !== 'api' && c.method !== 'local'
}

function modelAllowedByPaidPolicy(id: string, allowPaid: boolean): boolean {
  const canonical = canonicalModelId(id).id
  if (!/^gemini-[a-z0-9._-]+$/i.test(canonical)) return false
  const spec = getModelSpec(canonical)
  if (spec && !spec.freeTier && !allowPaid) return false
  return true
}

export function buildOnlineCandidateChain(
  settings: StudioSettings,
  connections: ConnectionLike[],
): { primary: ResolvedCandidate; chain: ResolvedCandidate[]; routingNote: string; mergedAvailable: string[] } {
  const geminiConns = connections.filter((c) => isGeminiConnection(c) && !!c.apiKey)
  const apiConns = connections.filter((c) => c.method === 'api' && c.endpoint && c.model && c.apiKey)
  const localConns = connections.filter((c) => c.method === 'local')
  const mergedAvailable = uniqueList(
    [
      ...settings.availableGeminiModels,
      ...geminiConns.map((c) => c.method || c.model).filter(Boolean),
    ],
    200,
  )

  const chain: ResolvedCandidate[] = []
  let routingNote = ''
  if (geminiConns.length) {
    const pinnedConn = settings.pinnedModel
      ? geminiConns.find((c) => (c.method || c.model) === settings.pinnedModel)
      : undefined
    const primaryConn = pinnedConn || geminiConns[0]
    const pool = mergedAvailable.length ? mergedAvailable : [...DEFAULT_GEMINI_POOL]
    const route = routeModelForWorkload('draft', {
      available: pool,
      preferredModel: settings.pinnedModel || undefined,
      routingMode: settings.routingMode,
      allowPaid: settings.allowPaid,
      tier: settings.tier,
    })
    routingNote = route.reason
    const primaryModel = route.model || DEFAULT_GEMINI_POOL[0]
    chain.push({
      connection: primaryConn,
      modelOverride: primaryModel,
      modelLabel: primaryModel,
      endpointForPacing: '',
    })

    // Additional Gemini model candidates on the SAME key (free-tier rate limits apply per model).
    const orderedPool = uniqueList(
      [...pool, ...DEFAULT_GEMINI_POOL].map((m) => canonicalModelId(m).id),
      40,
    ).filter((m) => modelAllowedByPaidPolicy(m, settings.allowPaid))
    for (const m of orderedPool) {
      if (chain.length >= 4) break
      if (m === primaryModel) continue
      // Prefer models in the available pool before default pool fillers.
      if (!pool.some((p) => canonicalModelId(p).id === m) && chain.length > 1) continue
      chain.push({
        connection: primaryConn,
        modelOverride: m,
        modelLabel: m,
        endpointForPacing: '',
      })
    }
    // Other Gemini connections with distinct keys.
    for (const c of geminiConns) {
      if (c.apiKey === primaryConn.apiKey) continue
      chain.push({
        connection: c,
        endpointForPacing: '',
        modelLabel: c.method || c.model,
      })
    }
  }

  // Non-Gemini API connections are used directly when primary or as quota/server fallbacks.
  const orderedApi = [...apiConns]
  if (settings.routingMode === 'pinned' && settings.pinnedModel) {
    orderedApi.sort((a, b) => (b.model === settings.pinnedModel ? 1 : 0) - (a.model === settings.pinnedModel ? 1 : 0))
  }
  for (const c of orderedApi) {
    chain.push({ connection: c, modelLabel: c.model, endpointForPacing: c.endpoint })
  }
  for (const c of localConns) {
    chain.push({ connection: c, modelLabel: 'local-browser-model', endpointForPacing: 'local' })
  }
  if (!chain.length)
    throw new ModelError(
      'No usable AI connection is configured. Open AI settings to add a model, or use offline generation.',
      'config',
      false,
    )
  return { primary: chain[0], chain, routingNote: routingNote || `Using ${chain[0].modelLabel}.`, mergedAvailable }
}

function slotTargetUrl(brief: SeoBrief, explicitTargetUrl: string | undefined): string {
  if (explicitTargetUrl && safeHttpUrl(explicitTargetUrl)) return explicitTargetUrl
  return brief.targetPageUrl || brief.canonicalUrl || ''
}

export interface GenerateStudioDraftsParams {
  business: Business
  industry?: string
  isHotel?: boolean
  facts: VerifiedFact[]
  seo?: SeoBrief
  seedTopic: string
  goal: string
  targetUrl?: string
  userInstructions?: string
  metaOverrides?: DeliverableMeta & OfferMetaInput
  perPlatform?: { formatIndex: number; subtype?: string; metaOverrides?: DeliverableMeta & OfferMetaInput }[]
  formats?: number[]
  subtypes?: Record<number, string>
  mode: 'offline' | 'online' | 'auto'
  onlineResearch?: boolean
  importedKeywordHints?: string[]
  settings: StudioSettings
  connections?: ConnectionLike[]
  signal?: AbortSignal
  onChunk?: (platformIndex: number, partialText: string) => void
  onStatus?: (event: { platformIndex?: number; status: string; message?: string; attempt?: number; model?: string }) => void
  today?: string
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

export interface GenerateStudioDraftsResult {
  brief: SeoBrief
  projects: StudioProject[]
  deliverables: Deliverable[]
  qualityReports: Record<string, QualityReport>
  fallbacks: { platformIndex: number; label: string; reason: string }[]
  stats: {
    mode: 'offline' | 'online' | 'auto'
    durationMs: number
    totalAttempts: number
    totalCostUsd: number
    ttftMsByPlatform: Record<number, number | null>
    modelsByPlatform: Record<number, string>
  }
  promptSummaries: {
    platformIndex: number
    cacheNote: string
    estimatedPrefixTokens: number
    estimatedStableTokens: number
    prefixFingerprint: string
  }[]
  routingNote: string
  researchNote: string
}

function applyOwnerMetaOverrides(d: Deliverable, overrides?: DeliverableMeta & OfferMetaInput): Deliverable {
  if (!overrides) return d
  const meta = { ...d.meta }
  for (const [k, v] of Object.entries(overrides)) {
    if (typeof v === 'string' && v.trim()) (meta as Record<string, unknown>)[k] = v.trim()
    else if (Array.isArray(v) && v.length) (meta as Record<string, unknown>)[k] = [...v]
  }
  if (meta.canonicalMode === 'canonical-import') {
    const cu = meta.canonicalUrl || d.canonicalUrl
    return {
      ...d,
      meta: { ...meta, canonicalUrl: cu, canonicalMode: 'canonical-import' },
      canonicalUrl: cu || d.canonicalUrl,
    }
  }
  return { ...d, meta }
}

function buildProject(
  d: Deliverable,
  brief: SeoBrief,
  campaignId?: string,
  batchId?: string,
): StudioProject {
  const now = nowIso()
  return {
    id: createId('proj'),
    profileId: brief.profileId,
    title: d.title,
    briefId: brief.id,
    briefSnapshot: brief,
    campaignId,
    ...(batchId ? { batchId } : {}),
    formatIndex: d.platformIndex,
    subtype: d.subtype,
    deliverable: d,
    approval: 'draft',
    planning: 'unplanned',
    revisions: [],
    createdAt: now,
    updatedAt: now,
  }
}

function uniqueListTail<T>(items: T[], max: number): T[] {
  return items.slice(Math.max(0, items.length - max))
}

export async function generateStudioDrafts(
  params: GenerateStudioDraftsParams,
): Promise<GenerateStudioDraftsResult> {
  const now = params.now || (() => Date.now())
  const startedAt = now()
  const today = params.today || todayIso()
  const settings = params.settings

  const buildBaseBrief = () =>
    params.seo ||
    buildOfflineSeoBrief(params.business, params.seedTopic, params.goal, params.facts, {
      targetPageUrl: params.targetUrl && safeHttpUrl(params.targetUrl) ? params.targetUrl : undefined,
      imported: undefined,
    })

  let brief = buildBaseBrief()

  const slotInputsFromParams = () =>
    params.perPlatform?.length
      ? params.perPlatform
      : (() => {
          const nums = [...new Set(params.formats || [])]
            .filter((n) => Number.isInteger(n) && n >= 0 && n <= 10)
            .slice(0, 11)
          return nums.length
            ? nums.map((idx) => ({ formatIndex: idx, subtype: params.subtypes?.[idx] }))
            : [0, 1, 2, 3].map((idx) => ({ formatIndex: idx }))
        })()

  const slotsInput: { formatIndex: number; subtype?: string; metaOverrides?: DeliverableMeta & OfferMetaInput }[] =
    slotInputsFromParams()

  // Local engines are an internal fallback only. The studio UI uses mode 'auto'
  // (AI first, local fill only when AI cannot run). Mode 'offline' is kept for
  // deterministic evaluation, benchmarks and tests.
  const runOfflineDrafts = (note: string): GenerateStudioDraftsResult => {
    const baseBrief = buildBaseBrief()
    const siblingAngles = slotsInput.map((s) => engineFor(s.formatIndex).label + ' ' + engineFor(s.formatIndex).resolveSubtype(s.subtype))
    const deliverables: Deliverable[] = slotsInput.map((s, idx) => {
      const engine = engineFor(s.formatIndex)
      const ownedTarget = slotTargetUrl(baseBrief, params.targetUrl)
      const mergedOverrides = { ...(params.metaOverrides || {}), ...(s.metaOverrides || {}) }
      const ctx = {
        business: params.business,
        industry: params.industry,
        isHotel: params.isHotel,
        facts: params.facts,
        seo: baseBrief,
        subtype: engine.resolveSubtype(s.subtype || params.subtypes?.[s.formatIndex]),
        targetUrl: ownedTarget,
        metaOverrides: mergedOverrides,
        siblingAngles: siblingAngles.filter((_, i) => i !== idx),
        angleSeed: idx,
        today,
      }
      return applyOwnerMetaOverrides(engine.offlineDraft(ctx), mergedOverrides)
    })
    const qualityReports: Record<string, QualityReport> = {}
    for (const d of deliverables) {
      qualityReports[d.id] = validateDeliverable(d, {
        business: params.business,
        industry: params.industry,
        isHotel: params.isHotel,
        facts: params.facts,
        seo: baseBrief,
        siblings: deliverables.filter((x) => x.id !== d.id),
        today,
      })
    }
    const batchId = createId('batch')
    const projects = deliverables.map((d) => {
      const p = buildProject(d, baseBrief, undefined, batchId)
      p.quality = qualityReports[d.id]
      return p
    })
    return {
      brief: baseBrief,
      projects,
      deliverables,
      qualityReports,
      fallbacks: [],
      stats: {
        mode: params.mode === 'auto' ? 'auto' : 'offline',
        durationMs: now() - startedAt,
        totalAttempts: 0,
        totalCostUsd: 0,
        ttftMsByPlatform: {},
        modelsByPlatform: {},
      },
      promptSummaries: [],
      routingNote: note,
      researchNote: '',
    }
  }

  if (params.mode === 'offline')
    return runOfflineDrafts('Offline engines ran locally without any network request.')

  const connections = params.connections || (await loadSavedConnections())
  let chain: ResolvedCandidate[]
  let routingNote: string
  try {
    ;({ chain, routingNote } = buildOnlineCandidateChain(settings, connections))
  } catch (err) {
    if (params.mode === 'auto' && !params.signal?.aborted) {
      const reason = err instanceof Error ? err.message : String(err || 'unknown error')
      return runOfflineDrafts(
        `AI generation could not run (${reason.slice(0, 220)}). Drafts were filled locally on this device. Connect an AI model in AI settings and generate again for AI-written drafts.`,
      )
    }
    throw err
  }

  try {
    return await runOnlineDrafts(params, brief, chain, routingNote, today, startedAt)
  } catch (err) {
    if (params.mode === 'auto' && !params.signal?.aborted) {
      const reason = err instanceof Error ? err.message : String(err || 'unknown error')
      return runOfflineDrafts(
        `AI generation could not complete (${reason.slice(0, 220)}). Drafts were filled locally on this device. Review them carefully or generate again after checking the connection.`,
      )
    }
    throw err
  }
}

// Internal online runner kept separate so every attempt receives its exact attempt AbortSignal.
async function runOnlineDrafts(
  params: GenerateStudioDraftsParams,
  initialBrief: SeoBrief,
  chain: ResolvedCandidate[],
  routingNote: string,
  today: string,
  startedAt: number,
): Promise<GenerateStudioDraftsResult> {
  const now = params.now || (() => Date.now())
  const settings = params.settings
  let brief = initialBrief
  let researchNote = ''

  if (params.onlineResearch === true) {
    const hyp = buildSeoHypothesisPrompt({
      business: params.business,
      industry: params.industry,
      facts: params.facts,
      seedTopic: brief.seedTopic,
      goal: params.goal || brief.goal,
      importedKeywords: params.importedKeywordHints,
      today,
    })
    const researchCandidates: QueueCandidate[] = chain.map((c) => ({
      model: c.modelLabel,
      endpoint: c.endpointForPacing,
    }))
    const researchMap = new Map<QueueCandidate, ResolvedCandidate>(
      researchCandidates.map((qc, i) => [qc, chain[i]]),
    )
    const researchJobs: QueueJob<{ brief: SeoBrief }>[] = [
      {
        id: 'seo-hypothesis',
        candidates: researchCandidates,
        maxRetries: settings.maxRetries,
        timeoutSeconds: settings.timeoutSeconds,
        pacingMs: settings.pacingMs,
        run: async ({ candidate, signal }) => {
          const chosen = researchMap.get(candidate) || chain[0]
          const res = await runSingleModelRequest({
            connection: chosen.connection,
            modelOverride: chosen.modelOverride,
            systemInstruction: hyp.systemInstruction,
            userText: hyp.userText,
            schema: hyp.schema,
            workload: 'research',
            disableCacheWrites: settings.disableCacheWrites,
            tier: settings.tier,
            signal,
            timeoutSeconds: settings.timeoutSeconds,
          })
          const parsed = parseJsonLoose(res.text)
          if (!parsed || typeof parsed !== 'object')
            throw new ModelError('Online research returned non-JSON output.', 'invalid', false)
          return {
            value: { brief: mergeSeoHypothesis(brief, parsed) },
            totalMs: res.totalMs,
            usageMetadata: res.usageMetadata,
            costUsd: res.costUsd,
          }
        },
      },
    ]
    const [r] = await runWithQueue(researchJobs, {
      concurrency: 1,
      pacingMs: settings.pacingMs,
      timeoutSeconds: settings.timeoutSeconds,
      maxRetries: settings.maxRetries,
      signal: params.signal,
      sleep: params.sleep,
      now: params.now,
    })
    if (r.ok && r.value) {
      brief = r.value.brief
      researchNote = 'SEO brief updated with an online keyword and intent hypothesis. Non-imported volume, difficulty and CPC remain unavailable.'
    } else {
      researchNote = `Online keyword hypothesis did not complete (${r.error?.message || 'unknown error'}). Kept the offline lexical SEO brief.`
    }
  }

  const slotsInput: { formatIndex: number; subtype?: string; metaOverrides?: DeliverableMeta & OfferMetaInput }[] =
    params.perPlatform?.length
      ? params.perPlatform.map((p) => ({ ...p, subtype: p.subtype || params.subtypes?.[p.formatIndex] }))
      : (() => {
          const nums = [...new Set(params.formats || [])]
            .filter((n) => Number.isInteger(n) && n >= 0 && n <= 10)
            .slice(0, 11)
          return nums.length
            ? nums.map((idx) => ({ formatIndex: idx, subtype: params.subtypes?.[idx] }))
            : [0, 1, 2, 3].map((idx) => ({ formatIndex: idx }))
        })()

  const sharedCandidates: QueueCandidate[] = chain.map((c) => ({
    model: c.modelLabel,
    endpoint: c.endpointForPacing,
  }))
  const candMap = new Map<QueueCandidate, ResolvedCandidate>(
    sharedCandidates.map((qc, i) => [qc, chain[i]]),
  )

  // Owned Blogger / target article URL used for Medium canonical-import linkage.
  const bloggerSlot = slotsInput.find((s) => s.formatIndex === 1)
  const bloggerTarget = params.targetUrl && safeHttpUrl(params.targetUrl)
    ? params.targetUrl
    : brief.targetPageUrl || brief.canonicalUrl || slotTargetUrl(brief, undefined)

  const allSubtypeLabels = slotsInput.map(
    (s) => engineFor(s.formatIndex).label + ' ' + engineFor(s.formatIndex).resolveSubtype(s.subtype),
  )

  const promptSummaries: GenerateStudioDraftsResult['promptSummaries'] = []
  const jobs: QueueJob<{ deliverable: Deliverable | null; failureReason?: string; rawText: string }>[] =
    slotsInput.map((slotDef, slotIndex) => {
      const engine = engineFor(slotDef.formatIndex)
      const subtype = engine.resolveSubtype(slotDef.subtype)
      const isCanonicalImport = engine.formatIndex === 7 && subtype === 'canonical-import'
      const ownedCanonical = bloggerTarget && safeHttpUrl(bloggerTarget) ? bloggerTarget : ''
      const canonicalTarget =
        isCanonicalImport && ownedCanonical ? ownedCanonical : slotTargetUrl(brief, params.targetUrl)

      const mergedMeta: DeliverableMeta & OfferMetaInput = {
        ...(params.metaOverrides || {}),
        ...(slotDef.metaOverrides || {}),
        ...(isCanonicalImport
          ? {
              canonicalMode: 'canonical-import',
              ...(ownedCanonical ? { canonicalUrl: ownedCanonical } : {}),
              canonicalSteps: MEDIUM_CANONICAL_STEPS,
            }
          : {}),
      }

      const expectedSlot: ExpectedSlot = {
        formatIndex: engine.formatIndex,
        subtype,
        keyword: brief.primaryKeyword,
        targetUrl: canonicalTarget,
        ...(isCanonicalImport && ownedCanonical ? { canonicalUrl: ownedCanonical } : {}),
      }

      return {
        id: `slot-${engine.formatIndex}-${subtype}`,
        candidates: sharedCandidates,
        maxRetries: settings.maxRetries,
        timeoutSeconds: settings.timeoutSeconds,
        pacingMs: settings.pacingMs,
        onStatus: (ev) => {
          params.onStatus?.({
            platformIndex: engine.formatIndex,
            status: ev.status,
            message: ev.message,
            attempt: ev.attempt,
            model: ev.model,
          })
        },
        run: async ({ candidate, signal }) => {
          const chainEntry = candMap.get(candidate) || chain[0]
          const promptModel =
            chainEntry.connection.method === 'api' || chainEntry.connection.method === 'local'
              ? undefined
              : chainEntry.modelOverride || chainEntry.modelLabel

          const layered = buildLayeredPrompt({
            business: params.business,
            industry: params.industry,
            isHotel: params.isHotel,
            facts: params.facts,
            seo: brief,
            formatIndex: engine.formatIndex,
            subtype,
            goal: params.goal || brief.goal,
            userInstructions: params.userInstructions,
            targetUrl: canonicalTarget,
            metaOverrides: {
              ...mergedMeta,
              // Distinct angleSeed changes angle selection on each retry to avoid sibling overlap.
            },
            siblingAngles: allSubtypeLabels.filter((_, i) => i !== slotIndex),
            today,
            tier: settings.tier,
            model: promptModel,
          })

          const workload: WorkloadKind = [1, 3, 7].includes(engine.formatIndex) ? 'article' : 'draft'
          const res = await runSingleModelRequest({
            connection: chainEntry.connection,
            modelOverride: promptModel,
            systemInstruction: layered.systemInstruction,
            userText: layered.userText,
            schema: DELIVERABLE_BATCH_JSON_SCHEMA,
            workload,
            maxOutputTokens: engine.formatIndex === 1 || engine.formatIndex === 3 ? 12288 : 8192,
            disableCacheWrites: settings.disableCacheWrites,
            tier: settings.tier,
            signal,
            timeoutSeconds: settings.timeoutSeconds,
            onChunk: (partial) => {
              params.onChunk?.(engine.formatIndex, partial)
            },
          })

          if (signal.aborted) throw new ModelError('Cancelled.', 'network', false)

          const parsed = parseDeliverables(res.text, [expectedSlot], {
            facts: params.facts,
            today,
          })
          const activeIds = new Set(activeFacts(params.facts, today).map((f) => f.id))
          const matched =
            parsed.valid.find(
              (d) => d.platformIndex === engine.formatIndex && d.subtype === subtype,
            ) ||
            parsed.valid.find((d) => d.platformIndex === engine.formatIndex) ||
            undefined

          if (!matched) {
            return {
              value: {
                deliverable: null,
                failureReason: parsed.failed.map((f) => f.reason).join(' ') || 'No deliverable parsed from the model response.',
                rawText: res.text,
              },
              ttftMs: res.ttftMs,
              totalMs: res.totalMs,
              usageMetadata: res.usageMetadata,
              costUsd: res.costUsd,
            }
          }

          let d: Deliverable = {
            ...matched,
            platformIndex: engine.formatIndex,
            platform: engine.label.split(' - ')[0] || matched.platform,
            subtype: engine.resolveSubtype(matched.subtype || subtype),
            factIds: matched.factIds.filter((id) => activeIds.has(id)),
            hypothesisNotes: uniqueListTail([...matched.hypothesisNotes, ...parsed.salvageNotes], 12),
          }
          d = applyOwnerMetaOverrides(d, mergedMeta)
          void promptSummaries
          return {
            value: { deliverable: d, rawText: res.text },
            ttftMs: res.ttftMs,
            totalMs: res.totalMs,
            usageMetadata: res.usageMetadata,
            costUsd: res.costUsd,
            modelUsed: res.model,
          } as QueueJobValue<{ deliverable: Deliverable | null; failureReason?: string; rawText: string }> & { modelUsed?: string }
        },
      }
    })

  // Collect prompt cache summaries for the primary model of the first run.
  for (const slotDef of slotsInput) {
    const engine = engineFor(slotDef.formatIndex)
    const layered = buildLayeredPrompt({
      business: params.business,
      industry: params.industry,
      isHotel: params.isHotel,
      facts: params.facts,
      seo: brief,
      formatIndex: engine.formatIndex,
      subtype: engine.resolveSubtype(slotDef.subtype),
      goal: params.goal || brief.goal,
      userInstructions: params.userInstructions,
      targetUrl: slotTargetUrl(brief, params.targetUrl),
      metaOverrides: params.metaOverrides,
      siblingAngles: allSubtypeLabels,
      today,
      tier: settings.tier,
      model: chain[0].modelLabel,
    })
    promptSummaries.push({
      platformIndex: engine.formatIndex,
      cacheNote: layered.cacheNote,
      estimatedPrefixTokens: layered.estimatedPrefixTokens,
      estimatedStableTokens: layered.estimatedStableTokens,
      prefixFingerprint: layered.prefixFingerprint,
    })
  }

  const results = await runWithQueue(jobs, {
    concurrency: settings.concurrency,
    pacingMs: settings.pacingMs,
    timeoutSeconds: settings.timeoutSeconds,
    maxRetries: settings.maxRetries,
    signal: params.signal,
    sleep: params.sleep,
    now: params.now,
  })

  const deliverables: Deliverable[] = []
  const fallbacks: GenerateStudioDraftsResult['fallbacks'] = []
  const modelsByPlatform: Record<number, string> = {}
  const ttftMsByPlatform: Record<number, number | null> = {}
  let totalAttempts = 0
  let totalCostUsd = 0

  results.forEach((r, i) => {
    const slotDef = slotsInput[i]
    const engine = engineFor(slotDef.formatIndex)
    totalAttempts += r.attempts
    totalCostUsd += r.costUsd || 0
    modelsByPlatform[engine.formatIndex] = r.ok && r.value?.deliverable ? r.model : 'offline-fallback'
    ttftMsByPlatform[engine.formatIndex] = r.ttftMs ?? null

    if (r.ok && r.value?.deliverable) {
      deliverables.push(r.value.deliverable)
      return
    }

    const reason = r.error?.message || r.value?.failureReason || 'Generation failed.'
    const subtype = engine.resolveSubtype(slotDef.subtype)
    const ownedTarget = slotTargetUrl(brief, params.targetUrl)
    const mergedOverrides = { ...(params.metaOverrides || {}), ...(slotDef.metaOverrides || {}) }
    let fallbackDraft = engine.offlineDraft({
      business: params.business,
      industry: params.industry,
      isHotel: params.isHotel,
      facts: params.facts,
      seo: brief,
      subtype,
      targetUrl: ownedTarget,
      metaOverrides: mergedOverrides,
      siblingAngles: allSubtypeLabels.filter((x) => !x.startsWith(engine.label)),
      angleSeed: i,
      today,
    })
    fallbackDraft = applyOwnerMetaOverrides(fallbackDraft, mergedOverrides)
    fallbackDraft.hypothesisNotes = uniqueListTail(
      [
        ...fallbackDraft.hypothesisNotes,
        `Online model draft was unavailable (${reason.slice(0, 220)}). Filled with Fieldnote's offline deterministic engine draft. Edit it or retry online before publishing.`,
      ],
      12,
    )
    deliverables.push(fallbackDraft)
    fallbacks.push({ platformIndex: engine.formatIndex, label: engine.label, reason: reason.slice(0, 220) })
  })

  // Keep deliverables in the same platform order requested by the caller.
  const orderOf = new Map<number, number>()
  slotsInput.forEach((s, i) => orderOf.set(s.formatIndex, i))
  deliverables.sort((a, b) => (orderOf.get(a.platformIndex) ?? 99) - (orderOf.get(b.platformIndex) ?? 99))

  const qualityReports: Record<string, QualityReport> = {}
  for (const d of deliverables) {
    qualityReports[d.id] = validateDeliverable(d, {
      business: params.business,
      industry: params.industry,
      isHotel: params.isHotel,
      facts: params.facts,
      seo: brief,
      siblings: deliverables.filter((x) => x.id !== d.id),
      today,
    })
  }

  const batchId = createId('batch')
  const projects = deliverables.map((d) => {
    const p = buildProject(d, brief, undefined, batchId)
    p.quality = qualityReports[d.id]
    return p
  })

  return {
    brief,
    projects,
    deliverables,
    qualityReports,
    fallbacks,
    stats: {
      mode: params.mode === 'auto' ? 'auto' : 'online',
      durationMs: now() - startedAt,
      totalAttempts,
      totalCostUsd: Math.round(totalCostUsd * 1_000_000) / 1_000_000,
      ttftMsByPlatform,
      modelsByPlatform,
    },
    promptSummaries,
    routingNote,
    researchNote,
  }
}

export async function runEditorialReviewOnline(input: {
  deliverable: Deliverable
  brief?: SeoBrief
  facts: VerifiedFact[]
  business: Business
  settings: StudioSettings
  connections?: ConnectionLike[]
  signal?: AbortSignal
}): Promise<{ review: EditorialReview; report: QualityReport; costUsd: number }> {
  const connections = input.connections || (await loadSavedConnections())
  const { chain } = buildOnlineCandidateChain(input.settings, connections)
  const prompt = editorialReviewPrompt({
    deliverable: input.deliverable,
    brief: input.brief,
    facts: input.facts,
    businessName: input.business.name,
    audience: input.business.audience,
  })
  const reviewCandidates: QueueCandidate[] = chain.map((c) => ({
    model: c.modelLabel,
    endpoint: c.endpointForPacing,
  }))
  const reviewMap = new Map<QueueCandidate, ResolvedCandidate>(
    reviewCandidates.map((qc, i) => [qc, chain[i]]),
  )
  const results = await runWithQueue<{ review: EditorialReview }>([
    {
      id: 'editorial-review-' + input.deliverable.id,
      candidates: reviewCandidates,
      maxRetries: input.settings.maxRetries,
      timeoutSeconds: input.settings.timeoutSeconds,
      pacingMs: input.settings.pacingMs,
      run: async ({ candidate, signal }) => {
        const chosen = reviewMap.get(candidate) || chain[0]
        const res = await runSingleModelRequest({
          connection: chosen.connection,
          modelOverride: chosen.modelOverride,
          systemInstruction: prompt.systemInstruction,
          userText: prompt.userText,
          schema: prompt.schema,
          workload: 'review',
          disableCacheWrites: input.settings.disableCacheWrites,
          tier: input.settings.tier,
          signal,
          timeoutSeconds: input.settings.timeoutSeconds,
        })
        const parsed = parseEditorialReview(res.text)
        if (!parsed)
          throw new ModelError('Editorial review returned JSON that did not match the review schema.', 'invalid', false)
        return {
          value: {
            review: {
              at: nowIso(),
              model: res.model,
              score: parsed.score,
              summary: parsed.summary,
              findings: parsed.findings.map((f) => ({
                severity: f.severity,
                ...(f.area ? { area: f.area } : {}),
                message: f.message,
                fix: f.fix,
              })),
            },
          },
          totalMs: res.totalMs,
          usageMetadata: res.usageMetadata,
          costUsd: res.costUsd,
        }
      },
    },
  ], {
    concurrency: 1,
    pacingMs: input.settings.pacingMs,
    timeoutSeconds: input.settings.timeoutSeconds,
    maxRetries: input.settings.maxRetries,
    signal: input.signal,
  })

  const r = results[0]
  if (!r.ok || !r.value) throw new ModelError(r.error?.message || 'Editorial review failed.', r.error?.kind || 'other', false)
  const review = r.value.review
  const dWithReview: Deliverable = { ...input.deliverable, editorialReview: review }
  const report = validateDeliverable(dWithReview, {
    business: input.business,
    seo: input.brief || {
      id: 'inline',
      profileId: input.business.site,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      seedTopic: input.deliverable.keyword,
      goal: '',
      primaryKeyword: input.deliverable.keyword,
      secondaryKeywords: input.deliverable.secondaryKeywords,
      keywords: [],
      questions: [],
      entities: [],
      intent: 'unclassified',
      contentAngle: input.deliverable.angle,
      targetPageUrl: input.deliverable.targetUrl,
      canonicalUrl: input.deliverable.canonicalUrl,
      metricsSource: 'unavailable',
      source: 'offline-lexical',
      notes: '',
    },
    facts: input.facts,
  })
  return { review, report, costUsd: r.costUsd || 0 }
}

export async function generateSectionAi(input: {
  deliverable: Deliverable
  sectionIndex: number
  instruction: string
  tone?: SectionTone
  length?: SectionLength
  facts: VerifiedFact[]
  settings: StudioSettings
  connections?: ConnectionLike[]
  signal?: AbortSignal
}): Promise<{ text: string; model: string; costUsd: number }> {
  const connections = input.connections || (await loadSavedConnections())
  const { chain } = buildOnlineCandidateChain(input.settings, connections)
  const built = sectionEditPrompt({
    deliverable: input.deliverable,
    sectionIndex: input.sectionIndex,
    instruction: input.instruction,
    tone: input.tone,
    length: input.length,
    facts: input.facts,
  })
  const schema = {
    ...built.schema,
  }
  const sectionCandidates: QueueCandidate[] = chain.map((c) => ({
    model: c.modelLabel,
    endpoint: c.endpointForPacing,
  }))
  const sectionMap = new Map<QueueCandidate, ResolvedCandidate>(
    sectionCandidates.map((qc, i) => [qc, chain[i]]),
  )
  const results = await runWithQueue<{ text: string; model: string; costUsd: number }>([
    {
      id: 'section-edit',
      candidates: sectionCandidates,
      maxRetries: input.settings.maxRetries,
      timeoutSeconds: input.settings.timeoutSeconds,
      pacingMs: input.settings.pacingMs,
      run: async ({ candidate, signal }) => {
        const chosen = sectionMap.get(candidate) || chain[0]
        const res = await runSingleModelRequest({
          connection: chosen.connection,
          modelOverride: chosen.modelOverride,
          systemInstruction: built.systemInstruction,
          userText: built.userText,
          schema,
          workload: 'transform',
          disableCacheWrites: input.settings.disableCacheWrites,
          tier: input.settings.tier,
          signal,
          timeoutSeconds: input.settings.timeoutSeconds,
        })
        const parsed = parseJsonLoose(res.text) as { text?: unknown } | null
        const text = typeof parsed?.text === 'string' ? parsed.text.trim() : ''
        if (!text)
          throw new ModelError('Section rewrite returned empty or invalid JSON text.', 'invalid', false)
        return {
          value: { text, model: res.model, costUsd: res.costUsd || 0 },
          totalMs: res.totalMs,
          usageMetadata: res.usageMetadata,
          costUsd: res.costUsd,
        }
      },
    },
  ], {
    concurrency: 1,
    pacingMs: input.settings.pacingMs,
    timeoutSeconds: input.settings.timeoutSeconds,
    maxRetries: input.settings.maxRetries,
    signal: input.signal,
  })
  const r = results[0]
  if (!r.ok || !r.value) throw new ModelError(r.error?.message || 'Section rewrite failed.', r.error?.kind || 'other', false)
  return r.value
}

export async function runSeoHypothesisOnline(input: {
  business: import('../source').Business
  industry?: string
  facts: VerifiedFact[]
  brief: SeoBrief
  importedKeywords?: string[]
  settings: StudioSettings
  connections?: ConnectionLike[]
  signal?: AbortSignal
}): Promise<{ brief: SeoBrief; model: string; costUsd: number; promptCacheNote: string }> {
  const connections = input.connections || (await loadSavedConnections())
  const { chain } = buildOnlineCandidateChain(input.settings, connections)
  const prompt = buildSeoHypothesisPrompt({
    business: input.business,
    industry: input.industry,
    facts: input.facts,
    seedTopic: input.brief.seedTopic,
    goal: input.brief.goal,
    importedKeywords: input.importedKeywords || input.brief.keywords.map((k) => k.keyword),
  })
  const candidates: QueueCandidate[] = chain.map((c) => ({
    model: c.modelLabel,
    endpoint: c.endpointForPacing,
  }))
  const map = new Map<QueueCandidate, ResolvedCandidate>(
    candidates.map((qc, i) => [qc, chain[i]]),
  )
  const results = await runWithQueue<{
    raw: unknown
    model: string
    costUsd: number
    usageMetadata?: UsageMetadata
    ttftMs?: number
    totalMs: number
  }>(
    [
      {
        id: 'seo-hypothesis',
        candidates,
        maxRetries: input.settings.maxRetries,
        timeoutSeconds: input.settings.timeoutSeconds,
        pacingMs: input.settings.pacingMs,
        run: async ({ candidate, signal }) => {
          const chosen = map.get(candidate) || chain[0]
          const res = await runSingleModelRequest({
            connection: chosen.connection,
            modelOverride: chosen.modelOverride,
            systemInstruction: prompt.systemInstruction,
            userText: prompt.userText,
            schema: prompt.schema,
            workload: 'research',
            disableCacheWrites: input.settings.disableCacheWrites,
            tier: input.settings.tier,
            signal,
            timeoutSeconds: input.settings.timeoutSeconds,
          })
          const parsed = parseJsonLoose(res.text)
          if (!parsed || typeof parsed !== 'object')
            throw new ModelError('SEO hypothesis returned invalid JSON.', 'invalid', false)
          return {
            value: { raw: parsed, model: res.model, costUsd: res.costUsd || 0, usageMetadata: res.usageMetadata, ttftMs: res.ttftMs, totalMs: res.totalMs },
            totalMs: res.totalMs,
            usageMetadata: res.usageMetadata,
            costUsd: res.costUsd,
            ttftMs: res.ttftMs,
          }
        },
      },
    ],
    {
      concurrency: 1,
      pacingMs: input.settings.pacingMs,
      timeoutSeconds: input.settings.timeoutSeconds,
      maxRetries: input.settings.maxRetries,
      signal: input.signal,
    },
  )
  const r = results[0]
  if (!r.ok || !r.value)
    throw new ModelError(r.error?.message || 'Online SEO hypothesis failed.', r.error?.kind || 'other', false)
  const merged = mergeSeoHypothesis(input.brief, r.value.raw)
  return {
    brief: merged,
    model: r.value.model,
    costUsd: r.value.costUsd,
    promptCacheNote: `Model ${r.value.model} used workload research thinking settings. Keyword volume, difficulty and CPC stay Unavailable unless supplied in a user import.`,
  }
}
