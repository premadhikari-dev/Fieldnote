import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  parseJsonLoose,
  parseSseStream,
  retryAfterMsFromHeaders,
  runWithQueue,
  type QueueJob,
} from '../../src/studio/pro/transport'
import { ModelError } from '../../src/studio/providers'

afterEach(() => {
  vi.useRealTimers()
})

function sseStream(chunks: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(typeof c === 'string' ? new TextEncoder().encode(c) : c)
      }
      controller.close()
    },
  })
}

function sseData(obj: unknown): string {
  return 'data: ' + JSON.stringify(obj) + '\n\n'
}

describe('parseSseStream Gemini SSE parser', () => {
  it('skips thought parts, joins multi-line data fields, ignores comments and [DONE] and tracks TTFT', async () => {
    let clock = 1000
    const chunksSeen: [string, string][] = []
    const payload = {
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: 'SECRET_THOUGHT_SHOULD_NOT_APPEAR' },
              { text: 'Hello' },
            ],
          },
        },
      ],
      usageMetadata: { promptTokenCount: 50 },
    }
    const json = JSON.stringify(payload)
    // Split valid JSON across two data: lines at a token boundary (joined with \n).
    const splitAt = json.indexOf('"parts"')
    const multiLineEvent =
      ': keepalive comment\r\n' +
      'data: ' +
      json.slice(0, splitAt).trimEnd() +
      '\r\n' +
      'data: ' +
      json.slice(splitAt).trimStart() +
      '\r\n\r\n'

    const restEvent = sseData({
      candidates: [{ content: { parts: [{ text: ' world' }] }, finishReason: 'STOP' }],
      usageMetadata: { candidatesTokenCount: 4, totalTokenCount: 54 },
    })

    // Cut raw UTF-8 bytes mid-line to test streaming TextDecoder buffering.
    const encoded = new TextEncoder().encode(multiLineEvent + 'data: [DONE]\n\n' + restEvent)
    const piece1 = encoded.slice(0, 17)
    const piece2 = encoded.slice(17, 95)
    const piece3 = encoded.slice(95)

    let t = 0
    const now = () => {
      t += 25
      return 1000 + t
    }
    // Advance clock before the second event by wrapping onChunk.
    let advanced = false
    const result = await parseSseStream(
      sseStream([piece1, piece2, piece3]),
      (partial, delta) => {
        chunksSeen.push([partial, delta])
        if (!advanced) {
          advanced = true
          clock += 200
          void clock
        }
      },
      { now },
    )

    expect(result.text).toBe('Hello world')
    expect(result.text).not.toContain('SECRET_THOUGHT')
    expect(result.finishReason).toBe('STOP')
    expect(result.chunkCount).toBe(2)
    expect(result.usageMetadata).toMatchObject({ promptTokenCount: 50, totalTokenCount: 54 })
    expect(result.ttftMs).not.toBeNull()
    expect(chunksSeen).toEqual([
      ['Hello', 'Hello'],
      ['Hello world', ' world'],
    ])
  })

  it('reassembles multi-byte UTF-8 characters split across network chunk boundaries', async () => {
    const text = 'Clay and caf\u00e9 notes with a green sprout \u{1F331} and euro \u20ac.'
    const event = sseData({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] })
    const bytes = new TextEncoder().encode(event)
    const pieces: Uint8Array[] = []
    // One-byte-at-a-time chunks guarantee every multi-byte sequence is split mid-character.
    for (let i = 0; i < bytes.length; i++) pieces.push(bytes.slice(i, i + 1))
    const res = await parseSseStream(sseStream(pieces))
    expect(res.text).toBe(text)
  })

  it('flushes a trailing data event that has no final blank line', async () => {
    const event = 'data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Tail text' }] }, finishReason: 'STOP' }] })
    const res = await parseSseStream(sseStream([event]))
    expect(res.text).toBe('Tail text')
  })

  it('throws kind invalid on MAX_TOKENS even when partial text arrived', async () => {
    const raw =
      sseData({ candidates: [{ content: { parts: [{ text: '{"partial":' }] } }] }) +
      sseData({ candidates: [{ content: { parts: [{ text: '"unterminated' }] }, finishReason: 'MAX_TOKENS' }] })
    await expect(parseSseStream(sseStream([raw]))).rejects.toMatchObject({
      name: 'ModelError',
      kind: 'invalid',
    })
  })

  it('throws non-fallback blocked ModelError on promptFeedback block or SAFETY finishReason', async () => {
    const pf = sseData({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } })
    await expect(parseSseStream(sseStream([pf]))).rejects.toMatchObject({
      kind: 'blocked',
      fallback: false,
    })
    const safety = sseData({ candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: 'no' }] } }] })
    await expect(parseSseStream(sseStream([safety]))).rejects.toMatchObject({
      kind: 'blocked',
      fallback: false,
    })
  })

  it('rejects empty responses and malformed SSE JSON and honors pre-aborted signal', async () => {
    await expect(parseSseStream(sseStream([': heartbeat\n\n']))).rejects.toMatchObject({
      kind: 'invalid',
    })
    await expect(parseSseStream(sseStream(['data: {broken json\n\n']))).rejects.toMatchObject({
      name: 'ModelError',
      kind: 'invalid',
    })
    const ac = new AbortController()
    ac.abort()
    await expect(parseSseStream(sseStream([sseData({})]), undefined, { signal: ac.signal })).rejects.toThrow()
  })
})

describe('HTTP retry-after and loose JSON helpers', () => {
  it('parses numeric and HTTP-date Retry-After headers and retryDelay JSON fields', () => {
    expect(retryAfterMsFromHeaders('2.5')).toBe(2500)
    expect(retryAfterMsFromHeaders('0')).toBe(0)
    const nowMs = Date.parse('2027-01-15T12:00:00.000Z')
    expect(retryAfterMsFromHeaders('Fri, 15 Jan 2027 12:00:30 GMT', '', nowMs)).toBe(30000)
    expect(retryAfterMsFromHeaders('Fri, 15 Jan 2027 11:59:00 GMT', '', nowMs)).toBe(0)
    const body = JSON.stringify({ error: { details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '3.5s' }] } })
    expect(retryAfterMsFromHeaders(null, body, nowMs)).toBe(3500)
    expect(retryAfterMsFromHeaders('not a date', 'plain text', nowMs)).toBeUndefined()
  })

  it('parseJsonLoose handles code fences, surrounding prose and trailing commas', () => {
    expect(parseJsonLoose('{"a": 1}')).toEqual({ a: 1 })
    expect(parseJsonLoose('Result:\n```json\n{"a": [1, 2,],}\n```\nDone.')).toEqual({ a: [1, 2] })
    expect(parseJsonLoose('not json at all')).toBeNull()
  })
})

describe('runWithQueue concurrency, pacing, retries, fallback and cancellation', () => {
  it('returns job values in input order even when later jobs finish first', async () => {
    let releaseFirst!: () => void
    const gate = new Promise<void>((r) => {
      releaseFirst = r
    })
    const jobs: QueueJob<string>[] = [
      {
        id: 'j1',
        candidates: ['m1'],
        run: async () => {
          await gate
          return { value: 'first-value' }
        },
      },
      {
        id: 'j2',
        candidates: ['m1'],
        run: async () => ({ value: 'second-value' }),
      },
    ]
    const p = runWithQueue(jobs, { concurrency: 2, pacingMs: 0 })
    await new Promise((r) => setTimeout(r, 10))
    releaseFirst()
    const results = await p
    expect(results.map((r) => r.id)).toEqual(['j1', 'j2'])
    expect(results.map((r) => r.value)).toEqual(['first-value', 'second-value'])
    expect(results.every((r) => r.ok)).toBe(true)
  })

  it('clamps concurrency to 1..4 workers', async () => {
    async function measureMaxActive(concurrency: number) {
      let active = 0
      let peak = 0
      const jobs: QueueJob<number>[] = Array.from({ length: 12 }, (_, i) => ({
        id: 'job-' + i,
        candidates: ['m-' + i],
        run: async () => {
          active++
          peak = Math.max(peak, active)
          await new Promise((r) => setTimeout(r, 8))
          active--
          return { value: i }
        },
      }))
      const res = await runWithQueue(jobs, { concurrency, pacingMs: 0 })
      expect(res.every((r) => r.ok)).toBe(true)
      return peak
    }
    expect(await measureMaxActive(1)).toBe(1)
    expect(await measureMaxActive(3)).toBeLessThanOrEqual(3)
    expect(await measureMaxActive(99)).toBeLessThanOrEqual(4)
  })

  it('paces requests per endpoint and model using injected clock and sleep', async () => {
    let clock = 10_000
    const starts: Record<string, number[]> = { same: [], other: [] }
    const slept: number[] = []
    const jobs: QueueJob<string>[] = Array.from({ length: 3 }, (_, i) => ({
      id: 'pace-' + i,
      candidates: [{ model: 'gemini-3.8-flash', endpoint: 'https://generativelanguage.googleapis.com' }],
      run: async () => {
        starts.same.push(clock)
        return { value: String(i) }
      },
    }))
    jobs.push({
      id: 'other-model',
      candidates: [{ model: 'gemini-3.5-flash-lite', endpoint: 'https://generativelanguage.googleapis.com' }],
      run: async () => {
        starts.other.push(clock)
        return { value: 'lite' }
      },
    })
    const res = await runWithQueue(jobs, {
      concurrency: 4,
      pacingMs: 2000,
      now: () => clock,
      sleep: async (ms) => {
        slept.push(ms)
        clock += ms
      },
    })
    expect(res.every((r) => r.ok)).toBe(true)
    const sorted = [...starts.same].sort((a, b) => a - b)
    expect(sorted).toHaveLength(3)
    expect(sorted[1] - sorted[0]).toBeGreaterThanOrEqual(2000)
    expect(sorted[2] - sorted[1]).toBeGreaterThanOrEqual(2000)
    expect(slept.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(4000)
  })

  it('retries server errors with exponential jittered backoff and honors Retry-After caps', async () => {
    const slept: number[] = []
    let calls = 0
    const job: QueueJob<string> = {
      id: 'retry-server',
      candidates: ['m1'],
      run: async () => {
        calls++
        if (calls < 3) throw new ModelError('Overloaded', 'server', true)
        return { value: 'recovered' }
      },
    }
    const [r] = await runWithQueue([job], {
      maxRetries: 2,
      pacingMs: 0,
      random: () => 0.5,
      sleep: async (ms) => {
        slept.push(ms)
      },
    })
    expect(r.ok).toBe(true)
    expect(r.value).toBe('recovered')
    expect(r.attempts).toBe(3)
    expect(slept).toEqual([750, 1500])

    const retryAfterSlept: number[] = []
    let raCalls = 0
    const [r2] = await runWithQueue(
      [
        {
          id: 'retry-after',
          candidates: ['m1'],
          run: async () => {
            raCalls++
            if (raCalls === 1) {
              const err = new ModelError('Quota with retry-after', 'quota', true) as ModelError & {
                retryAfterMs?: number
              }
              err.retryAfterMs = 90_000
              throw err
            }
            return { value: 'ok' }
          },
        },
      ],
      {
        maxRetries: 1,
        pacingMs: 0,
        sleep: async (ms) => {
          retryAfterSlept.push(ms)
        },
      },
    )
    expect(r2.ok).toBe(true)
    expect(retryAfterSlept).toEqual([60_000])
  })

  it('never retries or falls back on auth or budget errors even with fallback flag set', async () => {
    for (const kind of ['auth', 'budget'] as const) {
      const modelsCalled: string[] = []
      const [r] = await runWithQueue(
        [
          {
            id: 'no-fallback-' + kind,
            candidates: ['m1', 'm2'],
            run: async ({ model }) => {
              modelsCalled.push(model)
              throw new ModelError('Stop immediately', kind, true)
            },
          },
        ],
        { maxRetries: 4, pacingMs: 0, sleep: async () => {} },
      )
      expect(r.ok).toBe(false)
      expect(r.attempts).toBe(1)
      expect(modelsCalled).toEqual(['m1'])
      expect(r.fallbackUsed).toBe(false)
      expect(r.error?.kind).toBe(kind)
    }
  })

  it('falls back on quota errors to the next candidate model and resets attempt count', async () => {
    const calls: { model: string; attempt: number }[] = []
    const [r] = await runWithQueue(
      [
        {
          id: 'quota-fallback',
          candidates: ['primary-model', 'fallback-model'],
          run: async ({ model, attempt }) => {
            calls.push({ model, attempt })
            if (model === 'primary-model') throw new ModelError('Rate limit', 'quota', true)
            return { value: 'from-fallback' }
          },
        },
      ],
      { maxRetries: 0, pacingMs: 0, sleep: async () => {} },
    )
    expect(r.ok).toBe(true)
    expect(r.value).toBe('from-fallback')
    expect(r.model).toBe('fallback-model')
    expect(r.fallbackUsed).toBe(true)
    expect(r.attempts).toBe(2)
    expect(calls).toEqual([
      { model: 'primary-model', attempt: 1 },
      { model: 'fallback-model', attempt: 1 },
    ])
  })

  it('retries network errors on the same model without cross-model fallback', async () => {
    const modelsCalled: string[] = []
    const slept: number[] = []
    const [r] = await runWithQueue(
      [
        {
          id: 'network-retry-no-fallback',
          candidates: ['net-model-a', 'net-model-b'],
          run: async ({ model }) => {
            modelsCalled.push(model)
            throw new ModelError('Socket disconnected', 'network', true)
          },
        },
      ],
      {
        maxRetries: 2,
        pacingMs: 0,
        random: () => 0,
        sleep: async (ms) => {
          slept.push(ms)
        },
      },
    )
    expect(r.ok).toBe(false)
    expect(r.attempts).toBe(3)
    expect(modelsCalled).toEqual(['net-model-a', 'net-model-a', 'net-model-a'])
    expect(r.fallbackUsed).toBe(false)
    expect(slept).toEqual([500, 1000])
  })

  it('marks timed-out attempts with error.timedOut using AbortSignal-driven timeout', async () => {
    vi.useFakeTimers()
    const p = runWithQueue(
      [
        {
          id: 'timeout-job',
          candidates: ['slow-model'],
          timeoutSeconds: 5,
          maxRetries: 0,
          run: ({ signal }) =>
            new Promise<{ value: string }>((_, reject) => {
              signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), {
                once: true,
              })
            }),
        },
      ],
      { pacingMs: 0 },
    )
    await vi.advanceTimersByTimeAsync(5100)
    const [r] = await p
    expect(r.ok).toBe(false)
    expect(r.error?.kind).toBe('network')
    expect(r.error?.timedOut).toBe(true)
    expect(r.error?.message).toContain('timed out')
    vi.useRealTimers()
  })

  it('respects cancellation before start and during backoff sleep without starting new attempts', async () => {
    const ac1 = new AbortController()
    ac1.abort()
    let runCalled = 0
    const [pre] = await runWithQueue(
      [
        {
          id: 'pre-aborted',
          candidates: ['m1'],
          run: async () => {
            runCalled++
            return { value: 'x' }
          },
        },
      ],
      { signal: ac1.signal, pacingMs: 0 },
    )
    expect(pre.ok).toBe(false)
    expect(pre.attempts).toBe(0)
    expect(runCalled).toBe(0)
    expect(pre.error?.message).toContain('Cancelled')

    // Abort mid-backoff via custom sleep.
    const ac2 = new AbortController()
    let midAttempts = 0
    const [mid] = await runWithQueue(
      [
        {
          id: 'abort-mid-backoff',
          candidates: ['m1', 'm2'],
          run: async () => {
            midAttempts++
            throw new ModelError('Server error', 'server', true)
          },
        },
      ],
      {
        signal: ac2.signal,
        maxRetries: 3,
        pacingMs: 0,
        sleep: async () => {
          ac2.abort()
        },
      },
    )
    expect(mid.ok).toBe(false)
    expect(midAttempts).toBe(1)
    expect(mid.error?.message).toContain('Cancelled')
  })
})
