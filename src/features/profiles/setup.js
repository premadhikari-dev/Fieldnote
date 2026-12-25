import {
  INDUSTRY_LABELS,
  siteClean,
  safeDisplay,
  titleSafe,
  normalizeSiteUrl,
  comparableUrl,
  dedupeServices,
  cleanBusinessName,
  analyzeSite,
  siteProfileId,
  siteColorFor,
  shortProfileName,
} from '../../adapters/website/reader'

import catalog from '@catalog'
import { store, currentPlan, saveStore } from '../../adapters/browser/plans'
import {
  MONTH_NAMES,
  monthKeyOf,
  parseMonthKey,
  defaultNextMonthKey,
  monthNameOf,
  buildSlots,
  seasonForMonth,
} from '../../core/planner/dates'
import { capitalize } from '../../adapters/website/reader'
import { candidateFactsFromReview, mergeFactCandidates } from '../../core/facts/facts'
const { CLIENTS } = catalog
export function profileSetup({
  $,
  $$,
  icon,
  esc,
  prettyUrl,
  fmtRangeShort,
  genYearRange,
  syncBodyLock,
  trapFocus,
  toast,
  generateNewPlan,
  targetPlanId,
  afterPlanCreated,
}) {
  let siteState = null
  let siteLastFocus = null
  let siteRunId = 0

  /* ---------- Site modal rendering ---------- */
  function siteDefaultMonth(plan) {
    return parseMonthKey(defaultNextMonthKey(plan))
  }

  function openSiteModal(initialUrl) {
    const dm = siteDefaultMonth(currentPlan())
    const raw = typeof initialUrl === 'string' ? initialUrl.trim() : ''
    siteLastFocus = document.activeElement
    siteState = {
      phase: 'input',
      url: raw,
      stage: 0,
      error: '',
      month: dm.month,
      year: dm.year,
      analysis: null,
    }
    const modal = $('#siteModal')
    if (!modal) return
    modal.classList.add('is-open')
    modal.setAttribute('aria-hidden', 'false')
    syncBodyLock()
    if (raw) {
      runSiteAnalysis(raw)
      return
    }
    renderSiteModal()
    window.setTimeout(function () {
      const input = $('#siteUrlInput')
      if (input) input.focus()
    }, 80)
  }

  function openFromStart(rawUrl) {
    let normalized
    try {
      normalized = normalizeSiteUrl(rawUrl)
    } catch (e) {
      return {
        ok: false,
        error: e && e.message ? e.message : 'Enter a full website address, such as example.com.',
      }
    }
    openSiteModal(normalized)
    return { ok: true, url: normalized }
  }

  function closeSiteModal() {
    const modal = $('#siteModal')
    if (!modal) return
    modal.classList.remove('is-open')
    modal.setAttribute('aria-hidden', 'true')
    siteRunId += 1
    siteState = null
    syncBodyLock()
    if (siteLastFocus && typeof siteLastFocus.focus === 'function' && document.contains(siteLastFocus)) {
      siteLastFocus.focus({ preventScroll: true })
    }
    siteLastFocus = null
  }

  function renderSiteSteps(activeStage) {
    const labels = [
      'Reading the homepage',
      'Checking service, about, offer, and contact pages',
      'Finding local trust signals and offers',
      'Preparing your review',
    ]
    return (
      '<div class="site-progress" id="siteProgress">' +
      labels
        .map(function (label, i) {
          const cls = i < activeStage ? 'is-done' : i === activeStage ? 'is-active' : ''
          return (
            '<div class="site-step ' +
            cls +
            '" data-site-step="' +
            i +
            '"><span class="site-step-dot">' +
            (i < activeStage ? '' : i + 1) +
            '</span><span>' +
            esc(label) +
            '</span></div>'
          )
        })
        .join('') +
      '</div>'
    )
  }

  function updateSiteProgressUI() {
    if (!siteState || siteState.phase !== 'loading') return
    const wrap = $('#siteProgress')
    if (!wrap) return
    $$('[data-site-step]', wrap).forEach(function (el, i) {
      el.className =
        'site-step ' + (i < siteState.stage ? 'is-done' : i === siteState.stage ? 'is-active' : '')
      const dot = $('.site-step-dot', el)
      if (dot) dot.textContent = i < siteState.stage ? '' : String(i + 1)
    })
  }

  function renderSiteModal() {
    if (!siteState) return
    const body = $('#siteBody')
    const kicker = $('#siteKicker')
    const title = $('#siteTitle')
    if (!body) return

    if (siteState.phase === 'input') {
      kicker.textContent = 'New website'
      title.textContent = 'Analyze a site'
      body.innerHTML =
        '' +
        '<form class="site-form" id="siteUrlForm" novalidate>' +
        '<p class="site-help">Paste a business website link. The planner reads the homepage plus key service, about, offer, and contact pages. It then extracts the business name, city, phone, services, target pages, offers, and local trust signals. You can review and edit everything before the monthly plan is generated.</p>' +
        '<div class="site-url-row">' +
        '<label class="sr-only" for="siteUrlInput">Website link</label>' +
        '<input type="url" id="siteUrlInput" placeholder="https://example.com" autocomplete="off" spellcheck="false" value="' +
        esc(siteState.url || '') +
        '">' +
        '<button type="submit" class="btn btn-primary" id="siteAnalyzeBtn">' +
        icon('search', 15) +
        'Analyze site</button>' +
        '</div>' +
        '<div class="site-examples">' +
        Array.from(new Set(Object.values(CLIENTS).map((c) => c.site)))
          .map(
            (site) =>
              '<button type="button" class="site-example-btn" data-site-example="https://' +
              esc(site) +
              '/">' +
              esc(site) +
              '</button>',
          )
          .join('') +
        '</div>' +
        '<p class="site-help">Online analysis may send this URL and linked public pages to Jina Reader and Microlink. Only enter public sites. For offline entry use Add profile.</p>' +
        '<div class="site-actions">' +
        '<span class="site-foot-note">Analysis usually takes 5 to 20 seconds.</span>' +
        '<button type="button" class="link-btn" data-site-action="manual">Add a profile manually instead</button>' +
        '<button type="button" class="btn" data-site-action="cancel">Cancel</button>' +
        '</div>' +
        '</form>'
      return
    }

    if (siteState.phase === 'loading') {
      kicker.textContent = 'Analyzing'
      title.textContent = 'Reading the website'
      body.innerHTML =
        '' +
        '<p class="site-help" style="margin-bottom:12px">Reading <strong>' +
        esc(siteState.url) +
        '</strong>. Larger sites can take a little longer.</p>' +
        renderSiteSteps(siteState.stage) +
        '<p class="site-help" style="margin-top:12px">If the site blocks automated readers, the planner tries a public reader as a fallback. You can close this window at any time.</p>'
      return
    }

    if (siteState.phase === 'error') {
      kicker.textContent = 'Analyze a site'
      title.textContent = 'Could not read that site'
      body.innerHTML =
        '' +
        '<div class="site-error">' +
        esc(siteState.error || 'The site could not be analyzed.') +
        '</div>' +
        '<p class="site-help" style="margin-top:12px">Check that the link opens in a normal browser, remove any extra tracking text after the domain, and try again. Some sites block automated readers completely.</p>' +
        '<div class="site-actions">' +
        '<button type="button" class="link-btn" data-site-action="manual">Add profile manually</button>' +
        '<button type="button" class="btn" data-site-action="cancel">Close</button>' +
        '<button type="button" class="btn btn-primary" data-site-action="retry">Try again</button>' +
        '</div>'
      return
    }

    // Review phase
    const a = siteState.analysis
    kicker.textContent = 'Review and generate'
    title.textContent = a.manual ? 'Add a local profile' : 'Review the site details'
    const years = genYearRange(siteState.year)
    const monthOpts = MONTH_NAMES.map(function (m, i) {
      return (
        '<option value="' +
        (i + 1) +
        '"' +
        (siteState.month === i + 1 ? ' selected' : '') +
        '>' +
        m +
        '</option>'
      )
    }).join('')
    const yearOpts = years
      .map(function (y) {
        return (
          '<option value="' + y + '"' + (siteState.year === y ? ' selected' : '') + '>' + y + '</option>'
        )
      })
      .join('')
    const industryOpts = [
      ['hvac', 'HVAC'],
      ['plumbing', 'Plumbing'],
      ['hvac_plumbing', 'Plumbing and HVAC'],
      ['roofing', 'Roofing'],
      ['electrical', 'Electrical'],
      ['marketing', 'Marketing agency'],
      ['local_service', 'Other local service'],
    ]
      .map(function (pair) {
        return (
          '<option value="' +
          pair[0] +
          '"' +
          (a.industry === pair[0] ? ' selected' : '') +
          '>' +
          esc(pair[1]) +
          '</option>'
        )
      })
      .join('')
    const servicesText = a.services
      .map(function (s) {
        return s.name + ' | ' + s.url
      })
      .join('\n')
    const trustText = a.trustSignals.join('\n')
    const pages = []
    pages.push({ key: 'Home', url: a.pages.home.url })
    if (a.pages.contact) pages.push({ key: 'Contact', url: a.pages.contact.url })
    if (a.pages.about) pages.push({ key: 'About', url: a.pages.about.url })
    if (a.pages.offers) pages.push({ key: 'Offers', url: a.pages.offers.url })
    if (a.pages.blog) pages.push({ key: 'Blog', url: a.pages.blog.url })
    if (a.pages.serviceArea) pages.push({ key: 'Service area', url: a.pages.serviceArea.url })
    a.services.slice(0, 3).forEach(function (s) {
      pages.push({ key: s.name, url: s.url })
    })
    const pageRows = pages
      .filter(function (p, i, arr) {
        return (
          p.url &&
          arr.findIndex(function (x) {
            return comparableUrl(x.url) === comparableUrl(p.url)
          }) === i
        )
      })
      .map(function (p) {
        return (
          '<div class="site-page"><span class="site-page-name">' +
          esc(p.key) +
          '</span><span class="site-page-url">' +
          esc(prettyUrl(p.url)) +
          '</span></div>'
        )
      })
      .join('')

    const badges = [
      '<span class="site-badge is-good">' +
        icon('check', 12) +
        'Read with ' +
        esc(a.via === 'direct' ? 'a direct request' : 'a public reader') +
        '</span>',
      '<span class="site-badge">' +
        a.services.length +
        ' service' +
        (a.services.length === 1 ? '' : 's') +
        ' found</span>',
      '<span class="site-badge">' +
        a.trustSignals.length +
        ' trust signal' +
        (a.trustSignals.length === 1 ? '' : 's') +
        '</span>',
      a.phone
        ? '<span class="site-badge is-good">' + icon('phone', 12) + esc(a.phone) + '</span>'
        : '<span class="site-badge is-warn">No phone found</span>',
    ].join('')

    body.innerHTML =
      '' +
      (a.manual
        ? '<p class="site-help">Enter a name, city and one service per line. No website request is made. If skipped, the website uses example.org as a placeholder.</p><div class="site-field"><label for="offlineUrl">Website (optional)</label><input id="offlineUrl" placeholder="https://example.org/"></div>'
        : '<div class="site-review-head">' +
          '<h3 class="site-review-title">' +
          icon('check', 15) +
          'Site analyzed</h3>' +
          '<div class="site-badges">' +
          badges +
          '</div>' +
          '</div>' +
          '<p class="site-help" style="margin-bottom:12px">Source: <a href="' +
          esc(a.url) +
          '" target="_blank" rel="noopener noreferrer" style="color:#1d4ed8;font-weight:650">' +
          esc(prettyUrl(a.url)) +
          '</a>. Review the fields below. The business name, city, phone, services, trust signals, and industry all feed the generated posts. Verify every suggestion before use.</p>') +
      '<div class="site-fields">' +
      '<div class="site-field"><label for="siteNameInput">Business name</label><input type="text" id="siteNameInput" value="' +
      esc(a.name) +
      '" autocomplete="off"></div>' +
      '<div class="site-field"><label for="siteCityInput">City or service area</label><input type="text" id="siteCityInput" value="' +
      esc(a.cityDisplay || a.city || '') +
      '" placeholder="e.g. Pittsburgh, PA" autocomplete="off"></div>' +
      '<div class="site-field"><label for="sitePhoneInput">Phone number</label><input type="text" id="sitePhoneInput" value="' +
      esc(a.phone || '') +
      '" placeholder="(555) 555-5555" autocomplete="off"></div>' +
      '<div class="site-field"><label for="siteIndustrySelect">Industry</label><select id="siteIndustrySelect">' +
      industryOpts +
      '</select></div>' +
      '<div class="site-field wide"><label for="siteServicesInput">Services and target pages <span class="hint">One per line as Name | URL</span></label><textarea id="siteServicesInput" rows="4" spellcheck="false">' +
      esc(servicesText) +
      '</textarea></div>' +
      '<div class="site-field wide"><label for="siteTrustInput">Local trust signals <span class="hint">One per line</span></label><textarea id="siteTrustInput" rows="3" spellcheck="false">' +
      esc(trustText) +
      '</textarea></div>' +
      '<div class="site-field wide"><label>Pages found on the site</label><div class="site-pages">' +
      pageRows +
      '</div></div>' +
      '<div class="site-field wide"><label>Month for the new plan</label>' +
      '<div class="site-month"><div class="select-wrap"><label class="sr-only" for="siteMonthSelect">Month</label><select id="siteMonthSelect">' +
      monthOpts +
      '</select></div>' +
      '<div class="select-wrap"><label class="sr-only" for="siteYearSelect">Year</label><select id="siteYearSelect">' +
      yearOpts +
      '</select></div></div>' +
      '<div class="site-preview" id="siteMonthPreview"></div>' +
      '</div>' +
      '</div>' +
      '<p class="site-mini-note" style="margin-top:10px">The generator builds 8 posts for this business: 5 generic posts and 3 seasonal posts for the selected month, with all five intents covered. The details above are saved as pending facts. After the plan opens, open Verified facts to approve them before writing captions.</p>' +
      '<div class="site-actions">' +
      '<span class="site-foot-note">You can edit these fields before generating.</span>' +
      '<button type="button" class="btn" data-site-action="cancel">Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="siteGenerateBtn">' +
      icon('check', 15) +
      'Generate monthly plan</button>' +
      '</div>'

    updateSiteMonthPreview()
  }

  function siteSelectedMonthKey() {
    return monthKeyOf(Number($('#siteYearSelect').value), Number($('#siteMonthSelect').value))
  }

  function updateSiteMonthPreview() {
    if (!siteState || siteState.phase !== 'review') return
    const mSel = $('#siteMonthSelect')
    const ySel = $('#siteYearSelect')
    const preview = $('#siteMonthPreview')
    if (!mSel || !ySel || !preview) return
    const year = Number(ySel.value)
    const month = Number(mSel.value)
    siteState.month = month
    siteState.year = year
    const slots = buildSlots(year, month)
    preview.innerHTML =
      icon('calendar', 14) +
      '<span>4 weeks: ' +
      esc(fmtRangeShort(slots[0].date, slots[7].date)) +
      ' &middot; Season: ' +
      esc(capitalize(seasonForMonth(month))) +
      '</span>'
  }

  async function runSiteAnalysis(rawUrl) {
    let normalized
    try {
      normalized = normalizeSiteUrl(rawUrl)
    } catch (e) {
      siteState.url = rawUrl
      siteState.phase = 'error'
      siteState.error = e.message
      renderSiteModal()
      return
    }
    const runId = ++siteRunId
    siteState.url = normalized
    siteState.phase = 'loading'
    siteState.stage = 0
    siteState.error = ''
    renderSiteModal()
    const stageCallback = function (stage) {
      if (!siteState || siteRunId !== runId) return
      siteState.stage = stage
      updateSiteProgressUI()
    }
    try {
      const analysis = await analyzeSite(normalized, stageCallback)
      if (!siteState || siteRunId !== runId) return
      siteState.analysis = analysis
      siteState.phase = 'review'
      siteState.stage = 4
      renderSiteModal()
    } catch (e) {
      if (!siteState || siteRunId !== runId) return
      siteState.phase = 'error'
      siteState.error = e && e.message ? e.message : 'The site could not be analyzed.'
      renderSiteModal()
    }
  }

  function parseServicesInput(text, analysis) {
    const out = []
    const lines = String(text || '').split(/\r?\n/)
    const homeUrl = analysis.pages && analysis.pages.home ? analysis.pages.home.url : analysis.url
    lines.forEach(function (line) {
      const raw = siteClean(line)
      if (!raw) return
      let name = raw
      let url = ''
      const sep = raw.indexOf('|')
      if (sep !== -1) {
        name = siteClean(raw.slice(0, sep))
        url = siteClean(raw.slice(sep + 1))
      }
      let safeUrl = homeUrl
      if (url) {
        try {
          let candidate = url
          if (!/^https?:\/\//i.test(candidate)) candidate = 'https://' + candidate
          const u = new URL(candidate)
          if (/^https?:$/.test(u.protocol)) safeUrl = u.toString()
        } catch (e) {
          safeUrl = homeUrl
        }
      }
      const title = titleSafe(name) || titleSafe(analysis.name) + ' Services'
      if (title) out.push({ name: safeDisplay(title), url: safeUrl })
    })
    return dedupeServices(out).slice(0, 8)
  }

  function parseTrustInput(text, city) {
    const lines = String(text || '')
      .split(/\r?\n/)
      .map(safeDisplay)
      .filter(Boolean)
    const out = []
    lines.forEach(function (line) {
      if (
        line &&
        !out.some(function (x) {
          return x.toLowerCase() === line.toLowerCase()
        })
      )
        out.push(line)
    })
    if (!out.length)
      out.push(
        city
          ? 'Local team serving ' + city.split(',')[0].trim()
          : 'Local business serving the community',
      )
    return out.slice(0, 8)
  }

  function handleSiteGenerate() {
    if (!siteState || siteState.phase !== 'review' || !siteState.analysis) return
    const a = siteState.analysis
    const name = cleanBusinessName($('#siteNameInput').value) || a.name || a.domain
    const cityInput = siteClean($('#siteCityInput').value) || a.cityDisplay || ''
    const phone = siteClean($('#sitePhoneInput').value) || ''
    const industry = $('#siteIndustrySelect').value || a.industry || 'local_service'
    const services = parseServicesInput($('#siteServicesInput').value, a)
    const trustSignals = parseTrustInput($('#siteTrustInput').value, cityInput)
    const monthKey = siteSelectedMonthKey()
    const month = Number(monthKey.split('-')[1])
    const season = seasonForMonth(month)
    if (a.manual && (!siteClean($('#siteNameInput').value) || !cityInput || !services.length)) {
      alert('Enter the business name, location and at least one service.')
      return
    }
    if (a.manual) {
      try {
        a.url = normalizeSiteUrl($('#offlineUrl').value.trim() || 'example.org')
        a.domain = new URL(a.url).hostname
        a.pages.home.url = a.url
        services.forEach((s) => {
          if (s.url === 'https://example.org/') s.url = a.url
        })
      } catch (err) {
        alert(err.message)
        return
      }
    }
    const pid = a.manual ? 'site_' + crypto.randomUUID() : siteProfileId(a.url)
    const colors = siteColorFor(pid)
    const home = a.pages && a.pages.home ? a.pages.home : { label: 'Home', url: a.url }
    if (!services.length) services.push({ name: titleSafe(name) + ' Services', url: home.url })
    pagesEnsure: {
      a.pages.home = { label: 'Home', url: home.url }
      if (!a.pages.contact) a.pages.contact = { label: 'Contact ' + name, url: home.url }
      if (!a.pages.about) a.pages.about = { label: 'About ' + name, url: home.url }
    }
    const mergedAnalysis = {
      url: a.url,
      domain: a.domain,
      via: a.via,
      fetchedPages: a.fetchedPages || [],
      name: name,
      city: cityInput,
      cityDisplay: cityInput,
      phone: phone,
      industry: industry,
      industryLabel: INDUSTRY_LABELS[industry] || 'local service',
      services: services,
      pages: a.pages,
      trustSignals: trustSignals,
      hasOffers: !!a.pages.offers || a.hasOffers,
      hasDiscount: a.hasDiscount,
      hasFreeEstimate: a.hasFreeEstimate,
      hasFreeAudit: a.hasFreeAudit,
      hasFinancing: a.hasFinancing,
      hasEmergency: a.hasEmergency,
      analyzedAt: new Date().toISOString(),
    }
    const profile = {
      name: name,
      tableName: name,
      short: shortProfileName(name),
      badge: '',
      location: cityInput || a.domain,
      chipMeta: cityInput || a.domain,
      color: colors.color,
      soft: colors.soft,
      ring: colors.ring,
      phone: phone,
      site: a.domain,
      source: 'analyzed',
      city: cityInput,
      industry: industry,
      industryLabel: mergedAnalysis.industryLabel,
      analysis: mergedAnalysis,
    }
    const targetId = targetPlanId(monthKey, [pid])
    if (store.plans[targetId]) {
      const ok = window.confirm(
        'A saved plan already exists for ' +
          monthNameOf(month) +
          ' ' +
          parseMonthKey(monthKey).year +
          ' and ' +
          name +
          '. Replacing it will clear its used marks. Continue?',
      )
      if (!ok) return
    }
    store.profiles[pid] = profile
    if (!store.facts || typeof store.facts !== 'object') store.facts = {}
    const candidates = candidateFactsFromReview(pid, profile, mergedAnalysis, new Date().toISOString())
    store.facts[pid] = mergeFactCandidates(store.facts[pid], candidates)
    const source = { id: 'site-source', posts: [], used: {}, siteLabel: name }
    const plan = generateNewPlan(monthKey, new Set(), source, [pid])
    plan.source = a.manual ? 'manual' : 'site'
    plan.siteLabel = name
    plan.analysisUrl = a.manual ? '' : a.url
    store.plans[plan.id] = plan
    store.currentPlanId = plan.id
    saveStore()
    closeSiteModal()
    if (typeof afterPlanCreated === 'function') afterPlanCreated()
    toast(plan.label + ' plan created for ' + name + ' with ' + plan.posts.length + ' posts.')
  }

  function bindSiteEvents() {
    const siteBtn = $('#siteBtn')
    if (siteBtn) siteBtn.addEventListener('click', openSiteModal)
    $('#siteClose').addEventListener('click', closeSiteModal)
    $('#siteBackdrop').addEventListener('click', closeSiteModal)
    $('#siteDialog').addEventListener('keydown', function (e) {
      trapFocus(e, $('#siteDialog'))
    })

    $('#siteBody').addEventListener('submit', function (e) {
      if (e.target.id === 'siteUrlForm') {
        e.preventDefault()
        const input = $('#siteUrlInput')
        if (!siteState) return
        siteState.url = input ? input.value : ''
        runSiteAnalysis(siteState.url)
      }
    })

    $('#siteBody').addEventListener('click', function (e) {
      if (!siteState) return
      const example = e.target.closest('[data-site-example]')
      if (example) {
        const input = $('#siteUrlInput')
        if (input) {
          input.value = example.getAttribute('data-site-example')
          input.focus()
        }
        return
      }
      const action = e.target.closest('[data-site-action]')
      if (action) {
        const act = action.getAttribute('data-site-action')
        if (act === 'cancel') {
          closeSiteModal()
          return
        }
        if (act === 'manual') {
          manualProfile()
          return
        }
        if (act === 'retry') {
          siteState.phase = 'input'
          siteState.error = ''
          renderSiteModal()
          window.setTimeout(function () {
            const input = $('#siteUrlInput')
            if (input) input.focus()
          }, 40)
          return
        }
      }
      if (e.target.closest('#siteGenerateBtn')) {
        handleSiteGenerate()
      }
    })

    $('#siteBody').addEventListener('change', function (e) {
      if (!siteState || siteState.phase !== 'review') return
      if (e.target.id === 'siteMonthSelect' || e.target.id === 'siteYearSelect') updateSiteMonthPreview()
    })
  }
  function manualProfile() {
    if (!siteState) openSiteModal()
    if (!siteState) return
    siteRunId += 1
    siteState.phase = 'review'
    siteState.error = ''
    siteState.url = ''
    siteState.analysis = {
      manual: true,
      url: 'https://example.org/',
      domain: 'example.org',
      via: 'manual',
      industry: 'local_service',
      pages: { home: { url: 'https://example.org/' } },
      services: [],
      trustSignals: [],
    }
    renderSiteModal()
    const nameInput = $('#siteNameInput')
    if (nameInput) nameInput.focus()
  }
  return { manualProfile, openFromStart, bindSiteEvents, closeSiteModal, isOpen: () => !!siteState }
}
