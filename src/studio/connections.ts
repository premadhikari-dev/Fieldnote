import { z } from 'zod'
import { installed, models } from './models'
import { validateAiConfig } from '../adapters/config'

const storage = 'fieldnote.providers.v2'
const config = z.object({
  method: z.string(),
  endpoint: z.string(),
  model: z.string(),
  apiKey: z.string(),
  remember: z.boolean(),
})
type Connection = z.infer<typeof config>
const el = (id: string) => document.getElementById(id) as HTMLInputElement
const list = document.querySelector<HTMLSelectElement>('#savedModel')!
const method = document.querySelector<HTMLSelectElement>('#method')!
const label = (c: Connection) =>
  c.method === 'api'
    ? c.model + ' · ' + new URL(c.endpoint).host
    : c.method === 'local'
      ? 'On this device'
      : c.model
function valid(c: Connection) {
  if (c.method === 'local') return
  if (c.method === 'api') {
    const error = validateAiConfig(c)
    if (error) throw Error(error)
    const u = new URL(c.endpoint)
    if (u.username || u.password || u.search || u.hash)
      throw Error('Enter an endpoint without credentials, parameters or fragments.')
  } else if (!models.includes(c.method) || !c.apiKey) throw Error('Enter your Gemini API key.')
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
void installed().then((ok) => {
  if (!ok) return
  method.add(new Option('On this device', 'local'))
  if (!entries.length)
    entries.push({ method: 'local', apiKey: '', model: 'local', endpoint: '', remember: false })
})
function fields(c?: Connection) {
  const custom = method.value === 'api'
  el('apiFields').hidden = !custom
  el('keyFields').hidden = method.value === 'local'
  el('apiUrl').value = c?.endpoint || ''
  el('apiModel').value = custom ? c?.model || '' : ''
  el('apiSecret').value = c?.apiKey || ''
  el('remember').checked = c?.remember || false
  el('providerNote').textContent =
    method.value === 'local'
      ? 'Runs on this device.'
      : 'When you generate, your provider receives the business details and writing context. Usage charges may apply.'
  el('aiStatus').textContent = ''
}
function select() {
  const c = entries[list.selectedIndex]
  method.value = c?.method || models[0]
  el('removeModel').hidden = !c
  fields(c)
}
function showEntries() {
  el('savedConnections').hidden = !entries.length
  list.replaceChildren(
    ...entries.map((c, i) => new Option(label(c) + (c.remember ? '' : ' · This tab'), String(i))),
    new Option('＋ Add a connection', 'new'),
  )
  select()
}
list.onchange = select
method.onchange = () => {
  const prior = entries[list.selectedIndex]
  if (prior && models.includes(prior.method) && models.includes(method.value)) {
    if (prior.method !== method.value) list.value = 'new'
    el('removeModel').hidden = list.value === 'new'
    return
  }
  list.value = 'new'
  el('removeModel').hidden = true
  fields()
}
el('apiUrl').oninput = () => {
  el('apiSecret').value = ''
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
el('removeModel').onclick = () => {
  if (!confirm('Remove this AI connection from Fieldnote?')) return
  try {
    persist(entries.filter((_, i) => i !== list.selectedIndex))
    showEntries()
  } catch (e) {
    el('aiStatus').textContent = String(e)
  }
}
export function configure(dialog: HTMLDialogElement) {
  el('setup').hidden = false
  el('disclosure').textContent = ''
  el('aiHeading').textContent = 'AI settings'
  el('sendAI').textContent = 'Use connection'
  showEntries()
  el('sendAI').onclick = () => {
    try {
      const type = method.value
      const c = {
        method: type,
        model: type === 'api' ? el('apiModel').value.trim() : type,
        endpoint: type === 'api' ? el('apiUrl').value.trim() : '',
        apiKey: type === 'local' ? '' : el('apiSecret').value.trim(),
        remember: type !== 'local' && el('remember').checked,
      }
      valid(c)
      persist([
        c,
        ...entries.filter(
          (x, i) =>
            i !== list.selectedIndex &&
            (x.method !== c.method || x.endpoint !== c.endpoint || x.model !== c.model),
        ),
      ])
      dialog.close()
    } catch (e) {
      el('aiStatus').textContent = e instanceof Error ? e.message : 'Check the AI settings.'
    }
  }
  dialog.showModal()
}
