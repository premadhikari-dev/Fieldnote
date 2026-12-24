import { commentFix } from './comments'
import { strToU8, zipSync } from 'fflate'
import type { HistoryRow } from '../../core/types'
import { external, isoDay } from '../../core/history/matching'
import {
  ns,
  pkg,
  rel,
  letters,
  epoch,
  attr,
  nodes,
  xml,
  readWorkbook,
  type Workbook,
  type Sheet,
} from './read'

const serialize = (doc: Document) => strToU8(new XMLSerializer().serializeToString(doc))
function child(parent: Element, name: string, attributes: Record<string, string> = {}) {
  const el = parent.ownerDocument.createElementNS(parent.namespaceURI, name)
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v)
  parent.append(el)
  return el
}
function inline(c: Element, value: string) {
  if (value.length > 32767 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))
    throw Error('A field has unsupported characters or exceeds the Excel cell size limit.')
  c.setAttribute('t', 'inlineStr')
  const t = child(child(c, 'is'), 't')
  t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve')
  t.textContent = value.replace(/_x([a-f\d]{4})_/gi, '_x005F_x$1_')
}
function linkWriter(doc: Document, rels: Document) {
  let group = nodes(doc, 'hyperlinks')[0]
  const ids = new Set(nodes(rels, 'Relationship').map((e) => attr(e, 'Id')))
  let id = 1
  return (ref: string, url: string) => {
    if (!external(url)) return
    if (!group) {
      group = doc.createElementNS(ns, 'hyperlinks')
      const after =
        /^(printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)$/
      doc.documentElement.insertBefore(
        group,
        Array.from(doc.documentElement.children).find((e) => after.test(e.localName)) || null,
      )
    }
    while (ids.has('rId' + id)) id++
    const Id = 'rId' + id++
    child(rels.documentElement, 'Relationship', {
      Id,
      Type: rel + '/hyperlink',
      Target: url,
      TargetMode: 'External',
    })
    child(group, 'hyperlink', { ref }).setAttributeNS(rel, 'r:id', Id)
  }
}
function fingerprint(r: HistoryRow) {
  return JSON.stringify([
    r.date,
    r.title,
    r.caption,
    r.keyword,
    r.coordinates,
    r.status,
    ...(['target', 'image', 'link'] as const).map((k) => [r[k], r.targets?.[k] || r[k]]),
  ])
}
export function makeCopy(
  book: Workbook,
  sheet: Sheet,
  additions: HistoryRow[],
  allowCommentMove = false,
) {
  if (sheet.blocker) throw Error(sheet.blocker)
  const fix = commentFix(book.files)
  if (fix && (!fix.parts || !allowCommentMove)) throw Error(fix.message)
  const files = { ...book.files, ...fix?.parts }
  // Excel maintains a chain of formulas after the first native save.
  const chainPath = 'xl/calcChain.xml'
  const chain = files[chainPath] ? xml(files[chainPath]) : null
  const sheetId = nodes(xml(files['xl/workbook.xml']), 'sheet')
    .find((e) => attr(e, 'name') === sheet.name)
    ?.getAttribute('sheetId')
  if (chain && !sheetId) throw Error('Cannot identify the calculation sheet.')
  if (additions.length) {
    // Only edit the selected sheet and its hyperlink relationships. Never rebuild other tabs.
    const doc = xml(files[sheet.path])
    const rels = xml(files[sheet.relPath] ?? strToU8('<Relationships xmlns="' + pkg + '"/>'))
    const addLink = linkWriter(doc, rels)
    const data = nodes(doc, 'sheetData')[0]
    const indexed = new Map(nodes(data, 'row').map((e) => [Number(attr(e, 'r')), e]))
    const existingLinks = new Set(nodes(doc, 'hyperlink').map((el) => attr(el, 'ref')))
    const keyword = sheet.layout === 'keyword'
    let n = sheet.last
    for (const r of additions) {
      n++
      if (n > 1048576) throw Error('No more rows fit in this worksheet.')
      let row = indexed.get(n)
      if (!row) {
        row = doc.createElementNS(ns, 'row')
        row.setAttribute('r', String(n))
        data.insertBefore(row, Array.from(indexed).find(([i]) => i > n)?.[1] ?? null)
      }
      const existing = nodes(row, 'c')
      const values = [
        r.date,
        r.title,
        r.caption,
        '',
        ...(keyword ? [r.keyword] : []),
        r.target,
        r.image,
        r.coordinates,
        r.link,
        r.status,
      ]
      for (const [i, value] of values.entries()) {
        const ref = letters[i] + n
        let c = existing.find((el) => attr(el, 'r') === ref)
        if (existingLinks.has(ref) || c?.childElementCount) throw Error('Cannot overwrite ' + ref + '.')
        if (!c) {
          c = doc.createElementNS(ns, 'c')
          c.setAttribute('r', ref)
          row.insertBefore(
            c,
            existing.find((el) => {
              const col = attr(el, 'r').replace(/\d+$/, '')
              return col.length > 1 || col > letters[i]
            }) ?? null,
          )
        }
        c.setAttribute('s', sheet.format[i] || '0')
        c.removeAttribute('t')
        if (i === 0 && isoDay(value)) {
          const serial = (Date.parse(value) - epoch(book.is1904)) / 86400000
          child(c, 'v').textContent = String(!book.is1904 && serial <= 60 ? serial - 1 : serial)
        } else if (i === 3) {
          if (chain && sheetId) {
            const entry = child(chain.documentElement, 'c', { r: 'D' + n, i: sheetId, l: '1' })
            const ext = nodes(chain, 'extLst')[0]
            if (ext) chain.documentElement.insertBefore(entry, ext)
          }
          child(c, 'f').textContent = 'LEN(C' + n + ')'
          child(c, 'v').textContent = String(r.caption.length)
        } else if (value) {
          inline(c, value)
          const field =
            i === (keyword ? 5 : 4)
              ? 'target'
              : i === (keyword ? 6 : 5)
                ? 'image'
                : i === (keyword ? 8 : 7)
                  ? 'link'
                  : null
          if (field) addLink(ref, r.targets?.[field] || value)
        }
      }
    }
    // Worksheet dimension is optional. Let Excel recompute it, including formatted rows.
    nodes(doc, 'dimension')[0]?.remove()
    files[sheet.path] = serialize(doc)
    if (chain) files[chainPath] = serialize(chain)
    if (nodes(rels, 'Relationship').length) files[sheet.relPath] = serialize(rels)
  }
  const bytes = zipSync(files, { level: 3 })
  const reopened = readWorkbook(bytes)
  const restored = reopened.sheets.find((s) => s.path === sheet.path)
  const expected = [...sheet.rows, ...additions]
  if (
    !restored ||
    restored.rows.length !== expected.length ||
    expected.some((r, i) => fingerprint(r) !== fingerprint(restored.rows[i]))
  )
    throw Error('Reopened rows differ from the preview.')
  for (const [path, before] of Object.entries(files)) {
    const after = reopened.files[path]
    if (!after || before.length !== after.length || before.some((v, i) => v !== after[i]))
      throw Error('Package verification failed on ' + path)
  }
  return { bytes, book: reopened, sheet: restored }
}
