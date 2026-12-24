import { strFromU8, unzipSync, type Unzipped } from 'fflate'
import type { HistoryRow, ImportIssue, WorkbookLayout } from '../../core/types'
import { isoDay } from '../../core/history/matching'

export const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
export const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
export const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships'
export const columns = {
  keyword: [
    'Date Posted',
    'Title',
    'GMB post description',
    'Characters',
    'Keyword',
    'Targeted Page',
    "Image Url's",
    'Latitude/Longitude',
    'Approved Links',
    'Status',
  ],
  compact: [
    'Dates',
    'Title',
    'GMB post description',
    'Char',
    'Targeted Page',
    "Image Url's",
    'Latitude/Longitude',
    'Approved Links',
    'Status',
  ],
  legacy: [
    'Date',
    'GMB post description',
    'Characters',
    'Targeted Page',
    "Image Url's",
    'Title',
    'Keyword',
    'Latitude/Longitude',
    'Status',
    'Approved Links',
    'Remarks',
  ],
}
export const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export function xml(bytes: Uint8Array) {
  if (!bytes) throw Error('The workbook is missing a required part.')
  const s = strFromU8(bytes)
  if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw Error('Unsupported XML declarations.')
  const doc = new DOMParser().parseFromString(s, 'application/xml')
  if (doc.querySelector('parsererror')) throw Error('Malformed workbook XML.')
  return doc
}
export const nodes = (root: Document | Element, name: string) =>
  Array.from(root.getElementsByTagNameNS('*', name))
export const attr = (e: Element, name: string) => e.getAttribute(name) ?? ''
const strings = (e: Element) =>
  nodes(e, 't')
    .filter((t) => t.parentElement?.localName !== 'rPh')
    .map((t) => t.textContent)
    .join('')
    .replace(/_x([0-9a-f]{4})_/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
const targets = (doc: Document) =>
  new Map(nodes(doc, 'Relationship').map((e) => [attr(e, 'Id'), attr(e, 'Target')]))
const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const aliases: Record<string, string[]> = {
  dates: ['date', 'dates', 'dateposted'],
  char: ['characters', 'char', 'charactercount'],
  title: ['title', 'tiltle', 'posttitle'],
  gmbpostdescription: ['description', 'gmbpostdescription', 'postdescription', 'gbppostdescription'],
  targetedpage: ['targetedpage', 'targetpage', 'targeturl'],
  imageurls: ['imageurl', 'imageurls', 'image'],
  latitudelongitude: ['latitudelongitude', 'coordinates'],
  approvedlinks: ['approvedlinks', 'approvedlink', 'publicpostlink'],
  keyword: ['keyword', 'keywords'],
}
function layoutOf(values: Record<string, string>): WorkbookLayout | undefined {
  for (const layout of ['keyword', 'compact', 'legacy'] as const) {
    const expected = columns[layout]
    if (
      expected.every((label, i) => {
        const alias = Object.values(aliases).find((list) => list.includes(key(label)))
        return (alias ?? [key(label)]).includes(key(values[letters[i]] || ''))
      })
    )
      return layout
  }
}
const day = 86400000
export const epoch = (is1904: boolean) =>
  Date.UTC(is1904 ? 1904 : 1899, is1904 ? 0 : 11, is1904 ? 1 : 30)
function decodeDate(v: string, is1904: boolean, numeric: boolean) {
  if (numeric && /^\d+(\.\d+)?$/.test(v) && Number(v) < 2958466) {
    const n = Math.floor(Number(v))
    if (!is1904 && n === 60) return v
    return new Date(epoch(is1904) + (n + (!is1904 && n < 60 ? 1 : 0)) * day).toISOString().slice(0, 10)
  }
  return v
}
export interface Sheet {
  name: string
  path: string
  relPath: string
  layout: WorkbookLayout
  header: number
  last: number
  rows: HistoryRow[]
  issues: ImportIssue[]
  format: string[]
  blocker: string
}
export interface Workbook {
  files: Unzipped
  sheets: Sheet[]
  skipped: string[]
  is1904: boolean
}
function scan(
  files: Unzipped,
  path: string,
  name: string,
  shared: string[],
  is1904: boolean,
  skipped: string[],
): Sheet | undefined {
  const doc = xml(files[path])
  const relPath = path.replace(/([^/]+)$/, '_rels/$1.rels')
  const dest = files[relPath] ? targets(xml(files[relPath])) : new Map<string, string>()
  const links = new Map(
    nodes(doc, 'hyperlink').map((e) => [
      attr(e, 'ref'),
      dest.get(e.getAttributeNS(rel, 'id') ?? '') ?? '',
    ]),
  )
  const rows: HistoryRow[] = [],
    issues: ImportIssue[] = []
  let format: string[] = [],
    layout: WorkbookLayout | undefined,
    header = 0,
    last = 0
  const report = (address: string, message: string) =>
    issues.push({ address: name + '!' + address, message })
  for (const row of nodes(doc, 'row')) {
    const n = Number(attr(row, 'r'))
    if (!layout && n > 10) break
    const v: Record<string, string> = {}
    const cells = nodes(row, 'c')
    let occupied = false
    let numeric = true
    for (const c of cells) {
      if (!c.childElementCount) continue
      const col = attr(c, 'r').replace(/\d+$/, '')
      const t = attr(c, 't')
      if (col === 'A') numeric = !t || t === 'n'
      const raw = nodes(c, 'v')[0]?.textContent ?? ''
      v[col] = t === 's' ? (shared[Number(raw)] ?? '') : t === 'inlineStr' ? strings(c) : raw
      if (v[col] || nodes(c, 'f').length) occupied = true
    }
    if (!occupied) continue
    last = n
    if (!layout) {
      layout = layoutOf(v)
      if (layout) header = n
      continue
    }
    if (/^month\b|^canva\b/i.test(v.A ?? '') && !v.C?.trim()) continue
    if (/^canva\b/i.test(v.A ?? '') || layoutOf(v)) continue
    const legacy = layout === 'legacy',
      wide = layout === 'keyword'
    const [title, body, kw, target, img, coord, link, status] = legacy
      ? ['F', 'B', 'G', 'D', 'E', 'H', 'J', 'I']
      : wide
        ? ['B', 'C', 'E', 'F', 'G', 'H', 'I', 'J']
        : ['B', 'C', '', 'E', 'F', 'G', 'H', 'I']
    if (!v[body]?.trim()) {
      if (v[title]?.trim() || v.A?.trim()) report(body + n, 'No description. Skipped.')
      continue
    }
    if (!v[title]?.trim()) report(title + n, 'Title missing')
    const date = decodeDate(v.A ?? '', is1904, numeric)
    if (!isoDay(date)) report('A' + n, 'Date missing or ambiguous. Preserved as entered.')
    if (!/^(implemented|live)$/i.test(v[status]?.trim() ?? ''))
      report(status + n, 'Publication unconfirmed')
    const count = legacy ? 'C' : 'D'
    if (!v[count] || Number(v[count]) !== v[body].length)
      report(count + n, 'Character count missing or different from text')
    const urls: HistoryRow['targets'] = {}
    for (const [field, col] of [
      ['target', target],
      ['image', img],
      ['link', link],
    ] as const) {
      const url = links.get(col + n)
      if (url) urls[field] = url
    }
    if (!format.length && numeric && isoDay(date))
      format = columns[layout].map(
        (_, i) => cells.find((c) => attr(c, 'r') === letters[i] + n)?.getAttribute('s') || '0',
      )
    rows.push({
      source: n,
      date,
      title: v[title] || '',
      caption: v[body],
      keyword: v[kw] || '',
      target: v[target] || '',
      image: v[img] || '',
      coordinates: v[coord] || '',
      link: v[link] || '',
      status: v[status] || '',
      targets: urls,
    })
  }
  if (!layout) {
    skipped.push(name + '!A1:K10 • unrecognized headers')
    return
  }
  let blocker = ''
  if (layout === 'legacy') blocker = 'Legacy layout is read-only.'
  else if (
    doc.documentElement.namespaceURI !== ns ||
    nodes(doc, 'sheetProtection').length ||
    nodes(doc, 'tableParts').length ||
    nodes(doc, 'mergeCells').length ||
    nodes(doc, 'autoFilter').length
  )
    blocker = 'Protected sheet, merged cells, filters or tables require a separate log.'
  else if (!format.length) {
    // Empty third-party sheets may have an unknown date format.
    const blank = nodes(doc, 'row').find((e) => Number(attr(e, 'r')) === header + 1)
    if (blank)
      format = columns[layout].map(
        (_, i) =>
          nodes(blank, 'c')
            .find((c) => attr(c, 'r') === letters[i] + (header + 1))
            ?.getAttribute('s') || '0',
      )
    if (!format.length || format[0] === '0')
      blocker = 'No date-formatted example row. Use a separate log.'
  }
  return { name, path, relPath, layout, header, last, rows, issues, format, blocker }
}
export function readWorkbook(bytes: Uint8Array): Workbook {
  let total = 0,
    count = 0
  if (bytes.length > 32_000_000) throw Error('Choose an Excel workbook under 32 MB.')
  const files = unzipSync(bytes, {
    filter(entry) {
      total += entry.originalSize
      if (
        total > 90_000_000 ||
        ++count > 3000 ||
        entry.name.split('/').some((part) => ['..', '__proto__', 'constructor'].includes(part))
      )
        throw Error('Excel package exceeds safe limits.')
      return true
    },
  })
  if (
    !files['xl/workbook.xml'] ||
    Object.keys(files).some((p) => /vbaproject|_xmlsignatures|activex/i.test(p))
  )
    throw Error('Choose a standard, unsigned .xlsx workbook without macros.')
  const book = xml(files['xl/workbook.xml'])
  const is1904 = /^(1|true)$/.test(book.querySelector('workbookPr')?.getAttribute('date1904') || '')
  const parts = targets(xml(files['xl/_rels/workbook.xml.rels']))
  const shared = files['xl/sharedStrings.xml']
    ? nodes(xml(files['xl/sharedStrings.xml']), 'si').map(strings)
    : []
  const skipped: string[] = [],
    sheets: Sheet[] = []
  for (const tab of nodes(book, 'sheet')) {
    const name = attr(tab, 'name')
    const path = (parts.get(tab.getAttributeNS(rel, 'id') || '') || '').replace(/^\/?xl\//, '')
    if (!path.startsWith('worksheets/')) continue
    if (/^(for verification|data|additional info|ranking|sample|2 weeks gmb post)/i.test(name)) {
      skipped.push(name + ' • excluded from publication history')
      if (/^for verification/i.test(name)) {
        for (const r of nodes(xml(files['xl/' + path]), 'row')) {
          const cols = nodes(r, 'c')
            .filter((c) => c.childElementCount)
            .map((c) => attr(c, 'r')[0])
          if (cols.includes('C') && !cols.includes('B'))
            skipped.push(name + '!C' + attr(r, 'r') + ' • isolated description, check manually')
        }
      }
      continue
    }
    const sheet = scan(files, 'xl/' + path, name, shared, is1904, skipped)
    if (sheet) sheets.push(sheet)
  }
  if (!sheets.length) throw Error('No matching history headers. ' + skipped.join(' · '))
  sheets.sort((a, b) => Number(a.layout === 'legacy') - Number(b.layout === 'legacy'))
  return { files, sheets, skipped, is1904 }
}
