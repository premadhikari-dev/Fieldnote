import { hashString } from '../../core/planner/random'
const $$ = (selector, root) => Array.from(root.querySelectorAll(selector))
export function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''
}

export const SITE_COLORS = [
  { color: '#0369a1', soft: '#f0f9ff', ring: 'rgba(3,105,161,.18)' },
  { color: '#be123c', soft: '#fff1f2', ring: 'rgba(190,18,60,.18)' },
  { color: '#7c3aed', soft: '#f5f3ff', ring: 'rgba(124,58,237,.18)' },
  { color: '#b45309', soft: '#fffbeb', ring: 'rgba(180,83,9,.18)' },
  { color: '#1d4ed8', soft: '#eff6ff', ring: 'rgba(29,78,216,.18)' },
  { color: '#0f766e', soft: '#f0fdfa', ring: 'rgba(15,118,110,.18)' },
]

export const INDUSTRY_LABELS = {
  hvac: 'HVAC',
  plumbing: 'plumbing',
  hvac_plumbing: 'plumbing and HVAC',
  roofing: 'roofing',
  electrical: 'electrical',
  marketing: 'marketing',
  local_service: 'local service',
}

export const SITE_EVENT_OCCASION = {
  winter: 'Hosting a Winter Gathering',
  spring: 'Hosting for the Spring Holidays',
  summer: 'Hosting a Summer Cookout',
  fall: 'Hosting for the Holidays',
}

export const SITE_SEASON_DEFS = {
  hvac: {
    winter: {
      phrase: 'Furnace Tune Up',
      lower: 'furnace tune-up',
      keywords: ['furnace', 'heating', 'boiler', 'heat pump'],
      clue: 'short cycling, weak airflow, strange noises, or uneven heat',
      system: 'heating system',
      visual: 'Technician checking a furnace in a clean home during winter.',
    },
    spring: {
      phrase: 'AC Tune Up',
      lower: 'AC tune-up',
      keywords: ['ac', 'air conditioning', 'cooling', 'heat pump'],
      clue: 'weak airflow, warm air, strange noises, or frequent cycling',
      system: 'cooling system',
      visual: 'Technician cleaning an outdoor AC unit on a bright spring day.',
    },
    summer: {
      phrase: 'AC Tune Up',
      lower: 'AC tune-up',
      keywords: ['ac', 'air conditioning', 'cooling'],
      clue: 'weak airflow, warm air, strange noises, or nonstop running',
      system: 'air conditioning system',
      visual: 'Technician checking an outdoor AC unit on a hot day.',
    },
    fall: {
      phrase: 'Furnace Tune Up',
      lower: 'furnace tune-up',
      keywords: ['furnace', 'heating', 'boiler', 'heat pump'],
      clue: 'strange noises, weak airflow, unusual odors, or rising energy bills',
      system: 'heating system',
      visual: 'Technician inspecting a furnace in a clean basement with fall light outside.',
    },
  },
  plumbing: {
    winter: {
      phrase: 'Water Heater and Pipe Check',
      lower: 'water heater and pipe check',
      keywords: ['water heater', 'pipe', 'leak', 'plumbing'],
      clue: 'slow drains, leaking pipes, no hot water, or changing water pressure',
      system: 'plumbing system',
      visual: 'Plumber checking a water heater and pipes in a clean basement.',
    },
    spring: {
      phrase: 'Leak and Drain Inspection',
      lower: 'leak and drain inspection',
      keywords: ['leak', 'drain', 'sewer', 'sump'],
      clue: 'slow drains, damp spots, higher water bills, or sump pump issues',
      system: 'plumbing system',
      visual: 'Plumber checking a drain and supply line in a bright home.',
    },
    summer: {
      phrase: 'Water Heater and Drain Check',
      lower: 'water heater and drain check',
      keywords: ['water heater', 'drain', 'leak', 'sewer'],
      clue: 'slow drains, leaks, water heater problems, or higher water bills',
      system: 'plumbing and hot water system',
      visual: 'Plumber checking a water heater in a clean garage.',
    },
    fall: {
      phrase: 'Water Heater and Drain Inspection',
      lower: 'water heater and drain inspection',
      keywords: ['water heater', 'drain', 'sewer', 'leak'],
      clue: 'slow drains, water heater problems, leaks, or cold weather pipe risks',
      system: 'plumbing system',
      visual: 'Plumber inspecting pipes and a water heater before cold weather.',
    },
  },
  hvac_plumbing: {
    winter: {
      phrase: 'Heating and Plumbing Check',
      lower: 'heating and plumbing check',
      keywords: ['furnace', 'heating', 'plumbing', 'water heater', 'leak', 'boiler'],
      clue: 'cold rooms, slow drains, leaking pipes, no hot water, or strange furnace noises',
      system: 'heating and plumbing systems',
      visual: 'Technician checking a furnace and water heater in a clean utility room.',
    },
    spring: {
      phrase: 'AC Tune Up and Plumbing Inspection',
      lower: 'AC tune-up and plumbing inspection',
      keywords: ['ac', 'air conditioning', 'plumbing', 'leak', 'drain'],
      clue: 'warm air, weak airflow, slow drains, damp spots, or higher water bills',
      system: 'cooling and plumbing systems',
      visual: 'Technician checking an outdoor AC unit and an indoor drain line.',
    },
    summer: {
      phrase: 'AC Tune Up and Drain Check',
      lower: 'AC tune-up and drain check',
      keywords: ['ac', 'air conditioning', 'drain', 'plumbing', 'water heater'],
      clue: 'weak airflow, warm air, slow drains, or water heater problems',
      system: 'cooling and plumbing systems',
      visual: 'Technician checking an AC unit and a kitchen drain line.',
    },
    fall: {
      phrase: 'Heating and Plumbing Inspection',
      lower: 'heating and plumbing inspection',
      keywords: ['furnace', 'heating', 'plumbing', 'water heater', 'leak'],
      clue: 'strange furnace noises, cold rooms, slow drains, or water heater problems',
      system: 'heating and plumbing systems',
      visual: 'Technician checking a furnace and plumbing lines before winter.',
    },
  },
  roofing: {
    winter: {
      phrase: 'Winter Roof Inspection',
      lower: 'winter roof inspection',
      keywords: ['roof', 'roofing', 'shingle', 'gutter'],
      clue: 'missing shingles, ceiling stains, ice dams, or gutter overflow',
      system: 'roof',
      visual: 'Roofer inspecting shingles and gutters on a home in winter.',
    },
    spring: {
      phrase: 'Spring Roof Inspection',
      lower: 'spring roof inspection',
      keywords: ['roof', 'roofing', 'shingle', 'gutter'],
      clue: 'missing shingles, ceiling stains, gutter overflow, or storm damage',
      system: 'roof',
      visual: 'Roofer inspecting shingles after spring rain.',
    },
    summer: {
      phrase: 'Summer Roof Inspection',
      lower: 'summer roof inspection',
      keywords: ['roof', 'roofing', 'shingle', 'gutter'],
      clue: 'curling shingles, ceiling stains, gutter overflow, or storm damage',
      system: 'roof',
      visual: 'Roofer checking shingles and flashing on a sunny day.',
    },
    fall: {
      phrase: 'Fall Roof Inspection',
      lower: 'fall roof inspection',
      keywords: ['roof', 'roofing', 'shingle', 'gutter'],
      clue: 'missing shingles, ceiling stains, gutter overflow, or debris in valleys',
      system: 'roof',
      visual: 'Roofer inspecting shingles and gutters with fall leaves nearby.',
    },
  },
  electrical: {
    winter: {
      phrase: 'Winter Electrical Safety Check',
      lower: 'winter electrical safety check',
      keywords: ['electrical', 'electrician', 'panel', 'wiring', 'generator', 'outlet'],
      clue: 'tripping breakers, flickering lights, warm outlets, or buzzing sounds',
      system: 'electrical system',
      visual: 'Electrician checking a home electrical panel during winter.',
    },
    spring: {
      phrase: 'Spring Electrical Inspection',
      lower: 'spring electrical inspection',
      keywords: ['electrical', 'electrician', 'panel', 'wiring', 'outlet'],
      clue: 'tripping breakers, flickering lights, warm outlets, or buzzing sounds',
      system: 'electrical system',
      visual: 'Electrician testing outlets and a panel in a bright home.',
    },
    summer: {
      phrase: 'Summer Surge Protection Check',
      lower: 'summer surge protection check',
      keywords: ['surge', 'generator', 'panel', 'electrical'],
      clue: 'tripping breakers, flickering lights, warm outlets, or buzzing sounds',
      system: 'electrical system',
      visual: 'Electrician checking a surge protector and electrical panel in summer.',
    },
    fall: {
      phrase: 'Fall Electrical Safety Inspection',
      lower: 'fall electrical safety inspection',
      keywords: ['electrical', 'electrician', 'panel', 'wiring', 'generator'],
      clue: 'tripping breakers, flickering lights, warm outlets, or buzzing sounds',
      system: 'electrical system',
      visual: 'Electrician inspecting a home electrical panel with fall light outside.',
    },
  },
  marketing: {
    winter: {
      phrase: 'Winter Marketing Planning Session',
      lower: 'marketing planning session',
      keywords: ['marketing', 'seo', 'google ads', 'ppc', 'lead generation', 'website'],
      clue: 'low quality leads, rising cost per lead, weak local rankings, or a website that does not convert',
      system: 'lead flow',
      visual: 'Marketing strategist reviewing a lead dashboard with a client on a video call.',
    },
    spring: {
      phrase: 'Spring Campaign Planning Session',
      lower: 'spring campaign planning session',
      keywords: ['seo', 'google ads', 'ppc', 'marketing', 'website', 'local seo'],
      clue: 'low quality leads, rising cost per lead, weak local rankings, or a website that does not convert',
      system: 'lead flow',
      visual: 'Strategist planning a spring campaign with a client on a video call.',
    },
    summer: {
      phrase: 'Summer Lead Generation Review',
      lower: 'summer lead generation review',
      keywords: ['lead generation', 'seo', 'google ads', 'ppc', 'marketing'],
      clue: 'low quality leads, rising cost per lead, weak local rankings, or a website that does not convert',
      system: 'lead flow',
      visual: 'Strategist reviewing lead sources with a client on a video call.',
    },
    fall: {
      phrase: 'Fall Marketing Planning Session',
      lower: 'fall marketing planning session',
      keywords: ['marketing', 'seo', 'ppc', 'google ads', 'website'],
      clue: 'low quality leads, rising cost per lead, weak local rankings, or a website that does not convert',
      system: 'lead flow',
      visual: 'Strategist and business owner planning next quarter on a video call.',
    },
  },
}

/* ---------- Text and URL helpers ---------- */
export function siteClean(value) {
  return String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim()
}

export function safeDisplay(value) {
  return siteClean(value)
    .replace(/[\u2014\u2013]/g, ', ')
    .replace(/;/g, '.')
    .replace(/\s+([.,])/g, '$1')
    .replace(/,\s*,/g, ',')
    .trim()
}

export function titleSafe(value) {
  return safeDisplay(value)
    .replace(/[-:;|]/g, ' ')
    .replace(/[\u2014\u2013]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:!?]+|[\s,.;:!?]+$/g, '')
    .trim()
}

export function lowerSafe(value) {
  return safeDisplay(value).toLowerCase()
}

export function withArticle(phrase) {
  const p = titleSafe(phrase)
  const article = /^(?:[aeiou]|hvac|hr|led|mri)/i.test(p) ? 'an' : 'a'
  return article + ' ' + p
}

export function siteSlug(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

export function normalizeSiteUrl(input) {
  let value = siteClean(input)
  if (!value) throw new Error('Enter a website link first.')
  if (!/^https?:\/\//i.test(value)) value = 'https://' + value
  let u
  try {
    u = new URL(value)
  } catch (e) {
    throw new Error('That does not look like a valid website link.')
  }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https links are supported.')
  if (!u.hostname || u.hostname.indexOf('.') === -1)
    throw new Error('Enter a full website address, such as example.com.')
  u.hash = ''
  return u.toString()
}

export function comparableUrl(url) {
  try {
    const u = new URL(url)
    return (
      u.hostname.replace(/^www\./i, '') + (u.pathname === '/' ? '' : u.pathname.replace(/\/$/, ''))
    ).toLowerCase()
  } catch (e) {
    return String(url || '').toLowerCase()
  }
}

export function fetchWithTimeout(url, options, ms) {
  const ctrl = new AbortController()
  const timer = window.setTimeout(function () {
    ctrl.abort()
  }, ms)
  return fetch(url, Object.assign({}, options, { signal: ctrl.signal })).finally(function () {
    window.clearTimeout(timer)
  })
}

export async function fetchSiteDocument(url, allowMicrolink) {
  const readerHeaders = { 'X-Return-Format': 'html' }
  const cacheBust = 'gmb_reader=' + Date.now() + Math.random().toString(36).slice(2, 6)
  const bustUrl = url + (url.indexOf('?') === -1 ? '?' : '&') + cacheBust
  const readerAttempt = {
    via: 'reader',
    fetchUrl: 'https://r.jina.ai/' + url,
    headers: readerHeaders,
    direct: false,
    timeout: 24000,
  }
  // A unique query string clears a cached bot challenge at the reader.
  const readerBustAttempt = {
    via: 'reader',
    fetchUrl: 'https://r.jina.ai/' + bustUrl,
    headers: readerHeaders,
    direct: false,
    timeout: 28000,
  }
  const microlinkAttempt = {
    via: 'microlink',
    direct: false,
    timeout: 36000,
    microlink: true,
    fetchUrl:
      'https://api.microlink.io/?url=' +
      encodeURIComponent(url) +
      '&meta=true&data.html.selector=body&data.html.type=html',
  }
  const directAttempt = { via: 'direct', fetchUrl: url, headers: {}, direct: true, timeout: 12000 }
  // Local files have a null origin, so direct cross site requests would fail with a browser error. Stay with CORS friendly readers there.
  let attempts =
    window.location.protocol === 'file:'
      ? [readerAttempt, readerBustAttempt, microlinkAttempt]
      : [directAttempt, readerAttempt, readerBustAttempt, microlinkAttempt]
  if (allowMicrolink === false)
    attempts = attempts.filter(function (a) {
      return !a.microlink
    })
  let lastError = 'Request failed'
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i]
    try {
      const res = await fetchWithTimeout(
        attempt.fetchUrl,
        { method: 'GET', headers: attempt.headers, redirect: 'follow' },
        attempt.timeout,
      )
      if (!res.ok) {
        lastError = 'HTTP ' + res.status
        continue
      }
      const text = await res.text()
      if (!text || text.length < 250) {
        lastError = 'Empty response'
        continue
      }
      if (attempt.microlink) {
        let payload = null
        try {
          payload = JSON.parse(text)
        } catch (e) {
          lastError = 'Reader returned an invalid response'
          continue
        }
        const data = payload && payload.data ? payload.data : null
        const bodyHtml = data && (data.html || data.text) ? String(data.html || data.text) : ''
        if (!payload || payload.status !== 'success' || !data || bodyHtml.length < 150) {
          lastError = 'Reader could not load the page'
          continue
        }
        const attr = function (v) {
          return String(v || '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
        }
        const wrapped =
          '<!doctype html><html><head><title>' +
          attr(data.title || '') +
          '</title><meta name="description" content="' +
          attr(data.description || '') +
          '"></head><body>' +
          bodyHtml +
          '</body></html>'
        return { html: wrapped, via: 'microlink' }
      }
      const head = text.slice(0, 5000)
      const titleMatch = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
      const titleText = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : ''
      if (attempt.direct && !/<html|<head|<body|<!doctype/i.test(head)) {
        lastError = 'Response was not a web page'
        continue
      }
      if (
        /just a moment|one moment, please|attention required|checking your browser|access denied/i.test(
          titleText,
        )
      ) {
        lastError = 'Page was blocked by a browser check'
        continue
      }
      if (
        /cf-chl|enable javascript and cookies|checking your browser|just a moment/i.test(
          head.slice(0, 900),
        ) &&
        text.length < 18000
      ) {
        lastError = 'Page was blocked by a browser check'
        continue
      }
      if (/error code:\s*\d+|too many requests/i.test(text.slice(0, 160)) && text.length < 600) {
        lastError = 'Proxy rate limit or error'
        continue
      }
      if (
        !attempt.direct &&
        /^(Title:\s*)?(Error|Failed|Blocked|Too Many Requests)/i.test(text.slice(0, 200))
      ) {
        lastError = 'Reader could not load the page'
        continue
      }
      return { html: text, via: attempt.via }
    } catch (e) {
      if (e && e.name === 'AbortError') lastError = 'Request timed out'
      else if (e && e.message) lastError = e.message
    }
  }
  throw new Error('Could not read ' + url + '. ' + lastError + '. Check the link and try again.')
}

/* ---------- HTML parsing ---------- */
export function collectLdNodes(node, out) {
  if (!node) return
  if (Array.isArray(node)) {
    node.forEach(function (n) {
      collectLdNodes(n, out)
    })
    return
  }
  if (typeof node === 'object') {
    out.push(node)
    if (node['@graph']) collectLdNodes(node['@graph'], out)
  }
}

export function ldTypeText(obj) {
  if (!obj) return ''
  const t = obj['@type']
  return Array.isArray(t) ? t.join(' ') : String(t || '')
}

export function parseHtmlDocument(html, pageUrl) {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const baseEl = parsed.querySelector('base[href]')
  let baseUrl
  try {
    baseUrl = new URL(baseEl ? baseEl.getAttribute('href') : pageUrl, pageUrl)
  } catch (e) {
    baseUrl = new URL(pageUrl)
  }
  const meta = function (sel) {
    const el = parsed.querySelector(sel)
    return el ? siteClean(el.getAttribute('content') || '') : ''
  }
  const title = siteClean(parsed.title || meta('meta[property="og:title"]'))
  const ogSiteName = meta('meta[property="og:site_name"]')
  const desc = meta('meta[name="description"]') || meta('meta[property="og:description"]')
  const canonicalEl = parsed.querySelector('link[rel="canonical"]')
  const canonical = canonicalEl ? canonicalEl.getAttribute('href') || '' : ''
  const jsonLdTexts = $$('script[type="application/ld+json"]', parsed).map(function (s) {
    return s.textContent || ''
  })
  const telLinks = $$('a[href^="tel:"]', parsed).map(function (a) {
    return (a.getAttribute('href') || '').replace(/^tel:/i, '')
  })
  const anchors = []
  $$('a[href]', parsed).forEach(function (a) {
    const rawHref = siteClean(a.getAttribute('href') || '')
    if (!rawHref || /^(#|javascript:|mailto:|tel:|sms:)/i.test(rawHref)) return
    let u
    try {
      u = new URL(rawHref, baseUrl)
    } catch (e) {
      return
    }
    if (!/^https?:$/.test(u.protocol)) return
    if (/\.(pdf|jpg|jpeg|png|gif|webp|svg|zip|docx?|xlsx?|mp4|xml)(\?|$)/i.test(u.pathname)) return
    u.hash = ''
    anchors.push({
      href: u.toString(),
      text: siteClean(a.textContent || a.getAttribute('aria-label') || a.getAttribute('title') || ''),
      path: u.pathname,
      host: u.hostname.replace(/^www\./i, ''),
    })
  })
  $$('script,style,noscript,template,svg,iframe', parsed).forEach(function (el) {
    el.remove()
  })
  const text = siteClean(parsed.body ? parsed.body.textContent : '')
  const headings = $$('h1,h2,h3,h4', parsed)
    .map(function (h) {
      return siteClean(h.textContent || '')
    })
    .filter(Boolean)
  return {
    title: title,
    ogSiteName: ogSiteName,
    desc: desc,
    canonical: canonical,
    jsonLdTexts: jsonLdTexts,
    telLinks: telLinks,
    anchors: anchors,
    text: text,
    headings: headings,
    baseUrl: baseUrl,
    host: baseUrl.hostname.replace(/^www\./i, ''),
  }
}

export function extractLdData(jsonLdTexts) {
  const objs = []
  jsonLdTexts.forEach(function (txt) {
    if (!txt) return
    try {
      collectLdNodes(JSON.parse(txt), objs)
    } catch (e) {}
  })
  const isBizType = function (o) {
    return /LocalBusiness|Organization|HVACBusiness|Plumber|RoofingContractor|Electrician|HomeAndConstructionBusiness|ProfessionalService|Corporation|Store|Contractor/i.test(
      ldTypeText(o),
    )
  }
  let biz =
    objs.find(function (o) {
      return isBizType(o) && (o.address || o.telephone || o.areaServed)
    }) ||
    objs.find(function (o) {
      return o.address || o.telephone
    }) ||
    {}
  const services = []
  objs.forEach(function (o) {
    const lists = []
    if (Array.isArray(o.makesOffer)) lists.push.apply(lists, o.makesOffer)
    const cat = o.hasOfferCatalog
    if (cat) {
      if (Array.isArray(cat.itemListElement)) lists.push.apply(lists, cat.itemListElement)
      else if (Array.isArray(cat)) lists.push.apply(lists, cat)
    }
    lists.forEach(function (item) {
      if (!item || typeof item !== 'object') return
      const s = item.itemOffered || item
      const name = siteClean(s.name || item.name || '')
      let url = s.url || item.url || ''
      if (name) services.push({ name: name, url: url })
    })
  })
  let addr = biz.address
  if (Array.isArray(addr)) addr = addr[0] || {}
  if (typeof addr === 'string') addr = { streetAddress: addr }
  if (!addr || typeof addr !== 'object') addr = {}
  const areas = []
  const rawAreas = biz.areaServed
  ;(Array.isArray(rawAreas) ? rawAreas : rawAreas ? [rawAreas] : []).forEach(function (a) {
    if (typeof a === 'string') areas.push(siteClean(a))
    else if (a && a.name) areas.push(siteClean(a.name))
  })
  return {
    biz: biz,
    services: services,
    city: siteClean(addr.addressLocality || ''),
    region: siteClean(addr.addressRegion || ''),
    postalCode: siteClean(addr.postalCode || ''),
    areas: areas,
    foundingDate: biz.foundingDate || '',
    rating: biz.aggregateRating || {},
  }
}

/* ---------- Link classification ---------- */
export function isServiceLike(href, text) {
  const hay = (String(href || '') + ' ' + String(text || '')).toLowerCase()
  return /(heating|cooling|furnace|air[- ]conditioning|\bac\b|heat[- ]pump|boiler|plumbing|plumber|drain|sewer|leak|water[- ]heater|roof|roofing|electric|electrical|emergency|tune[- ]up|installation|repair|duct|indoor[- ]air|commercial|residential|seo|ppc|google ads|marketing|website|lead generation|reputation|social media|local seo|maintenance)/i.test(
    hay,
  )
}

export function slugToTitle(url) {
  try {
    const u = new URL(url)
    const parts = u.pathname.split('/').filter(Boolean)
    let last = parts.length ? parts[parts.length - 1] : u.hostname.replace(/^www\./i, '').split('.')[0]
    last = last.replace(/\.(html?|php|aspx?)$/i, '').replace(/[-_]+/g, ' ')
    try {
      last = decodeURIComponent(last)
    } catch (e) {}
    return last
      .replace(/\b[a-z]/g, function (c) {
        return c.toUpperCase()
      })
      .trim()
  } catch (e) {
    return 'Services'
  }
}

export function cleanServiceName(raw, url) {
  let t = siteClean(raw)
    .replace(/^(learn more about|more about|explore|view|discover|our)\s+/i, '')
    .replace(/\s*[»›→|].*$/, '')
    .replace(/[.;:]+$/g, '')
    .trim()
  t = t.replace(/^(?:#\d+|no\.?\s*\d+|top|best|award[- ]winning|affordable|expert|trusted)\s+/i, '')
  t = t.replace(/\s+(?:for|in|near)\s+\S.{1,}$/i, '')
  t = t.replace(/\s+(?:company|llc|inc\.?|co\.?)$/i, '')
  if (
    !t ||
    t.length < 3 ||
    /^(learn more|read more|click here|details|view all|services|our services|see all|get started)$/i.test(
      t,
    )
  )
    t = slugToTitle(url)
  if (t.length > 64) t = t.slice(0, 64).replace(/\s+\S*$/, '')
  return safeDisplay(t)
}

export function pickSecondaryService(services, primary) {
  const distinct = services.filter(function (s) {
    return s.url !== primary.url || lowerSafe(s.name) !== lowerSafe(primary.name)
  })
  if (!distinct.length) return null
  const symptom =
    /^(overflowing|burst|clogged|leaking|no |broken|frozen|smelly|running|dripping|failed|failing|emergency)/i
  const good = distinct.find(function (s) {
    return !symptom.test(s.name) && s.name.split(/\s+/).length <= 5
  })
  return good || distinct[0]
}

export function cleanPageLabel(raw, key, bizName) {
  let t = siteClean(raw)
    .replace(/^(learn more|view|see|explore)\s+/i, '')
    .replace(/\s*[»›→].*$/, '')
    .replace(/[.;:]+$/g, '')
    .trim()
  if (!t || t.length > 46) {
    const defaults = {
      serviceArea: 'Service Areas',
      offers: 'Offers and Specials',
      about: 'About ' + (bizName || 'Us'),
      contact: 'Contact ' + (bizName || 'Us'),
      blog: 'Tips and Guides',
    }
    return defaults[key] || key
  }
  return safeDisplay(t)
}

export function isHvacServiceName(service) {
  return /hvac|heating|cooling|furnace|air[- ]conditioning|\bac\b|heat[- ]pump|boiler|ductless|indoor[- ]air|duct/i.test(
    service.name + ' ' + service.url,
  )
}

export function isPlumbingServiceName(service) {
  return /plumb|drain|sewer|water[- ]heater|leak|pipe|tankless|hydro[- ]jetting|sump|toilet|repiping/i.test(
    service.name + ' ' + service.url,
  )
}

export function balanceHvacPlumbing(services) {
  let hvac = services.filter(function (s) {
    return isHvacServiceName(s) && !isPlumbingServiceName(s)
  })
  if (!hvac.length) hvac = services.filter(isHvacServiceName)
  const plumbing = services.filter(isPlumbingServiceName)
  const used = {}
  const out = []
  let hi = 0,
    pi = 0
  const push = function (s) {
    const key = lowerSafe(s.name) + '|' + comparableUrl(s.url)
    if (used[key] || out.length >= 8) return
    used[key] = true
    out.push(s)
  }
  while (out.length < 8 && (hi < hvac.length || pi < plumbing.length)) {
    if (hi < hvac.length) push(hvac[hi++])
    if (out.length < 8 && pi < plumbing.length) push(plumbing[pi++])
  }
  services.forEach(function (s) {
    const key = lowerSafe(s.name) + '|' + comparableUrl(s.url)
    if (out.length < 8 && !used[key]) push(s)
  })
  return out
}

export function dedupeServices(list) {
  const out = []
  const seen = {}
  list.forEach(function (item) {
    const name = cleanServiceName(item.name, item.url)
    const url = item.url || ''
    const key = (name + '|' + comparableUrl(url)).toLowerCase()
    if (!name || seen[key]) return
    seen[key] = true
    out.push({ name: name, url: url })
  })
  return out
}

export function classifyLinks(doc, baseUrl) {
  const host = doc.host
  const homeComp = comparableUrl(baseUrl.toString())
  const links = doc.anchors.filter(function (a) {
    return a.host === host && comparableUrl(a.href) !== homeComp
  })
  const best = {
    serviceArea: { score: 0 },
    offers: { score: 0 },
    about: { score: 0 },
    contact: { score: 0 },
    blog: { score: 0 },
  }
  const hubs = []
  const consider = function (key, score, link) {
    if (score > best[key].score) best[key] = { score: score, link: link }
  }
  links.forEach(function (link) {
    const text = siteClean(link.text)
    const t = text.toLowerCase()
    const href = link.href.toLowerCase()
    const path = link.path.toLowerCase()
    if (!text && !path) return
    if (/^(home|homepage|skip to content|menu|close|search)$/i.test(text)) return
    if (/^\/?$/.test(path)) return

    // Service hub
    if (/^(our )?services$/i.test(text) || /^\/services\/?$/i.test(path)) {
      if (!/^(our )?service areas?$/i.test(text)) hubs.push(link.href)
      return
    }

    // Service area
    let s = 0
    if (
      /(service[-_ ]?areas?|areas[-_ ]?we[-_ ]?serve|areas served|places we serve|service locations)/i.test(
        t,
      )
    )
      s += 4
    if (/(service-area|service-areas|areas-we-serve|areas-served|places-we-serve|locations)/.test(path))
      s += 4
    if (s) consider('serviceArea', s, link)

    // Offers
    s = 0
    if (/(offer|coupon|special|deal|rebate|saving|promotion)/i.test(t)) s += 3
    if (/(offer|coupon|special|deal|rebate|saving|promotion)/i.test(path)) s += 4
    if (/financ/i.test(t + ' ' + path)) s += 3
    if (s) consider('offers', s, link)

    // About
    s = 0
    if (/(^|\b)(about( us)?|our story|our team|meet the team|who we are|our company)(\b|$)/i.test(t))
      s += 4
    if (/(about|our-story|our-team|meet-the-team|who-we-are|our-company)/.test(path)) s += 4
    if (s && !isServiceLike(path, '')) consider('about', s, link)

    // Contact and estimate pages
    s = 0
    if (/\bcontact( us)?\b/i.test(t)) s += 5
    if (/\b(schedule|book|appointment)\b/i.test(t)) s += 3
    if (/\b(free estimate|free quote|estimate|quote)\b/i.test(t)) s += 2
    if (/contact/.test(path)) s += 5
    if (
      /(schedule|book|appointment|estimate|request-service|get-a-quote|free-estimate|free-quote)/.test(
        path,
      )
    )
      s += 3
    if (isServiceLike(path, '') && !/(contact|estimate|quote|schedule|book|appointment)/.test(path))
      s -= 4
    if (s > 0) consider('contact', s, link)

    // Blog
    s = 0
    if (/\b(blog|tips|guides?|resources|articles|news)\b/i.test(t)) s += 2
    if (/\/(blog|tips|guides?|resources|articles|news)(\/|$)/.test(path)) s += 4
    if (s) consider('blog', s, link)
  })

  const pages = {
    home: { label: 'Home', url: baseUrl.toString() },
    about: null,
    contact: null,
    offers: null,
    blog: null,
    serviceArea: null,
  }
  ;['serviceArea', 'offers', 'about', 'contact', 'blog'].forEach(function (key) {
    if (best[key].link)
      pages[key] = { label: cleanPageLabel(best[key].link.text, key, ''), url: best[key].link.href }
  })
  const chosen = {}
  ;['about', 'contact', 'offers', 'blog', 'serviceArea'].forEach(function (k) {
    if (pages[k]) chosen[comparableUrl(pages[k].url)] = true
  })

  const serviceCandidates = []
  links.forEach(function (link) {
    const text = siteClean(link.text)
    const href = link.href
    const path = link.path.toLowerCase()
    if (/^\/?$/.test(path)) return
    if (/^(home|homepage|skip to content|menu|close|search)$/i.test(text)) return
    if (chosen[comparableUrl(href)]) return
    if (/\.(pdf|jpg|jpeg|png|gif|webp|svg|zip|docx?|xlsx?|mp4|xml)(\?|$)/i.test(href)) return
    if (
      /^(contact( us)?|about( us)?|our story|our team|meet the team|who we are|blog|tips|guides?|resources|articles|news|offers?|coupons?|specials?|deals?|rebates?|financing|pricing|service areas?|areas we serve|locations|home)$/i.test(
        text,
      )
    )
      return
    if (isServiceLike(href, text)) {
      if (text.length > 64) return
      serviceCandidates.push({ name: cleanServiceName(text, href), url: href })
    }
  })

  return {
    pages: pages,
    serviceCandidates: dedupeServices(serviceCandidates),
    hubs: Array.from(new Set(hubs)),
  }
}

/* ---------- Extraction ---------- */
export function formatPhone(raw) {
  let value = siteClean(raw).replace(/^tel:/i, '')
  try {
    value = decodeURIComponent(value)
  } catch (e) {}
  value = siteClean(value)
  let digits = value.replace(/\D/g, '')
  if (digits.length === 11 && digits.charAt(0) === '1') digits = digits.slice(1)
  if (digits.length === 10)
    return '(' + digits.slice(0, 3) + ') ' + digits.slice(3, 6) + '-' + digits.slice(6)
  return value
}

export function pickPhone(ld, docs) {
  if (ld.biz && ld.biz.telephone) return formatPhone(ld.biz.telephone)
  for (let i = 0; i < docs.length; i++) {
    if (docs[i].telLinks && docs[i].telLinks.length) {
      const p = formatPhone(docs[i].telLinks[0])
      if (p.replace(/\D/g, '').length >= 10) return p
    }
  }
  const combined = docs
    .map(function (d) {
      return d.text
    })
    .join(' ')
  const m = combined.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/)
  return m ? formatPhone(m[0]) : ''
}

export function cleanBusinessName(name) {
  return safeDisplay(name)
    .replace(/[,\s]+(?:LLC|L\.L\.C\.|Inc\.?|Incorporated|Co\.?|Ltd\.?)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function pickBusinessName(ld, doc, host) {
  if (ld.biz && ld.biz.name) return cleanBusinessName(ld.biz.name)
  if (doc.ogSiteName) return cleanBusinessName(doc.ogSiteName)
  const title = siteClean(doc.title)
  const parts = title
    .split(/\s*[|•]\s*|\s+[\u2013\u2014-]\s+/)
    .map(siteClean)
    .filter(Boolean)
  if (parts.length > 1) {
    const first = parts[0]
    const second = parts[1]
    if (
      /\b(llc|inc\.?|co\.?|ltd\.?)\b/i.test(second) &&
      /(service|repair|installation|hvac|plumbing|roofing|electric|heating|cooling|company|contractor)/i.test(
        first,
      )
    )
      return cleanBusinessName(second)
    if (/\b(in|near)\s+[A-Z]/.test(second) || /(near me|cost|price|guide)/i.test(second))
      return cleanBusinessName(first)
    if (
      /(service|repair|installation|hvac|plumbing|roofing|electric|heating|cooling|company|contractor)/i.test(
        first,
      ) &&
      second.split(/\s+/).length <= 5
    )
      return cleanBusinessName(second)
    return cleanBusinessName(first)
  }
  return cleanBusinessName(title) || host
}

export function extractCityFallback(text, title) {
  const stop = [
    'us',
    'you',
    'your',
    'the',
    'our',
    'all',
    'every',
    'home',
    'homes',
    'customers',
    'homeowners',
    'business',
    'businesses',
    'service',
    'services',
    'need',
    'today',
    'area',
    'areas',
    'communities',
    'families',
    'clients',
    'people',
    'quality',
    'comfort',
    'safety',
    'excellence',
    'solutions',
    'professional',
    'certified',
    'licensed',
    'local',
    'near',
    'more',
    'less',
    'your home',
    'your business',
    'the area',
    'any',
    'one',
    'those',
    'these',
    'town',
    'city',
  ]
  const sources = [title, text.slice(0, 6000)]
  const patterns = [
    /(?:serving|serves|proudly serving|located in|based in|trusted in|available in)\s+([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){0,2})(?:,\s*([A-Z]{2}))?/,
    /\bin\s+([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){0,2}),\s*([A-Z]{2})\b/,
  ]
  for (let s = 0; s < sources.length; s++) {
    for (let p = 0; p < patterns.length; p++) {
      const m = sources[s].match(patterns[p])
      if (m && m[1]) {
        const city = siteClean(m[1])
        if (stop.indexOf(city.toLowerCase()) === -1 && city.length <= 30)
          return { city: city, region: m[2] || '' }
      }
    }
  }
  return { city: '', region: '' }
}

export function detectIndustry(text, focusText) {
  const lower = ' ' + String(text || '').toLowerCase() + ' '
  const focusLower = ' ' + String(focusText || '').toLowerCase() + ' '
  const count = function (haystack, terms) {
    return terms.reduce(function (acc, term) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const matches = haystack.match(new RegExp('\\b' + escaped + '\\b', 'g'))
      return acc + (matches ? matches.length : 0)
    }, 0)
  }
  const groups = {
    hvac: [
      'hvac',
      'furnace',
      'air conditioning',
      'heat pump',
      'boiler',
      'heating',
      'cooling',
      'ductless',
      'indoor air quality',
      'ac repair',
      'ac installation',
      'air duct',
    ],
    plumbing: [
      'plumbing',
      'plumber',
      'water heater',
      'drain cleaning',
      'sewer',
      'leak detection',
      'pipe repair',
      'tankless',
      'hydro jetting',
      'sump pump',
      'repiping',
    ],
    roofing: ['roofing', 'roofer', 'roof repair', 'roof replacement', 'shingles', 'roof inspection'],
    electrical: [
      'electrician',
      'electrical',
      'panel upgrade',
      'wiring',
      'breaker',
      'generator installation',
      'electrical repair',
    ],
    marketing: [
      'seo',
      'search engine optimization',
      'digital marketing',
      'google ads',
      'ppc',
      'lead generation',
      'local seo',
      'website design',
      'social media marketing',
      'marketing agency',
      'google maps seo',
      'ai seo',
      'link building',
      'local service ads',
    ],
  }
  const scores = {}
  Object.keys(groups).forEach(function (k) {
    scores[k] = count(lower, groups[k]) + 4 * count(focusLower, groups[k])
  })
  const maxOther = Math.max(scores.hvac, scores.plumbing, scores.roofing, scores.electrical)
  if (scores.marketing >= 5 && scores.marketing >= maxOther) return 'marketing'
  if (
    /plumb|drain|sewer|sump|repiping/.test(focusLower) &&
    /hvac|heating|cooling|air conditioning|furnace|heat pump|boiler/.test(focusLower)
  )
    return 'hvac_plumbing'
  if (scores.hvac >= 3 && scores.plumbing >= 3) {
    const low = Math.min(scores.hvac, scores.plumbing)
    const high = Math.max(scores.hvac, scores.plumbing)
    if (low >= high * 0.55) return 'hvac_plumbing'
    return scores.hvac >= scores.plumbing ? 'hvac' : 'plumbing'
  }
  const keys = ['hvac', 'plumbing', 'roofing', 'electrical']
  let best = 'local_service'
  let bestScore = 2
  keys.forEach(function (k) {
    if (scores[k] > bestScore) {
      bestScore = scores[k]
      best = k
    }
  })
  return best
}

export function extractTrustSignals(text, ld) {
  const out = []
  const add = function (value) {
    const s = safeDisplay(value)
    if (!s || s.length > 120) return
    if (
      out.some(function (x) {
        return x.toLowerCase() === s.toLowerCase()
      })
    )
      return
    out.push(s)
  }
  const lower = text.toLowerCase()
  const biz = ld.biz || {}
  if (/family[- ]owned|family[- ]operated/.test(lower)) add('Family owned and operated')
  if (/veteran[- ]owned|veteran owned/.test(lower)) add('Veteran owned')
  if (/women[- ]owned|woman[- ]owned/.test(lower)) add('Women owned')
  if (/locally owned|local family/.test(lower)) add('Locally owned and operated')
  if (/licensed[^.]{0,30}insured|licensed,?\s*bonded,?\s*(?:and\s*)?insured/.test(lower))
    add('Licensed and insured')
  if (/24\s*\/\s*7|around the clock/.test(lower)) add('Available 24/7 for emergencies')
  if (/free\s+(?:estimate|quote|consultation|inspection)/.test(lower)) add('Free estimates')
  if (/financing/.test(lower)) add('Financing available')
  const cert = text.match(
    /\bEPA\b(?:\s+Section\s+608)?(?:\s+(?:certified|certification))?|\bNATE\b(?:\s+(?:certified|certification))?|factory[- ](?:certified|trained)/i,
  )
  if (cert) add(siteClean(cert[0]))
  const since = text.match(
    /(?:serving|since|established|founded|in business since|trusted since)\s*(?:since\s*)?((?:19|20)\d{2})/i,
  )
  if (since) add('Serving customers since ' + since[1])
  else if (ld.foundingDate) add('Serving customers since ' + String(ld.foundingDate).slice(0, 4))
  const trusted = text.match(/trusted by\s+([^.]{3,48})/i)
  if (trusted) {
    let trustedPhrase = siteClean(trusted[1])
      .replace(/\s+(?:counted|claimed|trusted|built|rated|backed|verified|proven)\b.*$/i, '')
      .replace(/[,;:.]+$/, '')
    if (trustedPhrase.length > 42) trustedPhrase = trustedPhrase.slice(0, 42).replace(/\s+\S*$/, '')
    if (trustedPhrase.length >= 3) add('Trusted by ' + trustedPhrase)
  }
  const badge = text.match(
    /Google (?:Partner|Certified)[^.]{0,20}|Meta Business Partner|award[- ]winning[^.]{0,24}|top rated[^.]{0,24}|five[- ]star rated|5[- ]star rated/i,
  )
  if (badge) add(siteClean(badge[0]))
  const years = text.match(/(?:over|more than)\s+(\d{1,2})\+?\s+years/i)
  if (years) add('More than ' + years[1] + ' years of experience')
  else {
    const plusYears = text.match(/(\d{1,2})\+\s*years?(?:\s+of)?\s+(?:experience|in business)/i)
    if (plusYears) add(plusYears[1] + '+ years of experience')
  }
  if (ld.rating && ld.rating.ratingValue) {
    add(
      'Rated ' +
        ld.rating.ratingValue +
        ' stars' +
        (ld.rating.reviewCount ? ' from ' + ld.rating.reviewCount + ' reviews' : ''),
    )
  } else {
    const rating = text.match(/(\d\.\d)\s*(?:star|stars|rating)[^.]{0,25}(?:Google|reviews?)/i)
    if (rating) add('Rated ' + rating[1] + ' stars by customers')
  }
  if (/satisfaction guaranteed|100% satisfaction|workmanship guarantee/.test(lower))
    add('Satisfaction guaranteed')
  const warranty = text.match(
    /(?:\d+[- ]year|\d+\s+year|lifetime)\s+(?:labor\s+|parts\s+|workmanship\s+)?warranty/i,
  )
  if (warranty) add(siteClean(warranty[0]))
  if (ld.areas && ld.areas.length) {
    const areas = ld.areas
      .filter(function (a) {
        return a.length <= 28
      })
      .slice(0, 3)
    if (areas.length) add('Serves ' + areas.join(', '))
  }
  const localIndex = out.findIndex(function (s) {
    return /^Serves\s/.test(s)
  })
  if (localIndex > 0) out.unshift(out.splice(localIndex, 1)[0])
  return out.slice(0, 6)
}

/* ---------- Site analysis pipeline ---------- */
export async function analyzeSite(rawUrl, onStage) {
  const homeUrl = normalizeSiteUrl(rawUrl)
  const base = new URL(homeUrl)
  const host = base.hostname.replace(/^www\./i, '')
  onStage(0)
  const homeFetch = await fetchSiteDocument(homeUrl)
  const homeDoc = parseHtmlDocument(homeFetch.html, homeUrl)
  const ld = extractLdData(homeDoc.jsonLdTexts)
  const structure = classifyLinks(homeDoc, base)
  const pages = structure.pages
  const fetchedPages = [{ label: 'Home', url: homeUrl, via: homeFetch.via }]

  let services = []
  // JSON-LD services first, resolved against the homepage URL
  ld.services.forEach(function (s) {
    let url = s.url || ''
    if (url) {
      try {
        url = new URL(url, base).toString()
      } catch (e) {
        url = ''
      }
    }
    if (!url) url = homeUrl
    services.push({ name: s.name, url: url })
  })
  structure.serviceCandidates.forEach(function (s) {
    services.push(s)
  })
  services = dedupeServices(services)

  // If the homepage lists few services, check the services hub page.
  let hubDoc = null
  if (homeFetch.via !== 'microlink' && services.length < 2 && structure.hubs.length) {
    try {
      const hubUrl = structure.hubs[0]
      const hubFetch = await fetchSiteDocument(hubUrl)
      hubDoc = parseHtmlDocument(hubFetch.html, hubUrl)
      fetchedPages.push({ label: 'Services', url: hubUrl, via: hubFetch.via })
      const hubStructure = classifyLinks(hubDoc, new URL(hubUrl))
      hubStructure.serviceCandidates.forEach(function (s) {
        services.push(s)
      })
      services = dedupeServices(services)
    } catch (e) {}
  }

  onStage(1)
  const desired = [pages.about, pages.offers, pages.serviceArea, pages.contact].filter(Boolean)
  const extraQueue = []
  const usedUrls = {}
  usedUrls[comparableUrl(homeUrl)] = true
  if (hubDoc) usedUrls[comparableUrl(hubDoc.baseUrl.toString())] = true
  if (homeFetch.via !== 'microlink')
    desired.forEach(function (p) {
      const key = comparableUrl(p.url)
      if (!usedUrls[key] && extraQueue.length < 3) {
        usedUrls[key] = true
        extraQueue.push(p)
      }
    })

  const extraResults = await Promise.all(
    extraQueue.map(function (p) {
      return fetchSiteDocument(p.url, false)
        .then(function (res) {
          const doc = parseHtmlDocument(res.html, p.url)
          return { page: p, doc: doc, via: res.via }
        })
        .catch(function () {
          return null
        })
    }),
  )

  const allDocs = [homeDoc]
  if (hubDoc) allDocs.push(hubDoc)
  extraResults.forEach(function (result) {
    if (!result) return
    allDocs.push(result.doc)
    fetchedPages.push({ label: result.page.label, url: result.page.url, via: result.via })
  })

  onStage(2)
  const combinedText = allDocs
    .map(function (d) {
      return d.text
    })
    .join(' ')
    .slice(0, 60000)
  const combinedLower = combinedText.toLowerCase()
  const allHrefs = allDocs
    .map(function (d) {
      return d.anchors
        .map(function (a) {
          return a.href
        })
        .join(' ')
    })
    .join(' ')
    .toLowerCase()

  const name = pickBusinessName(ld, homeDoc, host)
  pages.about = pages.about || null
  pages.contact = pages.contact || null
  pages.offers = pages.offers || null
  pages.blog = pages.blog || null
  pages.serviceArea = pages.serviceArea || null
  if (!pages.contact) {
    const tel = pickPhone(ld, allDocs)
    pages.contact = { label: tel ? 'Call ' + tel : 'Contact ' + name, url: homeUrl }
  }
  if (!pages.about) pages.about = { label: 'About ' + name, url: homeUrl }

  const focusIndustryText =
    homeDoc.title +
    ' ' +
    homeDoc.desc +
    ' ' +
    homeDoc.ogSiteName +
    ' ' +
    structure.serviceCandidates
      .map(function (s) {
        return s.name + ' ' + s.url
      })
      .join(' ')
  const industry = detectIndustry(combinedText, focusIndustryText)
  const industryLabel = INDUSTRY_LABELS[industry] || 'local service'
  if (!services.length) {
    const headingServices = []
    allDocs.forEach(function (d) {
      ;(d.headings || []).forEach(function (h) {
        if (
          h.length >= 4 &&
          h.length <= 58 &&
          isServiceLike('', h) &&
          !/^(why choose|about us|reviews?|faq|contact|our process|financing|service areas?|areas we serve|meet the team)/i.test(
            h,
          )
        ) {
          headingServices.push({ name: cleanServiceName(h, homeUrl), url: homeUrl })
        }
      })
    })
    services = dedupeServices(headingServices).slice(0, 6)
  }
  if (!services.length)
    services = [
      {
        name: industryLabel.charAt(0).toUpperCase() + industryLabel.slice(1) + ' Services',
        url: homeUrl,
      },
    ]
  if (industry === 'hvac_plumbing') services = balanceHvacPlumbing(services)
  services = services.slice(0, 8)

  let city = ld.city
  let region = ld.region
  if (!city) {
    const fallback = extractCityFallback(combinedText, homeDoc.title)
    city = fallback.city
    region = fallback.region
  }
  const phone = pickPhone(ld, allDocs)
  let trustSignals = extractTrustSignals(combinedText, ld)
  if (
    city &&
    !trustSignals.some(function (s) {
      return s.toLowerCase().indexOf(city.toLowerCase()) !== -1
    })
  ) {
    trustSignals.push('Based in ' + city + (region ? ', ' + region : ''))
  }
  if (!trustSignals.length)
    trustSignals.push(
      city
        ? 'Local team serving ' + city + (region ? ', ' + region : '')
        : 'Local business serving ' + host,
    )
  trustSignals = trustSignals.slice(0, 6)

  const hasFreeAudit =
    /free (?:seo |marketing )?(?:audit|consultation|strategy call|marketing plan)/.test(combinedLower)
  const hasFreeEstimate =
    /free (?:estimate|quote|inspection|consultation)/.test(combinedLower) ||
    /free-estimate|free-quote/.test(allHrefs)
  const hasFinancing = /financing|finance your|monthly payments|0\s*%\s*apr/.test(combinedLower)
  const hasDiscount = /(?:\$\d[\d,]*\s*off|\d+\s*%\s*off|rebate|coupon|discount)/.test(combinedLower)
  const hasOffers =
    !!pages.offers ||
    /(special offers?|current offers?|save \$|\d+\s*%\s*off|\$\d[\d,]*\s*off|rebate|coupon)/.test(
      combinedLower,
    )
  const hasEmergency = /24\s*\/\s*7|emergency service|emergency repair|same[- ]day/.test(combinedLower)

  pages.home = { label: 'Home', url: homeUrl }
  pages.contact = { label: pages.contact.label || 'Contact ' + name, url: pages.contact.url || homeUrl }
  pages.about = { label: pages.about.label || 'About ' + name, url: pages.about.url || homeUrl }

  const areaText = [city, region].filter(Boolean).join(', ')
  onStage(3)
  return {
    url: homeUrl,
    domain: host,
    via: homeFetch.via,
    fetchedPages: fetchedPages,
    name: name,
    city: city,
    region: region,
    cityDisplay: areaText,
    phone: phone,
    industry: industry,
    industryLabel: industryLabel,
    services: services,
    pages: pages,
    trustSignals: trustSignals,
    hasOffers: hasOffers,
    hasDiscount: hasDiscount,
    hasFreeEstimate: hasFreeEstimate,
    hasFreeAudit: hasFreeAudit,
    hasFinancing: hasFinancing,
    hasEmergency: hasEmergency,
    analyzedAt: new Date().toISOString(),
  }
}

/* ---------- Site profile and blueprint library ---------- */
export function siteProfileId(url) {
  try {
    const u = new URL(url)
    const pathPart = u.pathname && u.pathname !== '/' ? '_' + u.pathname.replace(/^\/+|\/+$/g, '') : ''
    return 'site_' + siteSlug(u.hostname.replace(/^www\./i, '') + pathPart).slice(0, 40)
  } catch (e) {
    return 'site_' + Date.now()
  }
}

export function siteColorFor(id) {
  return SITE_COLORS[hashString(id) % SITE_COLORS.length]
}

export function shortProfileName(name) {
  const cleanName = titleSafe(name)
  return cleanName.length <= 24 ? cleanName : cleanName.slice(0, 23).replace(/\s+\S*$/, '') + '…'
}
