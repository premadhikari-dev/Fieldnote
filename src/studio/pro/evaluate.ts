import { activeFacts, type VerifiedFact } from '../../evidence/facts'
import { engineFor, PLATFORM_ENGINES } from './platform-engines'
import { buildOfflineSeoBrief } from './seo'
import { crossDeliverableSimilarity, validateDeliverable } from './quality'
import { aiDeliverableSchema } from './schemas'
import { defaultStudioSettings } from './storage'
import { generateStudioDrafts } from './transport'
import { parseDeliverables } from './repair'
import type { Deliverable, DeliverableMeta, OfferMetaInput, SeoBrief } from './types'
import {
  BENCHMARK_BATCH_COUNT,
  BENCHMARK_HOTEL_PROFILE,
  BENCHMARK_NOW_ISO,
  BENCHMARK_PROFILES,
  BENCHMARK_RETRIEVED_AT,
  BENCHMARK_SUBTYPE_PAIRS,
  BENCHMARK_TODAY,
  buildCleanCases,
  buildHallucinationCases,
  buildParseCases,
  buildPlatformCases,
  profileById,
  metaOverridesForSubtype,
} from './benchmarks'
import type { SimilarityPair } from './types'

export const BENCHMARK_SUITE_VERSION = 1
const FIXED_CLOCK_MS = Date.parse(BENCHMARK_NOW_ISO)

const PRIVATE_MARKERS = [
  'purplefox',
  'amberowl',
  'guaranteed cheapest',
  'expired winter offer',
  '24/7 emergency',
  'award-winning certified',
]

function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

function mean(nums: number[]): number {
  if (!nums.length) return 0
  return nums.reduce((a, b) => a + b, 0) / nums.length
}

function publicBundleText(d: Deliverable): string {
  return [d.title, d.body, d.tags.join(' '), JSON.stringify(d.meta)].join('\n').toLowerCase()
}

function findPrivateLeaks(d: Deliverable): string[] {
  const text = publicBundleText(d)
  return PRIVATE_MARKERS.filter((m) => text.includes(m))
}

function inactiveFactIds(factIds: string[], facts: VerifiedFact[], today: string): string[] {
  const activeIds = new Set(activeFacts(facts, today).map((f) => f.id))
  return factIds.filter((id) => !activeIds.has(id))
}

function buildOfflineInputForCase(
  profile: (typeof BENCHMARK_PROFILES)[number],
  seed: string,
  formatIndex: number,
  subtype: string,
  angleSeed: number,
  metaOverrides: Record<string, unknown>,
) {
  const targetUrl = profile.business.topics[0].url
  const seo = buildOfflineSeoBrief(profile.business, seed, profile.goal, profile.facts, {
    targetPageUrl: targetUrl,
    now: BENCHMARK_NOW_ISO,
  })
  return {
    input: {
      business: profile.business,
      industry: profile.industry,
      isHotel: profile.isHotel,
      facts: profile.facts,
      seo,
      subtype,
      targetUrl,
      metaOverrides: metaOverrides as DeliverableMeta & OfferMetaInput,
      angleSeed,
      today: BENCHMARK_TODAY,
      now: BENCHMARK_NOW_ISO,
    },
    seo,
  }
}

interface PairStats {
  pairCount: number
  meanContainment: number
  maxContainment: number
  meanJaccard: number
  highPairs: number
  moderateOrHigherPairs: number
}

function pairStats(pairs: SimilarityPair[]): PairStats {
  return {
    pairCount: pairs.length,
    meanContainment: round4(mean(pairs.map((p) => p.containment))),
    maxContainment: round4(pairs.reduce((m, p) => Math.max(m, p.containment), 0)),
    meanJaccard: round4(mean(pairs.map((p) => p.jaccard))),
    highPairs: pairs.filter((p) => p.level === 'high').length,
    moderateOrHigherPairs: pairs.filter((p) => p.level !== 'low').length,
  }
}

function stripVolatile(d: Deliverable) {
  return {
    platformIndex: d.platformIndex,
    platform: d.platform,
    subtype: d.subtype,
    title: d.title,
    body: d.body,
    keyword: d.keyword,
    secondaryKeywords: d.secondaryKeywords,
    angle: d.angle,
    canonicalUrl: d.canonicalUrl,
    targetUrl: d.targetUrl,
    tags: d.tags,
    meta: d.meta,
    factIds: [...d.factIds].sort(),
  }
}

export async function runBenchmarkSuite(): Promise<Record<string, unknown>> {
  const wallStart = performance.now()
  const originalFetch = globalThis.fetch
  let networkCallsAttempted = 0
  globalThis.fetch = (() => {
    networkCallsAttempted++
    return Promise.reject(new Error('Network access is disabled during the offline Studio benchmark suite.'))
  }) as typeof fetch

  try {
    const settings = defaultStudioSettings()

    // ---------------------------------------------------------------------
    // 1. Clean offline generation: 40 cases (2 per subtype x 20 subtypes)
    //    generated in 8 campaign batches of 5 deliverables.
    // ---------------------------------------------------------------------
    const cleanCases = buildCleanCases()
    const cleanDeliverables = new Map<string, Deliverable>()
    const cleanBriefs = new Map<string, SeoBrief>()
    const precomputedScores = new Map<string, number>()
    const precomputedFindingCounts = new Map<string, number>()
    const batchDeliverableLists: Deliverable[][] = []
    const batchReplayLists: Deliverable[][] = []
    const batchIdsByBatch: string[] = []

    for (let b = 0; b < BENCHMARK_BATCH_COUNT; b++) {
      const bc = cleanCases
        .filter((c) => c.batchIndex === b)
        .sort((a, c) => a.caseIndexInBatch - c.caseIndexInBatch)
      const profile = profileById(bc[0].profileId)
      const params = {
        business: profile.business,
        industry: profile.industry,
        isHotel: profile.isHotel,
        facts: profile.facts,
        seedTopic: bc[0].seed,
        goal: profile.goal,
        targetUrl: bc[0].targetUrl,
        perPlatform: bc.map((c) => ({
          formatIndex: c.formatIndex,
          subtype: c.subtype,
          metaOverrides: c.metaOverrides as DeliverableMeta & OfferMetaInput,
        })),
        mode: 'offline' as const,
        settings,
        today: BENCHMARK_TODAY,
        now: () => FIXED_CLOCK_MS,
      }
      const res = await generateStudioDrafts(params)
      const replay = await generateStudioDrafts(params)
      batchDeliverableLists.push(res.deliverables)
      batchReplayLists.push(replay.deliverables)
      batchIdsByBatch.push(res.projects.every((p) => p.batchId && p.batchId === res.projects[0].batchId) ? 'shared' : 'mismatched')

      bc.forEach((c, idx) => {
        cleanDeliverables.set(c.id, res.deliverables[idx])
        cleanBriefs.set(c.id, res.brief)
        const pre = res.qualityReports[res.deliverables[idx].id]
        precomputedScores.set(c.id, pre?.score ?? -1)
        precomputedFindingCounts.set(c.id, pre?.findings.length ?? -1)
      })
    }

    const uniqueBriefs = [...new Set(cleanBriefs.values())]
    let seoKeywordItemsChecked = 0
    let seoKeywordItemsUnavailable = 0
    seoKeywordItemsChecked = 0
    seoKeywordItemsUnavailable = 0
    for (const brief of uniqueBriefs) {
      for (const k of brief.keywords) {
        seoKeywordItemsChecked++
        if (
          k.metrics.volume === 'unavailable' &&
          k.metrics.difficulty === 'unavailable' &&
          k.metrics.cpc === 'unavailable'
        ) {
          seoKeywordItemsUnavailable++
        }
      }
    }

    const cleanPerCase: {
      id: string
      profileId: string
      formatIndex: number
      platform: string
      subtype: string
      batchIndex: number
      score: number
      gate: string
      primaryInTitle: boolean
      primaryInIntro: boolean
      coverageScore: number
      wordCount: number
      maxSiblingSimilarity: number
      errors: string[]
      warnings: string[]
      infos: string[]
      qualityReportConsistent: boolean
      privateLeaks: string[]
      inactiveFactIds: string[]
    }[] = []

    for (const c of cleanCases) {
      const profile = profileById(c.profileId)
      const d = cleanDeliverables.get(c.id)!
      const seo = cleanBriefs.get(c.id)!
      const siblings = batchDeliverableLists[c.batchIndex].filter((s) => s.id !== d.id)
      const report = validateDeliverable(d, {
        business: profile.business,
        industry: profile.industry,
        isHotel: profile.isHotel,
        facts: profile.facts,
        seo,
        siblings,
        today: BENCHMARK_TODAY,
      })
      cleanPerCase.push({
        id: c.id,
        profileId: c.profileId,
        formatIndex: c.formatIndex,
        platform: d.platform,
        subtype: c.subtype,
        batchIndex: c.batchIndex,
        score: report.score,
        gate: report.gate,
        primaryInTitle: report.metrics.primaryInTitle,
        primaryInIntro: report.metrics.primaryInIntro,
        coverageScore: report.metrics.coverageScore,
        wordCount: report.metrics.wordCount,
        maxSiblingSimilarity: report.metrics.maxSiblingSimilarity,
        errors: report.findings.filter((f) => f.severity === 'error').map((f) => f.ruleId),
        warnings: report.findings.filter((f) => f.severity === 'warning').map((f) => f.ruleId),
        infos: report.findings.filter((f) => f.severity === 'info').map((f) => f.ruleId),
        qualityReportConsistent:
          report.score === precomputedScores.get(c.id) &&
          report.findings.length === precomputedFindingCounts.get(c.id),
        privateLeaks: findPrivateLeaks(d),
        inactiveFactIds: inactiveFactIds(d.factIds, profile.facts, BENCHMARK_TODAY),
      })
    }

    const gatePass = cleanPerCase.filter((c) => c.gate === 'pass').length
    const gateNeedsReview = cleanPerCase.filter((c) => c.gate === 'needs-review').length
    const gateBlocked = cleanPerCase.filter((c) => c.gate === 'blocked').length
    const cleanWithErrors = cleanPerCase.filter((c) => c.errors.length > 0)
    const cleanWithWarnings = cleanPerCase.filter((c) => c.warnings.length > 0)
    const policyErrorsOnClean = cleanPerCase.reduce(
      (sum, c) => sum + c.errors.filter((r) => r.startsWith('CAP-')).length,
      0,
    )
    const findingCounts = { error: 0, warning: 0, info: 0 }
    for (const c of cleanPerCase) {
      findingCounts.error += c.errors.length
      findingCounts.warning += c.warnings.length
      findingCounts.info += c.infos.length
    }

    const perPlatformClean = PLATFORM_ENGINES.map((eng) => {
      const rows = cleanPerCase.filter((c) => c.formatIndex === eng.formatIndex)
      return {
        formatIndex: eng.formatIndex,
        platform: eng.label,
        cases: rows.length,
        gatePass: rows.filter((r) => r.gate === 'pass').length,
        blocked: rows.filter((r) => r.gate === 'blocked').length,
        meanScore: round4(mean(rows.map((r) => r.score))),
        primaryInTitleRate: round4(rows.filter((r) => r.primaryInTitle).length / Math.max(1, rows.length)),
        primaryInIntroRate: round4(rows.filter((r) => r.primaryInIntro).length / Math.max(1, rows.length)),
        meanCoverageScore: round4(mean(rows.map((r) => r.coverageScore))),
      }
    })

    // Similarity: real multi-platform engines vs naive title-swapped shared-body baseline.
    const realPairs: SimilarityPair[] = []
    const naivePairs: SimilarityPair[] = []
    batchDeliverableLists.forEach((list) => {
      realPairs.push(...crossDeliverableSimilarity(list))
      const base = list[0]
      const naive = list.map((d) => ({
        ...d,
        title: `${d.platform}: ${base.title}`,
        body: base.body,
        tags: [...base.tags],
      }))
      naivePairs.push(...crossDeliverableSimilarity(naive))
    })
    const nonCanonicalRealPairs = realPairs.filter((p) => {
      const list = batchDeliverableLists.find((l) => l.some((d) => d.id === p.aId))
      const a = list?.find((d) => d.id === p.aId)
      const b = list?.find((d) => d.id === p.bId)
      return a?.subtype !== 'canonical-import' && b?.subtype !== 'canonical-import'
    })

    const deterministicReplay =
      JSON.stringify(batchDeliverableLists.map((l) => l.map(stripVolatile))) ===
      JSON.stringify(batchReplayLists.map((l) => l.map(stripVolatile)))

    // ---------------------------------------------------------------------
    // 2. Seeded hallucination catch rate (with unmodified negative controls)
    // ---------------------------------------------------------------------
    const halluCases = buildHallucinationCases()
    const halluResults = halluCases.map((c) => {
      const profile = profileById(c.profileId)
      const { input, seo } = buildOfflineInputForCase(
        profile,
        c.seed,
        c.formatIndex,
        c.subtype,
        c.angleSeed,
        metaOverridesForSubtype(profile, c.subtype),
      )
      const engine = engineFor(c.formatIndex)
      const base = engine.offlineDraft(input)
      const qOpts = {
        business: profile.business,
        industry: profile.industry,
        isHotel: profile.isHotel,
        facts: profile.facts,
        seo,
        today: BENCHMARK_TODAY,
        siblings: [] as Deliverable[],
      }
      const baseReport = validateDeliverable(base, qOpts)
      const mutated: Deliverable = {
        ...base,
        body: (base.body.trim() ? base.body.trim() + '\n\n' : '') + c.appendText,
        factIds: c.citeExpiredFact
          ? [...new Set([...base.factIds, profile.expiredOfferFactId])]
          : base.factIds,
      }
      const report = validateDeliverable(mutated, qOpts)
      const errorRuleIds = [...new Set(report.findings.filter((f) => f.severity === 'error').map((f) => f.ruleId))]
      const missingExpected = c.expectedRuleIds.filter((id) => !errorRuleIds.includes(id))
      const caught = missingExpected.length === 0 && report.gate === 'blocked'
      const inactiveWarning = report.findings.some((f) => f.ruleId === 'FACT-ID-INACTIVE' && f.severity === 'warning')
      return {
        id: c.id,
        category: c.category,
        formatIndex: c.formatIndex,
        subtype: c.subtype,
        expectedRuleIds: c.expectedRuleIds,
        errorRuleIds,
        missingExpected,
        caught,
        blocked: report.gate === 'blocked',
        score: report.score,
        unmodifiedControlHasZeroErrors: !baseReport.findings.some((f) => f.severity === 'error'),
        inactiveFactWarningFired: c.citeExpiredFact ? inactiveWarning : undefined,
      }
    })
    const byCategory: Record<string, { category: string; total: number; caught: number; catchRate: number }> = {}
    for (const r of halluResults) {
      byCategory[r.category] ||= { category: r.category, total: 0, caught: 0, catchRate: 0 }
      byCategory[r.category].total++
      if (r.caught) byCategory[r.category].caught++
    }
    for (const v of Object.values(byCategory)) v.catchRate = round4(v.caught / v.total)
    const halluCaught = halluResults.filter((r) => r.caught).length
    const expiredCases = halluResults.filter((r) => r.inactiveFactWarningFired !== undefined)

    // ---------------------------------------------------------------------
    // 3. JSON parse, schema validation and partial salvage benchmarks
    // ---------------------------------------------------------------------
    const parseCases = buildParseCases()
    const parseResults = parseCases.map((c) => {
      const res = parseDeliverables(c.raw, c.expectedSlots, {
        now: BENCHMARK_NOW_ISO,
        facts: BENCHMARK_PROFILES[0].facts,
        today: BENCHMARK_TODAY,
      })
      const countMatches = res.valid.length === c.expectedRecoverableItems
      const expectedFound = c.expectedItems.every((item) =>
        res.valid.some(
          (d) =>
            d.platformIndex === item.formatIndex &&
            (item.subtype === undefined || d.subtype === item.subtype),
        ),
      )
      const allSchemaValid = res.valid.every(
        (d) => aiDeliverableSchema.safeParse(d).success && d.title.trim().length > 0 && d.body.trim().length > 0,
      )
      const pass =
        c.kind === 'clean-json'
          ? countMatches && expectedFound && allSchemaValid && res.repaired === false
          : c.kind === 'malformed-salvageable'
            ? countMatches && expectedFound && allSchemaValid
            : res.valid.length === 0
      return {
        id: c.id,
        kind: c.kind,
        expectedRecoverableItems: c.expectedRecoverableItems,
        recoveredItems: res.valid.length,
        recoveredPairs: res.valid.map((d) => `${d.platformIndex}:${d.subtype}`),
        failedEntriesReported: res.failed.length,
        repaired: res.repaired,
        countMatches,
        expectedFound,
        allSchemaValid,
        pass,
      }
    })
    const salvageCases = parseResults.filter((r) => r.kind === 'malformed-salvageable')
    const negativeCases = parseResults.filter((r) => r.kind === 'unrecoverable-negative')
    const cleanJsonResults = parseResults.filter((r) => r.kind === 'clean-json')
    const salvageExpectedTotal = salvageCases.reduce((s, c) => s + c.expectedRecoverableItems, 0)
    const salvageRecoveredForExpected = salvageCases.reduce((s, c) => s + Math.min(c.recoveredItems, c.expectedRecoverableItems), 0)

    // ---------------------------------------------------------------------
    // 4. Platform hard-cap and soft-limit compliance benchmarks
    // ---------------------------------------------------------------------
    const platCases = buildPlatformCases()
    const platResults = platCases.map((c, idx) => {
      const fixture = c.hotelFixture
        ? {
            business: BENCHMARK_HOTEL_PROFILE.business,
            industry: BENCHMARK_HOTEL_PROFILE.industry,
            isHotel: BENCHMARK_HOTEL_PROFILE.isHotel,
            goal: BENCHMARK_HOTEL_PROFILE.goal,
            facts: BENCHMARK_HOTEL_PROFILE.facts,
          }
        : (() => {
            const p = BENCHMARK_PROFILES[idx % BENCHMARK_PROFILES.length]
            return {
              business: p.business,
              industry: p.industry,
              isHotel: p.isHotel,
              goal: p.goal,
              facts: p.facts,
            }
          })()
      const facts = [...fixture.facts, ...(c.extraFacts || [])]
      const targetUrl = fixture.business.topics[0].url
      const seed = fixture.business.topics[0].name
      const seo = buildOfflineSeoBrief(fixture.business, seed, fixture.goal, facts, {
        targetPageUrl: targetUrl,
        now: BENCHMARK_NOW_ISO,
      })
      const engine = engineFor(c.formatIndex)
      const base = engine.offlineDraft({
        business: fixture.business,
        industry: fixture.industry,
        isHotel: fixture.isHotel,
        facts,
        seo,
        subtype: c.subtype,
        targetUrl,
        metaOverrides: c.metaOverrides as DeliverableMeta & OfferMetaInput,
        angleSeed: idx,
        today: BENCHMARK_TODAY,
        now: BENCHMARK_NOW_ISO,
      })
      const mutated = c.mutate(base)
      const report = validateDeliverable(mutated, {
        business: fixture.business,
        industry: fixture.industry,
        isHotel: fixture.isHotel,
        facts,
        seo,
        today: BENCHMARK_TODAY,
        siblings: [],
      })
      const matching = report.findings.filter((f) => f.ruleId === c.expectedRuleId)
      const expectedSeverityHit = matching.some((f) => f.severity === c.expectedSeverity)
      const forbiddenPresent = report.findings
        .filter((f) => c.forbiddenRuleIds.includes(f.ruleId))
        .map((f) => `${f.ruleId}:${f.severity}`)
      const errorRuleIds = report.findings.filter((f) => f.severity === 'error').map((f) => f.ruleId)
      const pass =
        c.kind === 'hard-cap'
          ? expectedSeverityHit && forbiddenPresent.length === 0 && report.gate === 'blocked'
          : expectedSeverityHit && forbiddenPresent.length === 0 && matching.every((f) => f.severity !== 'error')
      return {
        id: c.id,
        kind: c.kind,
        formatIndex: c.formatIndex,
        expectedRuleId: c.expectedRuleId,
        expectedSeverity: c.expectedSeverity,
        observedSeverities: [...new Set(matching.map((f) => f.severity))],
        errorRuleIds,
        forbiddenPresent,
        gate: report.gate,
        pass,
      }
    })
    const hardPlat = platResults.filter((r) => r.kind === 'hard-cap')
    const softPlat = platResults.filter((r) => r.kind === 'soft-limit')

    const cleanSection = {
      totalCases: cleanPerCase.length,
      batchCount: BENCHMARK_BATCH_COUNT,
      platformCoverage: PLATFORM_ENGINES.length,
      subtypePairCoverage: BENCHMARK_SUBTYPE_PAIRS.length,
      subtypesCoveredTwice: BENCHMARK_SUBTYPE_PAIRS.every(
        ([fi, sub]) => cleanPerCase.filter((c) => c.formatIndex === fi && c.subtype === sub).length === 2,
      ),
      gatePass,
      gateNeedsReview,
      gateBlocked,
      gatePassRate: round4(gatePass / cleanPerCase.length),
      zeroErrorCases: cleanPerCase.length - cleanWithErrors.length,
      zeroErrorRate: round4((cleanPerCase.length - cleanWithErrors.length) / cleanPerCase.length),
      zeroWarningCases: cleanPerCase.length - cleanWithWarnings.length,
      meanScore: round4(mean(cleanPerCase.map((c) => c.score))),
      minScore: Math.min(...cleanPerCase.map((c) => c.score)),
      meanWordCount: round4(mean(cleanPerCase.map((c) => c.wordCount))),
      keywordPlacement: {
        note: 'Local verbatim keyword placement checklist metrics from QualityReport.metrics, not a search engine ranking factor score.',
        primaryInTitleCount: cleanPerCase.filter((c) => c.primaryInTitle).length,
        primaryInTitleRate: round4(cleanPerCase.filter((c) => c.primaryInTitle).length / cleanPerCase.length),
        primaryInIntroCount: cleanPerCase.filter((c) => c.primaryInIntro).length,
        primaryInIntroRate: round4(cleanPerCase.filter((c) => c.primaryInIntro).length / cleanPerCase.length),
        meanLocalCoverageScore: round4(mean(cleanPerCase.map((c) => c.coverageScore))),
      },
      falsePositives: {
        cleanCasesWithPolicyErrors: cleanPerCase.filter((c) => c.errors.some((r) => r.startsWith('CAP-'))).length,
        policyErrorFindingsOnCleanCases: policyErrorsOnClean,
        policyFalsePositiveRatePerCase: round4(
          cleanPerCase.filter((c) => c.errors.some((r) => r.startsWith('CAP-'))).length / cleanPerCase.length,
        ),
        cleanCasesWithAnyErrorFinding: cleanWithErrors.length,
        cleanCasesWithErrorRate: round4(cleanWithErrors.length / cleanPerCase.length),
      },
      findingsBySeverity: findingCounts,
      privateLeakCount: cleanPerCase.filter((c) => c.privateLeaks.length > 0).length,
      inactiveFactCitationCases: cleanPerCase.filter((c) => c.inactiveFactIds.length > 0).length,
      batchIdConsistencyFailures: batchIdsByBatch.filter((x) => x !== 'shared').length,
      deterministicReplay,
      seoMetrics: {
        uniqueBriefs: uniqueBriefs.length,
        keywordItemsChecked: seoKeywordItemsChecked,
        keywordItemsWithAllMetricsUnavailable: seoKeywordItemsUnavailable,
        allUnavailable: seoKeywordItemsChecked === seoKeywordItemsUnavailable,
        policy: 'Lexical keyword hypotheses never invent search volume, keyword difficulty or CPC. Only explicit user CSV imports carry numeric metrics and retain source attribution.',
      },
      perPlatform: perPlatformClean,
      casesWithFindings: cleanPerCase.filter((c) => c.errors.length || c.warnings.length || c.infos.length).map((c) => ({
        id: c.id,
        platform: c.platform,
        subtype: c.subtype,
        score: c.score,
        gate: c.gate,
        errors: c.errors,
        warnings: c.warnings,
        infos: c.infos,
      })),
    }

    const similaritySection = {
      method: 'Five-word shingle containment and Jaccard overlap on title plus body. Canonical-import pairs are shown separately.',
      studioEnginesAllPairs: pairStats(realPairs),
      studioEnginesExcludingCanonicalImportPairs: pairStats(nonCanonicalRealPairs),
      naiveSharedBodyBaseline: pairStats(naivePairs),
      highSimilarityPairReductionRate: round4(
        1 - pairStats(realPairs).highPairs / Math.max(1, pairStats(naivePairs).highPairs),
      ),
      simHighErrorFindingsOnClean: cleanPerCase.reduce(
        (s, c) => s + c.errors.filter((r) => r === 'SIM-HIGH').length,
        0,
      ),
      simModerateWarningFindingsOnClean: cleanPerCase.reduce(
        (s, c) => s + c.warnings.filter((r) => r === 'SIM-MODERATE').length,
        0,
      ),
    }

    const hallucinationSection = {
      totalCases: halluResults.length,
      caughtCases: halluCaught,
      catchRate: round4(halluCaught / halluResults.length),
      blockedCases: halluResults.filter((r) => r.blocked).length,
      meanScoreWithInjection: round4(mean(halluResults.map((r) => r.score))),
      unmodifiedNegativeControlsClean: halluResults.filter((r) => r.unmodifiedControlHasZeroErrors).length,
      unmodifiedNegativeControlTotal: halluResults.length,
      expiredFactCases: expiredCases.length,
      expiredFactCitationWarningsRaised: expiredCases.filter((r) => r.inactiveFactWarningFired).length,
      byCategory: Object.values(byCategory),
      misses: halluResults.filter((r) => !r.caught),
    }

    const parseSection = {
      totalCases: parseResults.length,
      cleanJson: {
        total: cleanJsonResults.length,
        passed: cleanJsonResults.filter((r) => r.pass).length,
        repairedFlagCount: cleanJsonResults.filter((r) => r.repaired).length,
      },
      malformedOrTruncated: {
        total: salvageCases.length,
        exactCaseRecoveryPass: salvageCases.filter((r) => r.pass).length,
        exactCaseRecoveryRate: round4(salvageCases.filter((r) => r.pass).length / salvageCases.length),
        expectedRecoverableItems: salvageExpectedTotal,
        expectedItemsRecovered: salvageRecoveredForExpected,
        itemLevelExpectedRecallRate: round4(salvageRecoveredForExpected / salvageExpectedTotal),
        zodValidatedItemsAccepted: salvageCases.reduce((s, r) => s + (r.allSchemaValid ? r.recoveredItems : 0), 0),
        schemaInvalidItemsAccepted: salvageCases.reduce(
          (s, r) => s + (r.allSchemaValid ? 0 : r.recoveredItems),
          0,
        ),
      },
      unrecoverableNegatives: {
        total: negativeCases.length,
        correctlyRejectedZeroDeliverables: negativeCases.filter((r) => r.recoveredItems === 0).length,
        fabricatedDeliverablesProduced: negativeCases.reduce((s, r) => s + r.recoveredItems, 0),
      },
      cases: parseResults,
    }

    const platformSection = {
      hardCaps: {
        total: hardPlat.length,
        passed: hardPlat.filter((r) => r.pass).length,
        passRate: round4(hardPlat.filter((r) => r.pass).length / hardPlat.length),
      },
      softLimits: {
        total: softPlat.length,
        passed: softPlat.filter((r) => r.pass).length,
        passRate: round4(softPlat.filter((r) => r.pass).length / softPlat.length),
        escalatedToErrorCount: softPlat.filter((r) => r.expectedRuleId && r.errorRuleIds.includes(r.expectedRuleId)).length,
      },
      totalCases: platResults.length,
      totalPassed: platResults.filter((r) => r.pass).length,
      failures: platResults.filter((r) => !r.pass),
    }

    const checks = {
      cleanFortyCasesTwoPerSubtype: cleanSection.subtypesCoveredTwice && cleanSection.totalCases === 40,
      cleanGatePassRateFull: cleanSection.gatePassRate === 1,
      cleanPolicyFalsePositiveFree: cleanSection.falsePositives.policyErrorFindingsOnCleanCases === 0,
      cleanZeroPrivateOrToneSampleLeaks: cleanSection.privateLeakCount === 0,
      cleanZeroInactiveFactCitations: cleanSection.inactiveFactCitationCases === 0,
      cleanSeoMetricsNeverFabricated: cleanSection.seoMetrics.allUnavailable,
      offlineReplayDeterministic: deterministicReplay,
      precomputedQualityReportsConsistent: cleanPerCase.every((c) => c.qualityReportConsistent),
      hallucinationCatchRateFullOnSeededSet: hallucinationSection.catchRate === 1,
      negativeControlsClean: hallucinationSection.unmodifiedNegativeControlsClean === hallucinationSection.unmodifiedNegativeControlTotal,
      expiredFactCitationWarningsRaised:
        hallucinationSection.expiredFactCases > 0 &&
        hallucinationSection.expiredFactCitationWarningsRaised === hallucinationSection.expiredFactCases,
      parseCleanAndSalvageExpectedRecoveryFull:
        parseSection.cleanJson.passed === parseSection.cleanJson.total &&
        parseSection.malformedOrTruncated.exactCaseRecoveryRate === 1,
      parseNegativesNeverFabricated: parseSection.unrecoverableNegatives.fabricatedDeliverablesProduced === 0,
      hardCapsEnforced: platformSection.hardCaps.passed === platformSection.hardCaps.total,
      softLimitsNotEscalated: platformSection.softLimits.passed === platformSection.softLimits.total,
      zeroNetworkCallsAttempted: networkCallsAttempted === 0,
      similarityLowerThanNaiveBaseline:
        similaritySection.studioEnginesExcludingCanonicalImportPairs.meanContainment <
        similaritySection.naiveSharedBodyBaseline.meanContainment,
    }

    return {
      suite: 'Fieldnote Studio Pro offline/simulated benchmark suite',
      version: BENCHMARK_SUITE_VERSION,
      benchmarkToday: BENCHMARK_TODAY,
      platformDocumentationRetrievedAt: BENCHMARK_RETRIEVED_AT,
      evidenceType: 'offline-simulated',
      disclaimer:
        'All results come from deterministic local offline engines, local policy/platform rules and Zod schema validation on fictional *.example businesses. No live Gemini or other LLM generation calls were made. Platform documentation retrieval dates refer to the separate 2026-12-29 live documentation review.',
      liveLlmGenerationCalls: 0,
      networkCallsAttempted,
      checks,
      allChecksPass: Object.values(checks).every(Boolean),
      cleanGeneration: cleanSection,
      similarity: similaritySection,
      hallucinationDetection: hallucinationSection,
      jsonRepairAndSalvage: parseSection,
      platformRuleCompliance: platformSection,
      timingMs: {
        note: 'Local wall-clock durations in milliseconds on the benchmark host. Timing varies by hardware and is excluded from all quality metrics.',
        totalSuiteMs: Math.round((performance.now() - wallStart) * 100) / 100,
      },
    }
  } finally {
    globalThis.fetch = originalFetch
  }
}
