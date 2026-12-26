import { fetchSiteDocument } from '../adapters/reader'

export type Topic = { name: string; url: string; detail: string }
export type Business = {
  name: string
  site: string
  area: string
  audience: string
  notes: string
  topics: Topic[]
  // Typed by the owner. Optional so sites saved before these existed still load.
  faq?: string
  process?: string
  mistake?: string
  difference?: string
  sample?: string
}
// The sample is left out on purpose: it shows tone and is never evidence for a claim.
export const answerFields = ['faq', 'process', 'mistake', 'difference'] as const
export const ownerFields = [...answerFields, 'sample'] as const
export const ownerAnswers = (b: Business) => answerFields.map((k) => b[k] || '').filter(Boolean)
export const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '')
export function publicUrl(input: string) {
  const value = input.trim()
  if (!value || (/^[a-z]+:/i.test(value) && !/^https?:\/\//i.test(value)))
    throw Error('Enter a public website address.')
  const u = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value)
  if (
    !/^[\w.-]+\.[a-z]{2,}$/i.test(u.hostname) ||
    u.username ||
    u.password ||
    /\.(local|internal|localhost)$/.test(u.hostname)
  )
    throw Error('Enter a public website address without login details.')
  u.hash = ''
  return u.href
}
const skip =
  /^(?:home|menu|welcome|learn more|read more|view all|find out more|shop(?: now)?|get started|contact(?: us)?|about(?: us)?|blog|our team|news|faq[s]?|resources|log ?in|sign up|book now|testimonials|reviews|why choose us|what we do|(?:our |all )?(?:products|services|solutions|offerings|categories|collections)|privacy.*|terms.*|cookie.*|copyright.*|skip to.*|cart|checkout|search|locations|careers|support)$/i
export const usable = (s: string) =>
  s.length >= 2 &&
  s.length <= 82 &&
  /\p{L}/u.test(s) &&
  !skip.test(s) &&
  !/@|https?:|www\.|[<>]/i.test(s) &&
  s.split(' ').length <= 11
const prose = (v: unknown) =>
  clean(v)
    .split(/(?<=[.!?])\s+/)
    .filter(
      (s) =>
        s.length >= 18 &&
        s.length <= 360 &&
        !/cookies?|all rights reserved|javascript|https?:|@|(?:\d[\s().+-]*){8}/i.test(s),
    )
    .slice(0, 3)
    .join(' ')
export function extract(html: string, site: string): Business {
  // Template contents stay inert, including images and embedded browsing contexts.
  const template = document.createElement('template')
  template.innerHTML = html.slice(0, 3000000)
  const doc = template.content
  const meta = (q: string) => clean(doc.querySelector(q)?.getAttribute('content'))
  const rows: Record<string, any>[] = []
  function walk(obj: any, depth = 0) {
    if (depth > 12 || !obj || typeof obj !== 'object') return
    if (obj['@type']) rows.push(obj)
    Object.values(obj).forEach((x) => walk(x, depth + 1))
  }
  for (const el of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      walk(JSON.parse(el.textContent || ''))
    } catch {
      /* Ignore malformed structured data. */
    }
  }
  doc
    .querySelectorAll('script,style,iframe,svg,noscript,footer,form,[hidden],[aria-hidden=true]')
    .forEach((n) => n.remove())
  const org = rows.find(
    (x) => x.name && (x.address || /Organization|Business|Store|Corporation/i.test(String(x['@type']))),
  )
  const title = clean(doc.querySelector('title')?.textContent)
  const name =
    clean(org?.name) ||
    meta('[property="og:site_name"]') ||
    title.split(/\s*[|•]\s*|\s+[-–—]\s+/)[0] ||
    new URL(site).hostname.replace(/^www\./, '')
  const area =
    clean(org?.address?.addressLocality) ||
    clean(org?.areaServed?.name) ||
    clean(org?.areaServed) ||
    clean(rows.find((x) => x.addressLocality)?.addressLocality)
  const desc = prose(
    meta('meta[name="description" i]') || meta('[property="og:description"]') || org?.description,
  )
  const audiences = rows
    .flatMap((r) => [r.audience, r.audienceType].flat())
    .map((item) => clean(item?.audienceType) || clean(item?.name) || clean(item))
    .filter((s) => s && s.length < 100)
  const topics: Topic[] = []
  function link(raw: unknown) {
    if (!clean(raw) || clean(raw).startsWith('#')) return ''
    try {
      const u = new URL(clean(raw), site)
      if (
        u.hostname.replace(/^www\./, '') !== new URL(site).hostname.replace(/^www\./, '') ||
        /\.(pdf|png|jpg|zip)$/i.test(u.pathname)
      )
        return ''
      return publicUrl(u.href)
    } catch {
      return ''
    }
  }
  function add(label: unknown, href: unknown, detail: unknown) {
    const text = clean(label)
      .replace(/^(?:our|explore|discover|shop|view|learn more about) /i, '')
      .replace(/[.!]+$/, '')
    if (!usable(text) || text.toLowerCase() === name.toLowerCase()) return
    const url = link(href)
    const found = topics.find((t) => t.name.toLowerCase() === text.toLowerCase())
    if (found) {
      if (url && found.url === site) found.url = url
      if (!found.detail) found.detail = prose(detail)
    } else topics.push({ name: text, url: url || site, detail: prose(detail) })
  }
  for (const x of rows)
    if (
      /^(Product|Service|Course|Event|MenuItem|SoftwareApplication|Offer|TouristTrip|CreativeWork)$/i.test(
        String(x['@type']),
      )
    )
      add(x.name, x.url, x.description)
  for (const x of rows)
    if (x['@type'] === 'Question' && x.acceptedAnswer?.text) add(x.name, x.url, x.acceptedAnswer.text)
  for (const q of doc.querySelectorAll('details > summary, dt')) {
    const question = clean(q.textContent)
    if (!question.endsWith('?')) continue
    const answer = q.matches('summary')
      ? Array.from(q.parentElement!.childNodes)
          .filter((node) => node !== q)
          .map((node) => node.textContent)
          .join(' ')
      : q.nextElementSibling?.textContent
    add(question, site, answer)
  }
  for (const h of doc.querySelectorAll('h2,h3,h4,h1')) {
    if (h.closest('nav,header')) continue
    const next = h.nextElementSibling
    if (!next && h.tagName === 'H1' && topics.length) continue
    const a =
      h.closest('a') ||
      h.querySelector('a') ||
      next?.querySelector('a') ||
      next?.nextElementSibling?.querySelector('a')
    add(h.textContent, a?.getAttribute('href'), next?.matches('p,div') ? next.textContent : '')
  }
  for (const a of doc.querySelectorAll('a[href]')) {
    const url = link(a.getAttribute('href'))
    if (
      url &&
      url !== site &&
      !/\/(blog|contact|privacy|about|login|cart|account|terms|news)(\/|$)/i.test(new URL(url).pathname)
    )
      add(a.textContent, url, '')
  }
  const paragraphs = Array.from(doc.querySelectorAll('p'), (p) => prose(p.textContent)).filter(Boolean)
  const notes = [
    ...new Set([desc, ...paragraphs].filter((x) => x && !topics.some((t) => t.detail === x))),
  ]
    .slice(0, 6)
    .join('\n')
  if (!topics.length || topics.every((t) => !t.detail && t.url === site)) {
    const phrase = (desc || paragraphs[0] || title).match(
      /\b(?:offers?|provides?|specializes? in|sell[s]?|makes?|creates?|sells?|designs?|include[s]?)\s+([^.!?]+)/i,
    )?.[1]
    for (const part of (phrase || '').split(/,| and /i)) add(part, site, '')
  }
  return {
    site,
    name,
    area,
    audience: [...new Set(audiences)].slice(0, 4).join(', '),
    notes,
    topics: topics
      .sort(
        (a, b) =>
          Number(!!b.detail) * 2 +
          Number(b.url !== site) -
          Number(!!a.detail) * 2 -
          Number(a.url !== site),
      )
      .slice(0, 14),
  }
}
export async function analyze(site: string) {
  const { html } = await fetchSiteDocument(site)
  return extract(html, site)
}

export function suggestProfile(b: Business) {
  const copy = [b.notes, ...b.topics.map((t) => t.name + ' ' + t.detail)].join(' ')
  const focus =
    b.topics
      .filter((t) => !t.name.endsWith('?'))
      .slice(0, 2)
      .map((t) => t.name)
      .join(' and ') || b.name
  const group = copy.match(
    /\b(?:designed for|built for|catering to|we help|we serve|ideal for)\s+([^.,!?;\n]{3,60})/i,
  )?.[1]
  const audience =
    b.audience ||
    group ||
    (/\b(kids?|children|toddler|baby)\b/i.test(copy)
      ? 'Parents and caregivers exploring ' + focus
      : /\b(beginner|introductory|first time)\b/i.test(copy)
        ? 'Beginners interested in ' + focus
        : 'People looking for ' + focus + (b.area ? ' in ' + b.area : ''))
  const action = /\b(shop|checkout|delivery|buy)\b/i.test(copy)
    ? 'choose what to order'
    : /\b(book|appointment|reserve)\b/i.test(copy)
      ? 'decide what to book'
      : 'decide whether it fits their needs'
  return {
    audience,
    goal: 'Answer a practical question about ' + focus + ' so readers can ' + action + '.',
  }
}
export async function profileFromSite(site: string, progress: (s: string) => void) {
  const b = await analyze(site)
  if (!b.topics.length && b.notes) b.topics.push({ name: b.name, url: site, detail: b.notes })
  const pages = [...new Set(b.topics.filter((t) => !t.detail).map((t) => t.url))]
    .filter((url) => {
      const u = new URL(url)
      return (
        u.origin === new URL(site).origin &&
        url !== site &&
        !u.search &&
        !/cart|checkout|login|logout|account|delete|unsubscribe|signout/i.test(u.pathname)
      )
    })
    .slice(0, 4)
  if (pages.length)
    progress(
      'Checking ' + pages.length + ' linked page' + (pages.length === 1 ? '' : 's') + ' for details…',
    )
  await Promise.allSettled(
    pages.map(async (url) => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8500)
      try {
        const result = await fetch('https://r.jina.ai/' + url, {
          headers: { 'X-Return-Format': 'html' },
          credentials: 'omit',
          signal: controller.signal,
        })
        if (!result.ok) return
        const html = await result.text()
        if (/<title[^>]*>[^<]*(?:access denied|just a moment|not found|captcha)/i.test(html)) return
        const page = extract(html, url)
        for (const t of b.topics.filter((t) => !t.detail && t.url === url)) {
          const match = page.topics.find((p) => p.name.toLowerCase() === t.name.toLowerCase())
          t.detail = match?.detail || page.notes.split('\n')[0] || ''
        }
      } finally {
        clearTimeout(timer)
      }
    }),
  )
  if (!b.notes) b.notes = b.topics.find((t) => t.detail)?.detail || ''
  return b
}
