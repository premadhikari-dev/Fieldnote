import type { Campaign, Deliverable, StudioProject } from './types'
import { engineFor } from './platform-engines'
import { splitSections } from './editing'
import { escapeHtml, nowIso } from './util'

function slugify(text: string, fallback = 'content'): string {
  const s = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return s || fallback
}

export function projectFileSlug(d: Deliverable): string {
  return slugify(`${d.platform}-${d.subtype}-${d.keyword || d.title}`, 'draft')
}

export function exportFilename(prefix: string, ext: string, date = new Date()): string {
  const day = date.toISOString().slice(0, 10)
  return `fieldnote-${slugify(prefix)}-${day}.${ext.replace(/^\./, '')}`
}

// Markdown bundle for manual review and copy-paste. Never published automatically.
export function exportProjectsMarkdown(projects: StudioProject[]): string {
  const lines: string[] = [
    '# Fieldnote Studio content bundle',
    '',
    `Exported: ${nowIso()}`,
    '',
    'Manual publishing checklist: review facts and platform fields, paste into each platform yourself, and disclose AI assistance where the platform asks for it. Studio never publishes on your behalf.',
    '',
  ]
  if (!projects.length) lines.push('No projects in this export.', '')
  for (const p of projects) {
    const d = p.deliverable
    const engine = engineFor(d.platformIndex)
    lines.push('---', '', `## ${engine.label}: ${d.title}`, '')
    lines.push(`- Platform: ${engine.label} (format ${d.platformIndex})`)
    lines.push(`- Subtype: ${d.subtype}`)
    lines.push(`- Approval status: ${p.approval}`)
    lines.push(`- Planning status: ${p.planning}${p.plannedDate ? ' on ' + p.plannedDate : ''}`)
    if (d.keyword) lines.push(`- Primary keyword: ${d.keyword}`)
    if (d.secondaryKeywords.length) lines.push(`- Secondary keywords: ${d.secondaryKeywords.join(', ')}`)
    if (d.targetUrl) lines.push(`- Target URL: ${d.targetUrl}`)
    if (d.canonicalUrl) lines.push(`- Canonical URL: ${d.canonicalUrl}`)
    if (d.tags.length) lines.push(`- Tags: ${d.tags.join(', ')}`)
    if (d.angle) lines.push(`- Angle: ${d.angle}`)
    lines.push('', '### Copy', '', d.body.trim(), '')

    if (d.meta.subtitle) lines.push(`Subtitle: ${d.meta.subtitle}`, '')
    if (d.meta.searchDescription) lines.push(`Search description: ${d.meta.searchDescription}`, '')
    if (d.meta.caption) lines.push(`Caption: ${d.meta.caption}`, '')
    if (d.meta.magazine) lines.push(`Magazine: ${d.meta.magazine}`, '')
    if (d.meta.linkUrl) lines.push(`Link URL: ${d.meta.linkUrl}`, '')
    if (d.meta.greeting) lines.push(`Greeting: ${d.meta.greeting}`, '')
    if (d.meta.category) lines.push(`Category: ${d.meta.category}`, '')
    if (d.meta.ctaType) lines.push(`CTA: ${d.meta.ctaType}${d.meta.ctaUrl ? ' -> ' + d.meta.ctaUrl : ''}`, '')
    if (d.meta.startDate)
      lines.push(
        `Schedule: ${d.meta.startDate}${d.meta.startTime ? ' ' + d.meta.startTime : ''}${
          d.meta.endDate || d.meta.endTime
            ? ' to ' + (d.meta.endDate || '') + (d.meta.endTime ? ' ' + d.meta.endTime : '')
            : ''
        }`,
        '',
      )
    if (d.meta.couponCode) lines.push(`Coupon code: ${d.meta.couponCode}`, '')
    if (d.meta.termsConditions) lines.push(`Terms: ${d.meta.termsConditions}`, '')
    if (d.meta.canonicalMode) lines.push(`Medium canonical mode: ${d.meta.canonicalMode}`, '')
    if (Array.isArray(d.meta.canonicalSteps) && d.meta.canonicalSteps.length) {
      lines.push('Canonical import steps:', '')
      for (const s of d.meta.canonicalSteps) lines.push(`1. ${s}`)
      lines.push('')
    }
    if (Array.isArray(d.meta.slides) && d.meta.slides.length) {
      lines.push('Slides (build these in your slide tool and upload manually):', '')
      d.meta.slides.forEach((s, i) => {
        lines.push(`${i + 1}. ${s.heading}: ${s.point}`)
        if (s.notes) lines.push(`   Speaker note: ${s.notes}`)
      })
      lines.push('')
    }
    if (d.meta.availabilityNotice) lines.push(`Availability notice: ${d.meta.availabilityNotice}`, '')
    if (d.meta.extra && d.platformIndex === 9) lines.push(`Deck notes: ${d.meta.extra}`, '')
    if (d.hypothesisNotes.length) {
      lines.push('Editor and provenance notes:', '')
      for (const n of d.hypothesisNotes) lines.push(`- ${n}`)
      lines.push('')
    }
    if (d.editorialReview) {
      lines.push(
        `Last AI editorial review (${d.editorialReview.at}, ${d.editorialReview.model}): ${d.editorialReview.score}/100. ${d.editorialReview.summary}`,
        '',
      )
    }
  }
  return lines.join('\n')
}

export function exportProjectsJson(
  projects: StudioProject[],
  extra: { businessName?: string; briefs?: unknown[]; campaigns?: Campaign[] } = {},
): string {
  return JSON.stringify(
    {
      fieldnoteStudioExport: 1,
      exportedAt: nowIso(),
      businessName: extra.businessName || '',
      note: 'Drafts and planning markers only. No API keys are included. Publishing stays manual on every platform.',
      campaigns: extra.campaigns || [],
      briefs: extra.briefs || [],
      projects,
    },
    null,
    2,
  )
}

// RFC 4180 CSV: CRLF line endings, every field quoted, internal quotes doubled.
export function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value)
  return '"' + s.replace(/"/g, '""') + '"'
}

export function exportContentPlanCsv(
  projects: StudioProject[],
  campaigns: Campaign[] = [],
): string {
  const campaignName = new Map(campaigns.map((c) => [c.id, c.name]))
  const rows: unknown[][] = [
    [
      'Project ID',
      'Campaign',
      'Platform',
      'Format Index',
      'Subtype',
      'Title',
      'Primary Keyword',
      'Secondary Keywords',
      'Approval Status',
      'Planning Status',
      'Planned Date',
      'Marked Posted At',
      'Target URL',
      'Canonical URL',
      'Quality Score',
      'Quality Gate',
      'Updated At',
    ],
  ]
  for (const p of projects) {
    const d = p.deliverable
    rows.push([
      p.id,
      (p.campaignId && campaignName.get(p.campaignId)) || '',
      engineFor(d.platformIndex).label,
      d.platformIndex,
      d.subtype,
      d.title,
      d.keyword,
      d.secondaryKeywords.join(', '),
      p.approval,
      p.planning,
      p.plannedDate || '',
      p.markedPostedAt || '',
      d.targetUrl || '',
      d.canonicalUrl || '',
      typeof p.quality?.score === 'number' ? p.quality.score : '',
      p.quality?.gate || '',
      p.updatedAt,
    ])
  }
  return '\uFEFF' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n') + '\r\n'
}

// RFC 5545 TEXT escaping. Semicolons and commas are escaped in the ICS file content only.
export function icsEscape(value: string): string {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

// RFC 5545 line folding at 75 octets (using conservative 74 ASCII/UTF-8-safe boundary slices).
export function icsFoldLine(line: string): string {
  const out: string[] = []
  let rest = line
  while (rest.length > 74) {
    let cut = 74
    const code = rest.charCodeAt(cut - 1)
    if (code >= 0xd800 && code <= 0xdbff) cut--
    out.push(rest.slice(0, cut))
    rest = ' ' + rest.slice(cut)
  }
  out.push(rest)
  return out.join('\r\n')
}

function toIcsDateCompact(isoDate: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (Number.isNaN(dt.getTime())) return null
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(
    dt.getUTCDate(),
  ).padStart(2, '0')}`
}

function addDaysIsoCompact(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(
    dt.getUTCDate(),
  ).padStart(2, '0')}`
}

function icsStamp(date: Date): string {
  return (
    date
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z') || '20260101T000000Z'
  )
}

export function exportCalendarIcs(
  projects: StudioProject[],
  options: { now?: Date; includeAllWithDate?: boolean } = {},
): { ics: string; eventCount: number } {
  const now = options.now || new Date()
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Fieldnote//Studio Pro Content Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    icsFoldLine('X-WR-CALNAME:' + icsEscape('Fieldnote content reminders (manual posting)')),
  ]
  let eventCount = 0
  for (const p of projects) {
    const planned = p.plannedDate || ''
    const start = toIcsDateCompact(planned)
    if (!start) continue
    if (options.includeAllWithDate === false && p.planning !== 'scheduled') continue
    const end = addDaysIsoCompact(planned, 1)
    const engine = engineFor(p.deliverable.platformIndex)
    const desc = [
      `Platform: ${engine.label} (${p.deliverable.subtype})`,
      `Approval status: ${p.approval}`,
      `Planning status: ${p.planning}`,
      p.deliverable.targetUrl ? `Target URL: ${p.deliverable.targetUrl}` : '',
      'Reminder only. Publish manually on the platform after review. Studio never posts automatically.',
    ]
      .filter(Boolean)
      .join('\n')
    lines.push('BEGIN:VEVENT')
    lines.push('UID:' + icsEscape(p.id) + '@fieldnote.local')
    lines.push('DTSTAMP:' + icsStamp(now))
    lines.push('DTSTART;VALUE=DATE:' + start)
    lines.push('DTEND;VALUE=DATE:' + end)
    lines.push(icsFoldLine('SUMMARY:' + icsEscape(`${engine.label} - ${p.title}`)))
    lines.push(icsFoldLine('DESCRIPTION:' + icsEscape(desc)))
    lines.push('STATUS:TENTATIVE')
    lines.push('TRANSP:TRANSPARENT')
    lines.push('END:VEVENT')
    eventCount++
  }
  lines.push('END:VCALENDAR')
  return { ics: lines.join('\r\n') + '\r\n', eventCount }
}

interface SlideView {
  heading: string
  point: string
  notes?: string
}

function slidesForDeck(d: Deliverable): SlideView[] {
  if (Array.isArray(d.meta.slides) && d.meta.slides.length) {
    return d.meta.slides.map((s) => ({ heading: s.heading, point: s.point, ...(s.notes ? { notes: s.notes } : {}) }))
  }
  const sections = splitSections(d.body)
  const out: SlideView[] = [{ heading: d.title, point: sections[0]?.text || d.body.slice(0, 600) }]
  for (const s of sections.slice(1)) {
    out.push({ heading: s.heading || 'Key point', point: s.text })
  }
  return out.slice(0, 60)
}

// Self-contained, offline print-ready HTML. Inline CSS only, no external fonts, images, scripts or links to load.
export function exportDeckHtml(d: Deliverable): string {
  const slides = slidesForDeck(d)
  const platformLabel = engineFor(d.platformIndex).label
  const cards = slides
    .map(
      (s, i) => `<section class="slide" aria-label="Slide ${i + 1}">
  <div class="slide-num">${i + 1} / ${slides.length}</div>
  <h2>${escapeHtml(s.heading)}</h2>
  <p>${escapeHtml(s.point).replace(/\n/g, '<br />')}</p>
  ${s.notes ? `<p class="speaker">Speaker note (remove before sharing if not needed): ${escapeHtml(s.notes)}</p>` : ''}
</section>`,
    )
    .join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(d.title)} - ${escapeHtml(platformLabel)} deck</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px; background: #f2f5f1; color: #173229; font-family: system-ui, -apple-system, Segoe UI, sans-serif; line-height: 1.5; }
  header.doc { max-width: 1000px; margin: 0 auto 20px; }
  .noprint { background: #fff; border: 1px solid #c7d6cc; border-radius: 10px; padding: 14px 18px; font-size: 14px; }
  .deck { max-width: 1000px; margin: 0 auto; display: grid; gap: 20px; }
  .slide { background: #fff; border: 1px solid #c7d6cc; border-radius: 14px; padding: 40px 44px; min-height: 340px; break-inside: avoid; page-break-inside: avoid; display: flex; flex-direction: column; justify-content: center; position: relative; }
  .slide h2 { font-size: 28px; margin: 0 0 16px; color: #14533f; line-height: 1.25; }
  .slide p { font-size: 20px; margin: 0 0 12px; }
  .slide-num { position: absolute; top: 14px; right: 20px; font-size: 12px; color: #5a7267; }
  .speaker { font-size: 12px !important; color: #5a7267; border-top: 1px dashed #c7d6cc; padding-top: 10px; margin-top: 16px !important; }
  @page { size: landscape; margin: 12mm; }
  @media print {
    body { background: #fff; padding: 0; }
    .noprint { display: none !important; }
    .deck { display: block; max-width: none; }
    .slide { border: none; border-radius: 0; min-height: 80vh; padding: 18mm; page-break-after: always; break-after: page; box-shadow: none; }
  }
</style>
</head>
<body>
<header class="doc">
  <h1>${escapeHtml(d.title)}</h1>
  <p>${escapeHtml(platformLabel)} (${escapeHtml(d.subtype)}) | Keyword: ${escapeHtml(d.keyword || 'none set')}</p>
  <div class="noprint">
    <strong>Offline print-to-PDF steps:</strong> Press Ctrl+P (or Cmd+P on Mac), choose <em>Save as PDF</em> as the destination, and set paper orientation to Landscape. Nothing is uploaded and no external assets are loaded. For SlideShare or LinkedIn, you can also build slides from this outline in your presentation app and upload the resulting file manually.
  </div>
</header>
<main class="deck">
${cards}
</main>
</body>
</html>
`
}

export function exportPlainHtml(d: Deliverable): string {
  const sections = splitSections(d.body)
  const bodyHtml = sections
    .map((s) => {
      const heading =
        s.heading && s.part !== 'intro' ? `<h2>${escapeHtml(s.heading)}</h2>` : ''
      const paras = (s.heading && s.part !== 'intro' ? s.text.slice(s.heading.length).trim() : s.text)
        .split(/\n{2,}/)
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br />')}</p>`)
        .join('\n')
      return `${heading}\n${paras}`
    })
    .join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(d.title)}</title>
<style>
body { max-width: 760px; margin: 40px auto; padding: 0 20px; font-family: Georgia, serif; color: #1b2d26; line-height: 1.65; }
.meta { font-family: system-ui, sans-serif; font-size: 13px; color: #52685e; border-bottom: 1px solid #d5e0d8; padding-bottom: 12px; margin-bottom: 24px; }
h2 { font-size: 22px; margin-top: 28px; }
</style>
</head>
<body>
<article>
<h1>${escapeHtml(d.title)}</h1>
<div class="meta">${escapeHtml(engineFor(d.platformIndex).label)} | ${escapeHtml(d.subtype)} | Keyword: ${escapeHtml(d.keyword || '')}${d.targetUrl ? ' | ' + escapeHtml(d.targetUrl) : ''}</div>
${bodyHtml}
</article>
</body>
</html>
`
}
