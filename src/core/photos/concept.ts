import type { Brief, Profile, VerifiedFact } from '../types'
import { activeFacts, todayIso } from '../facts/facts'

export interface ConceptPromptInput {
  brief: Pick<Brief, 'title' | 'keyword' | 'focus' | 'visual'>
  profile: Pick<Profile, 'name' | 'tableName'>
  facts: VerifiedFact[]
  today?: string
}

export interface ConceptPromptPayload {
  task: string
  businessName: string
  visualBrief: string
  keyword: string
  approvedServices: string[]
  approvedAreas: string[]
  rules: string[]
}

export function buildConceptPrompt(input: ConceptPromptInput): ConceptPromptPayload {
  const today = input.today || todayIso()
  const active = activeFacts(input.facts, today)
  return {
    task: 'Create one text-free illustrative concept image for a local business post planning board.',
    businessName: input.profile.tableName || input.profile.name || '',
    visualBrief: input.brief.visual || input.brief.focus || input.brief.title || '',
    keyword: input.brief.keyword || '',
    approvedServices: active.filter((f) => f.kind === 'service').map((f) => f.value),
    approvedAreas: active.filter((f) => f.kind === 'service_area').map((f) => f.value),
    rules: [
      'Illustrative concept only. Do not depict or imply real staff, real customers, a real worksite or a completed repair.',
      'No text, letters, numbers, logos, watermarks, phone numbers, email addresses, websites, license plates, addresses or readable documents.',
      'Use only the approved services and areas listed here. Do not add prices, offers, certifications, brand names or claims.',
      'Make it suitable as a designer reference. The output will be labeled synthetic and excluded from strict export.',
    ],
  }
}

export function conceptPromptText(payload: ConceptPromptPayload): string {
  return [
    payload.task,
    'Business: ' + (payload.businessName || 'Local business'),
    'Visual brief: ' + (payload.visualBrief || 'Original local service photo concept'),
    'Keyword: ' + (payload.keyword || 'Not provided'),
    'Approved services: ' + (payload.approvedServices.join(', ') || 'None listed'),
    'Approved areas: ' + (payload.approvedAreas.join(', ') || 'None listed'),
    'Rules: ' + payload.rules.join(' '),
  ].join('\n')
}
