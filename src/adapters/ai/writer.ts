import { parseAiDraft, type AiDraft } from '../../core/captions/ai'

export interface AiConfig {
  endpoint: string
  model: string
  apiKey: string
}

export type AiRequestResult = { ok: true; draft: AiDraft } | { ok: false; error: string }

export function validateAiConfig(config: AiConfig): string {
  const endpoint = String(config.endpoint || '').trim()
  if (!/^https?:\/\//i.test(endpoint)) return 'Enter a complete HTTPS endpoint for the AI provider.'
  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1')
      return 'Use an HTTPS endpoint for the AI provider.'
  } catch (e) {
    return 'Enter a valid AI provider endpoint.'
  }
  if (!String(config.model || '').trim()) return 'Enter a model name for the AI provider.'
  if (!String(config.apiKey || '').trim()) return 'Enter an API key for this tab.'
  return ''
}

export async function requestAiDraft(
  config: AiConfig,
  payload: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<AiRequestResult> {
  const invalid = validateAiConfig(config)
  if (invalid) return { ok: false, error: invalid }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 45000)
  try {
    const res = await fetchImpl(String(config.endpoint).trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + String(config.apiKey).trim(),
      },
      body: JSON.stringify({
        model: String(config.model).trim(),
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You write careful local business posts from approved facts only. Return one JSON object and nothing else.',
          },
          { role: 'user', content: JSON.stringify(payload) },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) return { ok: false, error: 'AI provider returned HTTP ' + res.status + '.' }
    const data: any = await res.json()
    const content = data?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim())
      return { ok: false, error: 'AI provider returned no text.' }
    const cleaned = content
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
    let parsed: unknown
    try {
      parsed = JSON.parse(cleaned)
    } catch (e) {
      return { ok: false, error: 'AI provider did not return valid JSON.' }
    }
    const result = parseAiDraft(parsed)
    if (!result.ok) return { ok: false, error: result.error }
    return { ok: true, draft: result.draft }
  } catch (e) {
    const message =
      e instanceof Error && e.name === 'AbortError' ? 'AI request timed out.' : 'AI request failed.'
    return { ok: false, error: message }
  } finally {
    clearTimeout(timer)
  }
}
