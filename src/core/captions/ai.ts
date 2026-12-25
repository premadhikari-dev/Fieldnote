import { z } from 'zod'
import type { Brief, Profile, VerifiedFact } from '../types'
import { activeFacts, todayIso } from '../facts/facts'
import { evidenceFindings } from './policy'

export const aiDraftSchema = z.object({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(20).max(3000),
  factIds: z.array(z.string().trim().min(1)).min(1).max(20),
  visualBrief: z.string().max(500).optional().default(''),
  missingFacts: z.array(z.string().max(200)).max(10).optional().default([]),
})

export type AiDraft = z.infer<typeof aiDraftSchema>

export function parseAiDraft(raw: unknown): { ok: true; draft: AiDraft } | { ok: false; error: string } {
  const parsed = aiDraftSchema.safeParse(raw)
  if (!parsed.success)
    return { ok: false, error: 'AI response did not match the required draft fields.' }
  return { ok: true, draft: parsed.data }
}

export interface AiPayloadInput {
  brief: Partial<Brief> & { title: string; keyword: string; cta: string }
  profile: Pick<Profile, 'name' | 'tableName'>
  facts: VerifiedFact[]
  recentOpenings?: string[]
  today?: string
}

export function buildAiPayload(input: AiPayloadInput) {
  const today = input.today || todayIso()
  const active = activeFacts(input.facts, today)
  const brief = input.brief
  return {
    task: 'Write one Google Business Profile Update caption from the approved facts only. Return JSON with title, body, factIds, visualBrief and missingFacts.',
    rules: [
      'Use only the approvedFacts list for every claim, number, price, offer, credential, service area and link.',
      'Do not invent prices, URLs, certifications, service areas, offers, reviews, guarantees or customer counts.',
      'Keep the title one complete sentence with no dashes, colons or semicolons.',
      'Write two to four short paragraphs. Do not put phone numbers, email addresses or social handles in the caption.',
      'List every fact id you used in factIds. If a needed detail is missing, leave it out and add a plain note to missingFacts.',
    ],
    businessName: input.profile.tableName || input.profile.name || '',
    brief: {
      title: brief.title,
      keyword: brief.keyword,
      secondary: brief.secondary || [],
      variation: brief.variation || '',
      intent: brief.intent || '',
      recurrence: brief.recurrence || '',
      focus: brief.focus || '',
      angle: brief.angle || '',
      targetLabel: brief.targetLabel || '',
      targetUrl: brief.targetUrl || '',
      cta: brief.cta,
      ctaUrl: brief.ctaUrl || null,
      visual: brief.visual || '',
    },
    approvedFacts: active.map((f) => ({
      id: f.id,
      kind: f.kind,
      label: f.label || '',
      value: f.value,
      url: f.url || '',
      expiresAt: f.expiresAt || '',
    })),
    recentOpenings: (input.recentOpenings || []).slice(0, 6).map((s) => String(s).slice(0, 160)),
  }
}

export function aiDraftEvidenceErrors(
  ai: AiDraft,
  facts: VerifiedFact[],
  today: string = todayIso(),
): string[] {
  const errors: string[] = []
  const active = activeFacts(facts, today)
  const byId = new Map(active.map((f) => [f.id, f]))
  if (!ai.factIds.length) errors.push('No approved fact was cited.')
  for (const id of ai.factIds) {
    if (!byId.has(id)) errors.push('Unknown or unapproved fact id: ' + id)
  }
  if (ai.missingFacts && ai.missingFacts.length) errors.push('AI reported missing evidence.')
  const combined = ai.title + '\n' + ai.body
  const evidence = evidenceFindings(combined, facts, today).filter((f) => f.severity === 'correction')
  for (const f of evidence) errors.push(f.ruleId + ': ' + f.message)
  return errors
}
