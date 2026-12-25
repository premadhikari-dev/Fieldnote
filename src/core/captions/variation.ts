import type { HistoryRow } from '../types'
import { dayDiff, normalizeForCompare, openingKey, stripKnownCities, words } from './text'

export interface VariationPostRef {
  id: string
  profileId: string
  title: string
  keyword: string
  variation: string
  used?: boolean
}

export interface VariationDraftRef {
  title: string
  body: string
  status?: string
}

export interface OtherLocationHistory {
  profileId: string
  label: string
  city: string
  rows: HistoryRow[]
}

export interface VariationInput {
  postId: string
  profileId: string
  draftTitle: string
  draftBody: string
  keyword: string
  variation: string
  planPosts: VariationPostRef[]
  planDrafts: Record<string, VariationDraftRef | undefined>
  history: HistoryRow[] | null
  otherLocations?: OtherLocationHistory[]
  ownCity?: string
  today: string
}

export interface VariationFinding {
  ruleId: string
  severity: 'correction' | 'review'
  message: string
  fix: string
}

export interface VariationResult {
  findings: VariationFinding[]
  historyLoaded: boolean
  checkedRows: number
  notes: string[]
}

function recent(rows: HistoryRow[], today: string, days: number): HistoryRow[] {
  return rows.filter((r) => {
    const diff = dayDiff(String(r.date || ''), today)
    return diff !== null && diff >= 0 && diff <= days
  })
}

function add(list: VariationFinding[], seen: Set<string>, item: VariationFinding) {
  const key = item.ruleId + '|' + item.message
  if (seen.has(key)) return
  seen.add(key)
  list.push(item)
}

export function checkVariation(input: VariationInput): VariationResult {
  const findings: VariationFinding[] = []
  const notes: string[] = []
  const seen = new Set<string>()
  const today = input.today
  const normTitle = normalizeForCompare(input.draftTitle || '')
  const normBody = normalizeForCompare(input.draftBody || '')
  const myOpening = openingKey(input.draftBody || '', 4)
  const myKeyword = normalizeForCompare(input.keyword || '')
  const myVariation = normalizeForCompare(input.variation || '')
  const historyLoaded = Array.isArray(input.history)
  const rows = historyLoaded ? input.history || [] : []
  const rows60 = recent(rows, today, 60)
  const rows30 = recent(rows, today, 30)

  if (!historyLoaded) {
    notes.push('History not loaded. Repeat checks cover current drafts and used marks only.')
  } else if (!rows.length) {
    notes.push('Workbook loaded but it has no history rows yet.')
    notes.push('Repeat checks cover current drafts and used marks only.')
  } else if (!rows60.length) {
    notes.push('Workbook loaded. No history rows fall within the last 60 days.')
  }

  for (const row of rows60) {
    const rTitle = normalizeForCompare(row.title || '')
    const rBody = normalizeForCompare(row.caption || '')
    if (normTitle && rTitle && normTitle === rTitle) {
      add(findings, seen, {
        ruleId: 'VAR-60-TITLE',
        severity: 'correction',
        message:
          'The same title was published for this location on ' + (row.date || 'a recent date') + '.',
        fix: 'Write a new title and a fresh angle. A changed month or one synonym is not enough.',
      })
    }
    if (normBody.length >= 30 && rBody && normBody === rBody) {
      add(findings, seen, {
        ruleId: 'VAR-60-CAPTION',
        severity: 'correction',
        message:
          'The same caption was published for this location on ' + (row.date || 'a recent date') + '.',
        fix: 'Rewrite the caption around a different approved fact or customer question.',
      })
    }
  }

  for (const row of rows30) {
    const rOpening = openingKey(row.caption || '', 4)
    if (myOpening && words(myOpening).length >= 3 && rOpening && myOpening === rOpening) {
      const rBody = normalizeForCompare(row.caption || '')
      if (!(normBody.length >= 30 && normBody === rBody)) {
        add(findings, seen, {
          ruleId: 'VAR-30-OPENING',
          severity: 'review',
          message:
            'A recent post from ' + (row.date || 'this month') + ' starts with the same opening words.',
          fix: 'Try another opening or lead with a different approved detail.',
        })
      }
    }
    const rKeyword = normalizeForCompare(row.keyword || '')
    if (myKeyword && rKeyword && myKeyword === rKeyword) {
      add(findings, seen, {
        ruleId: 'VAR-30-KEYWORD',
        severity: 'review',
        message:
          'The focus keyword was already used for this location on ' +
          (row.date || 'a recent date') +
          '.',
        fix: 'Use another angle or wait until the 30-day window has passed.',
      })
    }
  }

  for (const post of input.planPosts) {
    if (post.profileId !== input.profileId || post.id === input.postId) continue
    const otherKeyword = normalizeForCompare(post.keyword || '')
    const otherVariation = normalizeForCompare(post.variation || '')
    if (myKeyword && otherKeyword && myKeyword === otherKeyword && myVariation === otherVariation) {
      add(findings, seen, {
        ruleId: 'VAR-BATCH-ANGLE',
        severity: 'review',
        message:
          (post.used ? 'A used post' : 'Another post') +
          ' in this plan uses the same angle and keyword: "' +
          (post.title || 'Untitled post') +
          '".',
        fix: 'Change the angle on one draft or choose a different approved fact before approving both.',
      })
    }
    const draft = input.planDrafts[post.id]
    if (!draft) continue
    const oTitle = normalizeForCompare(draft.title || '')
    const oBody = normalizeForCompare(draft.body || '')
    if (
      (normTitle && oTitle && normTitle === oTitle) ||
      (normBody.length >= 30 && oBody && normBody === oBody)
    ) {
      add(findings, seen, {
        ruleId: 'VAR-BATCH-DUPLICATE',
        severity: 'correction',
        message: 'Another draft in this plan repeats the same title or caption.',
        fix: 'Give each post its own opening, approved detail and next step.',
      })
      continue
    }
    const oOpening = openingKey(draft.body || '', 4)
    if (myOpening && words(myOpening).length >= 3 && oOpening && myOpening === oOpening) {
      add(findings, seen, {
        ruleId: 'VAR-BATCH-OPENING',
        severity: 'review',
        message: 'Another draft in this plan starts with the same opening words.',
        fix: 'Use Try another opening on one draft so the two posts read differently.',
      })
    }
  }

  const otherLocations = input.otherLocations || []
  if (otherLocations.length) {
    const cities = [input.ownCity || ''].concat(otherLocations.map((o) => o.city || ''))
    const scrubbedTitle = stripKnownCities(input.draftTitle || '', cities)
    const scrubbedBody = stripKnownCities(input.draftBody || '', cities)
    const scrubbedOpening = openingKey(scrubbedBody, 4)
    for (const other of otherLocations) {
      if (other.profileId === input.profileId) continue
      const otherRows = recent(other.rows || [], today, 60)
      for (const row of otherRows) {
        const oTitle = stripKnownCities(row.title || '', cities)
        const oBody = stripKnownCities(row.caption || '', cities)
        if (scrubbedTitle && oTitle && scrubbedTitle === oTitle) {
          add(findings, seen, {
            ruleId: 'VAR-SISTER-TITLE',
            severity: 'review',
            message:
              'A recent title for ' + other.label + ' matches this title after removing city names.',
            fix: 'Add a detail specific to this location from an approved fact.',
          })
        }
        const bodyWords = words(scrubbedBody).length
        if (bodyWords >= 6 && oBody && scrubbedBody === oBody) {
          add(findings, seen, {
            ruleId: 'VAR-SISTER-CAPTION',
            severity: 'review',
            message:
              'A recent caption for ' + other.label + ' matches this caption after removing city names.',
            fix: 'Use an approved fact that is specific to this location, not a city name swap.',
          })
          continue
        }
        const oOpening = openingKey(oBody, 4)
        if (
          scrubbedOpening &&
          words(scrubbedOpening).length >= 3 &&
          oOpening &&
          scrubbedOpening === oOpening
        ) {
          add(findings, seen, {
            ruleId: 'VAR-SISTER-OPENING',
            severity: 'review',
            message:
              'A recent post for ' +
              other.label +
              ' starts with the same opening after removing city names.',
            fix: 'Try another opening and add a detail specific to this location.',
          })
        }
      }
    }
  }

  return {
    findings,
    historyLoaded,
    checkedRows: rows60.length,
    notes,
  }
}
