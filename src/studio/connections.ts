import { z } from 'zod'
import { installed } from './models'
import {
  accessText,
  detectProvider,
  endpointFor,
  listModelOptions,
  modelAccess,
  ModelError,
  modelOption,
  providerBillingNote,
  providerFor,
  providerLabel,
  type ModelAccess,
  type ModelOption,
} from './providers'
import { validateAiConfig } from '../adapters/config'

const storage = 'fieldnote.providers.v2'
const config = z.object({
  method: z.string(),
  endpoint: z.string(),
  model: z.string(),
  apiKey: z.string(),
  remember: z.boolean(),
  access: z.enum(['free', 'paid', 'free-tier', 'unknown']).optional(),
})
export type Connection = z.infer<typeof config>
const el = (id: string) => document.getElementById(id) as HTMLInputElement
const list = document.querySelector<HTMLSelectElement>('#savedModel')!
const method = document.querySelector<HTMLSelectElement>('#method')!
const available = document.querySelector<HTMLSelectElement>('#availableModel')!
const secret = el('apiSecret')
const modelStatus = el('modelStatus')
const modelAccessNote = el('modelAccess')
const providerDetect = el('providerDetect')
const preset = () => !['api', 'local'].includes(method.value)
let catalog: ModelOption[] = []
// Rank models for content generation: free access first, then strong reasoning /
// large-context families, then lighter or larger variants.
function contentModelScore(item: ModelOption): number {
  let score = 0
  const id = item.id.toLowerCase()
  if (item.access === 'free') score += 120
  else if (item.access === 'free-tier') score += 110
  // Strong reasoning and research-suitable families.
  if (
    /(?:2\.5|3\.5|claude-3|claude-4|nemotron|deepseek-r1|deepseek-v3|llama-3\.1|llama-3\.2|llama-4|gpt-4o|gemini-2\.5|flash|pro|max|ultra|large)/i.test(
      id,
    )
  )
    score += 60
  // Flash / lite variants are fast and well suited to drafting.
  if (/(?:flash|lite|fast)/i.test(id)) score += 10
  // NVIDIA models run through the local relay and suit drafting well.
  if (item.provider === 'nvidia') score += 25
  return score
}
// Pick the best free or free-tier model for general content generation.
export function bestContentModel(items: ModelOption[]): string | undefined {
  const free = items.filter((item) => item.access === 'free' || item.access === 'free-tier')
  if (!free.length) return undefined
  return [...free].sort((a, b) => contentModelScore(b) - contentModelScore(a))[0].id
}
function providerId(c: Connection) {
  if (c.method === 'local') return 'local'
  if (c.method === 'api') return providerFor(c.endpoint)
  return 'gemini'
}
function connectionModel(c: Connection) {
  return c.method === 'local' ? 'local' : c.model || c.method
}
export function connectionAccess(c: Connection): ModelAccess {
  return c.method === 'local' ? 'free' : c.access || modelAccess(providerId(c), connectionModel(c))
}
export function connectionLabel(c: Connection, all: Connection[] = []) {
  const provider = providerId(c)
  const model = connectionModel(c)
  const same = all.filter((item) => providerId(item) === provider && connectionModel(item) === model)
  const suffix = same.length > 1 ? ' (key ' + (same.indexOf(c) + 1) + ')' : ''
  const custom = provider === 'api' ? ' at ' + new URL(c.endpoint).host : ''
  return providerLabel(provider) + ' / ' + model + custom + suffix
}
export function connectionAccessLabel(c: Connection) {
  return accessText(connectionAccess(c))
}
function valid(c: Connection) {
  if (c.method === 'local') return
  if (c.method === 'api') {
    const error = validateAiConfig(c)
    if (error) throw Error(error)
    const u = new URL(c.endpoint)
    if (u.username || u.password || u.search || u.hash)
      throw Error('Enter an endpoint without credentials, parameters or fragments.')
  } else if (!c.model || c.method !== c.model || !c.apiKey) {
    throw Error('Enter your Gemini API key.')
  }
}
let entries: Connection[] = []
try {
  entries = z
    .array(config)
    .parse(JSON.parse(localStorage.getItem(storage) || '[]'))
    .filter((c) => {
      try {
        valid(c)
        return c.remember && c.method !== 'local'
      } catch {
        return false
      }
    })
} catch {}
export const connection = () => entries[0]
export const availableConnections = () => [...entries]
export function useModel(c: Connection) {
  const next = [c, ...entries.filter((other) => other !== c)]
  try {
    persist(next)
  } catch {
    entries = next
  }
}
function persist(next: Connection[]) {
  const saved = next.filter((c) => c.remember)
  try {
    if (saved.length) localStorage.setItem(storage, JSON.stringify(saved))
    else if (entries.some((c) => c.remember)) localStorage.removeItem(storage)
  } catch {
    throw Error('This browser could not save the connection. Check storage permissions.')
  }
  entries = next
}
void installed().then((ok) => {
  if (!ok) return
  method.add(new Option('On this device', 'local'))
  if (!entries.length)
    entries.push({ method: 'local', apiKey: '', model: 'local', endpoint: '', remember: false })
})
let lookup: AbortController | undefined
let timer: number | undefined
function stopLookup() {
  window.clearTimeout(timer)
  lookup?.abort()
  lookup = undefined
}
function updateAccessNote(provider = method.value, id = available.value, override?: ModelAccess) {
  if (!id || !preset()) {
    modelAccessNote.textContent = ''
    return
  }
  const found = catalog.find((item) => item.id === id)
  const access = override || found?.access || modelAccess(provider, id)
  const note = found?.note || modelOption(provider, id).note
  modelAccessNote.textContent = accessText(access) + '. ' + note
}
function resetModels(saved = '', access?: ModelAccess) {
  stopLookup()
  catalog = []
  modelStatus.textContent = ''
  available.replaceChildren(new Option(saved || 'Enter your API key first', saved))
  available.disabled = !saved
  el('refreshModels').disabled = !secret.value.trim() || !preset()
  updateAccessNote(method.value, saved, access)
}
async function refresh() {
  stopLookup()
  const key = secret.value.trim()
  if (!preset() || !key) return
  const provider = method.value
  const controller = new AbortController()
  lookup = controller
  el('refreshModels').disabled = true
  modelStatus.textContent = 'Loading available models.'
  const timeout = window.setTimeout(() => controller.abort(), 15000)
  try {
    const found = await listModelOptions(provider, key, controller.signal)
    if (lookup !== controller) return
    catalog = found
    const current = available.value
    const children: (HTMLOptionElement | HTMLOptGroupElement)[] = [new Option('Choose a model', '')]
    if (current && !found.some((item) => item.id === current))
      children.push(new Option(current + ' (saved, not listed)', current))
    const recommended = bestContentModel(found)
    const groups: [string, string, ModelAccess[]][] = [
      ['Free', 'Free', ['free']],
      ['Free tier', 'Free tier', ['free-tier']],
      ['Paid', 'Paid', ['paid']],
      ['Check pricing', 'Check pricing', ['unknown']],
    ]
    for (const [label, , keys] of groups) {
      const rows = found.filter((item) => keys.includes(item.access))
      if (!rows.length) continue
      const group = document.createElement('optgroup')
      group.label = label
      group.append(
        ...rows.map((item) => {
          const recommendedBadge = item.id === recommended ? ' (recommended)' : ''
          const freeBadge = item.access === 'free' ? ' (free)' : ''
          return new Option(
            item.id + freeBadge + ' - ' + item.accessLabel + recommendedBadge,
            item.id,
          )
        }),
      )
      children.push(group)
    }
    available.replaceChildren(...children)
    // Automatically select the best free model for content generation when there is
    // no saved preference to restore.
    available.value = current || bestContentModel(found) || (found.length === 1 ? found[0].id : '')
    available.disabled = false
    const free = found.filter((item) => item.access === 'free' || item.access === 'free-tier').length
    const paid = found.filter((item) => item.access === 'paid').length
    const unknown = found.length - free - paid
    const recommendedText = recommended ? ' Recommended for articles: ' + recommended + '.' : ''
    modelStatus.textContent =
      found.length +
      (found.length === 1 ? ' text model found. ' : ' text models found. ') +
      free +
      ' free, ' +
      paid +
      ' paid' +
      (unknown ? ', ' + unknown + ' pricing unknown' : '') +
      '.' +
      recommendedText
    updateAccessNote()
  } catch (error) {
    if (lookup !== controller) return
    modelStatus.textContent = controller.signal.aborted
      ? 'The provider took too long. Refresh to try again.'
      : provider === 'nvidia' && error instanceof TypeError
        ? 'Start the NVIDIA relay on this computer, then refresh.'
        : error instanceof TypeError || error instanceof SyntaxError
        ? 'Unable to load models in this browser. Check your connection and refresh.'
        : error instanceof Error
          ? error.message
          : 'Unable to load models.'
  } finally {
    clearTimeout(timeout)
    if (lookup === controller) {
      lookup = undefined
      el('refreshModels').disabled = false
    }
  }
}
function syncProviderUi() {
  const provider = method.value
  const custom = provider === 'api'
  const local = provider === 'local'
  el('apiFields').hidden = !custom
  el('keyFields').hidden = local
  el('modelList').hidden = custom || local
  el('providerNote').textContent =
    providerBillingNote(provider) +
    (local ? '' : ' When you generate, the provider receives the business details and writing context.')
  el('refreshModels').disabled = !preset() || !secret.value.trim()
}
function fields(c?: Connection) {
  const type = c ? providerId(c) : 'gemini'
  method.value = type
  el('apiUrl').value = type === 'api' ? c?.endpoint || '' : ''
  el('apiModel').value = type === 'api' ? c?.model || '' : ''
  el('apiSecret').value = c?.apiKey || ''
  el('remember').checked = c?.remember || false
  providerDetect.textContent = c?.apiKey
    ? providerId(c) === 'api'
      ? 'Using the saved custom provider.'
      : 'Provider detected for this saved key.'
    : ''
  syncProviderUi()
  resetModels(preset() && c ? connectionModel(c) : '', c ? connectionAccess(c) : undefined)
}
function select() {
  const c = list.value === 'new' ? undefined : entries[Number(list.value)]
  el('removeModel').hidden = !c
  fields(c)
}
function showEntries(index?: number) {
  el('savedConnections').hidden = !entries.length
  list.replaceChildren(
    ...entries.map(
      (c, i) =>
        new Option(
          (i === 0 ? 'Active: ' : 'Backup: ') +
            connectionLabel(c, entries) +
            ' - ' +
            connectionAccessLabel(c) +
            (c.remember ? '' : ' (this tab)'),
          String(i),
        ),
    ),
    new Option('+ Add key or model', 'new'),
  )
  if (index !== undefined && index < entries.length) list.value = String(index)
  else list.value = entries.length ? '0' : 'new'
  select()
}
el('refreshModels').onclick = () => {
  void refresh()
}
available.onchange = () => updateAccessNote()
method.onchange = () => {
  if (list.value !== 'new') list.value = 'new'
  el('removeModel').hidden = true
  providerDetect.textContent = ''
  el('apiUrl').value = ''
  el('apiModel').value = ''
  el('apiSecret').value = ''
  el('remember').checked = false
  syncProviderUi()
  resetModels()
}
secret.oninput = () => {
  if (method.value === 'local') return
  const key = secret.value.trim()
  const detected = detectProvider(key)
  if (detected && detected !== method.value && method.value !== 'api') {
    method.value = detected
    if (list.value !== 'new') list.value = 'new'
    el('removeModel').hidden = true
    syncProviderUi()
  }
  providerDetect.textContent = detected
    ? 'Detected ' + providerLabel(detected) + ' from this key format.'
    : key
      ? 'Key format not recognized. Keep the current provider or choose another.'
      : ''
  if (!preset()) return
  resetModels()
  if (key) {
    available.replaceChildren(new Option('Loading models.', ''))
    timer = window.setTimeout(() => void refresh(), 550)
  }
}
el('apiUrl').oninput = () => {
  el('apiSecret').value = ''
}
document.getElementById('aiDialog')!.addEventListener('close', stopLookup)
el('addModel').onclick = () => {
  list.value = 'new'
  el('removeModel').hidden = true
  fields()
  method.focus()
}
list.onchange = select
el('removeModel').onclick = () => {
  if (list.value === 'new') return
  const index = Number(list.value)
  if (!entries[index]) return
  if (!confirm('Remove this AI connection from Fieldnote?')) return
  try {
    persist(entries.filter((_, i) => i !== index))
    showEntries(entries.length ? 0 : undefined)
  } catch (e) {
    el('aiStatus').textContent = e instanceof Error ? e.message : 'Unable to remove this connection.'
  }
}
function nextConnection(): Connection {
  const type = method.value
  if (type === 'local')
    return { method: 'local', model: 'local', endpoint: '', apiKey: '', remember: false, access: 'free' }
  if (type === 'api') {
    const c = {
      method: 'api',
      model: el('apiModel').value.trim(),
      endpoint: el('apiUrl').value.trim(),
      apiKey: secret.value.trim(),
      remember: el('remember').checked,
      access: 'unknown' as const,
    }
    valid(c)
    return c
  }
  if (!secret.value.trim()) throw Error('Enter your API key.')
  if (!available.value) throw Error('Choose an available model first.')
  const model = available.value
  const access = catalog.find((item) => item.id === model)?.access || modelAccess(type, model)
  const c: Connection = {
    method: type === 'gemini' ? model : 'api',
    model,
    endpoint: type === 'gemini' ? '' : endpointFor(type),
    apiKey: secret.value.trim(),
    remember: el('remember').checked,
    access,
  }
  valid(c)
  return c
}
export function configure(dialog: HTMLDialogElement) {
  el('setup').hidden = false
  el('sendAI').hidden = false
  el('disclosure').textContent = ''
  el('aiHeading').textContent = 'AI settings'
  el('sendAI').textContent = 'Use connection'
  el('aiStatus').textContent = ''
  showEntries(entries.length ? 0 : undefined)
  el('sendAI').onclick = () => {
    try {
      const c = nextConnection()
      const next = [
        c,
        ...entries.filter(
          (x) =>
            !(
              x.method === c.method &&
              x.endpoint === c.endpoint &&
              x.model === c.model &&
              x.apiKey === c.apiKey
            ),
        ),
      ]
      persist(next)
      dialog.close()
    } catch (e) {
      el('aiStatus').textContent =
        e instanceof ModelError || e instanceof Error ? e.message : 'Check the AI settings.'
    }
  }
  dialog.showModal()
}
