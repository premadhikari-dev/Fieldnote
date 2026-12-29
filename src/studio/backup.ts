import { z } from 'zod'

// A backup file is untrusted input. Check the shapes the app reads and keep every other field.
const text = z.string()
const profile = z
  .object({
    name: text,
    site: text,
    area: text,
    audience: text,
    notes: text,
    topics: z.array(z.object({ name: text, url: text, detail: text }).passthrough()),
  })
  .passthrough()
const draft = z
  .object({
    title: text,
    body: text,
    keyword: text,
    secondary: text,
    angle: text,
    context: text,
    url: text,
  })
  .passthrough()
const idea = z
  .object({ topic: z.number().int().nonnegative(), title: text, query: text, intent: text })
  .passthrough()
const work = z
  .object({
    id: text,
    profile,
    goal: text,
    strategy: z
      .object({ positioning: text, gaps: z.array(text), ideas: z.array(idea) })
      .passthrough()
      .optional(),
    sets: z.array(
      z
        .object({ idea, drafts: z.array(draft), platforms: z.array(z.number()).optional() })
        .passthrough(),
    ),
    offline: z.array(z.tuple([text, draft])),
  })
  .passthrough()
const site = z.object({ profile, goal: text, work: z.array(work).optional() }).passthrough()
const backup = z.object({ fieldnoteBackup: z.literal(1), sites: z.array(site) })
export type Site = {
  profile: { site: string }
  goal?: string
  work?: { id: string }[]
  studio?: { id: string }[]
}

// Only saved sites go in. AI connections and their keys are stored separately.
export const writeBackup = (sites: Site[]) => JSON.stringify({ fieldnoteBackup: 1, sites })
export function readBackup(raw: string) {
  try {
    return backup.parse(JSON.parse(raw)).sites
  } catch {
    throw Error('This file is not a Fieldnote backup or it is damaged. Nothing was changed.')
  }
}
// Restoring only adds. Anything already in this browser stays as it is.
export function mergeSites<T extends Site>(current: T[], incoming: T[]): T[] {
  const merged = [...current]
  for (const next of incoming) {
    const at = merged.findIndex((s) => s.profile.site === next.profile.site)
    if (at < 0) {
      merged.push(next)
      continue
    }
    const have = new Set((merged[at].work || []).map((w) => w && w.id))
    const added: { id: string }[] = []
    for (const w of next.work || []) {
      if (!w || typeof w.id !== 'string' || have.has(w.id)) continue
      have.add(w.id)
      added.push(w)
    }
    if (added.length) merged[at] = { ...merged[at], work: [...(merged[at].work || []), ...added] }
    // Studio project arrays on a saved site merge additively by id too. Existing items always win.
    const haveStudio = new Set(
      (merged[at].studio || []).map((s) => (s && typeof s.id === 'string' ? s.id : '')).filter(Boolean),
    )
    const addedStudio: { id: string }[] = []
    for (const s of next.studio || []) {
      if (!s || typeof s.id !== 'string' || !s.id || haveStudio.has(s.id)) continue
      haveStudio.add(s.id)
      addedStudio.push(s)
    }
    if (addedStudio.length)
      merged[at] = {
        ...merged[at],
        studio: [...(merged[at].studio || []), ...addedStudio],
      }
  }
  return merged
}
