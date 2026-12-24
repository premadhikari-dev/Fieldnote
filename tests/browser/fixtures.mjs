import { existsSync, readFileSync } from 'node:fs'

// Private reference tests are opt-in. Clones use only generated demo workbooks.
const path = 'private/tests.json'
export const fixtures = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
