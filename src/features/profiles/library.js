import {
  siteClean,
  safeDisplay,
  titleSafe,
  lowerSafe,
  withArticle,
  comparableUrl,
  pickSecondaryService,
  INDUSTRY_LABELS,
  SITE_EVENT_OCCASION,
  SITE_SEASON_DEFS,
  capitalize,
} from '../../adapters/website/reader'
export function seasonServiceFor(profile, season) {
  const a = profile.analysis || {}
  const services =
    a.services && a.services.length ? a.services : [{ name: 'Local Services', url: a.url || '' }]
  const industry = profile.industry || a.industry || 'local_service'
  const defs = SITE_SEASON_DEFS[industry]
  if (defs && defs[season]) {
    const def = defs[season]
    let match = null
    for (let i = 0; i < def.keywords.length && !match; i++) {
      const keyword = def.keywords[i]
      match =
        services.find(function (s) {
          return (s.name + ' ' + s.url).toLowerCase().indexOf(keyword) !== -1
        }) || null
    }
    return { def: def, service: match || services[0] }
  }
  const primary = services[0]
  const phrase = titleSafe(primary.name) || 'Service Visit'
  return {
    service: primary,
    def: {
      phrase: phrase,
      lower: lowerSafe(primary.name) || 'service visit',
      keywords: [primary.name],
      clue: 'warning signs, repeat problems, or questions about timing and cost',
      system: 'home or system',
      visual: 'Team member helping a customer with ' + titleSafe(primary.name) + '.',
    },
  }
}

export function buildSiteLibrary(profile, season) {
  const a = profile.analysis || {}
  const home =
    a.pages && a.pages.home
      ? a.pages.home
      : { label: 'Home', url: a.url || 'https://' + (profile.site || '') }
  const homeUrl = home.url
  const services = (
    a.services && a.services.length
      ? a.services
      : [{ name: (profile.industryLabel || 'Local Service') + ' Services', url: homeUrl }]
  ).map(function (s) {
    return {
      name: titleSafe(s.name) || titleSafe(profile.tableName) + ' Services',
      url: s.url || homeUrl,
    }
  })
  const primary = services[0]
  const secondaryPick = pickSecondaryService(services, primary)
  const hasSecondary = !!secondaryPick
  const secondary = secondaryPick || primary
  const about =
    a.pages && a.pages.about && a.pages.about.url
      ? a.pages.about
      : { label: 'About ' + titleSafe(profile.tableName), url: homeUrl }
  const contact =
    a.pages && a.pages.contact && a.pages.contact.url
      ? a.pages.contact
      : { label: 'Contact ' + titleSafe(profile.tableName), url: homeUrl }
  const offers = a.pages && a.pages.offers && a.pages.offers.url ? a.pages.offers : null
  const blog = a.pages && a.pages.blog && a.pages.blog.url ? a.pages.blog : null
  const city = titleSafe(String(profile.city || '').split(',')[0]) || ''
  const cityPhrase = city ? ' in ' + city : ''
  const biz = titleSafe(profile.tableName || profile.name) || 'Your Business'
  const industry = profile.industry || a.industry || 'local_service'
  const industryLabel = profile.industryLabel || INDUSTRY_LABELS[industry] || 'local service'
  const trustList = (
    a.trustSignals && a.trustSignals.length
      ? a.trustSignals
      : [city ? 'Local team serving ' + city : 'Local business serving the community']
  )
    .map(safeDisplay)
    .filter(Boolean)
  const trustFor = function (i) {
    return trustList[i % trustList.length] || 'Local team serving ' + (city || 'the community')
  }
  const contactIsPage = comparableUrl(contact.url) !== comparableUrl(homeUrl)
  const phone = siteClean(profile.phone || a.phone || '')
  const contactCta = contactIsPage
    ? { cta: 'Book', ctaUrl: contact.url }
    : phone
      ? { cta: 'Call now', ctaUrl: null }
      : { cta: 'Learn more', ctaUrl: contact.url }
  const seasonal = seasonServiceFor(profile, season)
  const def = seasonal.def
  const seasonalSvc = seasonal.service
  const offerTarget = offers || contact
  const isMarketing = industry === 'marketing'
  const primaryLower = lowerSafe(primary.name) || 'services'
  const secondaryLower = lowerSafe(secondary.name) || primaryLower
  const occasion = SITE_EVENT_OCCASION[season] || 'Hosting for the Season'
  const seasonCap = capitalize(season)

  const seasonalBlueprints = [
    {
      key: 'SITE-S1',
      variation: 'Seasonal',
      intent: 'Transactional',
      recurrence: 'Seasonal',
      title: isMarketing
        ? 'Book a Marketing Planning Session for {Month}' + cityPhrase
        : 'Book ' + withArticle(def.phrase) + ' for {Month}' + cityPhrase,
      keyword: isMarketing
        ? 'marketing planning session' + (city ? ' ' + city : '')
        : def.lower + (city ? ' ' + city : ''),
      secondary: isMarketing
        ? ['marketing planning' + cityPhrase, 'local marketing team' + cityPhrase]
        : [def.lower + ' near me', industryLabel + ' company' + cityPhrase],
      focus: isMarketing
        ? 'Promote a marketing planning session for {Month} for local business owners.'
        : 'Promote ' + withArticle(def.lower) + ' for {Month} for customers' + cityPhrase + '.',
      trust: trustFor(1),
      angle: isMarketing
        ? 'Use this in {Month} to invite business owners to plan their next quarter before the busy season begins. Explain what the planning session covers and invite them to book.'
        : 'Use this in {Month} to reach customers' +
          cityPhrase +
          ' before ' +
          season +
          ' conditions put pressure on their ' +
          def.system +
          '. Explain what the visit covers, then invite them to book.',
      visual: def.visual,
      targetLabel: seasonalSvc.name,
      targetUrl: seasonalSvc.url,
      cta: contactCta.cta,
      ctaUrl: contactCta.ctaUrl,
    },
    {
      key: 'SITE-S2',
      variation: 'Tips',
      intent: 'Informational',
      recurrence: 'Seasonal',
      title: isMarketing
        ? 'Learn What to Check in Your Marketing Funnel During {Month}'
        : 'Learn the ' +
          seasonCap +
          ' Warning Signs That Mean It Is Time to Book ' +
          withArticle(def.phrase),
      keyword: isMarketing
        ? 'marketing funnel review' + cityPhrase
        : def.lower + ' warning signs' + (city ? ' ' + city : ''),
      secondary: isMarketing
        ? ['lead generation audit' + cityPhrase, 'marketing funnel' + cityPhrase]
        : ['when to book ' + def.lower, industryLabel + ' warning signs' + cityPhrase],
      focus: isMarketing
        ? 'Help business owners spot the warning signs of a leaking marketing funnel in {Month}.'
        : 'Help customers spot ' +
          season +
          ' warning signs that mean it is time to book ' +
          withArticle(def.lower) +
          '.',
      trust: trustFor(2),
      angle: isMarketing
        ? 'Use this tips post to walk through ' +
          def.clue +
          '. Keep the advice practical and invite readers to review their marketing numbers with a professional.'
        : 'Use this ' +
          season +
          ' tips post to walk through ' +
          def.clue +
          '. Keep the advice practical and invite readers to book when they notice these signs.',
      visual: 'Homeowner and technician reviewing ' + def.lower + ' warning signs in a clean home.',
      targetLabel: blog ? blog.label : seasonalSvc.name,
      targetUrl: blog ? blog.url : seasonalSvc.url,
      cta: 'Learn more',
      ctaUrl: blog ? blog.url : seasonalSvc.url,
    },
    {
      key: 'SITE-S3',
      variation: 'Event',
      intent: 'Event',
      recurrence: 'Seasonal',
      title: isMarketing
        ? 'Book a Strategy Session for {Month} Before Your Busy Season Calendar Fills Up'
        : occasion + '? Book ' + withArticle(def.phrase) + ' Before Guests Arrive' + cityPhrase,
      keyword: isMarketing
        ? 'marketing strategy session' + cityPhrase
        : def.lower + (city ? ' ' + city : ''),
      secondary: isMarketing
        ? ['HVAC marketing agency' + cityPhrase, 'marketing strategy session']
        : [industryLabel + ' appointment' + cityPhrase, 'book ' + def.lower + ' before guests arrive'],
      focus: isMarketing
        ? 'Use the planning window in {Month} to invite business owners to a strategy session before the busy season.'
        : 'Use ' +
          occasion.toLowerCase() +
          ' in {Month} as a reason to book ' +
          withArticle(def.lower) +
          ' before guests arrive.',
      trust: trustFor(3),
      angle: isMarketing
        ? 'In {Month}, business owners are planning for the busy season ahead. Invite them to book a strategy session and leave with a clear plan for the next quarter.'
        : 'In {Month}, guests and a busier home can put extra demand on the ' +
          def.system +
          '. Invite customers to book ' +
          withArticle(def.lower) +
          ' before the gathering so the focus stays on the visit, not a breakdown.',
      visual: isMarketing
        ? 'Strategist and business owner on a video call with a marketing plan on screen.'
        : 'Warm home with guests in the background and a technician finishing a ' +
          def.lower +
          ' check.',
      targetLabel: seasonalSvc.name,
      targetUrl: seasonalSvc.url,
      cta: contactCta.cta,
      ctaUrl: contactCta.ctaUrl,
    },
  ]

  let offerBlueprint
  if (a.hasOffers && offers) {
    offerBlueprint = {
      key: 'SITE-G3',
      variation: 'Sale',
      intent: 'Transactional',
      recurrence: 'Generic',
      title: 'Ask About Current ' + titleSafe(primary.name) + ' Offers Before You Book' + cityPhrase,
      keyword: industryLabel + ' offers' + cityPhrase,
      secondary: [industryLabel + ' coupons' + cityPhrase, primaryLower + ' special' + cityPhrase],
      focus: 'Invite customers to check current offers before booking ' + lowerSafe(primary.name) + '.',
      trust: trustFor(5),
      angle:
        'Use this sale post only when a current offer is active. Confirm the details on the offers page before posting and avoid quoting a price unless it is current.',
      visual: 'Customer viewing a current offer on a tablet with a team member.',
      targetLabel: offers.label || 'Current Offers',
      targetUrl: offers.url,
      cta: 'Learn more',
      ctaUrl: offers.url,
    }
    if (a.hasDiscount) offerBlueprint.variation = 'Discount'
  } else if (a.hasFreeAudit) {
    offerBlueprint = {
      key: 'SITE-G3',
      variation: 'Deal',
      intent: 'Transactional',
      recurrence: 'Generic',
      title: 'Request a Free Marketing Audit Before Your Next Campaign' + cityPhrase,
      keyword: 'free marketing audit' + cityPhrase,
      secondary: ['marketing audit' + cityPhrase, primaryLower + ' review' + cityPhrase],
      focus: 'Promote a free marketing audit for local business owners.',
      trust: trustFor(5),
      angle:
        'Use this deal post to explain what the free audit reviews and what the business owner receives. Confirm that the audit is still free before posting.',
      visual: 'Strategist reviewing an audit report with a business owner on a video call.',
      targetLabel: contact.label || 'Contact ' + biz,
      targetUrl: contact.url,
      cta: contactCta.cta,
      ctaUrl: contactCta.ctaUrl,
    }
  } else if (a.hasFreeEstimate) {
    offerBlueprint = {
      key: 'SITE-G3',
      variation: 'Deal',
      intent: 'Transactional',
      recurrence: 'Generic',
      title: 'Request a Free Estimate for Your ' + titleSafe(primary.name) + ' Project' + cityPhrase,
      keyword: 'free estimate ' + industryLabel + cityPhrase,
      secondary: [primaryLower + ' quote' + cityPhrase, industryLabel + ' estimate' + cityPhrase],
      focus: 'Promote free estimates for ' + lowerSafe(primary.name) + ' projects.',
      trust: trustFor(5),
      angle:
        'Use this deal post to explain what the free estimate includes and what happens after a customer requests one. Confirm that the offer is still current before posting.',
      visual: 'Homeowner reviewing a written estimate with a team member at the kitchen table.',
      targetLabel: contact.label || 'Free Estimate',
      targetUrl: contact.url,
      cta: contactCta.cta,
      ctaUrl: contactCta.ctaUrl,
    }
  } else if (a.hasFinancing) {
    offerBlueprint = {
      key: 'SITE-G3',
      variation: 'Deal',
      intent: 'Transactional',
      recurrence: 'Generic',
      title:
        'Ask About Financing Options for Your Next ' + titleSafe(primary.name) + ' Project' + cityPhrase,
      keyword: 'financing ' + industryLabel + cityPhrase,
      secondary: [
        primaryLower + ' financing' + cityPhrase,
        industryLabel + ' payment options' + cityPhrase,
      ],
      focus: 'Introduce financing options for ' + lowerSafe(primary.name) + ' projects.',
      trust: trustFor(5),
      angle:
        'Use this deal post to explain that financing may help customers move forward with a needed project. Confirm current terms before posting.',
      visual: 'Homeowner reviewing payment options with a team member on a tablet.',
      targetLabel: offers ? offers.label : contact.label || 'Contact ' + biz,
      targetUrl: offerTarget.url,
      cta: 'Learn more',
      ctaUrl: offerTarget.url,
    }
  } else {
    offerBlueprint = {
      key: 'SITE-G3',
      variation: 'Sale',
      intent: 'Transactional',
      recurrence: 'Generic',
      title: 'Ask About Current ' + titleSafe(primary.name) + ' Specials Before You Book' + cityPhrase,
      keyword: lowerSafe(primary.name) + ' specials' + cityPhrase,
      secondary: [industryLabel + ' specials' + cityPhrase, primaryLower + ' cost' + cityPhrase],
      focus:
        'Invite customers to ask about current specials before booking ' + lowerSafe(primary.name) + '.',
      trust: trustFor(5),
      angle:
        'Use this sale post only when a current offer is active. Confirm details with the business before posting and avoid quoting a price unless it is current.',
      visual: 'Customer asking a team member about current specials at a kitchen table.',
      targetLabel: contact.label || 'Contact ' + biz,
      targetUrl: contact.url,
      cta: contactIsPage ? 'Learn more' : contactCta.cta,
      ctaUrl: contact.url,
    }
  }

  let fifthBlueprint
  if (hasSecondary) {
    fifthBlueprint = {
      key: 'SITE-G5',
      variation: 'Service Highlight',
      intent: 'Commercial',
      recurrence: 'Generic',
      title: 'Get ' + titleSafe(secondary.name) + cityPhrase + ' Before a Small Problem Gets Bigger',
      keyword: secondaryLower + (city ? ' ' + city : ''),
      secondary: [secondaryLower + ' near me', lowerSafe(secondary.name) + ' cost' + cityPhrase],
      focus: 'Promote ' + lowerSafe(secondary.name) + ' for customers' + cityPhrase + '.',
      trust: trustFor(7),
      angle:
        'Use this evergreen service post to explain when customers should book ' +
        lowerSafe(secondary.name) +
        ' and what the visit includes. Invite readers to book or call.',
      visual: 'Technician helping a customer with ' + titleSafe(secondary.name) + cityPhrase + '.',
      targetLabel: secondary.name,
      targetUrl: secondary.url,
      cta: contactCta.cta,
      ctaUrl: contactCta.ctaUrl,
    }
  } else if (a.hasFinancing) {
    fifthBlueprint = {
      key: 'SITE-G5',
      variation: 'Generic',
      intent: 'Commercial',
      recurrence: 'Generic',
      title:
        'Ask About Financing Options for Your Next ' + titleSafe(primary.name) + ' Project' + cityPhrase,
      keyword: 'financing ' + industryLabel + cityPhrase,
      secondary: [
        primaryLower + ' financing' + cityPhrase,
        industryLabel + ' payment options' + cityPhrase,
      ],
      focus: 'Introduce financing options for ' + lowerSafe(primary.name) + ' projects.',
      trust: trustFor(7),
      angle:
        'Use this evergreen consideration post to explain that financing may help customers move forward with a needed project. Confirm current terms before posting.',
      visual: 'Homeowner reviewing payment options with a team member on a tablet.',
      targetLabel: offerTarget.label || 'Contact ' + biz,
      targetUrl: offerTarget.url,
      cta: 'Learn more',
      ctaUrl: offerTarget.url,
    }
  } else {
    fifthBlueprint = {
      key: 'SITE-G5',
      variation: 'Generic',
      intent: 'Commercial',
      recurrence: 'Generic',
      title: 'Get a Clear Quote Before You Book ' + titleSafe(primary.name) + cityPhrase,
      keyword: lowerSafe(primary.name) + ' quote' + cityPhrase,
      secondary: [lowerSafe(primary.name) + ' cost' + cityPhrase, industryLabel + ' quote' + cityPhrase],
      focus:
        'Encourage customers to request a clear quote before booking ' + lowerSafe(primary.name) + '.',
      trust: trustFor(7),
      angle:
        'Use this evergreen consideration post. Explain what the quote covers and invite readers to contact the team.',
      visual: 'Homeowner reviewing a written quote with a team member.',
      targetLabel: contact.label || 'Contact ' + biz,
      targetUrl: contact.url,
      cta: contactCta.cta,
      ctaUrl: contactCta.ctaUrl,
    }
  }

  const genericBlueprints = [
    {
      key: 'SITE-G1',
      variation: 'Service Highlight',
      intent: 'Commercial',
      recurrence: 'Generic',
      title: 'Get ' + titleSafe(primary.name) + cityPhrase + ' From a Local Team You Can Trust',
      keyword: primaryLower + (city ? ' ' + city : ''),
      secondary: [primaryLower + ' near me', industryLabel + ' company' + cityPhrase],
      focus: 'Promote ' + lowerSafe(primary.name) + ' for customers' + cityPhrase + '.',
      trust: trustFor(4),
      angle:
        'Use this evergreen service post. Lead with the problem ' +
        lowerSafe(primary.name) +
        ' solves, mention the local team, and invite readers to book or call.',
      visual:
        'Technician or team member helping a customer with ' +
        titleSafe(primary.name) +
        cityPhrase +
        '.',
      targetLabel: primary.name,
      targetUrl: primary.url,
      cta: contactCta.cta,
      ctaUrl: contactCta.ctaUrl,
    },
    {
      key: 'SITE-G2',
      variation: 'Local Spotlight',
      intent: 'Local',
      recurrence: 'Generic',
      title: 'Meet the Local Team Behind ' + biz + cityPhrase,
      keyword: industryLabel + ' company' + cityPhrase,
      secondary: [
        industryLabel + ' contractor' + cityPhrase,
        'local ' + industryLabel + ' company' + cityPhrase,
      ],
      focus:
        'Build local trust by introducing ' +
        biz +
        ' and the people behind the service' +
        cityPhrase +
        '.',
      trust: trustFor(0),
      angle:
        'Use this local spotlight post to share where the team is based, who it serves, and the trust signals that set it apart. Pull details from the about page and keep every claim specific to the business.',
      visual: 'Team photo or service van in ' + (city || 'the local area') + '.',
      targetLabel: about.label || 'About ' + biz,
      targetUrl: about.url,
      cta: 'Learn more',
      ctaUrl: about.url,
    },
    offerBlueprint,
    {
      key: 'SITE-G4',
      variation: 'Tips',
      intent: 'Informational',
      recurrence: 'Generic',
      title: 'Learn What to Ask Before You Book ' + titleSafe(primary.name) + cityPhrase,
      keyword: 'questions to ask before hiring ' + industryLabel + ' contractor' + cityPhrase,
      secondary: [
        lowerSafe(primary.name) + ' cost' + cityPhrase,
        'how to choose ' + industryLabel + ' contractor' + cityPhrase,
      ],
      focus: 'Help customers ask better questions before booking ' + lowerSafe(primary.name) + '.',
      trust: trustFor(6),
      angle:
        'Use this evergreen tips post to explain what to check, what to ask, and when to call a professional. Link readers to the service page for details.',
      visual: 'Homeowner reviewing a checklist with a technician at the kitchen table.',
      targetLabel: primary.name,
      targetUrl: primary.url,
      cta: 'Learn more',
      ctaUrl: primary.url,
    },
    fifthBlueprint,
  ]

  /** @type {Record<string, typeof seasonalBlueprints>} */
  const seasonalMap = {}
  seasonalMap[season] = seasonalBlueprints
  return { generic: genericBlueprints, seasonal: seasonalMap }
}
