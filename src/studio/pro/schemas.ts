import { z } from 'zod'

// Zod v3 schemas used for validation in TypeScript.
export const slideItemSchema = z
  .object({
    heading: z.string(),
    point: z.string(),
    notes: z.string().optional(),
  })
  .passthrough()

export const deliverableMetaSchema = z
  .object({
    searchDescription: z.string().optional(),
    subtitle: z.string().optional(),
    greeting: z.string().optional(),
    category: z.string().optional(),
    magazine: z.string().optional(),
    caption: z.string().optional(),
    linkUrl: z.string().optional(),
    ctaType: z.string().optional(),
    ctaUrl: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    startTime: z.string().optional(),
    endTime: z.string().optional(),
    couponCode: z.string().optional(),
    termsConditions: z.string().optional(),
    redeemOnlineUrl: z.string().optional(),
    canonicalMode: z.enum(['canonical-import', 'adaptation', 'original']).optional(),
    canonicalUrl: z.string().optional(),
    canonicalSteps: z.array(z.string()).optional(),
    slides: z.array(slideItemSchema).optional(),
    availabilityNotice: z.string().optional(),
    tagsText: z.string().optional(),
    extra: z.string().optional(),
  })
  .passthrough()

// Strict shape after alias normalization. body and title must be non-empty.
export const aiDeliverableSchema = z
  .object({
    platformIndex: z.number().int().min(0).max(10),
    platform: z.string(),
    subtype: z.string(),
    label: z.string(),
    title: z.string().min(1),
    body: z.string().min(1),
    keyword: z.string(),
    secondaryKeywords: z.array(z.string()),
    angle: z.string(),
    canonicalUrl: z.string(),
    targetUrl: z.string(),
    tags: z.array(z.string()),
    meta: deliverableMetaSchema,
    factIds: z.array(z.string()),
    hypothesisNotes: z.array(z.string()),
  })
  .passthrough()

export const deliverableOuterSchema = z.object({
  deliverables: z.array(z.unknown()),
})

export const editorialReviewFindingSchema = z
  .object({
    severity: z.enum(['error', 'warning', 'info']),
    area: z.string().optional(),
    message: z.string().min(1),
    fix: z.string().min(1),
  })
  .passthrough()

export const editorialReviewSchema = z
  .object({
    score: z.number().min(0).max(100),
    summary: z.string(),
    findings: z.array(editorialReviewFindingSchema),
  })
  .passthrough()

export type ValidatedAiDeliverable = z.infer<typeof aiDeliverableSchema>
export type ValidatedEditorialReview = z.infer<typeof editorialReviewSchema>

// Hand-written Gemini-safe JSON Schemas (lowercase JSON Schema types, no $ref or format).
const str = (description?: string) => (description ? { type: 'string', description } : { type: 'string' })
const strArray = (minItems?: number, maxItems?: number) => ({
  type: 'array',
  items: str(),
  ...(minItems !== undefined ? { minItems } : {}),
  ...(maxItems !== undefined ? { maxItems } : {}),
})

const metaProperties: Record<string, unknown> = {
  searchDescription: str('Blogger search description or SlideShare description.'),
  subtitle: str('Substack or Medium subtitle.'),
  greeting: str('Substack publication greeting.'),
  category: str('SlideShare category such as Business or Design.'),
  magazine: str('Suggested Flipboard Magazine name.'),
  caption: str('Flipboard caption text.'),
  linkUrl: str('Approved https URL for bookmark, note or flip.'),
  ctaType: { type: 'string', enum: ['', 'LEARN_MORE', 'BOOK', 'ORDER', 'SHOP', 'SIGN_UP', 'CALL'] },
  ctaUrl: str('Approved https destination URL. Empty string when CTA type is CALL or not applicable.'),
  startDate: str('YYYY-MM-DD start date or empty string.'),
  endDate: str('YYYY-MM-DD end date or empty string.'),
  startTime: str('HH:mm start time in 24 hour format or empty string.'),
  endTime: str('HH:mm end time in 24 hour format or empty string.'),
  couponCode: str('Offer coupon code only when explicitly supplied.'),
  termsConditions: str('Offer terms only when explicitly supplied.'),
  redeemOnlineUrl: str('Offer online redemption URL only when explicitly supplied.'),
  canonicalMode: { type: 'string', enum: ['canonical-import', 'adaptation', 'original'] },
  canonicalUrl: str('External canonical URL for Medium canonical-import mode, else empty string.'),
  tagsText: str('Comma-separated tags or space-separated hashtags as appropriate for the platform.'),
  extra: str('Subtitle or description or Magazine name matching platform conventions.'),
}

export const DELIVERABLE_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    platformIndex: { type: 'integer', minimum: 0, maximum: 10 },
    platform: str(),
    subtype: str(),
    title: str(),
    body: str('Main plain text body or caption. No markdown bold or hash headings.'),
    keyword: str('Primary keyword for this piece.'),
    secondaryKeywords: strArray(),
    angle: str('How this channel angle differs from sibling deliverables.'),
    canonicalUrl: str('Canonical URL or empty string.'),
    targetUrl: str('Approved target URL or empty string.'),
    tags: strArray(),
    factIds: strArray(),
    notes: strArray(),
    meta: {
      type: 'object',
      properties: {
        ...metaProperties,
        slides: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              heading: str(),
              point: str(),
              notes: str(),
            },
            required: ['heading', 'point', 'notes'],
          },
        },
      },
    },
  },
  required: [
    'platformIndex',
    'platform',
    'subtype',
    'title',
    'body',
    'keyword',
    'secondaryKeywords',
    'angle',
    'canonicalUrl',
    'targetUrl',
    'tags',
    'factIds',
    'notes',
    'meta',
  ],
}

export const DELIVERABLE_BATCH_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    deliverables: {
      type: 'array',
      items: DELIVERABLE_JSON_SCHEMA,
    },
  },
  required: ['deliverables'],
}

export const EDITORIAL_REVIEW_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    score: { type: 'integer', minimum: 0, maximum: 100 },
    summary: str('Two or three sentence editorial summary.'),
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['error', 'warning', 'info'] },
          area: str(),
          message: str('Specific problem observed in the draft.'),
          fix: str('Concrete rewrite suggestion or exact fix.'),
        },
        required: ['severity', 'area', 'message', 'fix'],
      },
    },
  },
  required: ['score', 'summary', 'findings'],
}
