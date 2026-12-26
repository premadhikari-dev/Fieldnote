import { expect, it, vi, afterEach } from 'vitest'
import { fastThinkingConfig, gemini, installed, onDevice } from '../../src/studio/models'
import { ModelError, fallbackAllowed } from '../../src/studio/providers'
import { planTask, writeTask } from '../../src/studio/intelligence'
import fixture from '../studio-fixture.json'
const business = {
  name: 'Moss',
  notes: '',
  audience: '',
  site: 'https://moss.example',
  area: '',
  topics: [{ name: 'Clay', detail: 'Workshop includes clay and firing', url: 'https://moss.example' }],
}
const plan = planTask(business, '', [])
const signal = new AbortController().signal
afterEach(() => vi.unstubAllGlobals())
it('uses the installed model for each format without a network request', async () => {
  const fetch = vi.fn(),
    destroy = vi.fn()
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('LanguageModel', {
    availability: async () => 'available',
    create: async () => ({
      prompt: async (_: string, { responseConstraint: { properties: p } }: any) =>
        JSON.stringify(
          p.ideas ? fixture.plan : fixture.posts.find((x) => x.platform === p.platform.enum[0]),
        ),
      destroy,
    }),
  })
  const progress = vi.fn()
  expect(await onDevice(plan, 'plan', signal, progress)).toEqual(fixture.plan)
  const task = writeTask(business, '', '', fixture.plan.ideas[0], [])
  expect(await onDevice(task, 'packet', signal, progress)).toEqual({ posts: fixture.posts })
  expect(fetch).not.toHaveBeenCalled()
  expect(progress).toHaveBeenCalledTimes(fixture.posts.length)
  expect(destroy).toHaveBeenCalledTimes(fixture.posts.length + 1)
})
it('never triggers a model download or sends a request when local AI is missing', async () => {
  const create = vi.fn()
  vi.stubGlobal('LanguageModel', { availability: async () => 'downloadable', create })
  expect(await installed()).toBe(false)
  await expect(onDevice(plan, 'plan', signal, vi.fn())).rejects.toThrow(/installed/)
  expect(create).not.toHaveBeenCalled()
})
it('keeps Gemini requests on approved models and does not retry quota errors', async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 429 }))
  vi.stubGlobal('fetch', fetch)
  await expect(gemini(plan, 'plan', 'unknown', 'private-test', signal)).rejects.toThrow(/supported/)
  await expect(gemini(plan, 'plan', 'gemini-new-model', 'private-test', signal)).rejects.toThrow(/quota/)
  try {
    await gemini(plan, 'plan', 'gemini-new-model', 'private-test', signal)
  } catch (error) {
    expect(error).toBeInstanceOf(ModelError)
    expect((error as ModelError).kind).toBe('quota')
    expect(fallbackAllowed(error)).toBe(true)
  }
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('requests fast thinking settings for ideas and captions', async () => {
  expect(fastThinkingConfig('gemini-flash-latest', 'plan')).toEqual({ thinkingLevel: 'low' })
  expect(fastThinkingConfig('gemini-3.8-flash', 'caption')).toEqual({ thinkingLevel: 'low' })
  expect(fastThinkingConfig('gemini-2.5-flash', 'plan')).toEqual({ thinkingBudget: 0 })
  expect(fastThinkingConfig('gemini-2.5-flash-lite', 'caption')).toEqual({ thinkingBudget: 0 })
  expect(fastThinkingConfig('gemini-3.1-flash-lite', 'plan')).toBeUndefined()
  expect(fastThinkingConfig('gemini-2.5-pro', 'plan')).toBeUndefined()
  expect(fastThinkingConfig('gemini-flash-latest', 'packet')).toBeUndefined()
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 429 }))
  vi.stubGlobal('fetch', fetch)
  await expect(gemini(plan, 'plan', 'gemini-flash-latest', 'private-test', signal)).rejects.toThrow(
    /quota/,
  )
  const bodyAt = (index: number) =>
    JSON.parse(String(fetch.mock.calls[index]?.[1]?.body)).generationConfig
  expect(bodyAt(0).thinkingConfig).toEqual({ thinkingLevel: 'low' })
  await expect(gemini(plan, 'plan', 'gemini-2.5-flash', 'private-test', signal)).rejects.toThrow(/quota/)
  expect(bodyAt(1).thinkingConfig).toEqual({ thinkingBudget: 0 })
  const write = writeTask(business, '', '', fixture.plan.ideas[0], [], [0])
  await expect(gemini(write, 'packet', 'gemini-flash-latest', 'private-test', signal)).rejects.toThrow(
    /quota/,
  )
  expect(bodyAt(2).thinkingConfig).toBeUndefined()
})
