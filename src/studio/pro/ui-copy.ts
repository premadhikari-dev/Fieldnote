// User-facing Studio Pro copy. Keep this object free of em dashes, en dashes and semicolons.
// Avoid private client names, catalog titles and vertical-specific phrases. Fictional examples only.

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v)
    Object.freeze(value)
  }
  return value
}

export const UI_COPY = deepFreeze({
  title: 'Fieldnote Content Studio',
  tagline: 'Local-first SEO studio. Offline writing needs no network. Publishing is always manual.',
  tabs: {
    dashboard: 'Dashboard',
    clients: 'Clients',
    seo: 'SEO Research',
    content: 'Content Studio',
    campaigns: 'Campaigns',
    quality: 'Quality Control',
    settings: 'Settings',
  },
  subviews: {
    brief: 'Brief',
    research: 'Research',
    draft: 'Draft',
    quality: 'Quality',
  },
  actions: {
    close: 'Close studio',
    newClient: 'New client',
    loadForm: 'Load current Fieldnote form',
    loadSample: 'Load fictional Moss Studio sample',
    saveProfile: 'Save client profile',
    saveToSites: 'Save profile to Fieldnote saved sites',
    suggestFacts: 'Suggest pending facts from profile',
    addFact: 'Add fact to ledger',
    approveFact: 'Approve',
    rejectFact: 'Reject',
    expireFact: 'Expire now',
    removeFact: 'Remove',
    setExpiry: 'Set expiry',
    buildSeoOffline: 'Build offline SEO brief',
    importKeywords: 'Parse keyword import',
    seoOnline: 'Run online SEO hypothesis',
    generate: 'Generate content',
    cancelRun: 'Cancel run',
    selectAllPlatforms: 'Select all 11 platforms',
    clearPlatforms: 'Clear platforms',
    saveDraft: 'Save draft changes',
    sectionOffline: 'Rewrite selected section offline',
    introOffline: 'Rewrite intro offline',
    conclusionOffline: 'Rewrite conclusion offline',
    sectionAi: 'Rewrite selected section with AI (online)',
    restoreRevision: 'Restore selected revision',
    addSlide: 'Add slide',
    removeSlide: 'Remove last slide',
    markPosted: 'Mark as posted (manual)',
    qcRerun: 'Re-run local checks',
    qcFix: 'Apply safe text cleanup',
    qcAi: 'Run AI editorial review (online)',
    createCampaign: 'Create campaign',
    saveCampaign: 'Save campaign details and assignments',
    deleteCampaign: 'Delete campaign',
    exportMarkdown: 'Export Markdown bundle',
    exportJson: 'Export JSON',
    exportCsv: 'Export CSV content plan',
    exportIcs: 'Download .ics calendar reminders',
    exportDeckHtml: 'Export print-ready deck HTML',
    exportHtml: 'Export clean HTML',
    openAiSettings: 'Open AI settings',
    applySessionKey: 'Use session key in memory',
    clearSessionKey: 'Clear session key',
    refreshModels: 'Refresh Gemini model list',
    estimateCost: 'Estimate cost and cache note',
    setCap: 'Set daily cap',
    backupStudio: 'Download Studio JSON backup',
    restoreStudio: 'Restore Studio backup (additive)',
    backupFull: 'Download full Fieldnote backup with Studio',
    restoreFull: 'Restore full Fieldnote backup',
    reloadPage: 'Reload page now',
  },
  notices: {
    offlineReady: 'Generate content tries your configured AI first and only fills drafts locally on this device if AI cannot run. Prompts leave your device only when AI generation runs.',
    neverAutoPublish:
      'Studio never publishes automatically. Approval status and calendar reminders are planning aids. Post on each platform yourself after review.',
    sampleFictional:
      'Fictional demonstration client for offline testing. Not a real business. All facts shown are fictional examples.',
    metricsUnavailable:
      'Keyword volume, difficulty and CPC are Unavailable unless you import them from a provider file. Studio never fabricates metrics and never writes 0 for missing data.',
    factLedger:
      'Only approved facts whose expiry date is on or after today enter AI prompts. Pending, rejected and expired facts stay out of prompts. Sample tone text is never turned into facts.',
    sampleFieldNote:
      'The profile field "Something you wrote yourself, to copy your tone" is style reference only and never becomes a verified fact.',
    seoNoGuarantee:
      'Local SEO checks measure keyword placement and structure inside your draft only. They are not search volume, ranking or traffic forecasts.',
    aiReviewAdvisory:
      'AI editorial review runs only when you click its button online and uses an online model call. Its findings are advisory alongside local checks. Local checks are re-run after edits.',
    keyBrowserWarning:
      'Browser key warning: any API key stored in browser storage or used from client-side JavaScript can be exposed to someone with access to this device or browser profile. Use restricted keys with quota limits, or route requests through your own server relay.',
    freeTierDataUse:
      'Google AI Studio pricing page (retrieved 2026-12-29) lists "Used to improve our products: Yes" for the free tier and "No" for paid services. On the free tier, avoid sending confidential client material that is not approved for that use. Check your Google AI Studio billing page for your account terms.',
    paidDataUse:
      'Paid tier data policy per Google AI Studio pricing page (retrieved 2026-12-29): Google states prompts and responses are not used to improve its products on paid services. Billing applies per token.',
    sessionKeyNote:
      'Session key lives only in page memory. It is never written to localStorage, saved sites or any backup file, and is cleared when you reload or close the page.',
    modelsUnverified:
      'Live model list for this API key has not been fetched in this session. The fallback pool is a documentation-based default, not a guarantee of availability on your key.',
    modelRefreshExplicit:
      'Fetching the Gemini model list makes one explicit HTTPS request to Google using your key. It never generates content and never spends generation tokens.',
    relayTitle: 'Optional server-side relay guidance (manual setup, not bundled)',
    relayBody:
      'For production teams or untrusted browsers, run a small serverless function or Node proxy that stores GEMINI_API_KEY in a server environment secret. Authenticate each user, enforce per-user daily request and token budgets, allowlist model IDs and cap maxOutputTokens. Accept only the Studio prompt payload, forward to https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse with the server key, and stream SSE chunks back with CORS restricted to your origin. Studio offline mode never needs this relay.',
    saveSitesReload:
      'Classic Fieldnote reads saved sites when the page loads. Reload the page to see newly saved Studio profiles in the classic home list.',
    studioKeyNeverExported: 'Backups and exports never include API keys.',
  },
  metricUnavailableLabel: 'Unavailable',
  fictional: {
    name: 'Moss Studio',
    site: 'https://moss.example',
    industry: 'Craft workshops (fictional)',
    area: 'Maplewood',
    audience: 'Beginners curious about pottery wheel classes',
    notes:
      'Fictional pottery studio used to demonstrate offline drafting. Workshops welcome first-time participants. Sample tone text must never be treated as fact.',
    sample: 'I love watching people find their rhythm at the wheel.',
  },
} as const)

export function collectCopyStrings(input: unknown, out: string[] = []): string[] {
  if (typeof input === 'string') out.push(input)
  else if (Array.isArray(input)) for (const item of input) collectCopyStrings(item, out)
  else if (input && typeof input === 'object')
    for (const v of Object.values(input as Record<string, unknown>)) collectCopyStrings(v, out)
  return out
}
