import { describe, expect, test } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createPlanner } from '../../src/core/planner/engine'
import type { Plan, Profile } from '../../src/core/types'
import { buildSiteLibrary } from '../../src/features/profiles/library'

const ready = existsSync('GMB-Post-Planner_Winter-2026-27.html') && existsSync('private/catalog.json')
if (ready)
  describe('Private original planner regression tests', () => {
    const original = readFileSync('GMB-Post-Planner_Winter-2026-27.html', 'utf8')
    const src = original.split('<script>')[1].split('if (document.readyState')[0]
    const legacy = runInNewContext(
      src + 'return {generateNewPlan,makeStarterPlan,renewCurrentPlan,store,CLIENTS,LIBRARY};})();',
      { URL, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } },
      { timeout: 4000 },
    )
    const data = JSON.parse(readFileSync('private/catalog.json', 'utf8'))
    const engine = createPlanner(
      data.LIBRARY,
      (id: string): Profile => data.CLIENTS[id],
      buildSiteLibrary,
    )
    const starter: Plan = legacy.makeStarterPlan()
    test('preserves catalog and winter dates', () => {
      expect(data.CLIENTS).toEqual(legacy.CLIENTS)
      expect(data.LIBRARY).toEqual(legacy.LIBRARY)
      expect(data.STARTER_POSTS).toEqual(starter.posts)
      expect(engine.planProfileIds(starter)).toHaveLength(6)
      expect(new Set(Object.values<Profile>(data.CLIENTS).map((p) => p.name)).size).toBe(5)
      expect(starter.posts).toHaveLength(48)
      expect(starter.startDate).toBe('2026-12-28')
      expect(starter.endDate).toBe('2027-01-21')
    })
    test('all 576 generated records match including intent and season', () => {
      for (let m = 1; m <= 12; m++) {
        const key = '2027-' + String(m).padStart(2, '0')
        const plan = engine.generateNewPlan(key, new Set(), starter)
        expect(plan.posts).toHaveLength(48)
        expect(plan.posts).toEqual(legacy.generateNewPlan(key, new Set(), starter).posts)
        if (m === 6) expect(plan.endDate).toBe('2027-07-01')
      }
    })
    test('carryover and protected used posts during renewal', () => {
      const carry = new Set(
        engine
          .unusedGenericPosts(starter)
          .slice(0, 3)
          .map((p) => p.id),
      )
      const plan = engine.generateNewPlan('2027-02', carry, starter)
      const prior = legacy.generateNewPlan('2027-02', carry, starter)
      expect(plan.posts).toEqual(prior.posts)
      expect(plan.posts.filter((p) => p.carriedOver)).toHaveLength(3)
      const first = plan.posts[0]
      plan.used[first.id] = prior.used[first.id] = '2027-02-05T00:00:00Z'
      legacy.store.plans[prior.id] = prior
      legacy.store.currentPlanId = prior.id
      const next = engine.renewCurrentPlan(plan)
      expect(next.kept).toBe(1)
      expect(next.plan.posts).toContainEqual(first)
      expect(next.plan.posts).toEqual(legacy.renewCurrentPlan().plan.posts)
    })
  })
else test.skip('Owner regression tests require local original and private catalog', () => {})
