import type {
  Citation,
  Deliverable,
  EngineContext,
  OfflineEngineInput,
  PlatformEngineSpec,
  QualityFinding,
  ValidationContext,
} from './types'
import { CTA_TYPES, buildOfflineForPlatform } from './platform-offline'
import { formats } from '../channels'
import { cleanText, isIsoDate, isIsoTime, safeHttpUrl, uniqueList, wordCount } from './util'

const RETRIEVED = '2026-12-29'

export const PLATFORM_CITATIONS = {
  gbpHelp: {
    title: 'Create & manage posts on your Business Profile',
    url: 'https://support.google.com/business/answer/7342169?hl=en',
    retrievedAt: RETRIEVED,
    method: 'reader-proxy',
    note: 'Updates need a description and optional action button URL. Offers require title, dates and time and include an automatic View Offer button. Events show 24 hours when start or end time is omitted. Posts with phone numbers in the description might get rejected if unverified. Posts older than 6 months are archived unless a date range is set.',
  },
  gbpPolicy: {
    title: 'Business Profile photos, videos & posts content policy',
    url: 'https://support.google.com/business/answer/7213077?hl=en',
    retrievedAt: RETRIEVED,
    method: 'direct',
    note: 'Unverified contact information (phone numbers, email addresses, social handles) may cause removal. Advise a Call now button with the verified profile number. Hotel businesses cannot create offer posts or posts mentioning or linking to deals, promotions, special offers or discounts.',
  },
  gbpApi: {
    title: 'REST Resource: accounts.locations.localPosts',
    url: 'https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-04-15',
    method: 'direct',
    note: 'topicType STANDARD, EVENT, OFFER. LocalPostEvent holds title and schedule (startDate, startTime, endDate, endTime). LocalPostOffer holds couponCode, redeemOnlineUrl, termsConditions. CallToAction url must be left unset for CALL. GET_OFFER is deprecated in favor of topicType OFFER.',
  },
  mediumCanon: {
    title: 'Set a canonical link',
    url: 'https://help.medium.com/hc/en-us/articles/360033930293-Set-a-canonical-link',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-11-13',
    method: 'reader-proxy',
    note: 'Only the story author can set a canonical link on Medium web before publishing changes. Edit story, three-dot menu, More settings, Advanced Settings, This story was originally published elsewhere, enter link, Save canonical link, then Publish.',
  },
  mediumNoDup: {
    title: 'About the No Duplicate Content rule',
    url: 'https://help.medium.com/hc/en-us/articles/360039513913-About-the-No-Duplicate-Content-rule',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-11-11',
    method: 'reader-proxy',
    note: 'Prohibits republishing identical stories on Medium, including unlisted stories or across different publications. External blogs are not treated the same way.',
  },
  mediumTopics: {
    title: 'Using topics',
    url: 'https://help.medium.com/hc/en-us/articles/214741038-Using-topics',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-11-11',
    method: 'reader-proxy',
    note: 'Medium web editor supports adding up to five topics to a story.',
  },
  mediumImport: {
    title: 'Importing a post to Medium',
    url: 'https://help.medium.com/hc/en-us/articles/214550207-Importing-a-post-to-Medium',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-11-11',
    method: 'reader-proxy',
    note: 'Medium URL import tool imports a story you own, sets the source URL as canonical automatically and backdates the story to its original publish date.',
  },
  mediumApi: {
    title: 'Medium API documentation README',
    url: 'https://github.com/Medium/medium-api-docs',
    retrievedAt: RETRIEVED,
    method: 'direct',
    note: 'README states the Medium API is no longer supported. Historical README notes documented title over 100 chars ignored, first 3 tags used and tags over 25 chars ignored by that legacy API, not current UI rules.',
  },
  subNotes: {
    title: 'Getting started on Substack Notes',
    url: 'https://support.substack.com/hc/en-us/articles/14564821756308-Getting-started-on-Substack-Notes',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-11-25',
    method: 'reader-proxy',
    note: 'Notes are short-form public posts that can include links, images or quotes. Post from app + button or web composer. Subscribers are not emailed by default, though they may see Notes in a digest roundup or push notification.',
  },
  subTruncated: {
    title: 'Why does it say "Your post may be truncated" in the post editor?',
    url: 'https://support.substack.com/hc/en-us/articles/360038866571-Why-does-it-say-Your-post-may-be-truncated-in-the-post-editor',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-09-29',
    method: 'reader-proxy',
    note: 'No word limit, but posts over 1,000,000 characters cannot be saved. Gmail clips emails larger than about 102KB and the editor warns when a post may be truncated. Full post stays readable on web and app.',
  },
  subTags: {
    title: 'How do I use tags on my posts?',
    url: 'https://support.substack.com/hc/en-us/articles/15325400348948',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-11-12',
    method: 'reader-proxy',
    note: 'Post tags help organize publication posts and are managed in post settings on publication posts.',
  },
  subImport: {
    title: 'How do I import my posts from another platform such as Mailchimp, WordPress, Medium, or Ghost?',
    url: 'https://support.substack.com/hc/en-us/articles/360037830351-How-do-I-import-my-posts-from-another-platform-such-as-Mailchimp-WordPress-Medium-or-Ghost',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-07-13',
    method: 'reader-proxy',
    note: 'Publication settings provide an importer for platforms including Medium, WordPress and RSS. Manual-paste canonical link behavior was not confirmed in retrieved help pages.',
  },
  bloggerPost: {
    title: 'Create, edit, manage, or delete a post',
    url: 'https://support.google.com/blogger/answer/154172?hl=en',
    retrievedAt: RETRIEVED,
    method: 'direct',
    note: 'Create, preview, save or schedule posts. Labels are separated by commas to organize posts and let readers filter. No hard title or body character limit stated on the page.',
  },
  bloggerSeo: {
    title: 'Help people find your blog on search engines',
    url: 'https://support.google.com/blogger/answer/41373?hl=en',
    retrievedAt: RETRIEVED,
    method: 'direct',
    note: 'Covers search visibility and search description settings. Fieldnote uses under 150 characters as a soft target for the search description, not a verified hard cap.',
  },
  linkedinDocs: {
    title: 'Documents API - LinkedIn Marketing Solutions',
    url: 'https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/documents-api?view=li-lms-2026-11',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-06-19',
    method: 'direct',
    note: 'Documents support PPT, PPTX, DOC, DOCX and PDF. Maximum file size 100 MB and maximum 300 pages. Note: 100 MB limit and 300 page limit come from the API doc, keep browser-printed PDFs small and page-aligned.',
  },
  slideshareFormats: {
    title: 'Supported Slideshare file formats and sizes',
    url: 'https://support.scribd.com/hc/en-us/articles/360055259612-Supported-Slideshare-file-formats-and-sizes',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2025-09-23',
    method: 'direct',
    note: 'Accepts PPT, PPTX, PPSX, POTX, PDF, DOC, DOCX up to 300 MB. PowerPoint up to 300 slides. Multi-page PDFs and DOC files are classified as Documents. Speaker notes appear in Editor Notes only when detected in raw PPT or PPTX files, not PDF.',
  },
  slideshareUpload: {
    title: 'Uploading content to Slideshare',
    url: 'https://support.scribd.com/hc/en-us/articles/360055667671-Uploading-content-to-Slideshare',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-10-06',
    method: 'direct',
    note: 'Article label says Updated October 06, 2026 and states Slideshare presentation uploads are unavailable right now. Previously uploaded presentations are unaffected. Metadata updated_at on Zendesk was 2026-10-31. Treat as a dated availability notice, not a permanent rule.',
  },
  flipboardMag: {
    title: 'Create a Magazine (Flipboard Help Center, Curating Magazines)',
    url: 'https://flipboard.helpshift.com/hc/en/',
    retrievedAt: RETRIEVED,
    method: 'direct',
    note: 'Magazines have a title, description and public or private visibility. You may create up to 249 Magazines.',
  },
  flipboardFlip: {
    title: 'Add an article, link, image, or Note to your Magazine (Flipboard Help Center)',
    url: 'https://flipboard.helpshift.com/hc/en/',
    retrievedAt: RETRIEVED,
    method: 'direct',
    note: 'You can flip links, images, Notes or URLs and add an optional caption. Caption character cap is not stated on the help page.',
  },
  googleHelpful: {
    title: 'Creating Helpful, Reliable, People-First Content',
    url: 'https://developers.google.com/search/docs/fundamentals/creating-helpful-content',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-10-05',
    method: 'direct',
    note: 'Warns against content made primarily to attract search visits, mass-produced automation across topics and writing to a specific word count. Encourages original value and clear sourcing.',
  },
  googleCanonical: {
    title: 'How to specify a canonical link',
    url: 'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls',
    retrievedAt: RETRIEVED,
    docUpdatedAt: '2026-07-10',
    method: 'direct',
    note: 'Canonical URLs consolidate duplicate or similar pages so search engines understand the preferred version.',
  },
} satisfies Record<string, Citation>

export function isHotelBusiness(
  industry: string,
  isHotel?: boolean,
): boolean {
  if (typeof isHotel === 'boolean') return isHotel
  return /\b(hotel|motel|inn|resort|lodging|hospitality|bed and breakfast|b&b)\b/i.test(industry || '')
}

const hotelPromoRe = /\b(deals?|promotions?|special offers?|discounts?|coupons?|sale price|clearance)\b/i

function phoneInText(text: string): boolean {
  const stripped = String(text || '')
    .replace(/\d{4}-\d{2}-\d{2}/g, ' ')
    .replace(/\d{1,2}:\d{2}(?::\d{2})?/g, ' ')
  return /(\+\d[\d\s().-]{7,}\d|\b(?:\d[\s().-]*){9,12}\b)/.test(stripped)
}

function fnd(
  ruleId: string,
  area: string,
  severity: QualityFinding['severity'],
  message: string,
  fix: string,
  source: string,
): QualityFinding {
  return { ruleId, area, severity, message, fix, source }
}

const subtypeMap = (pairs: [string, string, string][]) =>
  pairs.map(([id, label, description]) => ({ id, label, description }))

function resolveFrom(list: { id: string }[], defaultId: string, subtype?: string): string {
  const s = cleanText(subtype).toLowerCase()
  if (s === 'informational' && list.some((x) => x.id === 'guide')) return 'guide'
  if (s === 'auto') return defaultId
  return list.some((x) => x.id === s) ? s : defaultId
}

function offlineWithOverrides(
  input: OfflineEngineInput,
  formatIndex: number,
  subtype: string,
): Deliverable {
  const deliverable = buildOfflineForPlatform(input, formatIndex, subtype)
  const mo = input.metaOverrides || {}
  const meta = { ...deliverable.meta }
  for (const [k, v] of Object.entries(mo)) {
    if (k === 'slides' || k === 'canonicalSteps') continue
    if (typeof v === 'string' && (v.trim() || k === 'ctaType' || k === 'ctaUrl')) {
      if (k in meta || typeof mo[k] === 'string') meta[k] = v
    }
  }
  if (mo.ctaType === 'CALL') meta.ctaUrl = ''
  if (deliverable.platformIndex === 0 && deliverable.subtype === 'offer') {
    meta.ctaType = 'LEARN_MORE'
    meta.ctaUrl = ''
  }
  return { ...deliverable, meta }
}

function commonBusinessContext(ctx: EngineContext): string {
  return [
    `Business: ${ctx.business.name}`,
    ctx.business.area ? `Area: ${ctx.business.area}` : '',
    ctx.business.audience ? `Audience: ${ctx.business.audience}` : '',
    `Primary topic focus: ${ctx.seo.primaryKeyword}`,
    `Brief angle: ${ctx.seo.contentAngle}`,
    ctx.siblingAngles?.length
      ? `Other channels in this campaign are covering these angles, so do not repeat their opening or structure: ${uniqueList(ctx.siblingAngles, 8).join(' | ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
}

function baseGbpMeta(ctx: EngineContext) {
  const ctaType = cleanText(ctx.metaOverrides?.ctaType) || 'LEARN_MORE'
  return { ctaType, ctaUrl: ctaType === 'CALL' ? '' : cleanText(ctx.metaOverrides?.ctaUrl || ctx.targetUrl) }
}

function validateGbpCommon(d: Deliverable, ctx: ValidationContext): QualityFinding[] {
  const src = PLATFORM_CITATIONS.gbpHelp.url
  const out: QualityFinding[] = []
  const sub = resolveFrom(
    [
      { id: 'update' },
      { id: 'offer' },
      { id: 'event' },
    ],
    'update',
    d.subtype,
  )
  if (d.title.length > 120)
    out.push(
      fnd(
        'GBP-TITLE-LONG',
        'Platform fit',
        'info',
        `Title is ${d.title.length} characters. Short titles scan better in Google surfaces.`,
        'Keep the title around 40 to 60 characters.',
        src,
      ),
    )
  if (sub === 'update' && (d.body.length < 600 || d.body.length > 1000))
    out.push(
      fnd(
        'GBP-SOFT-LENGTH',
        'Platform fit',
        'info',
        `Body is ${d.body.length} characters. The 600 to 1000 character range is an editorial readability target, not a verified Google hard limit. The commonly cited 1,500 character limit was not confirmed on the official pages retrieved on ${RETRIEVED}.`,
        'Tighten or expand toward 600 to 1000 characters while keeping only approved facts.',
        src,
      ),
    )
  if (phoneInText(d.body))
    out.push(
      fnd(
        'GBP-PHONE-IN-BODY',
        'Platform rules',
        'warning',
        'Phone-number-like text appears in the post description. Google states posts with phone numbers in the description might get rejected if they cannot be verified.',
        'Remove phone numbers from the description and use a Call now (CALL) button, which uses the verified Business Profile phone number.',
        PLATFORM_CITATIONS.gbpPolicy.url,
      ),
    )
  const ctaType = cleanText(d.meta.ctaType)
  if (sub !== 'offer' && ctaType) {
    if (!(CTA_TYPES as readonly string[]).includes(ctaType))
      out.push(
        fnd(
          'GBP-CTA-TYPE',
          'Platform rules',
          'error',
          `CTA type "${ctaType}" is not a current ActionType value (${CTA_TYPES.join(', ')}). GET_OFFER is deprecated.`,
          'Choose LEARN_MORE, BOOK, ORDER, SHOP, SIGN_UP or CALL.',
          PLATFORM_CITATIONS.gbpApi.url,
        ),
      )
    if (ctaType === 'CALL' && cleanText(d.meta.ctaUrl))
      out.push(
        fnd(
          'GBP-CALL-URL',
          'Platform rules',
          'warning',
          'The API reference says the CallToAction url field should be left unset for a CALL action.',
          'Clear ctaUrl when CTA type is CALL and confirm the profile phone number is verified.',
          PLATFORM_CITATIONS.gbpApi.url,
        ),
      )
    if (ctaType !== 'CALL' && !safeHttpUrl(cleanText(d.meta.ctaUrl)))
      out.push(
        fnd(
          'GBP-CTA-URL',
          'Platform rules',
          'error',
          `${ctaType} requires a valid destination URL in ctaUrl, or switch CTA type to CALL.`,
          'Enter an approved https destination URL or use CALL with no URL.',
          PLATFORM_CITATIONS.gbpApi.url,
        ),
      )
    else if (ctaType !== 'CALL' && ctx.verifiedUrls?.length && safeHttpUrl(cleanText(d.meta.ctaUrl))) {
      const norm = cleanText(d.meta.ctaUrl).replace(/\/+$/, '').toLowerCase()
      const allowed = ctx.verifiedUrls.some(
        (u) => u.replace(/\/+$/, '').toLowerCase() === norm || u.replace(/\/+$/, '').toLowerCase() === new URL(norm).origin.toLowerCase(),
      )
      if (!allowed)
        out.push(
          fnd(
            'GBP-CTA-URL-UNVERIFIED',
            'Truth and quality',
            'warning',
            'The button URL is not in the verified site or approved page list.',
            'Point the button to the verified business website or an approved page URL.',
            PLATFORM_CITATIONS.gbpPolicy.url,
          ),
        )
    }
  }
  if (sub === 'offer') {
    if (isHotelBusiness(ctx.industry || '', ctx.isHotel))
      out.push(
        fnd(
          'GBP-HOTEL-OFFER-BAN',
          'Platform rules',
          'error',
          'Google Business Profile policy states hotel businesses cannot create offer posts.',
          'Switch this deliverable to an Update or Event subtype that shares neutral visitor information without deals, promotions, special offers or discounts.',
          PLATFORM_CITATIONS.gbpPolicy.url,
        ),
      )
    if (!cleanText(d.title))
      out.push(
        fnd('GBP-OFFER-TITLE', 'Platform rules', 'error', 'Offers require a title.', 'Add a short, accurate offer title.', src),
      )
    const sd = cleanText(d.meta.startDate)
    const ed = cleanText(d.meta.endDate)
    if (!isIsoDate(sd) || !isIsoDate(ed) || sd > ed)
      out.push(
        fnd(
          'GBP-OFFER-DATES',
          'Platform rules',
          'error',
          'Offers require valid startDate and endDate values (YYYY-MM-DD) with startDate on or before endDate.',
          'Enter both start and end dates in the offer fields. Google help states offers require a title, dates and time.',
          src,
        ),
      )
    const st = cleanText(d.meta.startTime)
    const et = cleanText(d.meta.endTime)
    if (!isIsoTime(st) || !isIsoTime(et))
      out.push(
        fnd(
          'GBP-OFFER-TIME',
          'Platform rules',
          'error',
          'Google Business Profile help states offers require a title, dates, and time.',
          'Enter startTime and endTime in 24-hour HH:mm format.',
          src,
        ),
      )
    out.push(
      fnd(
        'GBP-OFFER-CTA-AUTO',
        'Platform rules',
        'info',
        'Google adds a View Offer button automatically on Offer posts. A separate callToAction is not used for OFFER posts in Fieldnote.',
        'Use ctaUrl only via redeemOnlineUrl when you want an online redemption link and keep couponCode and termsConditions exact.',
        PLATFORM_CITATIONS.gbpApi.url,
      ),
    )
  }
  if (sub === 'event') {
    if (!cleanText(d.title))
      out.push(
        fnd('GBP-EVENT-TITLE', 'Platform rules', 'error', 'Events require a title.', 'Add an event title.', src),
      )
    const sd = cleanText(d.meta.startDate)
    const ed = cleanText(d.meta.endDate)
    if (!isIsoDate(sd) || !isIsoDate(ed) || sd > ed)
      out.push(
        fnd(
          'GBP-EVENT-DATES',
          'Platform rules',
          'error',
          'Events require valid startDate and endDate values (YYYY-MM-DD).',
          'Enter start and end dates for the event.',
          src,
        ),
      )
    const st = cleanText(d.meta.startTime)
    const et = cleanText(d.meta.endTime)
    if (!st && !et)
      out.push(
        fnd(
          'GBP-EVENT-24H',
          'Platform rules',
          'info',
          'No start or end time entered. Google help states the event then shows as lasting 24 hours on the event dates.',
          'Enter startTime and endTime in HH:mm if the event has specific hours.',
          src,
        ),
      )
    else if (!isIsoTime(st) || !isIsoTime(et))
      out.push(
        fnd(
          'GBP-EVENT-PARTIAL-TIME',
          'Platform rules',
          'warning',
          'Only one of startTime or endTime was entered, or a time is not in HH:mm format.',
          'Enter both times in HH:mm or clear both for the documented 24-hour default.',
          src,
        ),
      )
  }
  if ((sub === 'offer' || sub === 'event') && (!cleanText(d.meta.startDate) || !cleanText(d.meta.endDate)))
    return out
  if (sub === 'update' && !cleanText(d.meta.startDate) && !cleanText(d.meta.endDate))
    out.push(
      fnd(
        'GBP-ARCHIVE-6M',
        'Platform rules',
        'info',
        'Google help notes that posts older than 6 months are archived unless a date range is set.',
        'Optionally set startDate and endDate if you want a bounded display window for this update.',
        src,
      ),
    )
  return out
}

export const PLATFORM_ENGINES: PlatformEngineSpec[] = [
  {
    formatIndex: 0,
    id: 'gbp',
    label: formats[0],
    defaultSubtype: 'update',
    subtypes: subtypeMap([
      ['update', 'Update (STANDARD)', 'Local update with description and optional action button URL.'],
      ['offer', 'Offer (OFFER)', 'Time-bounded offer with title, start/end dates and times, coupon, terms and automatic View Offer button.'],
      ['event', 'Event (EVENT)', 'Event with title, start/end dates, optional times (24-hour default when omitted) and action button.'],
    ]),
    targetLength: '600 to 1000 characters for update body (soft editorial target)',
    softMaxChars: 1000,
    verifiedLimitsNote:
      'Google help requires a title, dates and time for Offer posts and includes View Offer automatically. Events without start or end time show as 24 hours. Posts older than 6 months are archived unless a date range is set. The 1,500 character summary cap was not verified on official pages retrieved on 2026-12-29.',
    citations: [PLATFORM_CITATIONS.gbpHelp, PLATFORM_CITATIONS.gbpPolicy, PLATFORM_CITATIONS.gbpApi],
    resolveSubtype: (s) => resolveFrom([{ id: 'update' }, { id: 'offer' }, { id: 'event' }], 'update', s),
    buildInstructions(ctx) {
      const sub = this.resolveSubtype(ctx.subtype)
      const base = commonBusinessContext(ctx)
      if (sub === 'offer')
        return [
          'Channel: Google Business Profile, Offer post (topicType OFFER).',
          base,
          'Fields to fill: title (short offer headline, required), body (offer description grounded only in an approved offer fact or supplied metaOverrides.offerText, no invented discounts or percentages), meta.startDate and meta.endDate (YYYY-MM-DD, both required), meta.startTime and meta.endTime (HH:mm 24-hour, both required by Google help for offers), meta.couponCode (optional, only if supplied), meta.termsConditions (only supplied terms), meta.redeemOnlineUrl (optional valid https URL).',
          'Google adds a View Offer button automatically on Offers. Do not promise a different custom button in the body. Set meta.ctaType to LEARN_MORE and meta.ctaUrl to empty string.',
          'If isHotel context is true, do not write offer or promotion content. Explain in notes and avoid deal language.',
          'Put any key phone-free call context in body without pasting a phone number. Never invent coupon codes, prices, expiry dates or terms. Tags must be an empty array for GBP.',
        ].join('\n\n')
      if (sub === 'event')
        return [
          'Channel: Google Business Profile, Event post (topicType EVENT).',
          base,
          'Fields to fill: title (event title, required), body (what the event is, who it helps, practical preparation details from active facts, no phone numbers), meta.startDate and meta.endDate (YYYY-MM-DD, required), meta.startTime and meta.endTime (HH:mm, optional. If both omitted Google displays the event as lasting 24 hours on the event dates), meta.ctaType (one of LEARN_MORE, BOOK, ORDER, SHOP, SIGN_UP, CALL or empty), meta.ctaUrl (required https URL unless ctaType is CALL or empty).',
          'Dates and times belong in the structured meta fields. Do not stuff unverified times into body text. Tags must be an empty array.',
        ].join('\n\n')
      return [
        'Channel: Google Business Profile, Update post (topicType STANDARD).',
        base,
        'Fields to fill: title (concise local topic headline, no unverified claims), body (plain text with blank lines between short paragraphs, soft target 600 to 1000 characters, keyword naturally in opening sentence, no markdown, no phone numbers or email addresses in body, no hashtags), meta.ctaType (LEARN_MORE, BOOK, ORDER, SHOP, SIGN_UP, CALL or empty), meta.ctaUrl (approved https URL matching the verified site or leave empty for CALL).',
        'Never use CALL in body text. If ctaType is CALL, leave meta.ctaUrl empty because the verified profile phone number is used. Tags must be an empty array. meta.startDate and meta.endDate may be empty strings.',
      ].join('\n\n')
    },
    offlineDraft: (input) =>
      offlineWithOverrides(input, 0, engineFor(0).resolveSubtype(input.subtype)),
    validateMeta: validateGbpCommon,
  },
  {
    formatIndex: 1,
    id: 'blogger',
    label: formats[1],
    defaultSubtype: 'guide',
    subtypes: subtypeMap([
      ['guide', 'Informational guide', 'Canonical owned article answering search intent with structured sections.'],
      ['howto', 'How-to guide', 'Sequential steps from outcome and preparation through execution and care.'],
      ['listicle', 'Listicle', 'Numbered or clearly separated checks without invented statistics.'],
      ['comparison', 'Comparison', 'Decision criteria and tradeoffs rather than unverified superlatives.'],
      ['qa', 'Q&A article', 'Question-led headings with direct answers grounded in active facts.'],
    ]),
    targetLength: '900 to 1,600 words depending on query depth (never pad to hit a word count)',
    verifiedLimitsNote:
      'Blogger help documents labels separated by commas and search description settings, without a hard title or body character cap. Under 150 characters for searchDescription is a soft editorial target.',
    citations: [PLATFORM_CITATIONS.bloggerPost, PLATFORM_CITATIONS.bloggerSeo, PLATFORM_CITATIONS.googleHelpful],
    resolveSubtype: (s) =>
      resolveFrom(
        [{ id: 'guide' }, { id: 'howto' }, { id: 'listicle' }, { id: 'comparison' }, { id: 'qa' }],
        'guide',
        s,
      ),
    buildInstructions(ctx) {
      const sub = this.resolveSubtype(ctx.subtype)
      const shapes: Record<string, string> = {
        guide: '5 to 6 specific plain-text subheading lines separated by blank lines from two-paragraph blocks under each subheading. Cover scope, preparation, process, options, common mistakes and care.',
        howto: 'Sequential action headings from defining the outcome to final checks and care. Each step explains one concrete action and one caution.',
        listicle: '5 distinct numbered points (for example "1. Check the scope first") with substantive explanation, tradeoffs and checks under each point. Include each number only once per point so it reads cleanly.',
        comparison: 'Decision-criteria comparison across use cases, timing, scope and care. Never call one option "best" or "cheapest" unless an approved fact supports that exact phrase.',
        qa: 'Headings written as real reader questions from the SEO brief, each answered directly in the first sentence followed by practical detail.',
      }
      return [
        `Channel: Blogger owned canonical article (${sub}). This is the owned canonical destination page when targetPageUrl is on the business domain.`,
        commonBusinessContext(ctx),
        `Structure: ${shapes[sub] || shapes.guide}`,
        'Fields: title (clear, specific, naturally includes primary keyword when it reads naturally), body (plain text with blank lines between paragraphs and plain subheading lines. Do not wrap headings in markdown ## or ** and avoid em dashes and semicolons. Write for humans, never pad to a fixed word count), tags (4 to 6 short labels), meta.searchDescription (specific summary under 150 characters, soft target), meta.tagsText (comma-separated labels matching tags).',
        'Use only activeFacts for business claims, prices, policies, credentials and numbers. General reader preparation advice is allowed when phrased as suggestion rather than business fact. Avoid unverified links.',
      ].join('\n\n')
    },
    offlineDraft: (input) =>
      offlineWithOverrides(input, 1, engineFor(1).resolveSubtype(input.subtype)),
    validateMeta(d) {
      const src = PLATFORM_CITATIONS.bloggerPost.url
      const out: QualityFinding[] = []
      const words = wordCount(d.body)
      if (!d.title.trim())
        out.push(fnd('BLOGGER-TITLE', 'Platform rules', 'error', 'Title is empty.', 'Add a specific article title.', src))
      if (d.title.length > 110)
        out.push(
          fnd(
            'BLOGGER-TITLE-SOFT',
            'Platform fit',
            'info',
            `Title is ${d.title.length} characters. Blogger sets no hard cap here, but shorter titles display better in search.`,
            'Tighten toward 50 to 80 characters without dropping the topic.',
            src,
          ),
        )
      if (words < 220)
        out.push(
          fnd(
            'BLOGGER-THIN',
            'Content depth',
            'warning',
            `Body is about ${words} words. A canonical guide usually needs fuller practical explanation to stand on its own.`,
            'Expand sections with approved facts and genuinely useful reader guidance instead of filler.',
            PLATFORM_CITATIONS.googleHelpful.url,
          ),
        )
      const desc = cleanText(d.meta.searchDescription || d.meta.extra)
      if (!desc)
        out.push(
          fnd(
            'BLOGGER-SEARCH-DESC',
            'SEO metadata',
            'warning',
            'Search description is missing.',
            'Add a specific search description under 150 characters (soft editorial target).',
            PLATFORM_CITATIONS.bloggerSeo.url,
          ),
        )
      else if (desc.length >= 150)
        out.push(
          fnd(
            'BLOGGER-SEARCH-DESC-LEN',
            'SEO metadata',
            'info',
            `Search description is ${desc.length} characters (soft target is under 150, not a verified hard cap).`,
            'Shorten the search description to under 150 characters.',
            PLATFORM_CITATIONS.bloggerSeo.url,
          ),
        )
      if (d.tags.length < 1)
        out.push(
          fnd(
            'BLOGGER-LABELS',
            'Platform rules',
            'info',
            'No Blogger labels supplied.',
            'Add 3 to 6 relevant labels separated by commas.',
            src,
          ),
        )
      return out
    },
  },
  {
    formatIndex: 2,
    id: 'linkedin',
    label: formats[2],
    defaultSubtype: 'document',
    subtypes: subtypeMap([
      ['document', 'PDF document post', '8 to 12 slide document outline with print-ready HTML export plus feed caption.'],
      ['text', 'Text post', 'Professional perspective with observation, implications and discussion question.'],
    ]),
    targetLength: 'Document deck 8 to 12 slides (soft target) plus a 100 to 180 word caption. Text post 120 to 220 words.',
    softMaxChars: 3000,
    verifiedLimitsNote:
      'LinkedIn Documents API documents PPT, PPTX, DOC, DOCX and PDF up to 100 MB and 300 pages. Feed post character limit was not re-verified from official help on 2026-12-29, so 3,000 characters is only a soft editorial reference. PDF conversion pagination can shift line breaks.',
    citations: [PLATFORM_CITATIONS.linkedinDocs],
    resolveSubtype: (s) => resolveFrom([{ id: 'document' }, { id: 'text' }], 'document', s),
    buildInstructions(ctx) {
      const sub = this.resolveSubtype(ctx.subtype)
      if (sub === 'text')
        return [
          'Channel: LinkedIn professional text post.',
          commonBusinessContext(ctx),
          'Write a practitioner insight, not a press release. Open with a specific professional observation or tension (no "I am thrilled to announce" cliches), explain practical implications, cite only approved business facts when mentioning the business, and close with one genuine question for peers.',
          'Fields: title (internal working title for the studio), body (short paragraphs with blank lines, 3 to 5 hashtags max at the end if appropriate or leave hashtags in meta.tagsText and keep body clean), tags (up to 3 topic tags), meta.tagsText (3 hashtags like #Topic #Craft without spaces inside a tag).',
          'Do not paste long URLs into body if not needed. Unverified statistics and client results are forbidden.',
        ].join('\n\n')
      return [
        'Channel: LinkedIn PDF document (carousel) post.',
        commonBusinessContext(ctx),
        'Create an 8 to 12 slide outline in meta.slides (soft target 8 to 12 slides, well within the verified 300 page maximum). Each slide object has heading (max 9 words), point (one punchy, self-contained takeaway under 160 characters), and notes (speaker/context note for the creator, not shown on slide). Slide 1 is a specific title slide, slides 2 to N-1 build one clear argument with no repeated filler, final slide is a checklist or strong closing question.',
        'Fields: title (deck title), body (feed caption of 90 to 160 words that teases one insight from the deck, invites saving or discussing and asks a question, plus targetUrl mention only if it is an approved URL), meta.slides, meta.linkUrl (approved URL or empty string), meta.tagsText (up to 3 hashtags).',
        'Do not invent numbers or client outcomes. Export is slide content plus print-ready HTML that the user manually prints to PDF in their browser. Mention nothing about automatic uploading or PDF binary generation inside text.',
      ].join('\n\n')
    },
    offlineDraft: (input) =>
      offlineWithOverrides(input, 2, engineFor(2).resolveSubtype(input.subtype)),
    validateMeta(d, ctx) {
      const src = PLATFORM_CITATIONS.linkedinDocs.url
      const out: QualityFinding[] = []
      if (d.subtype === 'document' || d.meta.slides?.length) {
        const slides = d.meta.slides || []
        if (slides.length < 6 || slides.length > 12)
          out.push(
            fnd(
              'LI-SLIDE-COUNT',
              'Platform fit',
              'warning',
              `Deck has ${slides.length} slides. The studio editorial target is 8 to 12 slides (6 to 12 acceptable for tighter topics).`,
              'Consolidate thin slides or split dense points so the deck has 6 to 12 clear slides.',
              src,
            ),
          )
        if (slides.length > 300)
          out.push(
            fnd('LI-DOC-PAGES', 'Platform rules', 'error', `Deck exceeds the documented 300 page limit (${slides.length} slides).`, 'Reduce slide count to 300 or fewer.', src),
          )
        for (let i = 0; i < slides.length; i++) {
          const s = slides[i]
          if (!cleanText(s.heading) || !cleanText(s.point))
            out.push(
              fnd(
                'LI-SLIDE-CONTENT',
                'Platform rules',
                'warning',
                `Slide ${i + 1} is missing its heading or main point.`,
                'Give every slide a short heading and one concrete point.',
                src,
              ),
            )
        }
      }
      if (!d.body.trim())
        out.push(fnd('LI-CAPTION', 'Platform rules', 'error', 'Post caption/body is empty.', 'Write a concise feed caption that introduces the post or document.', src))
      if (phoneInText(d.body))
        out.push(
          fnd(
            'LI-PHONE',
            'Platform fit',
            'info',
            'A phone-number-like sequence appears in the post text.',
            'Prefer a link to the verified contact page over raw phone numbers in social feeds.',
            src,
          ),
        )
      if (ctx.verifiedUrls?.length && cleanText(d.meta.linkUrl)) {
        const link = cleanText(d.meta.linkUrl)
        const norm = link.replace(/\/+$/, '').toLowerCase()
        const ok = ctx.verifiedUrls.some((u) => {
          const un = u.replace(/\/+$/, '').toLowerCase()
          return un === norm || norm.startsWith(un + '/')
        })
        if (!ok)
          out.push(
            fnd('LI-LINK-UNVERIFIED', 'Truth and quality', 'warning', `Link ${link} is not in the verified URL allowlist.`, 'Use a verified page URL on the business domain or clear linkUrl.', src),
          )
      }
      return out
    },
  },
  {
    formatIndex: 3,
    id: 'substack',
    label: formats[3],
    defaultSubtype: 'publication',
    subtypes: subtypeMap([
      ['publication', 'Publication post (email + web)', 'Subscriber letter with greeting, subtitle, post tags and email size awareness.'],
      ['notes', 'Note (short-form public post)', 'Short public Note for feed discovery with links and no default email to subscribers.'],
    ]),
    targetLength: 'Publication post 350 to 900 words. Note 1 to 3 short paragraphs (exact Note character cap unverified).',
    verifiedHardMaxChars: undefined,
    verifiedLimitsNote:
      'Substack help states posts have no word limit but posts over 1,000,000 characters cannot be saved (verified hard save limit). Gmail clips emails larger than about 102KB including HTML and images, triggering the editor truncation warning, while full posts remain readable on web/app. Exact character cap for Substack Notes and canonical behavior on manual paste were not confirmed in retrieved help pages on 2026-12-29.',
    citations: [
      PLATFORM_CITATIONS.subNotes,
      PLATFORM_CITATIONS.subTruncated,
      PLATFORM_CITATIONS.subTags,
      PLATFORM_CITATIONS.subImport,
    ],
    resolveSubtype: (s) => resolveFrom([{ id: 'publication' }, { id: 'notes' }], 'publication', s),
    buildInstructions(ctx) {
      const sub = this.resolveSubtype(ctx.subtype)
      if (sub === 'notes')
        return [
          'Channel: Substack Note (short-form public post in the Notes feed, NOT an emailed newsletter).',
          commonBusinessContext(ctx),
          'Write a sharp, self-contained observation or tip that works on its own in a social feed. One concrete idea, plain conversational voice, optional approved URL on its own line at the end if meta.linkUrl or a verified fact URL is provided. Subscribers are not emailed for Notes (they may see them in a digest or push notification).',
          'Fields: title (short internal label for the studio, Notes do not display a separate headline field), body (the exact text to paste into the Note composer, short enough to read without clicking more, no unverified claims about exact character limits), tags: [] (Notes do not use publication post tags), meta.linkUrl (approved URL or empty string).',
          'Exact character cap for Notes is unverified. Keep body concise (aim under 500 characters) without claiming Google or Substack enforces that figure.',
        ].join('\n\n')
      return [
        'Channel: Substack Publication post (emailed to subscribers and published on the publication site).',
        commonBusinessContext(ctx),
        'Fields: title (compelling email subject line, specific and honest), body (opens with a short greeting such as "Hello," or "Hi there," on its own first line, personal letter voice without invented autobiographical anecdotes, one clear thread grounded in approved facts, short paragraphs, closes naturally with the business or sender name), tags (2 to 5 publication tags), meta.subtitle (one-sentence subtitle/dek under 140 characters), meta.greeting (the greeting used), meta.tagsText (comma-separated tags).',
        'Canonical note: canonical behavior for manually pasted text on Substack was not confirmed in retrieved help pages. Do not claim a canonical tag is set automatically by pasting. Substack supports importing from Medium, WordPress or RSS in publication settings.',
        'Size guidance: Substack has no word limit but blocks saving posts above 1,000,000 characters. Gmail clips emails larger than about 102KB (HTML plus images). Keep this post focused well below email clipping size.',
      ].join('\n\n')
    },
    offlineDraft: (input) =>
      offlineWithOverrides(input, 3, engineFor(3).resolveSubtype(input.subtype)),
    validateMeta(d) {
      const out: QualityFinding[] = []
      if (d.subtype === 'notes') {
        if (d.body.length > 600)
          out.push(
            fnd(
              'SUBSTACK-NOTE-LONG-SOFT',
              'Platform fit',
              'info',
              `Note body is ${d.body.length} characters. Substack's exact Note character limit was not confirmed in retrieved help pages, so this is a feed readability check, not a platform cap.`,
              'Trim toward 500 characters or fewer so the idea lands immediately in the feed.',
              PLATFORM_CITATIONS.subNotes.url,
            ),
          )
        if (!d.body.trim())
          out.push(fnd('SUBSTACK-NOTE-BODY', 'Platform rules', 'error', 'Note body is empty.', 'Write the Note text.', PLATFORM_CITATIONS.subNotes.url))
        return out
      }
      if (d.body.length > 1_000_000)
        out.push(
          fnd(
            'SUBSTACK-1M-HARD',
            'Platform rules',
            'error',
            `Post is ${d.body.length} characters, over Substack's documented 1,000,000 character save limit.`,
            'Cut the post into a series so each post stays well under 1,000,000 characters.',
            PLATFORM_CITATIONS.subTruncated.url,
          ),
        )
      const approxBytes = new TextEncoder().encode(d.body).length
      if (approxBytes > 102_400)
        out.push(
          fnd(
            'SUBSTACK-GMAIL-102KB',
            'Email deliverability',
            'warning',
            `Plain text alone is about ${Math.round(approxBytes / 1024)} KB. Substack help notes Gmail clips emails larger than about 102KB (including HTML and images), and the editor warns "Your post may be truncated".`,
            'Tighten the letter so the core message sits well above the fold, or split into two issues. Full posts still remain readable on web and app.',
            PLATFORM_CITATIONS.subTruncated.url,
          ),
        )
      if (d.tags.length < 2 || d.tags.length > 5)
        out.push(
          fnd(
            'SUBSTACK-TAGS',
            'Platform fit',
            'info',
            `Publication post has ${d.tags.length} tags. Studio guidance suggests 2 to 5 relevant tags (Substack help documents post tags without a hard cap figure here).`,
            'Choose 2 to 5 specific tags in post settings.',
            PLATFORM_CITATIONS.subTags.url,
          ),
        )
      if (!cleanText(d.meta.subtitle) && !cleanText(d.meta.extra))
        out.push(
          fnd('SUBSTACK-SUBTITLE', 'Platform fit', 'info', 'No subtitle supplied.', 'Add a one-sentence subtitle in Substack post settings.', PLATFORM_CITATIONS.subTags.url),
        )
      return out
    },
  },
  {
    formatIndex: 4,
    id: 'directory',
    label: formats[4],
    defaultSubtype: 'listing',
    subtypes: subtypeMap([['listing', 'Business description', 'Neutral third-person directory listing blurb.']]),
    targetLength: '2 to 3 factual sentences (about 180 to 420 characters)',
    verifiedLimitsNote: 'Directory rules vary by directory. Check each directory character limit manually before pasting.',
    citations: [],
    resolveSubtype: () => 'listing',
    buildInstructions(ctx) {
      return [
        'Channel: General business directory listing description.',
        commonBusinessContext(ctx),
        'Write two or three factual sentences in third person. Start with the exact business name, its documented service and location. Include preparation instructions and one concrete documented detail when relevant.',
        'Strictly no we, our, us, you or your pronouns, no sales pitch, no superlatives, no environmental claims, no call to action and no invented credentials. tags must be []. meta can be {}.',
      ].join('\n\n')
    },
    offlineDraft: (input) => offlineWithOverrides(input, 4, 'listing'),
    validateMeta(d, ctx) {
      const out: QualityFinding[] = []
      if (ctx.business.name && !d.body.includes(ctx.business.name))
        out.push(
          fnd('DIRECTORY-NAME', 'Platform rules', 'warning', 'Listing body does not include the exact business name.', `Include "${ctx.business.name}" verbatim.`, 'Fieldnote channel guidelines'),
        )
      if (/\b(we|our|ours|us|you|your|yours)\b/i.test(d.body))
        out.push(
          fnd('DIRECTORY-PRONOUNS', 'Platform rules', 'error', 'Directory listing uses first- or second-person pronouns (we, our, us, you, your).', 'Rewrite in neutral third person.', 'Fieldnote channel guidelines'),
        )
      const sentences = d.body.split(/(?<=[.!?])\s+/).filter(Boolean)
      if (sentences.length < 2 || sentences.length > 4)
        out.push(
          fnd('DIRECTORY-SENTENCES', 'Platform fit', 'warning', `Body has ${sentences.length} sentences (guideline is 2 to 3).`, 'Keep two or three dense factual sentences.', 'Fieldnote channel guidelines'),
        )
      return out
    },
  },
  {
    formatIndex: 5,
    id: 'diigo',
    label: formats[5],
    defaultSubtype: 'bookmark',
    subtypes: subtypeMap([['bookmark', 'Social bookmark', 'One-sentence resource description with searchable tags and a link.']]),
    targetLength: 'One sentence, roughly 140 to 240 characters, plus 2 to 6 tags',
    verifiedLimitsNote: 'Check current Diigo bookmark field limits in the bookmark dialog before pasting.',
    citations: [],
    resolveSubtype: () => 'bookmark',
    buildInstructions(ctx) {
      return [
        'Channel: Diigo social bookmark.',
        commonBusinessContext(ctx),
        'Write ONE single sentence describing the linked resource so someone saving it for later knows exactly what is inside. Focus on the documented process or reference value, not a company overview and not a pitch. Do not repeat what a Flipboard caption would say about common mistakes.',
        'Fields: title (resource title), body (one sentence only), tags (2 to 6 searchable lowercase tags), meta.linkUrl (the bookmarked URL from targetUrl or verified site), meta.tagsText (comma-separated tags).',
      ].join('\n\n')
    },
    offlineDraft: (input) => offlineWithOverrides(input, 5, 'bookmark'),
    validateMeta(d, ctx) {
      const out: QualityFinding[] = []
      const url = cleanText(d.meta.linkUrl || d.targetUrl)
      if (!safeHttpUrl(url))
        out.push(fnd('DIIGO-URL', 'Platform rules', 'error', 'Bookmark has no valid target URL.', 'Supply meta.linkUrl with a valid https URL.', 'Diigo bookmark format'))
      const s = d.body.replace(/https?:\/\/\S+/g, '').split(/(?<=[.!?])\s+/).filter(Boolean)
      if (s.length !== 1)
        out.push(fnd('DIIGO-SENTENCES', 'Platform rules', 'warning', `Bookmark description has ${s.length} sentences instead of 1.`, 'Condense to one descriptive sentence.', 'Fieldnote channel guidelines'))
      if (d.tags.length < 2 || d.tags.length > 6)
        out.push(fnd('DIIGO-TAGS', 'Platform fit', 'info', `Bookmark has ${d.tags.length} tags (guideline 2 to 6).`, 'Use 2 to 6 searchable tags.', 'Fieldnote channel guidelines'))
      return out
    },
  },
  {
    formatIndex: 6,
    id: 'community',
    label: formats[6],
    defaultSubtype: 'discussion',
    subtypes: subtypeMap([['discussion', 'Discussion starter', 'Transparent affiliation, practical tip and genuine community question.']]),
    targetLength: '120 to 220 words in 3 short paragraphs',
    verifiedLimitsNote: 'Community rules differ by group or forum. Check self-promotion and link rules of the specific community before posting.',
    citations: [],
    resolveSubtype: () => 'discussion',
    buildInstructions(ctx) {
      return [
        'Channel: Community or industry discussion post.',
        commonBusinessContext(ctx),
        `Open by transparently disclosing affiliation using the exact pattern "We at ${ctx.business.name}" followed by what you are sharing. Do not hide that you are connected to the business.`,
        'Explain one specific practical action or process detail grounded in approved facts (put the concrete detail in body paragraphs). Do not pitch services, ask for contact details, include promotional links or invent personal anecdotes.',
        'Close with a genuine question asking how other members or practitioners handle this. Do not ask whether the reader "forgot" something. Keep tags empty unless the community uses tags. meta can be {}.',
      ].join('\n\n')
    },
    offlineDraft: (input) => offlineWithOverrides(input, 6, 'discussion'),
    validateMeta(d, ctx) {
      const out: QualityFinding[] = []
      const prefix = `We at ${ctx.business.name}`.toLowerCase()
      if (!d.body.toLowerCase().startsWith(prefix))
        out.push(
          fnd('COMMUNITY-DISCLOSURE', 'Trust and transparency', 'warning', 'Post should start with an explicit affiliation disclosure ("We at ' + ctx.business.name + '...").', `Begin body with "We at ${ctx.business.name}".`, 'Fieldnote channel guidelines'),
        )
      const last = d.body.split(/\n\s*\n/).filter(Boolean).pop() || ''
      if (!last.includes('?'))
        out.push(fnd('COMMUNITY-QUESTION', 'Platform rules', 'warning', 'Closing paragraph should ask a genuine question to invite discussion.', 'End with a specific question about how peers handle this.', 'Fieldnote channel guidelines'))
      return out
    },
  },
  {
    formatIndex: 7,
    id: 'medium',
    label: formats[7],
    defaultSubtype: 'adaptation',
    subtypes: subtypeMap([
      ['adaptation', 'Channel-native adaptation', 'Distinct essay on tradeoffs or misconceptions. Own canonical by default, up to 5 topics.'],
      ['canonical-import', 'Canonical import / cross-post', 'Cross-post pointing its canonical link to the owned original URL, with verified manual canonical steps.'],
    ]),
    targetLength: 'Adaptation essay 600 to 1,100 words. Canonical-import overview plus manual canonical steps.',
    verifiedLimitsNote:
      'Medium web editor supports up to 5 topics (help article updated Nov 11, 2026). The Medium API README states the API is no longer supported. Legacy API README rules (title >100 ignored, first 3 tags used, tags >25 chars ignored) apply only to that legacy API, not current UI hard caps. No Duplicate Content rule forbids republishing identical stories on Medium itself, even unlisted or across publications.',
    citations: [
      PLATFORM_CITATIONS.mediumCanon,
      PLATFORM_CITATIONS.mediumNoDup,
      PLATFORM_CITATIONS.mediumTopics,
      PLATFORM_CITATIONS.mediumImport,
      PLATFORM_CITATIONS.mediumApi,
    ],
    resolveSubtype: (s) =>
      resolveFrom([{ id: 'adaptation' }, { id: 'canonical-import' }], 'adaptation', s),
    buildInstructions(ctx) {
      const sub = this.resolveSubtype(ctx.subtype)
      const canonical = cleanText(ctx.metaOverrides?.canonicalUrl || ctx.targetUrl || ctx.seo.canonicalUrl)
      if (sub === 'canonical-import')
        return [
          'Channel: Medium cross-post with canonical link pointing to the original owned article (canonical-import).',
          commonBusinessContext(ctx),
          `The authoritative canonical URL is: ${canonical || '(supply canonical URL from the brief targetPageUrl, must be a valid https URL)'}`,
          'Write a complete, readable cross-post version for Medium readers (not a thin teaser) with plain subheadings separated by blank lines. Fields: title (can match the original or be closely faithful), body (complete article text), tags (up to 5 Medium topics, each ideally 25 characters or fewer), meta.subtitle (one-sentence subtitle), meta.canonicalMode ("canonical-import"), meta.canonicalUrl (the exact canonical URL above), meta.tagsText (comma-separated topics).',
          'IMPORTANT: Medium API is no longer supported per its official README. Users must publish manually on Medium web. Include in notes that Fieldnote will supply step-by-step instructions for setting the canonical link under Edit story > three-dot menu > More settings > Advanced Settings > "This story was originally published elsewhere" > Save canonical link > Publish. Also note Medium Import a story tool can import an owned URL, set canonical automatically and backdate the publish date.',
        ].join('\n\n')
      return [
        'Channel: Medium channel-native adaptation essay (NOT a repost of the Blogger article).',
        commonBusinessContext(ctx),
        'Medium No Duplicate Content rule forbids republishing identical stories on Medium itself (including unlisted or across publications). Therefore write a genuinely distinct essay: reflective or analytical angle on tradeoffs, a misconception or a decision principle related to the primary keyword. Use a different opening, metaphors, structure and conclusion from any Blogger article.',
        'Fields: title (essay-style title, not an SEO listicle headline), body (7 to 10 paragraphs of essay prose without numbered SEO headings, personal but never inventing first-hand business anecdotes, approved facts woven in naturally), tags (up to 5 topics, ideally <=25 chars each), meta.subtitle (essay subtitle), meta.canonicalMode ("adaptation"), meta.canonicalUrl (empty string "" so Medium self-canonicalizes this original Medium essay), meta.tagsText (comma-separated topics).',
        'Medium API is unsupported, so publishing is manual on Medium web.',
      ].join('\n\n')
    },
    offlineDraft: (input) =>
      offlineWithOverrides(input, 7, engineFor(7).resolveSubtype(input.subtype)),
    validateMeta(d, ctx) {
      const out: QualityFinding[] = []
      if (d.tags.length > 5)
        out.push(
          fnd(
            'MEDIUM-TOPICS-MAX',
            'Platform rules',
            'error',
            `Medium web editor allows up to 5 topics, but this draft has ${d.tags.length} tags.`,
            'Reduce to at most 5 topics.',
            PLATFORM_CITATIONS.mediumTopics.url,
          ),
        )
      const longTag = d.tags.find((t) => t.length > 25)
      if (longTag)
        out.push(
          fnd(
            'MEDIUM-TAG-LENGTH',
            'Platform rules',
            'info',
            `Topic "${longTag}" is ${longTag.length} characters. The retired Medium API README said tags over 25 characters were ignored by the legacy API. Current UI per-tag caps beyond the 5-topic limit were not verified in official help.`,
            'Prefer shorter topics of 25 characters or fewer for safety.',
            PLATFORM_CITATIONS.mediumApi.url,
          ),
        )
      const canonical = cleanText(d.meta.canonicalUrl || d.canonicalUrl)
      if (d.subtype === 'canonical-import' || d.meta.canonicalMode === 'canonical-import') {
        if (!safeHttpUrl(canonical))
          out.push(
            fnd(
              'MEDIUM-CANONICAL-REQUIRED',
              'Platform rules',
              'error',
              'Canonical-import deliverable has no valid canonicalUrl.',
              'Supply the owned original article URL so Medium can point its canonical link to it.',
              PLATFORM_CITATIONS.mediumCanon.url,
            ),
          )
        else {
          if (/medium\.com/i.test(canonical))
            out.push(
              fnd(
                'MEDIUM-CANONICAL-MEDIUM-DOMAIN',
                'Platform rules',
                'warning',
                'Canonical URL points to medium.com itself rather than an external owned article.',
                'Point canonicalUrl to the original article on the business blog or website.',
                PLATFORM_CITATIONS.mediumCanon.url,
              ),
            )
          out.push(
            fnd(
              'MEDIUM-CANONICAL-MANUAL',
              'Manual publishing steps',
              'info',
              'Only the story author can set a canonical link on Medium web, and it must be saved before publishing the changes.',
              'Open Edit story > three-dot menu > More settings > Advanced Settings > check "This story was originally published elsewhere" > enter the URL > Save canonical link > Publish. Alternatively use Stories > Import a story on an already-published URL (backdates to original date and sets canonical automatically). Confirm via View page source searching for canonical.',
              PLATFORM_CITATIONS.mediumCanon.url,
            ),
          )
        }
      } else if (canonical && cleanText(d.meta.canonicalMode) !== 'canonical-import') {
        out.push(
          fnd(
            'MEDIUM-ADAPT-CANONICAL',
            'Platform fit',
            'info',
            'This draft is an original adaptation essay and has a canonicalUrl set. Setting canonical to an external site tells search engines to rank the external URL instead of this Medium essay.',
            'Clear canonicalUrl for an original Medium essay unless you intentionally want search engines to prefer the external URL.',
            PLATFORM_CITATIONS.mediumCanon.url,
          ),
        )
      }
      if (d.title.length > 100)
        out.push(
          fnd(
            'MEDIUM-TITLE-LEN',
            'Platform fit',
            'info',
            `Title is ${d.title.length} characters. Legacy API docs said titles over 100 chars were ignored by the old API, not verified as a UI limit.`,
            'Keep the title crisp (under 100 characters recommended).',
            PLATFORM_CITATIONS.mediumApi.url,
          ),
        )
      return out
    },
  },
  {
    formatIndex: 8,
    id: 'flipboard',
    label: formats[8],
    defaultSubtype: 'flip',
    subtypes: subtypeMap([['flip', 'Magazine flip (link + caption)', 'Link-first curation into a Magazine with an optional short caption.']]),
    targetLength: '1 to 2 caption sentences (soft target under 280 characters, cap unverified) plus a link URL and Magazine suggestion',
    verifiedLimitsNote:
      'Flipboard help describes flipping links, images, Notes or URLs with an optional caption and creating up to 249 Magazines. Caption character cap is not stated on the retrieved help page, so 280 characters is a soft target only.',
    citations: [PLATFORM_CITATIONS.flipboardFlip, PLATFORM_CITATIONS.flipboardMag],
    resolveSubtype: () => 'flip',
    buildInstructions(ctx) {
      return [
        'Channel: Flipboard Magazine flip (link-first curation, NOT a full article body).',
        commonBusinessContext(ctx),
        'Flipboard is a magazine curation platform where a Flip points readers to a link, image or Note. Do not paste a full article body. Write a concise, curiosity-led caption that leads with one specific detail, overlooked mistake or practical check from the linked resource (never start with the business name).',
        'Fields: title (title of the article being flipped, matching the linked resource), body (the caption text itself, 1 to 2 sentences), tags: [], meta.caption (same text as body), meta.linkUrl (required valid https URL to the article on the owned site or verified page), meta.magazine (suggested Magazine title, short and topical, max 60 characters), meta.extra (the suggested Magazine title).',
        'Note that Flipboard Magazine captions do not have a verified character cap in official help. Keep captions crisp (under 280 characters soft target).',
      ].join('\n\n')
    },
    offlineDraft: (input) => offlineWithOverrides(input, 8, 'flip'),
    validateMeta(d) {
      const out: QualityFinding[] = []
      const link = cleanText(d.meta.linkUrl || d.targetUrl)
      if (!safeHttpUrl(link))
        out.push(
          fnd('FLIPBOARD-LINK-REQUIRED', 'Platform rules', 'error', 'Flipboard flip needs a link URL (meta.linkUrl) to share.', 'Supply a valid https link URL for the article you are flipping.', PLATFORM_CITATIONS.flipboardFlip.url),
        )
      const cap = cleanText(d.meta.caption || d.body)
      if (!cap)
        out.push(fnd('FLIPBOARD-CAPTION', 'Platform fit', 'warning', 'Caption is empty.', 'Add one or two sentences explaining why this link is worth reading.', PLATFORM_CITATIONS.flipboardFlip.url))
      else if (cap.length > 400)
        out.push(
          fnd('FLIPBOARD-CAPTION-LONG', 'Platform fit', 'info', `Caption is ${cap.length} characters. Caption character cap is not documented in retrieved Flipboard help, so keep it concise for link-first curation.`, 'Shorten the caption to 1 or 2 sentences under 280 characters as a soft target.', PLATFORM_CITATIONS.flipboardFlip.url),
        )
      if (!cleanText(d.meta.magazine))
        out.push(fnd('FLIPBOARD-MAGAZINE', 'Platform fit', 'info', 'No target Magazine name suggested.', 'Suggest a Magazine title to flip into (Flipboard allows up to 249 Magazines per account).', PLATFORM_CITATIONS.flipboardMag.url))
      return out
    },
  },
  {
    formatIndex: 9,
    id: 'slideshare',
    label: formats[9],
    defaultSubtype: 'deck',
    subtypes: subtypeMap([['deck', 'Slide deck (6 to 8 slides)', 'Slide outline with headings, points, speaker notes, description, category and tags.']]),
    targetLength: '6 to 8 slides with heading and point each, plus description, category and 3 to 8 tags',
    verifiedLimitsNote:
      'SlideShare file formats help documents PPT, PPTX, PPSX, POTX, PDF, DOC and DOCX up to 300 MB and PowerPoint up to 300 slides. Speaker notes appear in Editor Notes only from raw PPT/PPTX, not PDF. Upload availability notice on official help page updated October 6, 2026 says presentation uploads are unavailable right now.',
    citations: [PLATFORM_CITATIONS.slideshareFormats, PLATFORM_CITATIONS.slideshareUpload],
    resolveSubtype: () => 'deck',
    buildInstructions(ctx) {
      return [
        'Channel: SlideShare slide deck outline (6 to 8 slides).',
        commonBusinessContext(ctx),
        'Create 6 to 8 slides in meta.slides. Each slide object: heading (concise slide title, no slide numbers), point (one clear, self-contained takeaway sentence, not a paragraph), notes (presenter talking points or source note for the creator). Avoid generic filler titles like "Introduction" or "Conclusion".',
        'Fields: title (deck title, no clickbait), body (one line per slide in the form "Heading: point" separated by newlines, no slide numbers, matching meta.slides), tags (3 to 8 tags), meta.slides, meta.extra (presentation description of 50 to 80 words summarizing who it helps and what it covers), meta.searchDescription (same description), meta.category (a SlideShare-style category such as Business, Education, Design, Technology, Food, Health & Medicine or Finance), meta.tagsText (comma-separated tags).',
        'Do not claim SlideShare accepts automatic uploads. Fieldnote exports slide content and print-ready HTML for manual browser print-to-PDF, and reminds users that speaker notes in a PDF do not show up under Editor Notes on SlideShare (they appear only from raw PPT/PPTX). Mention only verified availability facts if referencing SlideShare itself.',
      ].join('\n\n')
    },
    offlineDraft: (input) => offlineWithOverrides(input, 9, 'deck'),
    validateMeta(d) {
      const out: QualityFinding[] = []
      const slides = d.meta.slides || []
      if (slides.length < 6 || slides.length > 8)
        out.push(
          fnd(
            'SLIDESHARE-SLIDE-COUNT',
            'Platform fit',
            'warning',
            `Deck has ${slides.length} slides. Fieldnote targets 6 to 8 slides (SlideShare's own documented PowerPoint limit is up to 300 slides).`,
            'Adjust the outline to 6 to 8 strong slides for this format.',
            'Fieldnote channel guidelines',
          ),
        )
      if (slides.length > 300)
        out.push(
          fnd('SLIDESHARE-300-SLIDES', 'Platform rules', 'error', `Deck exceeds 300 PowerPoint slides (${slides.length}).`, 'Reduce to 300 slides or fewer.', PLATFORM_CITATIONS.slideshareFormats.url),
        )
      for (let i = 0; i < slides.length; i++) {
        if (!cleanText(slides[i].heading) || !cleanText(slides[i].point))
          out.push(
            fnd('SLIDESHARE-SLIDE-EMPTY', 'Platform rules', 'warning', `Slide ${i + 1} needs both a heading and a point.`, 'Fill heading and point for every slide.', 'Fieldnote channel guidelines'),
          )
      }
      if (!cleanText(d.meta.extra) && !cleanText(d.meta.searchDescription))
        out.push(
          fnd('SLIDESHARE-DESC', 'Platform rules', 'warning', 'Presentation description (meta.extra) is empty.', 'Write a short description summarizing the deck.', PLATFORM_CITATIONS.slideshareUpload.url),
        )
      if (!cleanText(d.meta.category))
        out.push(
          fnd('SLIDESHARE-CATEGORY', 'Platform rules', 'warning', 'SlideShare category is empty.', 'Choose a category such as Business, Design, Education or Technology.', PLATFORM_CITATIONS.slideshareUpload.url),
        )
      if (d.tags.length < 3 || d.tags.length > 8)
        out.push(
          fnd('SLIDESHARE-TAGS', 'Platform fit', 'info', `Deck has ${d.tags.length} tags (guideline 3 to 8).`, 'Use 3 to 8 descriptive tags.', 'Fieldnote channel guidelines'),
        )
      out.push(
        fnd(
          'SLIDESHARE-UPLOAD-NOTICE',
          'Platform availability notice',
          'info',
          'Dated availability notice (not a permanent rule): official help updated October 6, 2026 stated SlideShare presentation uploads are unavailable right now, with previously uploaded presentations unaffected. Also, speaker notes in PDF uploads do not appear under Editor Notes (only raw PPT/PPTX notes are detected).',
          'Check the live SlideShare upload page before planning a manual upload. Export speaker notes separately when exporting to PDF.',
          PLATFORM_CITATIONS.slideshareUpload.url,
        ),
      )
      return out
    },
  },
  {
    formatIndex: 10,
    id: 'tumblr',
    label: formats[10],
    defaultSubtype: 'text',
    subtypes: subtypeMap([['text', 'Text post', 'Conversational short post with short paragraphs and discovery tags.']]),
    targetLength: '80 to 180 words in short paragraphs plus 3 to 8 discovery tags',
    verifiedLimitsNote: 'Check Tumblr current post editor limits and community labels before publishing.',
    citations: [],
    resolveSubtype: () => 'text',
    buildInstructions(ctx) {
      return [
        'Channel: Tumblr text post.',
        commonBusinessContext(ctx),
        'Write a short, conversational text post with short paragraphs, a memorable specific detail from approved business facts (or a genuinely useful observation about the topic), and a warm closing thought. Avoid corporate marketing speak.',
        'Fields: title (casual post title or short phrase), body (3 to 4 short paragraphs, plain text, no hashtag stuffing in body), tags (3 to 8 lowercase discovery tags, mix of specific topic tags and broader craft/industry tags), meta.tagsText (comma-separated tags).',
      ].join('\n\n')
    },
    offlineDraft: (input) => offlineWithOverrides(input, 10, 'text'),
    validateMeta(d) {
      const out: QualityFinding[] = []
      if (d.tags.length < 3 || d.tags.length > 8)
        out.push(
          fnd('TUMBLR-TAGS', 'Platform fit', 'info', `Tumblr post has ${d.tags.length} tags (guideline 3 to 8 discovery tags).`, 'Add 3 to 8 relevant tags in the tags field.', 'Fieldnote channel guidelines'),
        )
      if (d.body.length < 120)
        out.push(fnd('TUMBLR-THIN', 'Platform fit', 'info', 'Tumblr body is very short.', 'Give readers one concrete detail or useful thought in 2 to 4 short paragraphs.', 'Fieldnote channel guidelines'))
      return out
    },
  },
]

const engineMap = new Map<number, PlatformEngineSpec>(PLATFORM_ENGINES.map((e) => [e.formatIndex, e]))

export function engineFor(formatIndex: number): PlatformEngineSpec {
  const idx = Number.isInteger(formatIndex) && engineMap.has(formatIndex) ? formatIndex : 1
  return engineMap.get(idx)!
}

export const PLATFORM_LABELS_IN_ORDER = formats

export function engineSummaryTable() {
  return PLATFORM_ENGINES.map((e) => ({
    formatIndex: e.formatIndex,
    label: e.label,
    subtypes: e.subtypes.map((s) => s.id),
    defaultSubtype: e.defaultSubtype,
  }))
}
