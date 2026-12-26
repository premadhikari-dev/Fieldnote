export interface AiConfig {
  endpoint: string
  model: string
  apiKey: string
}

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
