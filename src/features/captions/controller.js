import {
  FACT_KINDS,
  FACT_KIND_LABELS,
  todayIso,
  safeExternalUrl,
  candidateFactsFromProfile,
  mergeFactCandidates,
  factCounts,
  factSentence,
  isFactExpired,
  makeFactId,
  activeFacts,
} from '../../core/facts/facts'
import { generateCaption, variantAction } from '../../core/captions/writer'
import { checkCaption, POLICY_SOURCES } from '../../core/captions/policy'
import { checkVariation } from '../../core/captions/variation'
import { buildAiPayload, aiDraftEvidenceErrors } from '../../core/captions/ai'
import { requestAiDraft, validateAiConfig } from '../../adapters/ai/writer'
import { approvedImageFor } from '../../core/photos/matching'

const STATUS_CLASS = {
  'Ready for editor': 'ok',
  'Needs review': 'warn',
  'Needs correction': 'bad',
}

function statusKey(status) {
  return STATUS_CLASS[status] || 'warn'
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

function rid(prefix) {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

function shortTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function createCaptions(deps) {
  const {
    $,
    $$,
    esc,
    icon,
    toast,
    copyText,
    download,
    store,
    saveStore,
    currentPlan,
    getProfile,
    libraryForProfile,
    CTA_META,
    destLabel,
    prettyUrl,
    fmtDateLong,
    hooks,
    onChange,
    closeDrawer,
    syncBodyLock,
    trapFocus,
    selected,
  } = deps

  let captionPostId = null
  let captionGap = null
  let captionStrict = true
  let captionLastFocus = null
  let captionOpen = false
  let factsOpen = false
  let factsProfileId = null
  let factsPlanId = null
  let factsEditingId = null
  let factsReturnPostId = null
  let factsLastFocus = null
  let aiState = { endpoint: '', model: '', apiKey: '', disclosed: '' }

  /* ============================================================
     SHARED HELPERS
     ============================================================ */
  function factsFor(profileId) {
    if (!store.facts || typeof store.facts !== 'object') store.facts = {}
    if (!store.facts[profileId]) store.facts[profileId] = []
    return store.facts[profileId]
  }

  function planProfileIds(plan) {
    const ids = []
    if (!plan) return ids
    plan.posts.forEach((p) => {
      if (p.profileId && !ids.includes(p.profileId)) ids.push(p.profileId)
    })
    return ids
  }

  function profileCity(profile) {
    return String(
      (profile &&
        (profile.city ||
          (profile.analysis && profile.analysis.cityDisplay) ||
          profile.location ||
          profile.chipMeta)) ||
        '',
    )
  }

  function profileLabel(profile, fallback) {
    return (profile && (profile.tableName || profile.name)) || fallback || 'Business profile'
  }

  function postById(id) {
    return currentPlan().posts.find((p) => p.id === id) || null
  }

  function draftFor(postId) {
    const plan = currentPlan()
    return (plan.drafts && plan.drafts[postId]) || null
  }

  function ensureDraftMap(plan) {
    if (!plan.drafts || typeof plan.drafts !== 'object' || Array.isArray(plan.drafts)) plan.drafts = {}
    return plan.drafts
  }

  function planSummary(plan) {
    const pids = planProfileIds(plan)
    const facts = pids.flatMap((pid) => (store.facts && store.facts[pid]) || [])
    const fc = factCounts(facts, todayIso())
    const drafts = Object.values((plan && plan.drafts) || {})
    return {
      facts: fc,
      drafts: {
        total: drafts.length,
        approved: drafts.filter((d) => d.status === 'approved').length,
        pending: drafts.filter((d) => d.status !== 'approved').length,
      },
    }
  }

  function refreshIndicators() {
    const label = $('#factsOpenLabel')
    if (!label) return
    const summary = planSummary(currentPlan())
    let text = 'Verified facts'
    if (summary.facts.pending) text += ' · ' + summary.facts.pending + ' pending'
    else if (summary.facts.approved) text += ' · ' + summary.facts.approved + ' approved'
    label.textContent = text
  }

  /* ============================================================
     FACTS WORKSPACE
     ============================================================ */
  function factsPlan() {
    return store.plans[factsPlanId] || currentPlan()
  }

  function openFacts(opts) {
    opts = opts || {}
    const plan = opts.planId ? store.plans[opts.planId] || currentPlan() : currentPlan()
    const pids = planProfileIds(plan)
    if (!pids.length) return
    let pid = opts.profileId
    if (!pid || !pids.includes(pid)) {
      if (
        plan.id === store.currentPlanId &&
        selected &&
        selected() !== 'all' &&
        pids.includes(selected())
      )
        pid = selected()
      else pid = pids[0]
    }
    if (!captionOpen) factsLastFocus = document.activeElement
    factsOpen = true
    factsProfileId = pid
    factsPlanId = plan.id
    factsEditingId = null
    factsReturnPostId = opts.returnPostId || null
    const modal = $('#factsModal')
    if (!modal) return
    modal.classList.add('is-open')
    modal.setAttribute('aria-hidden', 'false')
    syncBodyLock()
    renderFacts()
    window.setTimeout(function () {
      const closeBtn = $('#factsClose')
      if (closeBtn) closeBtn.focus()
    }, 50)
  }

  function openFactsForPlan(planId) {
    const plan = store.plans[planId]
    if (!plan) return
    const pids = planProfileIds(plan)
    if (!pids.length) return
    let pid = pids[0]
    if (plan.id === store.currentPlanId && selected && selected() !== 'all' && pids.includes(selected()))
      pid = selected()
    openFacts({ profileId: pid, planId: plan.id })
  }

  function closeFacts(opts) {
    opts = opts || {}
    if (!factsOpen) return
    const modal = $('#factsModal')
    if (modal) {
      modal.classList.remove('is-open')
      modal.setAttribute('aria-hidden', 'true')
    }
    factsOpen = false
    factsEditingId = null
    const returnPost = factsReturnPostId
    factsReturnPostId = null
    syncBodyLock()
    if (returnPost) {
      openCaption(returnPost, { fromFacts: true })
      return
    }
    if (!opts.silent && factsLastFocus && document.contains(factsLastFocus)) {
      factsLastFocus.focus({ preventScroll: true })
    }
    factsLastFocus = null
  }

  function factStatusText(f) {
    if (f.status === 'pending') return 'Pending review'
    if (f.status === 'rejected') return 'Rejected'
    if (isFactExpired(f, todayIso())) return 'Expired'
    return 'Approved'
  }

  function factCardHtml(f) {
    const state =
      f.status === 'pending'
        ? 'pending'
        : f.status === 'rejected'
          ? 'rejected'
          : isFactExpired(f, todayIso())
            ? 'expired'
            : 'approved'
    if (factsEditingId === f.id) {
      return (
        '<article class="fact-card is-editing" data-fact-card="' +
        esc(f.id) +
        '">' +
        '<form class="fact-form" id="factEditForm" data-fact-id="' +
        esc(f.id) +
        '">' +
        '<div class="site-fields">' +
        '<div class="site-field"><label for="factEditKind">Type</label><select id="factEditKind" name="kind">' +
        FACT_KINDS.map(
          (k) =>
            '<option value="' +
            k +
            '"' +
            (f.kind === k ? ' selected' : '') +
            '>' +
            esc(FACT_KIND_LABELS[k]) +
            '</option>',
        ).join('') +
        '</select></div>' +
        '<div class="site-field"><label for="factEditValue">Fact</label><input id="factEditValue" name="value" value="' +
        esc(f.value) +
        '" maxlength="500" autocomplete="off"></div>' +
        '<div class="site-field"><label for="factEditUrl">Page this fact supports (optional)</label><input id="factEditUrl" name="url" type="url" value="' +
        esc(f.url || '') +
        '" placeholder="https://" autocomplete="off"></div>' +
        '<div class="site-field"><label for="factEditExpires">Expires (optional)</label><input id="factEditExpires" name="expiresAt" type="date" value="' +
        esc(f.expiresAt || '') +
        '"></div>' +
        '<div class="site-field wide"><label for="factEditExcerpt">Source note</label><textarea id="factEditExcerpt" name="sourceExcerpt" rows="2" maxlength="2000">' +
        esc(f.sourceExcerpt || '') +
        '</textarea></div>' +
        '</div>' +
        '<div class="fact-form-actions">' +
        '<button type="submit" class="btn btn-primary btn-sm">Save fact</button>' +
        '<button type="button" class="btn btn-sm" data-facts-action="cancel-edit">Cancel</button>' +
        '</div>' +
        '</form>' +
        '</article>'
      )
    }
    const actions = []
    if (f.status !== 'approved')
      actions.push(
        '<button type="button" class="btn btn-xs btn-primary" data-facts-action="approve" data-fact-id="' +
          esc(f.id) +
          '">Approve</button>',
      )
    actions.push(
      '<button type="button" class="btn btn-xs" data-facts-action="edit" data-fact-id="' +
        esc(f.id) +
        '">Edit</button>',
    )
    if (f.status !== 'rejected')
      actions.push(
        '<button type="button" class="btn btn-xs" data-facts-action="reject" data-fact-id="' +
          esc(f.id) +
          '">' +
          (f.status === 'approved' ? 'Revoke' : 'Reject') +
          '</button>',
      )
    actions.push(
      '<button type="button" class="btn btn-xs btn-danger-ghost" data-facts-action="delete" data-fact-id="' +
        esc(f.id) +
        '">Delete</button>',
    )
    const sourceLink = safeExternalUrl(f.sourceUrl)
      ? '<a href="' +
        esc(f.sourceUrl) +
        '" target="_blank" rel="noopener noreferrer">' +
        esc(prettyUrl(f.sourceUrl)) +
        ' &nearr;</a>'
      : '<span class="muted">No source link</span>'
    const pageLink = f.url
      ? '<span class="fact-meta-item">Supports <a href="' +
        esc(f.url) +
        '" target="_blank" rel="noopener noreferrer">' +
        esc(prettyUrl(f.url)) +
        ' &nearr;</a></span>'
      : ''
    return (
      '<article class="fact-card is-' +
      state +
      '" data-fact-card="' +
      esc(f.id) +
      '">' +
      '<div class="fact-card-top">' +
      '<span class="fact-kind">' +
      esc(FACT_KIND_LABELS[f.kind] || f.kind) +
      '</span>' +
      '<span class="fact-status is-' +
      state +
      '">' +
      esc(factStatusText(f)) +
      '</span>' +
      '</div>' +
      '<div class="fact-value">' +
      esc(f.value) +
      '</div>' +
      '<div class="fact-source">' +
      '<span class="fact-quote">' +
      esc(f.sourceExcerpt || 'No source note provided.') +
      '</span>' +
      '<span class="fact-meta">' +
      '<span class="fact-meta-item">Source ' +
      sourceLink +
      '</span>' +
      pageLink +
      '<span class="fact-meta-item">Checked ' +
      esc(f.checkedAt || '') +
      '</span>' +
      (f.expiresAt ? '<span class="fact-meta-item">Expires ' + esc(f.expiresAt) + '</span>' : '') +
      '</span>' +
      '</div>' +
      '<div class="fact-actions">' +
      actions.join('') +
      '</div>' +
      '</article>'
    )
  }

  function renderFacts() {
    const body = $('#factsBody')
    if (!body) return
    const plan = factsPlan()
    const pids = planProfileIds(plan)
    if (!pids.includes(factsProfileId)) factsProfileId = pids[0]
    const pid = factsProfileId
    const list = factsFor(pid).slice()
    list.sort((a, b) => {
      const sa =
        a.status === 'pending' ? 0 : a.status === 'rejected' ? 2 : isFactExpired(a, todayIso()) ? 0 : 1
      const sb =
        b.status === 'pending' ? 0 : b.status === 'rejected' ? 2 : isFactExpired(b, todayIso()) ? 0 : 1
      return sa - sb
    })
    const counts = factCounts(list, todayIso())
    const profile = getProfile(pid)
    const selector =
      pids.length > 1
        ? '<div class="facts-toolbar"><div class="select-wrap"><label class="sr-only" for="factsProfileSelect">Business profile</label><select id="factsProfileSelect">' +
          pids
            .map(function (id) {
              const p = getProfile(id)
              return (
                '<option value="' +
                esc(id) +
                '"' +
                (id === pid ? ' selected' : '') +
                '>' +
                esc(profileLabel(p, id)) +
                ' · ' +
                esc(p.location || '') +
                '</option>'
              )
            })
            .join('') +
          '</select></div></div>'
        : ''
    const summaryLine =
      '<div class="facts-summary" id="factsSummary">' +
      '<span class="fact-count is-approved">' +
      counts.approved +
      ' approved</span>' +
      '<span class="fact-count is-pending">' +
      counts.pending +
      ' pending</span>' +
      '<span class="fact-count is-rejected">' +
      counts.rejected +
      ' rejected</span>' +
      (counts.expired
        ? '<span class="fact-count is-expired">' + counts.expired + ' expired</span>'
        : '') +
      '</div>'
    const intro =
      '<p class="site-help">Only approved, unexpired facts can be used in captions. Confirm every detail from ' +
      esc(profileLabel(profile, pid)) +
      ' before approving it. Pending facts are suggestions and are not used in captions.</p>'
    const empty =
      '<div class="facts-empty">' +
      '<strong>No facts for this profile yet.</strong>' +
      '<p>Load suggestions from the profile and planning library, or add a fact manually. Nothing is approved until you approve it.</p>' +
      '<button type="button" class="btn btn-primary btn-sm" data-facts-action="seed">' +
      icon('check', 14) +
      'Use profile details as suggestions</button>' +
      '</div>'
    const listHtml = list.length
      ? '<div class="facts-list">' + list.map(factCardHtml).join('') + '</div>'
      : ''
    const kindOpts = FACT_KINDS.map(
      (k) => '<option value="' + k + '">' + esc(FACT_KIND_LABELS[k]) + '</option>',
    ).join('')
    const addForm =
      '<details class="fact-add"' +
      (counts.total === 0 ? ' open' : '') +
      '>' +
      '<summary>Add a fact manually</summary>' +
      '<form class="fact-form" id="factAddForm">' +
      '<div class="site-fields">' +
      '<div class="site-field"><label for="factAddKind">Type</label><select id="factAddKind" name="kind">' +
      kindOpts +
      '</select></div>' +
      '<div class="site-field"><label for="factAddValue">Fact</label><input id="factAddValue" name="value" placeholder="e.g. Licensed and insured" maxlength="500" autocomplete="off"></div>' +
      '<div class="site-field"><label for="factAddUrl">Page this fact supports (optional)</label><input id="factAddUrl" name="url" type="url" placeholder="https://" autocomplete="off"></div>' +
      '<div class="site-field"><label for="factAddExpires">Expires (optional)</label><input id="factAddExpires" name="expiresAt" type="date"></div>' +
      '<div class="site-field wide"><label for="factAddExcerpt">Source note</label><textarea id="factAddExcerpt" name="sourceExcerpt" rows="2" maxlength="2000" placeholder="Where did you confirm this detail?"></textarea></div>' +
      '</div>' +
      '<p class="facts-form-note">A fact you add here is saved as approved because you are confirming it. You can edit or revoke it later.</p>' +
      '<div class="fact-form-actions">' +
      '<button type="submit" class="btn btn-primary btn-sm" id="factAddBtn">Add approved fact</button>' +
      '</div>' +
      '</form>' +
      '</details>'
    body.innerHTML =
      selector +
      '<div class="facts-head">' +
      summaryLine +
      intro +
      '</div>' +
      '<div class="facts-error" id="factsError" role="alert" hidden></div>' +
      (list.length ? listHtml : empty) +
      addForm
  }

  function factsError(message) {
    const box = $('#factsError')
    if (!box) return
    box.textContent = message || ''
    box.hidden = !message
  }

  function factUpdated(f, message, closeEdit) {
    if (closeEdit) factsEditingId = null
    saveStore()
    renderFacts()
    onChange()
    if (message) toast(message)
  }

  function handleFactsClick(e) {
    const actionEl = e.target.closest('[data-facts-action]')
    if (!actionEl) return
    const act = actionEl.getAttribute('data-facts-action')
    if (act === 'cancel-edit') {
      factsEditingId = null
      factsError('')
      renderFacts()
      return
    }
    if (act === 'seed') {
      const plan = factsPlan()
      const pid = factsProfileId
      const profile = getProfile(pid)
      const lib = libraryForProfile(pid, plan.season || 'winter')
      const candidates = candidateFactsFromProfile(pid, profile, lib, new Date().toISOString())
      const existing = factsFor(pid)
      const merged = mergeFactCandidates(existing, candidates)
      const added = merged.length - existing.length
      store.facts[pid] = merged
      if (!added) {
        toast('No new suggestions were found for this profile.')
        return
      }
      factsEditingId = null
      saveStore()
      renderFacts()
      onChange()
      toast(added + ' pending fact' + (added === 1 ? '' : 's') + ' added for review.')
      return
    }
    const id = actionEl.getAttribute('data-fact-id')
    if (!id) return
    const list = factsFor(factsProfileId)
    const f = list.find((x) => x.id === id)
    if (!f) return
    if (act === 'edit') {
      factsEditingId = id
      factsError('')
      renderFacts()
      return
    }
    if (act === 'approve') {
      if (isFactExpired(f, todayIso())) {
        factsError('This fact has expired. Edit the expiry date before approving it.')
        return
      }
      f.status = 'approved'
      f.updatedAt = new Date().toISOString()
      factUpdated(f, 'Fact approved.', true)
      return
    }
    if (act === 'reject') {
      f.status = 'rejected'
      f.updatedAt = new Date().toISOString()
      factUpdated(f, 'Fact moved to rejected. Captions using it will need review.', true)
      return
    }
    if (act === 'delete') {
      if (!window.confirm('Delete this fact? Captions that use it will need review.')) return
      store.facts[factsProfileId] = list.filter((x) => x.id !== id)
      factsEditingId = null
      saveStore()
      renderFacts()
      onChange()
      toast('Fact deleted.')
    }
  }

  function handleFactsSubmit(e) {
    const form = e.target
    if (!form || !form.id) return
    e.preventDefault()
    factsError('')
    const data = new FormData(form)
    const value = String(data.get('value') || '').trim()
    const kind = String(data.get('kind') || 'service')
    if (!FACT_KINDS.includes(kind)) return factsError('Choose a fact type.')
    if (!value) return factsError('Enter the fact text.')
    if (value.length > 500) return factsError('Keep the fact under 500 characters.')
    const urlRaw = String(data.get('url') || '').trim()
    const url = urlRaw ? safeExternalUrl(urlRaw) : ''
    if (urlRaw && !url)
      return factsError('Use a complete HTTP or HTTPS link for the page this fact supports.')
    const expiresAt = String(data.get('expiresAt') || '').trim()
    if (expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt))
      return factsError('Use a valid expiry date.')
    const now = new Date().toISOString()
    if (form.id === 'factEditForm') {
      const id = form.getAttribute('data-fact-id')
      const list = factsFor(factsProfileId)
      const f = list.find((x) => x.id === id)
      if (!f) return
      f.kind = kind
      f.value = value
      f.label = FACT_KIND_LABELS[kind]
      if (url) f.url = url
      else delete f.url
      f.expiresAt = expiresAt || undefined
      f.sourceExcerpt = String(data.get('sourceExcerpt') || '').trim()
      if (f.sourceUrl) {
        const safe = safeExternalUrl(f.sourceUrl)
        if (!safe) f.sourceUrl = url
      } else if (url) f.sourceUrl = url
      f.updatedAt = now
      factUpdated(f, 'Fact updated.', true)
      return
    }
    if (form.id === 'factAddForm') {
      const list = factsFor(factsProfileId)
      let id = makeFactId(factsProfileId, kind, value, url)
      if (list.some((x) => x.id === id)) id = id + '_' + list.length
      const fact = {
        id,
        profileId: factsProfileId,
        kind,
        value,
        label: FACT_KIND_LABELS[kind],
        url: url || undefined,
        sourceExcerpt: String(data.get('sourceExcerpt') || '').trim() || 'Added manually by the user.',
        sourceUrl: url || '',
        checkedAt: todayIso(),
        expiresAt: expiresAt || undefined,
        status: 'approved',
        source: 'manual',
        createdAt: now,
        updatedAt: now,
      }
      list.push(fact)
      factsEditingId = null
      factUpdated(fact, 'Fact approved and added.', false)
    }
  }

  /* ============================================================
     CAPTION CHECKS
     ============================================================ */
  function historyFor(profileId) {
    const sessions = hooks && typeof hooks.sessions === 'function' ? hooks.sessions() : []
    const mine = sessions.find((s) => s.profileId === profileId)
    return { loaded: !!mine, rows: mine ? mine.rows : null, sessions }
  }

  function evaluateDraft(post, draft, profile) {
    const facts = factsFor(post.profileId)
    const today = todayIso()
    const policy = checkCaption(
      {
        title: draft.title,
        body: draft.body,
        cta: draft.cta,
        ctaUrl: draft.ctaUrl,
        targetUrl: draft.targetUrl,
        factIds: draft.factIds || [],
        missingFacts: draft.missingFacts || [],
      },
      {
        facts,
        briefKeyword: post.keyword,
        profilePhone: profile.phone || (profile.analysis && profile.analysis.phone) || '',
        strictMode: captionStrict,
        today,
      },
    )
    const h = historyFor(post.profileId)
    const plan = currentPlan()
    const planPosts = plan.posts
      .filter((p) => p.profileId === post.profileId)
      .map((p) => ({
        id: p.id,
        profileId: p.profileId,
        title: p.title,
        keyword: p.keyword,
        variation: p.variation,
        used: !!plan.used[p.id],
      }))
    const planDrafts = {}
    Object.keys(plan.drafts || {}).forEach((id) => {
      const d = plan.drafts[id]
      if (d && d.profileId === post.profileId)
        planDrafts[id] = { title: d.title, body: d.body, status: d.status }
    })
    const otherLocations = h.sessions
      .filter((s) => s.profileId !== post.profileId)
      .map((s) => {
        const p = getProfile(s.profileId)
        return {
          profileId: s.profileId,
          label: profileLabel(p, s.profileId),
          city: profileCity(p),
          rows: s.rows || [],
        }
      })
    const variation = checkVariation({
      postId: post.id,
      profileId: post.profileId,
      draftTitle: draft.title,
      draftBody: draft.body,
      keyword: post.keyword,
      variation: post.variation,
      planPosts,
      planDrafts,
      history: h.rows,
      otherLocations,
      ownCity: profileCity(profile),
      today,
    })
    const findings = policy.findings.concat(
      variation.findings.map((f) => ({
        ruleId: f.ruleId,
        area: 'Variation',
        severity: f.severity,
        message: f.message,
        fix: f.fix,
        source: '',
      })),
    )
    const counts = {
      correction: findings.filter((f) => f.severity === 'correction').length,
      review: findings.filter((f) => f.severity === 'review').length,
    }
    const status = counts.correction
      ? 'Needs correction'
      : counts.review
        ? 'Needs review'
        : policy.counts.correction || policy.counts.review
          ? policy.status
          : 'Ready for editor'
    return {
      status,
      findings,
      counts,
      sources: policy.sources,
      notes: variation.notes,
      historyLoaded: variation.historyLoaded,
      checkedRows: variation.checkedRows,
      characterCount: draft.body.length,
    }
  }

  function findingHtml(f) {
    return (
      '<li class="finding is-' +
      f.severity +
      '">' +
      '<div class="finding-head">' +
      '<span class="finding-rule">' +
      esc(f.ruleId) +
      '</span>' +
      '<span class="finding-area">' +
      esc(f.area) +
      '</span>' +
      '<span class="finding-sev">' +
      (f.severity === 'correction' ? 'Needs correction' : 'Review note') +
      '</span>' +
      '</div>' +
      '<div class="finding-msg">' +
      esc(f.message) +
      '</div>' +
      '<div class="finding-fix"><strong>Fix</strong> ' +
      esc(f.fix) +
      '</div>' +
      (f.source
        ? '<a class="finding-src" href="' +
          esc(f.source) +
          '" target="_blank" rel="noopener noreferrer">Rule source &nearr;</a>'
        : '') +
      '</li>'
    )
  }

  function checksHtml(checks) {
    const sorted = checks.findings
      .slice()
      .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'correction' ? -1 : 1))
    const notes = checks.notes.length
      ? '<div class="check-notes">' +
        checks.notes
          .map((n) => '<span class="check-note">' + icon('info', 13) + esc(n) + '</span>')
          .join('') +
        '</div>'
      : ''
    const findings = sorted.length
      ? '<ul class="finding-list">' + sorted.map(findingHtml).join('') + '</ul>'
      : '<div class="checks-clear">' +
        icon('check', 15) +
        'No correction or review notes. A person still makes the final call before publishing.</div>'
    const sources = checks.sources.length
      ? '<ul class="source-list">' +
        checks.sources
          .map(function (s) {
            const f = s.fact
            const label = f ? FACT_KIND_LABELS[f.kind] || f.kind : 'Missing fact'
            const link =
              f && f.url
                ? ' <a href="' +
                  esc(f.url) +
                  '" target="_blank" rel="noopener noreferrer">' +
                  esc(prettyUrl(f.url)) +
                  ' &nearr;</a>'
                : ''
            return (
              '<li class="source-item is-' +
              s.state +
              '"><span class="source-state">' +
              esc(s.state) +
              '</span><span class="source-kind">' +
              esc(label) +
              '</span><strong>' +
              esc(f ? f.value : s.id) +
              '</strong>' +
              link +
              '</li>'
            )
          })
          .join('') +
        '</ul>'
      : '<p class="muted caption-muted">No approved fact is linked to this draft yet.</p>'
    return (
      notes +
      findings +
      '<div class="check-sources">' +
      '<div class="check-sources-head"><span>Sources used</span><button type="button" class="link-btn" data-caption-action="facts">Review verified facts</button></div>' +
      sources +
      '</div>'
    )
  }

  /* ============================================================
     CAPTION DRAFTS
     ============================================================ */
  function canonicalDraft(post, generated, generatedBy, action, previous) {
    const now = new Date().toISOString()
    const variants = generated.variants || { opening: 0, angle: 0, shorten: false }
    const draft = previous || {
      postId: post.id,
      profileId: post.profileId,
      cta: post.cta,
      ctaUrl: post.ctaUrl ?? null,
      targetLabel: post.targetLabel,
      targetUrl: post.targetUrl,
      revisions: [],
      status: 'draft',
      createdAt: now,
    }
    draft.title = generated.title
    draft.body = generated.body
    draft.cta = post.cta
    draft.ctaUrl = post.ctaUrl ?? null
    draft.targetLabel = post.targetLabel
    draft.targetUrl = post.targetUrl
    draft.factIds = generated.factIds || []
    draft.visualBrief = generated.visualBrief || post.visual || ''
    draft.missingFacts = generated.missingFacts || []
    draft.generatedBy = generatedBy
    draft.variants = variants
    draft.updatedAt = now
    draft.status = 'draft'
    delete draft.approvedAt
    return draft
  }

  function pushRevision(draft, action, generatedBy) {
    if (!draft.revisions) draft.revisions = []
    const last = draft.revisions[draft.revisions.length - 1]
    if (
      action === 'edited' &&
      last &&
      last.title === draft.title &&
      last.body === draft.body &&
      JSON.stringify(last.factIds) === JSON.stringify(draft.factIds || []) &&
      JSON.stringify(last.missingFacts) === JSON.stringify(draft.missingFacts || [])
    )
      return
    const rev = {
      id: rid('rev'),
      at: new Date().toISOString(),
      action,
      title: draft.title,
      body: draft.body,
      factIds: (draft.factIds || []).slice(),
      missingFacts: (draft.missingFacts || []).slice(),
      generatedBy,
    }
    draft.revisions.push(rev)
    if (draft.revisions.length > 12) draft.revisions = draft.revisions.slice(-12)
  }

  function createOrUpdateDraft(post, generated, generatedBy, action) {
    const plan = currentPlan()
    const drafts = ensureDraftMap(plan)
    const previous = drafts[post.id] || null
    if (previous && previous.status === 'approved') return null
    if (previous) pushRevision(previous, 'edited', previous.generatedBy)
    const draft = canonicalDraft(post, generated, generatedBy, action, previous)
    pushRevision(draft, action, generatedBy)
    drafts[post.id] = draft
    saveStore()
    return draft
  }

  function applyGenerated(post, generated, generatedBy, action, message) {
    const draft = createOrUpdateDraft(post, generated, generatedBy, action)
    captionGap = null
    if (!draft) {
      toast('Reopen the approved caption before regenerating it.')
      return false
    }
    renderCaption()
    onChange()
    if (message) toast(message)
    return true
  }

  function defaultVariantsFor(post) {
    const plan = currentPlan()
    const same = plan.posts.filter((p) => p.profileId === post.profileId)
    const idx = Math.max(
      0,
      same.findIndex((p) => p.id === post.id),
    )
    return { opening: idx % 4, angle: idx % 3, shorten: false }
  }

  function runTemplate(post, action, messageOverride) {
    const profile = getProfile(post.profileId)
    const existing = draftFor(post.id)
    const variants =
      action === 'generate' || !existing
        ? defaultVariantsFor(post)
        : variantAction(existing.variants, action)
    const gen = generateCaption({
      brief: post,
      profile,
      facts: factsFor(post.profileId),
      variants,
      today: todayIso(),
    })
    if (!gen.ok) {
      captionGap = gen
      if (existing) {
        if (existing.status === 'approved') {
          toast('Reopen the approved caption before editing it.')
          return
        }
        existing.missingFacts = gen.missingFacts
        existing.updatedAt = new Date().toISOString()
        saveStore()
        renderCaption()
        onChange()
      } else {
        renderCaption()
      }
      toast('Missing approved evidence: ' + gen.missingFacts.join(' '))
      return
    }
    const labels = {
      generate: 'Caption generated from approved facts.',
      opening: 'New opening generated.',
      angle: 'New angle generated.',
      shorten: 'Shortened caption generated.',
    }
    applyGenerated(
      post,
      gen,
      'template',
      action,
      messageOverride || labels[action] || 'Caption updated.',
    )
  }

  async function runAi(post) {
    const profile = getProfile(post.profileId)
    const facts = factsFor(post.profileId)
    const config = {
      endpoint: String(aiState.endpoint || '').trim(),
      model: String(aiState.model || '').trim(),
      apiKey: String(aiState.apiKey || '').trim(),
    }
    const invalid = validateAiConfig(config)
    const err = $('#aiError')
    if (invalid) {
      if (err) {
        err.textContent = invalid
        err.hidden = false
      }
      return
    }
    if (err) err.hidden = true
    const existing = draftFor(post.id)
    if (existing && existing.status === 'approved') {
      toast('Reopen the approved caption before regenerating it.')
      return
    }
    const h = historyFor(post.profileId)
    const recentOpenings = (h.rows || [])
      .slice(-6)
      .map((r) =>
        String(r.caption || '')
          .split(/\n/)[0]
          .slice(0, 160),
      )
      .filter(Boolean)
    const active = activeFacts(facts, todayIso())
    const payload = buildAiPayload({ brief: post, profile, facts, recentOpenings, today: todayIso() })
    const notice =
      'Send this brief, ' +
      active.length +
      ' approved facts' +
      (recentOpenings.length ? ' and ' + recentOpenings.length + ' recent opening lines' : '') +
      ' to ' +
      config.endpoint +
      ' using ' +
      config.model +
      '?\n\nThe workbook file, unapproved facts and your API key are not sent.'
    if (!window.confirm(notice)) return
    aiState.disclosed = config.endpoint
    setAiBusy(true)
    const result = await requestAiDraft(config, payload)
    if (!captionOpen || captionPostId !== post.id) return
    setAiBusy(false)
    const fallback = (reason) => {
      captionGap = null
      runTemplate(post, 'generate', reason + ' Used the local template writer instead.')
    }
    if (!result.ok) {
      fallback(result.error)
      return
    }
    const errors = aiDraftEvidenceErrors(result.draft, facts, todayIso())
    if (errors.length) {
      fallback('AI draft did not pass the evidence check. ' + errors[0])
      return
    }
    const gen = {
      title: result.draft.title,
      body: result.draft.body,
      factIds: result.draft.factIds,
      visualBrief: result.draft.visualBrief || (existing ? existing.visualBrief : post.visual) || '',
      missingFacts: result.draft.missingFacts || [],
      variants: existing ? existing.variants : { opening: 0, angle: 0, shorten: false },
      generatedBy: 'ai',
    }
    const candidate = canonicalDraft(
      post,
      gen,
      'ai',
      'ai',
      existing ? JSON.parse(JSON.stringify(existing)) : null,
    )
    const policy = checkCaption(
      {
        title: candidate.title,
        body: candidate.body,
        cta: candidate.cta,
        ctaUrl: candidate.ctaUrl,
        targetUrl: candidate.targetUrl,
        factIds: candidate.factIds,
        missingFacts: candidate.missingFacts,
      },
      {
        facts,
        briefKeyword: post.keyword,
        profilePhone: profile.phone || (profile.analysis && profile.analysis.phone) || '',
        strictMode: captionStrict,
        today: todayIso(),
      },
    )
    if (policy.counts.correction) {
      fallback(
        'AI draft did not pass the caption checks. ' +
          policy.findings.find((f) => f.severity === 'correction').message,
      )
      return
    }
    applyGenerated(
      post,
      candidate,
      'ai',
      'ai',
      'Caption drafted with AI. Review the sources and notes before approving.',
    )
  }

  function setAiBusy(busy) {
    const btn = $('#aiGenerateBtn')
    if (!btn) return
    btn.disabled = !!busy
    btn.textContent = busy ? 'Generating with AI…' : 'Generate with AI'
  }

  function captionPost() {
    return captionPostId ? postById(captionPostId) : null
  }

  function briefHtml(post, profile) {
    const meta = CTA_META[post.cta] || { cls: 'learn', icon: 'arrow' }
    const ctaDest =
      post.cta === 'Call now'
        ? '<span class="muted">Dials the phone on this profile' +
          (profile.phone ? ': <strong>' + esc(profile.phone) + '</strong>' : '') +
          '</span>'
        : post.ctaUrl
          ? '<a href="' +
            esc(post.ctaUrl) +
            '" target="_blank" rel="noopener noreferrer">' +
            esc(destLabel(post.ctaUrl)) +
            ' &nearr;</a>'
          : '<span class="muted">No CTA link on this brief</span>'
    return (
      '<aside class="caption-brief" aria-label="Internal brief">' +
      '<div class="caption-brief-kicker">' +
      esc(post.variation) +
      ' · ' +
      esc(post.intent) +
      ' · ' +
      esc(post.recurrence) +
      '</div>' +
      '<h3 class="caption-brief-title">' +
      esc(post.title) +
      '</h3>' +
      '<div class="brief-row"><span class="brief-k">Focus keyword</span><div class="brief-v"><strong>' +
      esc(post.keyword) +
      '</strong></div></div>' +
      '<div class="brief-row"><span class="brief-k">Focus</span><div class="brief-v">' +
      esc(post.focus) +
      '</div></div>' +
      '<div class="brief-row"><span class="brief-k">Local trust</span><div class="brief-v">' +
      esc(post.trust) +
      '</div></div>' +
      '<div class="brief-row"><span class="brief-k">Secondary</span><div class="brief-v">' +
      (post.secondary || []).map((s) => '<span class="kw-chip">' + esc(s) + '</span>').join('') +
      '</div></div>' +
      '<div class="brief-row"><span class="brief-k">Angle</span><div class="brief-v">' +
      esc(post.angle) +
      '</div></div>' +
      '<div class="brief-row"><span class="brief-k">Target page</span><div class="brief-v"><a href="' +
      esc(post.targetUrl) +
      '" target="_blank" rel="noopener noreferrer">' +
      esc(post.targetLabel) +
      ' &nearr;</a><br><span class="muted brief-url">' +
      esc(post.targetUrl) +
      '</span></div></div>' +
      '<div class="brief-row"><span class="brief-k">CTA button</span><div class="brief-v"><span class="cta-badge cta-' +
      meta.cls +
      '">' +
      icon(meta.icon, 13) +
      esc(post.cta) +
      '</span><br>' +
      ctaDest +
      '</div></div>' +
      '<div class="brief-row"><span class="brief-k">Visual idea</span><div class="brief-v">' +
      esc(post.visual) +
      '</div></div>' +
      '<p class="caption-brief-note">The brief is context only. The caption uses approved facts for every claim.</p>' +
      '</aside>'
    )
  }

  function ctaPreviewHtml(post, profile, draft) {
    const cta = draft ? draft.cta : post.cta
    const ctaUrl = draft ? draft.ctaUrl : post.ctaUrl
    const targetUrl = draft ? draft.targetUrl : post.targetUrl
    const targetLabel = draft ? draft.targetLabel : post.targetLabel
    const meta = CTA_META[cta] || { cls: 'learn', icon: 'arrow' }
    const dest =
      cta === 'Call now'
        ? '<span class="muted">Dials the profile phone' +
          (profile.phone ? ' <strong>' + esc(profile.phone) + '</strong>' : '') +
          '</span>'
        : ctaUrl
          ? '<a href="' +
            esc(ctaUrl) +
            '" target="_blank" rel="noopener noreferrer">' +
            esc(destLabel(ctaUrl)) +
            ' &nearr;</a>'
          : '<span class="muted">No CTA link yet</span>'
    return (
      '<div class="caption-cta-preview">' +
      '<div class="caption-cta-line"><span class="caption-cta-label">Actual button</span><span class="cta-badge cta-' +
      meta.cls +
      '">' +
      icon(meta.icon, 13) +
      esc(cta) +
      '</span></div>' +
      '<div class="caption-cta-dest">' +
      dest +
      '</div>' +
      '<div class="caption-cta-target"><span class="caption-cta-label">Target page</span><a href="' +
      esc(targetUrl) +
      '" target="_blank" rel="noopener noreferrer">' +
      esc(targetLabel) +
      ' &nearr;</a></div>' +
      '</div>'
    )
  }

  function revisionsHtml(draft) {
    const revs = (draft.revisions || []).slice().reverse()
    if (!revs.length) return ''
    return (
      '<details class="caption-revisions">' +
      '<summary>Revisions (' +
      revs.length +
      ')</summary>' +
      '<ul class="revision-list">' +
      revs
        .map(function (r) {
          return (
            '<li class="revision-item">' +
            '<div class="revision-meta"><strong>' +
            esc(r.action) +
            '</strong><span>' +
            esc(shortTime(r.at)) +
            ' · ' +
            esc(r.generatedBy) +
            '</span></div>' +
            '<div class="revision-preview">' +
            esc(r.title) +
            '<br><span class="muted">' +
            esc(
              String(r.body || '')
                .replace(/\s+/g, ' ')
                .slice(0, 140),
            ) +
            (String(r.body || '').length > 140 ? '…' : '') +
            '</span></div>' +
            (draft.status !== 'approved'
              ? '<button type="button" class="btn btn-xs" data-caption-action="restore" data-rev-id="' +
                esc(r.id) +
                '">Restore</button>'
              : '') +
            '</li>'
          )
        })
        .join('') +
      '</ul>' +
      '</details>'
    )
  }

  function gapHtml(post, profile, gap) {
    const missing = (gap && gap.missingFacts) || ['Approved service or topic fact']
    return (
      '<div class="caption-grid">' +
      briefHtml(post, profile) +
      '<section class="caption-editor" aria-label="Caption editor">' +
      '<div class="caption-gap">' +
      icon('info', 16) +
      '<div><strong>This caption needs approved evidence first.</strong>' +
      '<p>Missing: ' +
      esc(missing.join(' ')) +
      '</p>' +
      '<p>Open Verified facts to approve or add the missing detail for ' +
      esc(profileLabel(profile, post.profileId)) +
      '. The planner will not invent a claim.</p></div>' +
      '</div>' +
      '<div class="caption-tools">' +
      '<button type="button" class="btn btn-primary" data-caption-action="facts">' +
      icon('check', 14) +
      'Review verified facts</button>' +
      '<button type="button" class="btn" data-caption-action="generate">Try again</button>' +
      '</div>' +
      '</section>' +
      '</div>'
    )
  }

  function renderCaption() {
    const body = $('#captionBody')
    if (!body) return
    const post = captionPost()
    if (!post) return
    const profile = getProfile(post.profileId)
    const draft = draftFor(post.id)
    const kicker = $('#captionKicker')
    const heading = $('#captionModalTitle')
    if (kicker)
      kicker.textContent = draft && draft.status === 'approved' ? 'Approved caption' : 'Caption draft'
    if (heading) heading.textContent = draft ? draft.title : post.title
    if (!draft) {
      body.innerHTML = gapHtml(post, profile, captionGap)
      return
    }
    const checks = evaluateDraft(post, draft, profile)
    const approved = draft.status === 'approved'
    const readonly = approved ? ' readonly' : ''
    const disabled = approved ? ' disabled' : ''
    const status = checks.status
    const approveDisabled =
      approved || checks.counts.correction > 0 || (draft.missingFacts || []).length > 0
    const hint = approved
      ? 'Approved work is locked. Reopen the draft to make changes.'
      : approveDisabled
        ? 'Fix the correction notes before approving.'
        : checks.counts.review
          ? 'You can approve with review notes after confirming them.'
          : 'Ready for a person to approve and copy.'
    const canExport = approved
    const exportRow = canExport
      ? '<div class="caption-export">' +
        '<button type="button" class="btn btn-sm" data-caption-action="copy">' +
        icon('copy', 13) +
        'Copy caption</button>' +
        '<button type="button" class="btn btn-sm" data-caption-action="download-txt">Download caption.txt</button>' +
        '<button type="button" class="btn btn-sm" data-caption-action="download-json">Download post.json</button>' +
        '</div>'
      : '<p class="caption-export-note">Approve the caption to copy or export it for Excel history.</p>'
    body.innerHTML =
      '<div class="caption-grid">' +
      briefHtml(post, profile) +
      '<section class="caption-editor" aria-label="Caption editor">' +
      '<div class="caption-editor-top">' +
      '<span class="caption-status-pill is-' +
      statusKey(status) +
      '" id="captionStatusPill">' +
      esc(status) +
      '</span>' +
      '<span class="caption-char" id="captionCharCount">' +
      esc(String((draft.body || '').length)) +
      ' characters</span>' +
      '</div>' +
      ((draft.missingFacts || []).length
        ? '<div class="caption-gap">' +
          icon('info', 15) +
          '<div><strong>Missing approved evidence</strong><p>' +
          esc(draft.missingFacts.join(' ')) +
          '</p></div></div>'
        : '') +
      '<div class="caption-field">' +
      '<label for="captionTitleInput">Caption title</label>' +
      '<input type="text" id="captionTitleInput" maxlength="160" value="' +
      esc(draft.title) +
      '" autocomplete="off"' +
      readonly +
      '>' +
      '<span class="caption-field-note">One complete sentence. No dashes, colons or semicolons.</span>' +
      '</div>' +
      '<div class="caption-field">' +
      '<label for="captionBodyInput">Caption body</label>' +
      '<textarea id="captionBodyInput" rows="10" spellcheck="true"' +
      readonly +
      '>' +
      esc(draft.body) +
      '</textarea>' +
      '<span class="caption-field-note">Keep two to four short paragraphs. Only use claims, numbers and offers backed by approved facts.</span>' +
      '</div>' +
      ctaPreviewHtml(post, profile, draft) +
      '<div class="caption-tools">' +
      '<button type="button" class="btn btn-sm" data-caption-action="generate"' +
      disabled +
      '>Regenerate</button>' +
      '<button type="button" class="btn btn-sm" data-caption-action="opening"' +
      disabled +
      '>Try another opening</button>' +
      '<button type="button" class="btn btn-sm" data-caption-action="angle"' +
      disabled +
      '>Try another angle</button>' +
      '<button type="button" class="btn btn-sm" data-caption-action="shorten"' +
      disabled +
      '>Shorten</button>' +
      '</div>' +
      '<div class="caption-approve-row">' +
      '<label class="caption-strict"><input type="checkbox" id="captionStrict"' +
      (captionStrict ? ' checked' : '') +
      '> Strict mode: keep phone numbers, emails and handles out of caption text</label>' +
      (approved
        ? '<button type="button" class="btn btn-sm" data-caption-action="reopen">Reopen draft</button>'
        : '<button type="button" class="btn btn-primary btn-sm" id="captionApproveBtn" data-caption-action="approve"' +
          (approveDisabled ? ' disabled' : '') +
          '>' +
          icon('check', 14) +
          'Approve caption</button>') +
      '</div>' +
      '<p class="caption-approve-hint" id="captionApproveHint">' +
      esc(hint) +
      '</p>' +
      exportRow +
      '<div class="caption-checks" id="captionChecks" aria-live="polite">' +
      checksHtml(checks) +
      '</div>' +
      revisionsHtml(draft) +
      '<details class="caption-ai">' +
      '<summary>Optional AI writer (off by default)</summary>' +
      '<p class="caption-ai-note">AI only runs when you choose Generate with AI. It sends this brief, the approved facts for this profile and a few recent opening lines to the provider you enter. It never sends the workbook file, unapproved facts or your key to this page. The key stays in this tab only.</p>' +
      '<div class="site-fields">' +
      '<div class="site-field"><label for="aiEndpoint">Provider endpoint</label><input type="url" id="aiEndpoint" placeholder="https://api.example.com/v1/chat/completions" value="' +
      esc(aiState.endpoint) +
      '" autocomplete="off" spellcheck="false"></div>' +
      '<div class="site-field"><label for="aiModel">Model</label><input type="text" id="aiModel" placeholder="model name" value="' +
      esc(aiState.model) +
      '" autocomplete="off" spellcheck="false"></div>' +
      '<div class="site-field wide"><label for="aiKey">API key (this tab only)</label><input type="password" id="aiKey" placeholder="Paste a key" value="' +
      esc(aiState.apiKey) +
      '" autocomplete="off" spellcheck="false"></div>' +
      '</div>' +
      '<div class="caption-ai-actions">' +
      '<button type="button" class="btn btn-sm" id="aiGenerateBtn" data-caption-action="ai"' +
      disabled +
      '>Generate with AI</button>' +
      '<span class="caption-ai-error" id="aiError" role="alert" hidden></span>' +
      '</div>' +
      '</details>' +
      '</section>' +
      '</div>'
  }

  function applyChecksToDom(post, draft, profile, checks) {
    const pill = $('#captionStatusPill')
    if (pill) {
      pill.textContent = checks.status
      pill.className = 'caption-status-pill is-' + statusKey(checks.status)
    }
    const checksBox = $('#captionChecks')
    if (checksBox) checksBox.innerHTML = checksHtml(checks)
    const charEl = $('#captionCharCount')
    if (charEl) charEl.textContent = String((draft.body || '').length) + ' characters'
    const heading = $('#captionModalTitle')
    if (heading) heading.textContent = draft.title || post.title
    const approveBtn = $('#captionApproveBtn')
    const hint = $('#captionApproveHint')
    if (approveBtn) {
      const disabled = checks.counts.correction > 0 || (draft.missingFacts || []).length > 0
      approveBtn.disabled = disabled
    }
    if (hint) {
      hint.textContent =
        checks.counts.correction > 0 || (draft.missingFacts || []).length > 0
          ? 'Fix the correction notes before approving.'
          : checks.counts.review
            ? 'You can approve with review notes after confirming them.'
            : 'Ready for a person to approve and copy.'
    }
  }

  function refreshOpenCaptionChecks() {
    const post = captionPost()
    const draft = post ? draftFor(post.id) : null
    if (!post || !draft) return
    const profile = getProfile(post.profileId)
    const checks = evaluateDraft(post, draft, profile)
    applyChecksToDom(post, draft, profile, checks)
    return checks
  }

  function openCaption(postId, opts) {
    opts = opts || {}
    const post = postById(postId)
    if (!post) return
    if (!captionOpen)
      captionLastFocus = opts.fromFacts
        ? factsLastFocus || document.activeElement
        : document.activeElement
    captionOpen = true
    captionPostId = postId
    captionStrict = true
    captionGap = null
    const modal = $('#captionModal')
    if (!modal) return
    modal.classList.add('is-open')
    modal.setAttribute('aria-hidden', 'false')
    syncBodyLock()
    if (!draftFor(post.id)) {
      const gen = generateCaption({
        brief: post,
        profile: getProfile(post.profileId),
        facts: factsFor(post.profileId),
        variants: defaultVariantsFor(post),
        today: todayIso(),
      })
      if (gen.ok) createOrUpdateDraft(post, gen, 'template', 'generated')
      else captionGap = gen
    }
    renderCaption()
    window.setTimeout(function () {
      const closeBtn = $('#captionClose')
      if (closeBtn) closeBtn.focus()
    }, 50)
  }

  function closeCaption(opts) {
    opts = opts || {}
    if (!captionOpen) return
    const post = captionPost()
    const draft = post ? draftFor(post.id) : null
    if (draft && draft.status !== 'approved') {
      pushRevision(draft, 'edited', draft.generatedBy)
      saveStore()
    }
    const modal = $('#captionModal')
    if (modal) {
      modal.classList.remove('is-open')
      modal.setAttribute('aria-hidden', 'true')
    }
    captionOpen = false
    captionPostId = null
    captionGap = null
    syncBodyLock()
    if (!opts.silent) {
      onChange()
      if (captionLastFocus && document.contains(captionLastFocus)) {
        captionLastFocus.focus({ preventScroll: true })
      }
    }
    if (!opts.fromFacts) captionLastFocus = null
  }

  function goToFactsFromCaption() {
    const post = captionPost()
    if (!post) return
    const pid = post.profileId
    const postId = post.id
    closeCaption({ silent: true, fromFacts: true })
    openFacts({ profileId: pid, returnPostId: postId })
  }

  function approveCurrent() {
    const post = captionPost()
    const draft = post ? draftFor(post.id) : null
    if (!post || !draft || draft.status === 'approved') return
    const checks = refreshOpenCaptionChecks()
    if (!checks) return
    if (checks.counts.correction > 0 || (draft.missingFacts || []).length > 0) {
      toast('Fix the correction notes before approving.')
      return
    }
    if (checks.counts.review > 0) {
      if (
        !window.confirm(
          'This caption has ' + checks.counts.review + ' review note(s). Approve it anyway?',
        )
      )
        return
    }
    pushRevision(draft, 'edited', draft.generatedBy)
    const now = new Date().toISOString()
    draft.status = 'approved'
    draft.approvedAt = now
    draft.updatedAt = now
    saveStore()
    onChange()
    renderCaption()
    toast('Caption approved. It is now locked for editing.')
  }

  function reopenCurrent() {
    const post = captionPost()
    const draft = post ? draftFor(post.id) : null
    if (!post || !draft || draft.status !== 'approved') return
    draft.status = 'draft'
    delete draft.approvedAt
    draft.updatedAt = new Date().toISOString()
    pushRevision(draft, 'reopened', draft.generatedBy)
    saveStore()
    onChange()
    renderCaption()
    toast('Caption reopened for editing.')
  }

  function restoreRevision(revId) {
    const post = captionPost()
    const draft = post ? draftFor(post.id) : null
    if (!post || !draft || draft.status === 'approved') return
    const rev = (draft.revisions || []).find((r) => r.id === revId)
    if (!rev) return
    pushRevision(draft, 'edited', draft.generatedBy)
    draft.title = rev.title
    draft.body = rev.body
    draft.factIds = (rev.factIds || []).slice()
    draft.missingFacts = (rev.missingFacts || []).slice()
    draft.generatedBy = rev.generatedBy || draft.generatedBy
    draft.updatedAt = new Date().toISOString()
    pushRevision(draft, 'restored', draft.generatedBy)
    saveStore()
    renderCaption()
    onChange()
    toast('Revision restored.')
  }

  function approvedCurrent() {
    const post = captionPost()
    const draft = post ? draftFor(post.id) : null
    if (!draft) return null
    if (draft.status !== 'approved') {
      toast('Approve the caption first.')
      return null
    }
    return draft
  }

  function handleCaptionClick(e) {
    const restore = e.target.closest('[data-caption-restore]')
    if (restore) {
      restoreRevision(restore.getAttribute('data-caption-restore'))
      return
    }
    const actionEl = e.target.closest('[data-caption-action]')
    if (!actionEl) return
    const act = actionEl.getAttribute('data-caption-action')
    const post = captionPost()
    if (!post) return
    const draft = draftFor(post.id)
    if (act === 'facts') {
      goToFactsFromCaption()
      return
    }
    if (act === 'generate' || act === 'opening' || act === 'angle' || act === 'shorten') {
      if (draft && draft.status === 'approved') {
        toast('Reopen the approved caption before making changes.')
        return
      }
      runTemplate(post, act)
      return
    }
    if (act === 'ai') {
      runAi(post)
      return
    }
    if (act === 'approve') {
      approveCurrent()
      return
    }
    if (act === 'reopen') {
      reopenCurrent()
      return
    }
    if (act === 'restore') {
      restoreRevision(actionEl.getAttribute('data-rev-id'))
      return
    }
    if (act === 'copy') {
      const d = approvedCurrent()
      if (d) copyText(d.body, 'Approved caption copied.')
      return
    }
    if (act === 'download-txt') {
      const d = approvedCurrent()
      if (d) download(d.body, (slugify(d.title) || post.id) + '.txt', 'text/plain')
      return
    }
    if (act === 'download-json') {
      const d = approvedCurrent()
      if (!d) return
      const payload = {
        title: d.title,
        caption: d.body,
        cta: d.cta,
        ctaUrl: d.ctaUrl || null,
        targetLabel: d.targetLabel,
        targetPage: d.targetUrl,
      }
      const approvedImage = approvedImageFor(currentPlan(), store, post.id)
      if (approvedImage && approvedImage.fileName) payload.image = approvedImage.fileName
      download(
        JSON.stringify(payload, null, 2),
        (slugify(d.title) || post.id) + '.json',
        'application/json',
      )
    }
  }

  function handleCaptionInput(e) {
    const target = e.target
    if (!target || !target.id) return
    if (target.id === 'aiEndpoint') {
      aiState.endpoint = target.value
      return
    }
    if (target.id === 'aiModel') {
      aiState.model = target.value
      return
    }
    if (target.id === 'aiKey') {
      aiState.apiKey = target.value
      return
    }
    if (target.id === 'captionStrict') {
      captionStrict = !!target.checked
      refreshOpenCaptionChecks()
      return
    }
    const post = captionPost()
    const draft = post ? draftFor(post.id) : null
    if (!post || !draft || draft.status === 'approved') return
    if (target.id !== 'captionTitleInput' && target.id !== 'captionBodyInput') return
    draft.title = target.id === 'captionTitleInput' ? target.value : draft.title
    draft.body = target.id === 'captionBodyInput' ? target.value : draft.body
    draft.updatedAt = new Date().toISOString()
    saveStore()
    refreshOpenCaptionChecks()
  }

  function handleCaptionFocusOut(e) {
    const post = captionPost()
    const draft = post ? draftFor(post.id) : null
    if (!post || !draft || draft.status === 'approved') return
    const t = e.target
    if (!t || (t.id !== 'captionTitleInput' && t.id !== 'captionBodyInput')) return
    pushRevision(draft, 'edited', draft.generatedBy)
    saveStore()
  }

  /* ============================================================
     EVENT WIRING
     ============================================================ */
  const captionModal = $('#captionModal')
  const factsModal = $('#factsModal')
  if (captionModal) {
    $('#captionClose').addEventListener('click', () => closeCaption())
    $('#captionBackdrop').addEventListener('click', () => closeCaption())
    $('#captionDialog').addEventListener('keydown', (e) => trapFocus(e, $('#captionDialog')))
    $('#captionBody').addEventListener('click', handleCaptionClick)
    $('#captionBody').addEventListener('input', handleCaptionInput)
    $('#captionBody').addEventListener('change', handleCaptionInput)
    $('#captionBody').addEventListener('focusout', handleCaptionFocusOut)
  }
  if (factsModal) {
    $('#factsClose').addEventListener('click', () => closeFacts())
    $('#factsBackdrop').addEventListener('click', () => closeFacts())
    $('#factsDialog').addEventListener('keydown', (e) => trapFocus(e, $('#factsDialog')))
    $('#factsBody').addEventListener('click', handleFactsClick)
    $('#factsBody').addEventListener('submit', handleFactsSubmit)
    $('#factsBody').addEventListener('change', (e) => {
      if (e.target && e.target.id === 'factsProfileSelect') {
        factsProfileId = e.target.value
        factsEditingId = null
        factsError('')
        renderFacts()
      }
    })
  }
  document.addEventListener('click', (e) => {
    const capBtn = e.target.closest('[data-caption-open]')
    if (capBtn) {
      e.preventDefault()
      const id = capBtn.getAttribute('data-caption-open')
      closeDrawer()
      openCaption(id)
      return
    }
    const factsBtn = e.target.closest('#factsOpen, [data-facts-plan]')
    if (factsBtn) {
      e.preventDefault()
      openFactsForPlan(factsBtn.getAttribute('data-facts-plan') || store.currentPlanId)
    }
  })
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    if (factsOpen) {
      e.preventDefault()
      e.stopImmediatePropagation()
      closeFacts()
      return
    }
    if (captionOpen) {
      e.preventDefault()
      e.stopImmediatePropagation()
      closeCaption()
    }
  })

  return {
    openCaption,
    closeCaption,
    openFacts,
    openFactsForPlan,
    closeFacts,
    isOpen: () => captionOpen || factsOpen,
    refreshIndicators,
    planSummary,
    evaluateDraft,
  }
}
