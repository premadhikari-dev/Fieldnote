import type { Store, Plan } from '../../core/types'
import { external, isoDay } from '../../core/history/matching'
const obj = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x)
function check(ok: unknown, message = 'Unrecognized or damaged plan backup.'): asserts ok {
  if (!ok) throw Error(message)
}
const safeId = (id: string) => typeof id === 'string' && /^[\w-]+$/.test(id) && !(id in Object.prototype)
function marks(used: Plan['used'], plan: Plan) {
  check(obj(used))
  for (const [id, date] of Object.entries(used)) {
    check(
      plan.posts.some((p) => p.id === id) &&
        typeof date === 'string' &&
        Number.isFinite(Date.parse(date)),
      'Unknown post or invalid timestamp in used marks.',
    )
  }
}
export function previewBackup(text: string, current: Store, starter: Plan, builtins: string[]) {
  const data = JSON.parse(text, (k, v) => {
    check(!['__proto__', 'prototype', 'constructor'].includes(k))
    if (v && /^(url|targetUrl|ctaUrl|analysisUrl)$/i.test(k))
      check(typeof v === 'string' && external(v), 'Invalid web link in plan backup.')
    return v
  })
  check(obj(data))
  const incoming: Store =
    data.workspace ??
    (data.legacy ? { currentPlanId: starter.id, plans: { [starter.id]: starter }, profiles: {} } : data)
  incoming.profiles ??= {}
  check(
    obj(incoming.plans) &&
      obj(incoming.profiles) &&
      safeId(incoming.currentPlanId) &&
      incoming.plans[incoming.currentPlanId],
  )
  if (data.legacy && !data.workspace) {
    const plan = incoming.plans[starter.id] ?? starter
    marks(data.legacy, plan)
    plan.used = { ...data.legacy }
  }
  const next = structuredClone(current)
  let count = 0,
    profiles = 0,
    addedMarks = 0
  const conflicts: string[] = []
  for (const [id, p] of Object.entries(incoming.profiles)) {
    check(
      safeId(id) &&
        !builtins.includes(id) &&
        obj(p) &&
        typeof p.name === 'string' &&
        p.name.trim() &&
        obj(p.analysis),
    )
    for (const color of [p.color, p.soft, p.ring])
      check(typeof color === 'string' && /^(#[a-f\d]{3,8}|rgba?\([\d.,\s]+\))$/i.test(color))
    if (next.profiles[id]) {
      if (JSON.stringify(next.profiles[id]) !== JSON.stringify(p)) conflicts.push('profile ' + id)
    } else {
      next.profiles[id] = p
      profiles++
    }
  }
  for (const [id, plan] of Object.entries(incoming.plans)) {
    check(
      safeId(id) &&
        id === plan.id &&
        Array.isArray(plan.posts) &&
        plan.posts.length > 0 &&
        isoDay(plan.startDate) &&
        isoDay(plan.endDate) &&
        typeof plan.label === 'string',
    )
    check(/^\d{4}-(0[1-9]|1[0-2])$/.test(plan.monthKey) && typeof plan.shortLabel === 'string')
    check(new Set(plan.posts.map((p) => p.id)).size === plan.posts.length)
    for (const p of plan.posts) {
      check(
        safeId(p.id) &&
          safeId(p.profileId) &&
          isoDay(p.date) &&
          typeof p.title === 'string' &&
          Array.isArray(p.secondary) &&
          typeof p.keyword === 'string',
      )
      check(
        builtins.includes(p.profileId) || Object.hasOwn(next.profiles, p.profileId),
        'This backup requires a matching planner edition.',
      )
      check(
        [
          p.title,
          p.focus,
          p.trust,
          p.angle,
          p.visual,
          p.intent,
          p.variation,
          p.recurrence,
          p.targetLabel,
          ...p.secondary,
        ].every((v) => typeof v === 'string'),
      )
      check(
        ['Call now', 'Learn more', 'Book', 'Sign up'].includes(p.cta) &&
          typeof p.targetUrl === 'string' &&
          external(p.targetUrl),
      )
    }
    marks(plan.used, plan)
    const prior = next.plans[id]
    if (!prior) {
      next.plans[id] = plan
      count++
      continue
    }
    if (JSON.stringify(prior.posts) !== JSON.stringify(plan.posts)) {
      if (
        id === starter.id &&
        JSON.stringify(prior.posts) === JSON.stringify(starter.posts) &&
        !Object.keys(prior.used).length
      ) {
        next.plans[id] = plan
        count++
      } else conflicts.push('plan ' + id)
      continue
    }
    for (const [post, at] of Object.entries(plan.used)) {
      if (prior.used[post] && prior.used[post] !== at) conflicts.push('used mark ' + post)
      else if (!prior.used[post]) {
        prior.used[post] = at
        addedMarks++
      }
    }
  }
  next.currentPlanId = incoming.currentPlanId
  const total = Object.values(incoming.plans).reduce((sum, p) => sum + Object.keys(p.used).length, 0)
  const preview =
    Object.keys(incoming.plans).length +
    ' plans, ' +
    Object.keys(incoming.profiles).length +
    ' custom profiles, ' +
    total +
    ' used marks.\n' +
    count +
    ' new or restored plans, ' +
    profiles +
    ' new profiles and ' +
    addedMarks +
    ' marks merged into existing plans.'
  return { next, preview, conflicts }
}
