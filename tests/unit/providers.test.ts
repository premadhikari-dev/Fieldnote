import { it, expect, vi, afterEach } from 'vitest'
import {
  ModelError,
  detectProvider,
  endpointFor,
  fallbackAllowed,
  listModelOptions,
  listModels,
  modelAccess,
  providerFor,
} from '../../src/studio/providers'
import { measuredFetch } from '../../src/studio/usage'
const signal = new AbortController().signal
afterEach(() => vi.unstubAllGlobals())
it.each([
  ['openai', 'https://api.openai.com/v1'],
  ['groq', 'https://api.groq.com/openai/v1'],
  ['openrouter', 'https://openrouter.ai/api/v1'],
  ['deepseek', 'https://api.deepseek.com'],
])('lists text models for %s without putting the key in the URL', async (provider, base) => {
  const fetch = vi.fn(async () =>
    Response.json({
      data: [
        { id: 'gpt-test' },
        { id: 'whisper-large' },
        { id: 'gpt-test' },
        { id: 'gpt-image-1' },
        { id: 'gpt-video', architecture: { output_modalities: ['video'] } },
      ],
    }),
  )
  vi.stubGlobal('fetch', fetch)
  expect(await listModels(provider, 'test-key', signal)).toEqual(['gpt-test'])
  expect(fetch).toHaveBeenCalledWith(
    base + '/models' + (provider === 'openrouter' ? '/user' : ''),
    expect.objectContaining({
      headers: { Authorization: 'Bearer test-key' },
      redirect: 'error',
      credentials: 'omit',
    }),
  )
  expect(endpointFor(provider)).toBe(base + '/chat/completions')
  expect(providerFor(endpointFor(provider))).toBe(provider)
})
it('handles paginated Gemini lists and skips non generation models', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        models: [{ name: 'models/gemini-other', supportedGenerationMethods: ['embedContent'] }],
        nextPageToken: 'next',
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        models: [{ name: 'models/gemini-example', supportedGenerationMethods: ['generateContent'] }],
      }),
    )
  vi.stubGlobal('fetch', fetch)
  expect(await listModels('gemini', 'test-key', signal)).toEqual(['gemini-example'])
  expect(fetch.mock.calls[1][0]).toContain('pageToken=next')
  expect(fetch.mock.calls[1][1].headers).toEqual({ 'x-goog-api-key': 'test-key' })
})
it('never sends a model lookup to a custom provider', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(listModels('api', 'test-key', signal)).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})
it('labels free and paid models from provider pricing and model families', async () => {
  const fetch = vi.fn(async () =>
    Response.json({
      data: [
        { id: 'open/chat:free', pricing: { prompt: '0', completion: '0' } },
        { id: 'paid/model', pricing: { prompt: '0.000001', completion: '0.000002' } },
        { id: 'free/listed:free' },
        { id: 'paid/no-price' },
      ],
    }),
  )
  vi.stubGlobal('fetch', fetch)
  const options = await listModelOptions('openrouter', 'test-key', signal)
  const byId = Object.fromEntries(options.map((item) => [item.id, item]))
  expect(byId['open/chat:free']).toMatchObject({ access: 'free', accessLabel: 'Free' })
  expect(byId['paid/model']).toMatchObject({ access: 'paid', accessLabel: 'Paid' })
  expect(byId['free/listed:free']).toMatchObject({ access: 'free', accessLabel: 'Free' })
  expect(byId['paid/no-price']).toMatchObject({ access: 'paid', accessLabel: 'Paid' })

  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        models: [
          { name: 'models/gemini-3.1-flash-lite', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
        ],
      }),
    ),
  )
  const gemini = await listModelOptions('gemini', 'test-key', signal)
  expect(gemini.map((item) => [item.id, item.accessLabel])).toEqual([
    ['gemini-2.5-pro', 'Paid'],
    ['gemini-3.1-flash-lite', 'Free tier'],
    ['gemini-3.8-flash', 'Free tier'],
  ])
  expect(gemini.find((item) => item.id === 'gemini-3.8-flash')?.note).toMatch(/free tier/i)
  expect(modelAccess('groq', 'llama-test')).toBe('free-tier')
  expect(modelAccess('openai', 'gpt-test')).toBe('paid')
  expect(modelAccess('deepseek', 'deepseek-chat')).toBe('paid')
  expect(modelAccess('api', 'custom-model')).toBe('unknown')
  expect(modelAccess('local', 'local')).toBe('free')
})
it('detects the provider from common API key formats', () => {
  expect(detectProvider('AIza' + 'A'.repeat(35))).toBe('gemini')
  expect(detectProvider('sk-or-v1-' + 'a'.repeat(32))).toBe('openrouter')
  expect(detectProvider('gsk_' + 'a'.repeat(30))).toBe('groq')
  expect(detectProvider('sk-' + 'a'.repeat(32))).toBe('deepseek')
  expect(detectProvider('sk-proj-' + 'A'.repeat(30))).toBe('openai')
  expect(detectProvider('sk-' + 'Xy9Z'.repeat(8))).toBe('openai')
  expect(detectProvider('test-only')).toBe('')
  expect(detectProvider('')).toBe('')
})
it('marks provider failures as safe to retry on another saved model', () => {
  expect(fallbackAllowed(new ModelError('No quota.', 'quota'))).toBe(true)
  expect(fallbackAllowed(new ModelError('Stop here.', 'config', false))).toBe(false)
  expect(fallbackAllowed(Object.assign(new Error('Aborted'), { name: 'AbortError' }))).toBe(false)
  expect(fallbackAllowed(new TypeError('Network failed'))).toBe(true)
})
it('routes NVIDIA keys through the local relay', () => {
  expect(detectProvider('nvapi-' + 'a'.repeat(40))).toBe('nvidia')
  expect(endpointFor('nvidia')).toBe('http://localhost:8787/v1/chat/completions')
  expect(providerFor(endpointFor('nvidia'))).toBe('nvidia')
})
it('retries an overloaded provider and stops once it recovers', async () => {
  vi.useFakeTimers()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({}))
  vi.stubGlobal('fetch', fetch)
  const pending = measuredFetch('retry-model', '', 'https://provider.example', {})
  await vi.runAllTimersAsync()
  expect((await pending).status).toBe(200)
  expect(fetch).toHaveBeenCalledTimes(2)
  vi.useRealTimers()
})
