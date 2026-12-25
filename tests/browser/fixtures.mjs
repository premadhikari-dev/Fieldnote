import { existsSync, readFileSync } from 'node:fs'

// Private reference tests are opt-in. Clones use only generated demo workbooks.
const path = 'private/tests.json'
let loaded = null
if (existsSync(path)) {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    if (
      parsed &&
      ['compact', 'keyword'].every((key) => typeof parsed[key] === 'string' && existsSync(parsed[key]))
    )
      loaded = parsed
  } catch (e) {
    loaded = null
  }
}
export const fixtures = loaded
