import { decode, promptText, type Task } from './intelligence'
import { ModelError, geminiText } from './providers'
import { measuredFetch } from './usage'
import { formats } from './write'

const str = { type: 'string' }
const array = (items: object, minItems: number, maxItems: number) => ({
  type: 'array',
  items,
  minItems,
  maxItems,
})
function record(names: string, other: Record<string, unknown> = {}) {
  const properties = { ...Object.fromEntries(names.split(' ').map((name) => [name, str])), ...other }
  return { type: 'object', properties, required: Object.keys(properties) }
}
const plan = record('positioning', {
  gaps: array(str, 0, 6),
  ideas: array(
    record('title customer need query intent angle context evidence', {
      topic: { type: 'integer', minimum: 0 },
    }),
    1,
    1,
  ),
})
const post = record('title keyword angle context body evidence tags extra category', {
  platform: { type: 'string', enum: [...formats] },
  secondary: array(str, 1, 5),
})
const packet = { type: 'object', properties: { posts: array(post, 7, 7) }, required: ['posts'] }
const schemas = { plan, packet, caption: record('title body', { factIds: array(str, 1, 20) }) }
export type Job = keyof typeof schemas
function postSchema(task: Task) {
  const platforms = (task.data as { platforms: { platform: string }[] }).platforms.map((p) => p.platform)
  const selected = {
    ...post,
    properties: { ...post.properties, platform: { type: 'string', enum: platforms } },
  }
  return { ...packet, properties: { posts: array(selected, platforms.length, platforms.length) } }
}
export function fastThinkingConfig(model: string, job: Job): Record<string, unknown> | undefined {
  if (job !== 'plan' && job !== 'caption') return undefined
  const id = model.toLowerCase()
  if (/^gemini-2\.5-(?:flash|flash-lite)(?:-|$)/.test(id)) return { thinkingBudget: 0 }
  if (/^gemini-(?:3|4)(?:[.-]|$)/.test(id)) {
    if (/flash-lite/.test(id)) return undefined
    return { thinkingLevel: 'low' }
  }
  if (/-latest$/.test(id) && !/flash-lite-latest$/.test(id)) return { thinkingLevel: 'low' }
  return undefined
}
// Keep keys out of URLs, prompts, saved files and custom provider settings.
export async function gemini(task: Task, job: Job, model: string, key: string, signal: AbortSignal) {
  if (!key) throw new ModelError('Enter your Gemini API key to generate in this tab.', 'auth')
  if (!geminiText(model)) throw new ModelError('Choose a supported Gemini model.', 'config')
  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json',
    responseJsonSchema: job === 'packet' ? postSchema(task) : schemas[job],
  }
  const thinking = fastThinkingConfig(model, job)
  if (thinking) generationConfig.thinkingConfig = thinking
  const r = await measuredFetch(
    model,
    '',
    'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
    {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: task.system }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(task.data) }] }],
        generationConfig,
      }),
    },
  )
  if (!r.ok) {
    if (r.status === 429)
      throw new ModelError(
        'Gemini reached a rate or quota limit. Fieldnote will try another saved model if one is available.',
        'quota',
      )
    if (r.status === 402)
      throw new ModelError(
        'Gemini reached a billing or quota limit. Fieldnote will try another saved model if one is available.',
        'quota',
      )
    if ([400, 401, 403].includes(r.status)) {
      const body = await r.json().catch(() => null)
      if (r.status === 400 && !/key|credential/i.test(body?.error?.message || ''))
        throw new ModelError(
          'Gemini could not process this request. Check model availability and shorten unusually long business details.',
          'invalid',
        )
      throw new ModelError(
        'Google declined the key or project access. Check your Gemini key and API permissions.',
        'auth',
      )
    }
    if (r.status === 404)
      throw new ModelError(
        'This Gemini model is unavailable for your project. Fieldnote will try another saved model if one is available.',
        'unavailable',
      )
    throw new ModelError(
      r.status === 503
        ? 'Gemini is overloaded (HTTP 503), even after retrying. Try again in a few minutes or add another model in AI settings.'
        : 'Gemini returned HTTP ' + r.status + '. Try again later.',
      'server',
    )
  }
  const data = await r.json()
  const candidate = data.candidates?.[0]
  if (data.promptFeedback?.blockReason || candidate?.finishReason === 'SAFETY')
    throw new ModelError(
      'Gemini blocked this request. Review your business details and try again.',
      'blocked',
    )
  const answer = candidate?.content?.parts
    ?.filter((p: { thought?: boolean }) => !p.thought)
    .map((p: { text?: string }) => p.text || '')
    .join('')
  if (!answer || candidate?.finishReason === 'MAX_TOKENS')
    throw new ModelError(
      'Gemini could not finish the response. Shorten your details or try another saved model.',
      'invalid',
    )
  return decode(answer)
}

type Session = {
  prompt: (
    input: string,
    options: { signal: AbortSignal; responseConstraint: object },
  ) => Promise<string>
  destroy: () => void
}
type BrowserModel = {
  availability: () => Promise<string>
  create: (options: { signal: AbortSignal }) => Promise<Session>
}
function browserModel() {
  return (globalThis as typeof globalThis & { LanguageModel?: BrowserModel }).LanguageModel
}
export async function installed() {
  try {
    return (await browserModel()?.availability()) === 'available'
  } catch {
    return false
  }
}
export async function onDevice(
  task: Task,
  job: Job,
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  const model = browserModel()
  if (!model || !(await installed()))
    throw new ModelError(
      'No installed browser model is available. Choose another saved model.',
      'unavailable',
    )
  async function run(prompt: string, schema: object) {
    signal.throwIfAborted()
    const session = await model!.create({ signal })
    try {
      return decode(await session.prompt(prompt, { signal, responseConstraint: schema }))
    } finally {
      session.destroy()
    }
  }
  if (job !== 'packet') return run(promptText(task), schemas[job])
  // A fresh context per piece keeps long articles within the smaller local context window.
  const data = task.data as { platforms: { platform: string }[] }
  const posts = []
  for (const [i, direction] of data.platforms.entries()) {
    progress(
      'Writing ' +
        direction.platform +
        ' on this device (' +
        (i + 1) +
        ' of ' +
        data.platforms.length +
        ')…',
    )
    const input = { ...data, platforms: [direction], avoidAlso: posts.map((p) => p.title) }
    const text = task.system
      .replace('for EACH platform', 'for the single platform supplied')
      .replace(/Return \{posts:.+?once\./, 'Return a single post object matching the response schema.')
    const result = await run(promptText({ system: text, data: input }), {
      ...post,
      properties: { ...post.properties, platform: { type: 'string', enum: [direction.platform] } },
    })
    posts.push(result)
  }
  return { posts }
}
