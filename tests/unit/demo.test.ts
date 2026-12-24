import { expect, test } from 'vitest'
import { createPlanner } from '../../src/core/planner/engine'
import type { Plan } from '../../src/core/types'
import data from '../../resources/demo/catalog.json'
import { buildSiteLibrary } from '../../src/features/profiles/library'
const starter: Plan = { ...data.INITIAL_PLAN_META, posts: data.STARTER_POSTS, used: {} }
const planner = createPlanner(data.LIBRARY, () => data.CLIENTS.demo, buildSiteLibrary)

test('demo calendar repeats deterministically over four Monday and Thursday pairs', () => {
  const month = () => planner.generateNewPlan('2027-06', new Set(), starter)
  const plan = month()
  expect(plan.posts).toEqual(month().posts)
  expect(plan.posts.map((p) => p.day)).toEqual(Array(4).fill(['Mon', 'Thu']).flat())
  expect(plan.startDate).toBe('2027-06-07')
  expect(plan.endDate).toBe('2027-07-01')
})
test('renewal protects used briefs and keeps the original calendar intact', () => {
  const original = structuredClone(starter)
  const plan = planner.generateNewPlan('2027-02', new Set([starter.posts[0].id]), starter)
  expect(plan.posts.filter((p) => p.carriedOver)).toHaveLength(1)
  const first = structuredClone(plan.posts[0])
  plan.used[first.id] = '2027-02-01T13:30:00Z'
  expect(planner.renewCurrentPlan(plan).plan.posts).toContainEqual(first)
  expect(starter).toEqual(original)
})
