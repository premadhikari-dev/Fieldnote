import type { Plan, Profile, Brief, Blueprint, Library } from '../types'
import { buildSlots, parseMonthKey, monthNameOf, seasonForMonth, parseLocalDate } from './dates'
import { seededShuffle, seedFor } from './random'
type Slot = Pick<Brief, 'week' | 'date' | 'day'>
type Item = { kind: 'bp'; bp: Blueprint } | { kind: 'carry'; post: Brief }
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export function createPlanner(
  LIBRARY: Record<string, Library>,
  getProfile: (id: string) => Profile,
  buildSiteLibrary: (profile: Profile, season: string) => Library,
) {
  const PROFILE_ORDER = Object.keys(LIBRARY)
  function planProfileIds(plan: Plan) {
    const ids: string[] = []
    if (!plan || !plan.posts) return ids
    plan.posts.forEach(function (p) {
      if (p.profileId && ids.indexOf(p.profileId) === -1) ids.push(p.profileId)
    })
    return ids
  }

  function profileSortIndex(pid: string) {
    const i = PROFILE_ORDER.indexOf(pid)
    return i === -1 ? 999 : i
  }

  function clonePost(p: Brief): Brief {
    return JSON.parse(JSON.stringify(p))
  }

  function sortPlanPosts(posts: Brief[]) {
    return posts.slice().sort(function (a, b) {
      if (a.week !== b.week) return a.week - b.week
      if (a.date !== b.date) return a.date < b.date ? -1 : 1
      return profileSortIndex(a.profileId) - profileSortIndex(b.profileId)
    })
  }

  function unusedGenericPosts(plan: Plan) {
    if (!plan) return []
    return sortPlanPosts(plan.posts).filter(function (p) {
      return p.recurrence === 'Generic' && !plan.used[p.id]
    })
  }

  function replaceTokens(text: string, slot: Slot) {
    const d = parseLocalDate(slot.date)
    const month = d.getMonth() + 1
    const year = d.getFullYear()
    const mName = monthNameOf(month)
    const sName = seasonForMonth(month)
    return String(text)
      .replace(/\{Month\}/g, mName)
      .replace(/\{month\}/g, mName.toLowerCase())
      .replace(/\{Season\}/g, sName)
      .replace(/\{season\}/g, sName)
      .replace(/\{Year\}/g, String(year))
  }

  function instantiateBlueprint(pid: string, bp: Blueprint, slot: Slot) {
    const d = parseLocalDate(slot.date)
    const month = d.getMonth() + 1
    const slotSeason = seasonForMonth(month)
    return {
      id: '',
      profileId: pid,
      ...slot,
      key: bp.key,
      variation: bp.variation,
      intent: bp.intent,
      recurrence: bp.recurrence,
      tag: bp.recurrence === 'Seasonal' ? capitalize(slotSeason) + ' Seasonal' : 'Evergreen',
      title: replaceTokens(bp.title, slot),
      keyword: replaceTokens(bp.keyword, slot),
      secondary: bp.secondary.map(function (s) {
        return replaceTokens(s, slot)
      }),
      focus: replaceTokens(bp.focus, slot),
      trust: replaceTokens(bp.trust, slot),
      angle: replaceTokens(bp.angle, slot),
      visual: replaceTokens(bp.visual, slot),
      targetLabel: bp.targetLabel,
      targetUrl: bp.targetUrl,
      cta: bp.cta,
      ctaUrl: bp.ctaUrl,
      blueprintKey: bp.key,
      carriedOver: false,
    }
  }

  function cloneCarryover(post: Brief, sourcePlan: Plan) {
    const out = clonePost(post)
    out.recurrence = 'Generic'
    out.carriedOver = true
    out.carriedFromPlanId = sourcePlan.id
    out.carriedFromLabel = sourcePlan.label
    out.carriedFromDate = post.date
    out.blueprintKey = post.blueprintKey || null
    return out
  }

  function libraryForProfile(pid: string, season: string): Library {
    if (LIBRARY[pid]) return LIBRARY[pid]
    const profile = getProfile(pid)
    if (profile && profile.analysis) return buildSiteLibrary(profile, season)
    return { generic: [], seasonal: {} }
  }

  function targetPlanId(monthKey: string, pids: string[]) {
    const ids = pids && pids.length ? pids : []
    if (ids.length === 1 && !LIBRARY[ids[0]])
      return 'site-' + ids[0].replace(/^site_/, '') + '-' + monthKey
    return monthKey
  }

  function pickSeasonal(
    lib: Library,
    count: number,
    season: string,
    excludeKeys: Set<string | null | undefined>,
    seed: number,
    avoidKeys: Set<string | null | undefined>,
    existingIntents: string[],
    existingVariations: string[],
  ) {
    if (count <= 0) return []
    const pool = (lib.seasonal[season] || []).filter(function (b) {
      return !excludeKeys.has(b.key)
    })
    if (!pool.length) return []
    const preferred = pool.filter(function (b) {
      return !avoidKeys.has(b.key)
    })
    const avoided = pool.filter(function (b) {
      return avoidKeys.has(b.key)
    })
    const ordered = seededShuffle(preferred, seed).concat(seededShuffle(avoided, seed + 101))
    // If only one or two seasonal posts are needed, pick the Event post first so every mix keeps an Event intent.
    const withEventFirst = ordered
      .filter(function (b) {
        return b.intent === 'Event'
      })
      .concat(
        ordered.filter(function (b) {
          return b.intent !== 'Event'
        }),
      )
    return withEventFirst.slice(0, count)
  }

  function pickGeneric(
    lib: Library,
    count: number,
    excludeKeys: Set<string | null | undefined>,
    seed: number,
    avoidKeys: Set<string | null | undefined>,
    existingIntents: string[],
    existingVariations: string[],
  ) {
    if (count <= 0) return []
    const pool = lib.generic.filter(function (b) {
      return !excludeKeys.has(b.key)
    })
    const preferred = pool.filter(function (b) {
      return !avoidKeys.has(b.key)
    })
    const avoided = pool.filter(function (b) {
      return avoidKeys.has(b.key)
    })
    const candidates = seededShuffle(preferred, seed).concat(seededShuffle(avoided, seed + 101))
    const picked = []
    const intents = new Set(existingIntents || [])
    const variations = new Set(existingVariations || [])
    while (picked.length < count && candidates.length) {
      let bestIdx = 0
      let bestScore = -Infinity
      for (let i = 0; i < candidates.length; i++) {
        const b = candidates[i]
        let score = 0
        if (!intents.has(b.intent)) score += 4
        if (!variations.has(b.variation)) score += 2
        score -= i * 0.001
        if (score > bestScore) {
          bestScore = score
          bestIdx = i
        }
      }
      const chosen = candidates.splice(bestIdx, 1)[0]
      picked.push(chosen)
      intents.add(chosen.intent)
      variations.add(chosen.variation)
    }
    return picked
  }

  function interleaveGroups(groups: Item[][]) {
    const list = groups.filter(function (g) {
      return g && g.length
    })
    const out = []
    const max = list.reduce(function (m, g) {
      return Math.max(m, g.length)
    }, 0)
    for (let i = 0; i < max; i++) {
      for (let j = 0; j < list.length; j++) {
        if (list[j][i] !== undefined) out.push(list[j][i])
      }
    }
    return out
  }

  function previewNewCounts(carrySet: Set<string>, sourcePlan: Plan) {
    const candidates = unusedGenericPosts(sourcePlan).filter(function (p) {
      return carrySet.has(p.id)
    })
    let carry = 0,
      seasonal = 0,
      generic = 0
    planProfileIds(sourcePlan).forEach(function (pid) {
      const c = candidates.filter(function (p) {
        return p.profileId === pid
      }).length
      carry += c
      const s = Math.min(3, Math.max(0, 8 - c))
      const g = 8 - c - s
      seasonal += s
      generic += g
    })
    return { carry: carry, seasonal: seasonal, generic: generic, total: carry + seasonal + generic }
  }

  function previewRenewCounts(plan: Plan) {
    const season = plan.season || seasonForMonth(parseMonthKey(plan.monthKey || '2026-01').month)
    let kept = 0,
      seasonal = 0,
      generic = 0,
      refreshed = 0
    planProfileIds(plan).forEach(function (pid) {
      const posts = plan.posts.filter(function (p) {
        return p.profileId === pid
      })
      const k = posts.filter(function (p) {
        return !!plan.used[p.id]
      })
      const fill = Math.max(0, 8 - k.length)
      kept += k.length
      const keptKeys = new Set(
        k
          .map(function (p) {
            return p.blueprintKey
          })
          .filter(Boolean),
      )
      const lib = libraryForProfile(pid, season)
      const pool = (lib.seasonal[season] || []).filter(function (b) {
        return !keptKeys.has(b.key)
      })
      const s = Math.min(3, fill, pool.length)
      seasonal += s
      generic += fill - s
      refreshed += fill
    })
    return { kept: kept, seasonal: seasonal, generic: generic, refreshed: refreshed }
  }

  function generateNewPlan(
    monthKey: string,
    carryIds: Set<string>,
    sourcePlan: Plan,
    profileIdsOverride: string[] | undefined = undefined,
  ): Plan {
    const parsed = parseMonthKey(monthKey)
    const year = parsed.year
    const month = parsed.month
    const slots = buildSlots(year, month)
    const season = seasonForMonth(month)
    const label = monthNameOf(month) + ' ' + year
    const pids =
      profileIdsOverride && profileIdsOverride.length
        ? profileIdsOverride.slice()
        : planProfileIds(sourcePlan)
    const selected = unusedGenericPosts(sourcePlan).filter(function (p) {
      return carryIds.has(p.id)
    })
    const posts: Brief[] = []

    pids.forEach(function (pid, pIdx) {
      const lib = libraryForProfile(pid, season)
      const carries: Brief[] = []
      selected.forEach(function (p) {
        if (p.profileId === pid && carries.length < 8) carries.push(cloneCarryover(p, sourcePlan))
      })
      const carryKeys = new Set(
        carries
          .map(function (p) {
            return p.blueprintKey
          })
          .filter(Boolean),
      )
      const existingIntents = carries.map(function (p) {
        return p.intent
      })
      const existingVariations = carries.map(function (p) {
        return p.variation
      })
      const c = carries.length
      const seasonalTarget = Math.min(3, Math.max(0, 8 - c))
      const seasonPool = (lib.seasonal[season] || []).filter(function (b) {
        return !carryKeys.has(b.key)
      })
      let u = Math.min(seasonalTarget, seasonPool.length)
      let g = 8 - c - u
      if (g < 0) {
        u = Math.max(0, u + g)
        g = 0
      }

      const seasonalBps = pickSeasonal(
        lib,
        u,
        season,
        carryKeys,
        seedFor(pid, monthKey, 'seasonal-' + pIdx),
        new Set(),
        existingIntents,
        existingVariations,
      )
      seasonalBps.forEach(function (bp) {
        existingIntents.push(bp.intent)
        existingVariations.push(bp.variation)
      })
      const genericBps = pickGeneric(
        lib,
        g,
        carryKeys,
        seedFor(pid, monthKey, 'generic-' + pIdx),
        new Set(),
        existingIntents,
        existingVariations,
      )

      let items = interleaveGroups([
        carries.map(function (post) {
          return { kind: 'carry' as const, post: post }
        }),
        seasonalBps.map(function (bp) {
          return { kind: 'bp' as const, bp: bp }
        }),
        genericBps.map(function (bp) {
          return { kind: 'bp' as const, bp: bp }
        }),
      ])

      if (items.length < 8) {
        const usedKeys = new Set(carryKeys)
        items.forEach(function (it) {
          if (it.kind === 'bp') usedKeys.add(it.bp.key)
        })
        const extra = pickGeneric(
          lib,
          8 - items.length,
          usedKeys,
          seedFor(pid, monthKey, 'extra-' + pIdx),
          new Set(),
          existingIntents,
          existingVariations,
        )
        items = items.concat(
          extra.map(function (bp) {
            return { kind: 'bp' as const, bp: bp }
          }),
        )
      }
      items = items.slice(0, 8)

      items.forEach(function (item, i) {
        const slot = slots[i]
        let post
        if (item.kind === 'carry') {
          post = clonePost(item.post)
        } else {
          post = instantiateBlueprint(pid, item.bp, slot)
        }
        post.id = monthKey + '-' + pid + '-' + (i + 1)
        post.week = slot.week
        post.date = slot.date
        post.day = slot.day
        post.profileId = pid
        posts.push(post)
      })
    })

    const now = new Date().toISOString()
    let siteLabel = sourcePlan.siteLabel || ''
    if (!siteLabel && pids.length === 1 && !LIBRARY[pids[0]]) {
      const p0 = getProfile(pids[0])
      siteLabel = p0.tableName || p0.name || ''
    }
    return {
      id: targetPlanId(monthKey, pids),
      monthKey: monthKey,
      label: label,
      shortLabel: label,
      siteLabel: siteLabel,
      startDate: slots[0].date,
      endDate: slots[8 - 1].date,
      season: season,
      source: 'generated',
      createdAt: now,
      updatedAt: now,
      renewVersion: 0,
      posts: sortPlanPosts(posts),
      used: {},
      drafts: {},
      visuals: {},
    }
  }

  function renewCurrentPlan(plan: Plan) {
    const used = plan.used
    const season = plan.season || seasonForMonth(parseMonthKey(plan.monthKey || '2026-01').month)
    const mk = plan.monthKey || plan.startDate.slice(0, 7)
    const renewVersion = (plan.renewVersion || 0) + 1
    const sorted = sortPlanPosts(plan.posts)
    const slots: Slot[] = []
    const seen: Record<string, boolean> = {}
    sorted.forEach(function (p) {
      if (!seen[p.date]) {
        seen[p.date] = true
        slots.push({ week: p.week, date: p.date, day: p.day })
      }
    })
    if (slots.length !== 8) {
      return { plan: plan, refreshed: 0, kept: plan.posts.filter((p) => used[p.id]).length }
    }
    const newPosts: Brief[] = []
    const keptAll = plan.posts.filter(function (p) {
      return !!used[p.id]
    })

    planProfileIds(plan).forEach(function (pid, pIdx) {
      const profilePosts = plan.posts.filter(function (p) {
        return p.profileId === pid
      })
      const kept = profilePosts.filter(function (p) {
        return !!used[p.id]
      })
      const oldUnused = profilePosts.filter(function (p) {
        return !used[p.id]
      })
      if (!oldUnused.length) return
      const keptDates: Record<string, boolean> = {}
      kept.forEach(function (p) {
        keptDates[p.date] = true
      })
      const unusedSlots = slots.filter(function (s) {
        return !keptDates[s.date]
      })
      if (!unusedSlots.length) return

      const keptKeys = new Set(
        kept
          .map(function (p) {
            return p.blueprintKey
          })
          .filter(Boolean),
      )
      const oldKeys = new Set(
        oldUnused
          .map(function (p) {
            return p.blueprintKey
          })
          .filter(Boolean),
      )
      const existingIntents = kept.map(function (p) {
        return p.intent
      })
      const existingVariations = kept.map(function (p) {
        return p.variation
      })
      const fillCount = unusedSlots.length
      const lib = libraryForProfile(pid, season)
      const pool = (lib.seasonal[season] || []).filter(function (b) {
        return !keptKeys.has(b.key)
      })
      const u = Math.min(3, fillCount, pool.length)
      const g = fillCount - u

      const seasonalBps = pickSeasonal(
        lib,
        u,
        season,
        keptKeys,
        seedFor(pid, mk, 'renew-seasonal-' + renewVersion + '-' + pIdx),
        oldKeys,
        existingIntents,
        existingVariations,
      )
      seasonalBps.forEach(function (bp) {
        existingIntents.push(bp.intent)
        existingVariations.push(bp.variation)
      })
      const genericBps = pickGeneric(
        lib,
        g,
        keptKeys,
        seedFor(pid, mk, 'renew-generic-' + renewVersion + '-' + pIdx),
        oldKeys,
        existingIntents,
        existingVariations,
      )

      const items = interleaveGroups([
        seasonalBps.map(function (bp) {
          return { kind: 'bp' as const, bp: bp }
        }),
        genericBps.map(function (bp) {
          return { kind: 'bp' as const, bp: bp }
        }),
      ]).slice(0, fillCount)

      items.forEach(function (item, i) {
        const slot = unusedSlots[i]
        if (item.kind !== 'bp') throw Error('Expected template')
        const post = instantiateBlueprint(pid, item.bp, slot)
        post.id = mk + '-' + pid + '-r' + renewVersion + '-' + (i + 1)
        post.week = slot.week
        post.date = slot.date
        post.day = slot.day
        post.profileId = pid
        newPosts.push(post)
      })
    })

    plan.posts = sortPlanPosts(keptAll.concat(newPosts))
    if (plan.drafts) {
      const liveIds = new Set(plan.posts.map((p) => p.id))
      Object.keys(plan.drafts).forEach((postId) => {
        if (!liveIds.has(postId)) delete plan.drafts![postId]
      })
    }
    if (plan.visuals) {
      const liveIds = new Set(plan.posts.map((p) => p.id))
      Object.keys(plan.visuals).forEach((postId) => {
        if (!liveIds.has(postId)) delete plan.visuals![postId]
      })
    }
    plan.updatedAt = new Date().toISOString()
    plan.renewVersion = renewVersion
    return { plan: plan, refreshed: newPosts.length, kept: keptAll.length }
  }

  return {
    planProfileIds,
    profileSortIndex,
    sortPlanPosts,
    unusedGenericPosts,
    previewNewCounts,
    previewRenewCounts,
    generateNewPlan,
    renewCurrentPlan,
    targetPlanId,
    libraryForProfile,
  }
}
