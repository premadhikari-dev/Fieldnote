import { validateAiConfig, type AiConfig } from './writer'

export type ConceptImageResult =
  | { ok: true; dataUrl: string; mime: 'image/png' | 'image/jpeg'; bytes: number }
  | { ok: false; error: string }

const MAX_IMAGE_BYTES = 5 * 1024 * 1024

function sniffMime(bytes: Uint8Array): 'image/png' | 'image/jpeg' | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg'
  return null
}

export function parseConceptImageResponse(
  raw: unknown,
):
  | { ok: true; dataUrl: string; mime: 'image/png' | 'image/jpeg'; bytes: number }
  | { ok: false; error: string } {
  const data: any = raw
  const encoded = data && data.data && data.data[0] ? data.data[0].b64_json : null
  if (typeof encoded !== 'string' || !encoded.trim())
    return { ok: false, error: 'Concept provider returned no inline image data.' }
  const base64 = encoded.replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
    return { ok: false, error: 'Concept provider returned invalid image data.' }
  let binary: string
  try {
    binary = atob(base64)
  } catch (e) {
    return { ok: false, error: 'Concept provider returned invalid image data.' }
  }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  if (bytes.length <= 0) return { ok: false, error: 'Concept provider returned an empty image.' }
  if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, error: 'Concept image is larger than 5 MB.' }
  const mime = sniffMime(bytes)
  if (!mime)
    return { ok: false, error: 'Concept provider returned an unsupported image format. Use PNG or JPG.' }
  return { ok: true, dataUrl: 'data:' + mime + ';base64,' + base64, mime, bytes: bytes.length }
}

export async function requestConceptImage(
  config: AiConfig,
  prompt: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ConceptImageResult> {
  const invalid = validateAiConfig(config)
  if (invalid) return { ok: false, error: invalid }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 60000)
  try {
    const res = await fetchImpl(String(config.endpoint).trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + String(config.apiKey).trim(),
      },
      body: JSON.stringify({
        model: String(config.model).trim(),
        prompt,
        n: 1,
        size: '1024x1024',
        response_format: 'b64_json',
      }),
      signal: controller.signal,
    })
    if (!res.ok) return { ok: false, error: 'Concept provider returned HTTP ' + res.status + '.' }
    let data: unknown
    try {
      data = await res.json()
    } catch (e) {
      return { ok: false, error: 'Concept provider did not return valid JSON.' }
    }
    return parseConceptImageResponse(data)
  } catch (e) {
    const message =
      e instanceof Error && e.name === 'AbortError'
        ? 'Concept request timed out.'
        : 'Concept request failed.'
    return { ok: false, error: message }
  } finally {
    clearTimeout(timer)
  }
}
